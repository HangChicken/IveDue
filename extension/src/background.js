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
import { isPastNonSubmittable, isRoutineScheduleItem, resolveEnabledCourseIdSet } from "./utils/due-rules.js";

export const SYNC_ALARM_NAME = "iveytodue-periodic-sync";
export const SYNC_ALARM_PERIOD_MINUTES = 20;
export const CANVAS_TAB_SYNC_COOLDOWN_MS = 10_000;
const BADGE_BG_COLOR = "#0F5C4D";
const BADGE_WARN_COLOR = "#B91C1C";

const canvasClient = createCanvasClient();
const storageManager = createStorageManager();
const syncService = createSyncService({ canvasClient, storageManager });
let lastCanvasTabSyncAt = 0;

// Breakout Rooms tool (Ivey-hosted LTI). Optional: requested only when the user clicks Connect.
export const ROOMS_ORIGINS = ["https://apps2.ivey.ca/*"];
const ROOMS_MATCHES = ["https://apps2.ivey.ca/lti/RoomBooking/*"];
const ROOMS_SCRIPTS = [
  // All Ivey tool pages: dark theme + Course Outline weights. Same optional host as Breakout Rooms.
  { id: "ivedue-ivey-tools", matches: ["https://apps2.ivey.ca/lti/*"], js: ["src/content/dark-pref.js", "src/content/ivey-tools.js"], css: ["src/content/ivey-tools.css"], allFrames: true, runAt: "document_idle" },
  { id: "ivedue-rooms", matches: ROOMS_MATCHES, js: ["src/content/dark-pref.js", "src/content/rooms-tool.js"], css: ["src/content/rooms-tool.css"], allFrames: true, runAt: "document_idle" },
  { id: "ivedue-rooms-main", matches: ROOMS_MATCHES, js: ["src/content/rooms-main.js"], allFrames: true, runAt: "document_idle", world: "MAIN" }
];

// Messages a learn.ivey.ca / Breakout tool content script may send; everything else is extension-page only.
export const CONTENT_SCRIPT_MESSAGES = new Set(["roomsAccess", "requestRoomsAccess", "syncRoomBookings", "updatePrefs", "saveOutlineWeights"]);

/** Catalog course for an outline code like "9084-2": exact section first, then the course number; newest wins. */
export function pickOutlineCourse(courses, code) {
  const [num] = String(code || "").split("-");
  if (!/^\d{4}$/.test(num)) return null;
  const list = (Array.isArray(courses) ? courses : []).filter((c) => c && c.id != null && !c.accessRestricted);
  const byId = (a, b) => Number(b.id) - Number(a.id);
  const exact = list.filter((c) => String(c.courseCode || "").startsWith(code)).sort(byId);
  if (exact.length) return exact[0];
  const loose = list.filter((c) => new RegExp("(^|\\D)" + num + "(\\D|$)").test(`${c.courseCode || ""} ${c.name || ""}`)).sort(byId);
  return loose[0] || null;
}

export function isAllowedSender(message, sender, extensionId) {
  if (!sender || sender.id !== extensionId) return false;
  if (String(sender.url || "").startsWith(`chrome-extension://${extensionId}/`)) return true;
  if (!CONTENT_SCRIPT_MESSAGES.has(message?.type)) return false;
  if (message.type === "updatePrefs") {
    const keys = Object.keys(message.prefs || {});
    return keys.length > 0 && keys.every((k) => k === "favoriteRooms");
  }
  return true;
}

export async function ensureRoomsScripts() {
  if (typeof chrome === "undefined" || !chrome?.scripting?.registerContentScripts || !chrome?.permissions) return false;
  try {
    const granted = await chrome.permissions.contains({ origins: ROOMS_ORIGINS });
    const ids = ROOMS_SCRIPTS.map((s) => s.id);
    const existing = (await chrome.scripting.getRegisteredContentScripts({ ids })).map((s) => s.id);
    if (!granted) {
      if (existing.length) await chrome.scripting.unregisterContentScripts({ ids: existing });
      return false;
    }
    const missing = ROOMS_SCRIPTS.filter((s) => !existing.includes(s.id));
    const present = ROOMS_SCRIPTS.filter((s) => existing.includes(s.id));
    if (missing.length) await chrome.scripting.registerContentScripts(missing);
    if (present.length) await chrome.scripting.updateContentScripts(present); // pick up file list changes after an update
    return true;
  } catch {
    return false;
  }
}

