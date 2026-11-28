/**
 * Manifest V3 Service Worker entrypoint (`extension/src/background.js`)
 *
 * Sole executor of all Canvas API syncs (AGENTS.md v1.1 Section 2.3):
 * - Handles runtime messages from popup.html and index.html
 * - Deduplicates concurrent sync requests via SyncService single-flight lock
 * - Runs optional 30-minute background refresh via chrome.alarms
 * - Updates subtle toolbar action badge with upcoming/overdue uncompleted dated count
 */

import { createCanvasClient } from "./api/canvas-client.js";
import { classifyDueBucket, DEFAULT_TIME_ZONE } from "./services/date-utils.js";
import {
  STORAGE_KEYS,
  computeEffectiveCompleted,
  createStorageManager
} from "./services/storage-manager.js";
import { createSyncService } from "./services/sync-service.js";
import { isPastNonSubmittable, isRoutineScheduleItem } from "./utils/due-rules.js";

export const SYNC_ALARM_NAME = "iveytodue-periodic-sync";
export const SYNC_ALARM_PERIOD_MINUTES = 30;
const BADGE_BG_COLOR = "#0F5C4D";
const BADGE_WARN_COLOR = "#B91C1C";

const canvasClient = createCanvasClient();
const storageManager = createStorageManager();
const syncService = createSyncService({ canvasClient, storageManager });

async function ensureSyncAlarm() {
  if (typeof chrome === "undefined" || !chrome?.alarms) return;
  try {
    const existing = await chrome.alarms.get(SYNC_ALARM_NAME);
    if (!existing) {
      await chrome.alarms.create(SYNC_ALARM_NAME, {
        delayInMinutes: SYNC_ALARM_PERIOD_MINUTES,
        periodInMinutes: SYNC_ALARM_PERIOD_MINUTES
      });
    }
  } catch {
    // Non-fatal in restricted/test environments
  }
}

/**
 * Pure badge summary computation (shared logic with UI `buildDueModel` + `due-rules.js`):
 * - Excludes disabled & accessRestricted courses
 * - Excludes effectively completed items (`manualOverrides` ?? `autoCompleted`)
 * - Excludes past non-submittable items (`isPastNonSubmittable`, e.g. past class events / on_paper)
 * - Counts overdue + due within 7 days in the active display timezone
 */
export function computeBadgeSummary(state, now = new Date()) {
  const badgeMode = state?.[STORAGE_KEYS.BADGE_MODE] || "soon";
  if (badgeMode === "off") {
    return {
      urgentCount: 0,
      hasOverdue: false,
      text: "",
      color: BADGE_BG_COLOR
    };
  }

  const dues = state?.[STORAGE_KEYS.TERM_DUES] || [];
  const courses = state?.[STORAGE_KEYS.CATALOG_COURSES] || [];
  const enabledPref = state?.[STORAGE_KEYS.ENABLED_COURSE_IDS];
  const overrides = state?.[STORAGE_KEYS.MANUAL_OVERRIDES] || {};
  const timeZone = state?.[STORAGE_KEYS.DISPLAY_TIME_ZONE] || DEFAULT_TIME_ZONE;

  const restrictedIds = new Set(
    (Array.isArray(courses) ? courses : [])
      .filter((c) => c?.accessRestricted)
      .map((c) => String(c.id))
  );

  let enabledSet = null;
  if (Array.isArray(enabledPref)) {
    enabledSet = new Set(enabledPref.map(String).filter((id) => !restrictedIds.has(id)));
  } else if (Array.isArray(courses) && courses.length > 0) {
    enabledSet = new Set(
      courses
        .filter((c) => c?.defaultEnabled && !c?.accessRestricted)
        .map((c) => String(c.id))
    );
  }

  let urgentCount = 0;
  let hasOverdue = false;

  for (const item of dues) {
    if (!item || !item.dueAt) continue;
    if (enabledSet && item.courseId && !enabledSet.has(String(item.courseId))) continue;
    if (computeEffectiveCompleted(item, overrides)) continue;
    if (isPastNonSubmittable(item, now)) continue;
    if (isRoutineScheduleItem(item)) continue;

    const cls = classifyDueBucket(item.dueAt, now, timeZone);
    if (cls.bucket === "overdue") {
      urgentCount += 1;
      hasOverdue = true;
    } else if (cls.bucket === "today" || cls.bucket === "tomorrow") {
      urgentCount += 1;
    } else if (badgeMode !== "urgent" && cls.bucket === "this_week") {
      urgentCount += 1;
    }
  }

  const text = urgentCount > 0 ? (urgentCount > 99 ? "99+" : String(urgentCount)) : "";
  return {
    urgentCount,
    hasOverdue,
    text,
    color: hasOverdue ? BADGE_WARN_COLOR : BADGE_BG_COLOR
  };
}