async function ensureSyncAlarm() {
  if (typeof chrome === "undefined" || !chrome?.alarms) return;
  try {
    const existing = await chrome.alarms.get(SYNC_ALARM_NAME);
    if (!existing || existing.periodInMinutes !== SYNC_ALARM_PERIOD_MINUTES) {
      await chrome.alarms.clear(SYNC_ALARM_NAME);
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
  const courseOverrides = state?.[STORAGE_KEYS.COURSE_OVERRIDES];
  const overrides = state?.[STORAGE_KEYS.MANUAL_OVERRIDES] || {};
  const timeZone = state?.[STORAGE_KEYS.DISPLAY_TIME_ZONE] || DEFAULT_TIME_ZONE;

  const enabledSet = resolveEnabledCourseIdSet(courses, enabledPref, courseOverrides);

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
      const coursesChanged =
        prefs.enabledCourseIds !== undefined ||
        prefs.courseOverrides !== undefined ||
        prefs.courseToggle !== undefined;
      if (coursesChanged && message.resync !== false) {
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

    case "signOut": {
      const state = await storage.signOut();
      await onStateMutated();
      return { ok: true, state };
    }

    case "roomsAccess": {
      const granted = Boolean(await chrome?.permissions?.contains?.({ origins: ROOMS_ORIGINS }));
      return { ok: true, granted };
    }

    case "requestRoomsAccess": {
      // Must be called before any await so Chrome still sees the click that sent this message.
      const pending = chrome.permissions.request({ origins: ROOMS_ORIGINS });
      const granted = Boolean(await pending);
      if (granted) await ensureRoomsScripts();
      return { ok: true, granted };
    }

    case "syncRoomBookings": {
      if (!Array.isArray(message.bookings)) return { ok: false, error: "Missing bookings" };
      const state = await storage.replaceRoomBookings(message.bookings);
      await onStateMutated();
      return { ok: true, count: state[STORAGE_KEYS.TERM_ROOM_BOOKINGS].length };
    }

    case "saveOutlineWeights": {
      const contribution = Number(message.contribution);
      if (!Number.isFinite(contribution) || contribution < 0 || contribution > 100) return { ok: false, error: "Bad weights" };
      const state = await storage.getFullState();
      const course = pickOutlineCourse(state[STORAGE_KEYS.CATALOG_COURSES], String(message.courseCode || ""));
      if (!course) return { ok: false, error: "No matching course" };
      const allocs = state[STORAGE_KEYS.GRADE_ALLOCATIONS] || {};
      const existing = allocs[String(course.id)];
      if (existing && existing.source !== "outline") return { ok: true, skipped: "manual" }; // never overwrite what the user typed
      if (!contribution) return { ok: true, skipped: "no contribution" };
      const outline = (Array.isArray(message.components) ? message.components : []).slice(0, 12).map((c) => ({
        name: String(c?.name || "").slice(0, 80),
        percent: Number(c?.percent) || 0
      }));
      await storage.updatePrefs({
        gradeAllocationPatch: {
          courseId: course.id,
          allocation: { ...(existing || {}), contributionWeight: contribution, source: "outline", outline }
        }
      });
      await onStateMutated();
      return { ok: true, courseId: String(course.id), contribution };
    }

    case "queueRoomCancel": {
      // Extension pages only (not in CONTENT_SCRIPT_MESSAGES). The Breakout tool script picks this up and
      // runs the tool's own Delete for exactly these booking ids, within 5 minutes.
      const ids = Array.isArray(message.ids) ? message.ids.map(String).filter((id) => /^[0-9a-f-]{8,40}$/i.test(id)).slice(0, 2) : [];
      if (!ids.length) return { ok: false, error: "No booking to cancel" };
      await chrome.storage.local.set({
        "rooms.pendingCancel": { ids, label: String(message.label || "").slice(0, 60), at: Date.now() }
      });
      return { ok: true };
    }

    case "saveRoomBooking": {
      if (!message.booking?.room || !message.booking?.startAt || !message.booking?.endAt) {
        return { ok: false, error: "Missing required booking fields: room, startAt, endAt" };
      }
      const state = await storage.saveRoomBooking(message.booking);
      await onStateMutated();
      return { ok: true, state };
    }

    case "deleteRoomBooking": {
      if (!message.id) return { ok: false, error: "Missing required field: id" };
      const state = await storage.deleteRoomBooking(message.id);
      await onStateMutated();
      return { ok: true, state };
    }

    default:
      return { ok: false, error: `Unknown message type: ${String(message?.type)}` };
  }
}

/**
 * Automatically recover / refresh whenever the user finishes loading an authenticated
 * learn.ivey.ca page in Chrome (zero extra permissions — covered by host_permissions).
 */
export async function handleCanvasTabUpdated(
  _tabId,
  changeInfo,
  tab,
  {
    service = syncService,
    storage = storageManager,
    onStateMutated = refreshBadge,
    nowMs = () => Date.now()
  } = {}
) {
  if (changeInfo?.status !== "complete") return { triggered: false };
  const rawUrl = typeof tab?.url === "string" ? tab.url : "";
  if (!rawUrl.startsWith("https://learn.ivey.ca/")) return { triggered: false };
  if (/^https:\/\/learn\.ivey\.ca\/(?:login|logout)(?:[/?#]|$)/i.test(rawUrl)) {
    return { triggered: false };
  }

  const now = nowMs();
  if (now - lastCanvasTabSyncAt < CANVAS_TAB_SYNC_COOLDOWN_MS) {
    return { triggered: false };
  }

  const state = await storage.getFullState();
  const syncState = state?.[STORAGE_KEYS.SYNC_STATUS]?.state;
  const needsRecovery =
    syncState === "session_expired" || syncState === "error" || syncState === "offline";
  const lastSyncMs = state?.[STORAGE_KEYS.TERM_LAST_SYNC]
    ? Date.parse(state[STORAGE_KEYS.TERM_LAST_SYNC])
    : NaN;
  const isStale = !Number.isFinite(lastSyncMs) || now - lastSyncMs >= 5 * 60_000;

  if (!needsRecovery && !isStale) {
    return { triggered: false };
  }

  lastCanvasTabSyncAt = now;
  const result = await service.sync({ force: needsRecovery, reason: "canvas_tab_loaded" });
  await onStateMutated();
  return { triggered: true, result };
}

if (typeof chrome !== "undefined" && chrome?.runtime?.onMessage) {
  chrome.runtime.onInstalled.addListener(() => {
    ensureSyncAlarm();
    refreshBadge();
    ensureRoomsScripts();
  });

  chrome.runtime.onStartup.addListener(() => {
    ensureSyncAlarm();
    refreshBadge();
    ensureRoomsScripts();
  });

  chrome.permissions?.onAdded?.addListener(() => ensureRoomsScripts());
  chrome.permissions?.onRemoved?.addListener(() => ensureRoomsScripts());

  if (chrome.alarms?.onAlarm) {
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (alarm?.name === SYNC_ALARM_NAME) {
        syncService.sync({ force: false, reason: "alarm" }).then(() => refreshBadge());
      }
    });
  }

  if (chrome.tabs?.onUpdated) {
    chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
      handleCanvasTabUpdated(tabId, changeInfo, tab).catch(() => {});
    });
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!isAllowedSender(message, sender, chrome.runtime.id)) {
      sendResponse({ ok: false, error: "Not allowed" });
      return false;
    }
    handleRuntimeMessage(message)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  });

  ensureSyncAlarm();
}