/**
 * Update toolbar badge with count of uncompleted submittable dated items that are overdue or due within 7 days.
 */
async function refreshBadge() {
  if (typeof chrome === "undefined" || !chrome?.action?.setBadgeText) return;
  try {
    const state = await storageManager.getFullState();
    const { urgentCount, text, color } = computeBadgeSummary(state, new Date());
    await chrome.action.setBadgeText({ text });
    if (urgentCount > 0) {
      await chrome.action.setBadgeBackgroundColor({ color });
    }
  } catch {
    // Non-fatal
  }
}

/**
 * Message router (exported for direct unit testing as well as Chrome SW binding).
 */
export async function handleRuntimeMessage(
  message,
  {
    service = syncService,
    storage = storageManager,
    onStateMutated = refreshBadge
  } = {}
) {
  switch (message?.type) {
    case "sync": {
      const result = await service.sync({
        force: Boolean(message.force),
        reason: message.reason || "ui"
      });
      await onStateMutated();
      return result;
    }

    case "getState": {
      const state = await storage.getFullState();
      return { ok: true, state };
    }

    case "toggleCompleted": {
      if (!message.id) return { ok: false, error: "Missing required field: id" };
      const explicit =
        typeof message.completed === "boolean" ? message.completed : undefined;
      const out = await storage.toggleCompleted(message.id, explicit);
      await onStateMutated();
      return { ok: true, ...out };
    }

    case "setManualOverride": {
      if (!message.id || typeof message.completed !== "boolean") {
        return { ok: false, error: "Missing required fields: id, completed (boolean)" };
      }
      const out = await storage.setManualOverride(message.id, message.completed);
      await onStateMutated();
      return { ok: true, ...out };
    }

    case "clearManualOverride": {
      if (!message.id) return { ok: false, error: "Missing required field: id" };
      const out = await storage.clearManualOverride(message.id);
      await onStateMutated();
      return { ok: true, ...out };
    }

    case "ackDdlChange": {
      if (!message.id) return { ok: false, error: "Missing required field: id" };
      const out = await storage.ackDdlChange(message.id, message.dueAt ?? null);
      return { ok: true, ...out };
    }

    case "markItemSeen": {
      if (!message.id) return { ok: false, error: "Missing required field: id" };
      const out = await storage.markItemSeen(message.id);
      return { ok: true, ...out };
    }

    case "markNotificationSeen": {
      if (!message.id) return { ok: false, error: "Missing required field: id" };
      const out = await storage.markNotificationSeen(message.id);
      return { ok: true, ...out };
    }

    case "markAllNotificationsSeen": {
      const out = await storage.markAllNotificationsSeen(Array.isArray(message.ids) ? message.ids : []);
      return { ok: true, ...out };
    }

    case "updatePrefs": {
      const prefs = message.prefs || {};
      let state = await storage.updatePrefs(prefs);
      let syncResult = null;
      if (prefs.enabledCourseIds !== undefined && message.resync !== false) {
        syncResult = await service.sync({ force: true, reason: "prefs_courses_changed" });
        state = await storage.getFullState();
      }
      await onStateMutated();
      return { ok: true, state, syncResult };
    }

    case "clearCache": {
      const state = await storage.clearCache({
        includeOverrides: Boolean(message.includeOverrides),
        includePrefs: Boolean(message.includePrefs)
      });
      await onStateMutated();
      return { ok: true, state };
    }

    default:
      return { ok: false, error: `Unknown message type: ${String(message?.type)}` };
  }
}

if (typeof chrome !== "undefined" && chrome?.runtime?.onMessage) {
  chrome.runtime.onInstalled.addListener(() => {
    ensureSyncAlarm();
    refreshBadge();
  });

  chrome.runtime.onStartup.addListener(() => {
    ensureSyncAlarm();
    refreshBadge();
  });

  if (chrome.alarms?.onAlarm) {
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (alarm?.name === SYNC_ALARM_NAME) {
        syncService.sync({ force: false, reason: "alarm" }).then(() => refreshBadge());
      }
    });
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    handleRuntimeMessage(message)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  });

  ensureSyncAlarm();
}
