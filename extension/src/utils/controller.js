/**
 * Shared page controller for popup.html and index.html.
 * - First paint straight from chrome.storage.local cache.
 * - Fires a TTL-respecting `sync` to the Service Worker on open.
 * - Optimistic check-off: pending overrides render instantly; the SW performs the single atomic
 *   write to term.manualOverrides and storage.onChanged confirms it.
 */

import { STORAGE_KEYS, onStateChange, readState, requestSync, send } from "./store.js";
import { applyTheme } from "./theme.js";
import { buildDueModel, getEnabledCourseIdSet, resolveDisplayTimeZone, timeZoneShortName } from "./format.js";
import { captureFocus, captureScroll, restoreFocus, restoreScroll } from "./dom.js";

const STALE_SYNCING_MS = 3 * 60 * 1000;

export function createController({ render }) {
  const ui = {
    state: null,
    pending: new Map(), // id -> boolean
    expandedIds: new Set(),
    expandedAnnIds: new Set(),
    expandedGradeCourseIds: new Set(),
    editingAllocCourseIds: new Set(),
    openFolds: new Set(),
    filter: "all", // "all" | "tasks" | "classes"
    notifFilter: "all", // "all" | "grade" | "ddl" | "announcement" | "inbox"
    popupTab: "dues", // "dues" | "updates"
    searchQuery: "",
    whatIfScores: {}, // itemId -> number
    localSyncing: false,
    bgUnavailable: false, // SW didn't answer the last sync request
    toast: null
  };
  const toggleSeq = new Map(); // id -> latest click sequence number (P2-4)
  let seqCounter = 0;

  let toastTimer = null;

  function overrides() {
    const stored = ui.state?.[STORAGE_KEYS.MANUAL_OVERRIDES] || {};
    if (!ui.pending.size) return stored;
    const merged = { ...stored };
    for (const [id, v] of ui.pending) merged[id] = v;
    return merged;
  }

  function isSyncing() {
    if (ui.localSyncing) return true;
    const st = ui.state?.[STORAGE_KEYS.SYNC_STATUS];
    if (st?.state !== "syncing") return false;
    const started = Date.parse(st.lastAttemptAt || "");
    return Number.isFinite(started) && Date.now() - started < STALE_SYNCING_MS;
  }

  function view(now = new Date()) {
    const state = ui.state;
    const timeZone = resolveDisplayTimeZone(state[STORAGE_KEYS.DISPLAY_TIME_ZONE]);
    const enabled = getEnabledCourseIdSet(state[STORAGE_KEYS.CATALOG_COURSES], state[STORAGE_KEYS.ENABLED_COURSE_IDS]);
    const model = buildDueModel({
      dues: state[STORAGE_KEYS.TERM_DUES],
      manualOverrides: overrides(),
      now,
      timeZone,
      enabledCourseIds: enabled
    });
    return {
      state,
      model,
      now,
      timeZone,
      timeZoneLabel: timeZoneShortName(timeZone, now),
      enabled,
      syncing: isSyncing(),
      bgUnavailable: ui.bgUnavailable,
      // P1-B: never claim "nothing due" before one successful sync has ever completed.
      neverSynced: !state[STORAGE_KEYS.TERM_LAST_SYNC]
    };
  }

  function rerender() {
    if (!ui.state) return;
    const focusKey = captureFocus();
    const scroll = captureScroll();
    applyTheme(ui.state[STORAGE_KEYS.THEME]);
    render(view(), api);
    restoreScroll(scroll);
    restoreFocus(focusKey);
  }

  /** Timer tick: skip while the user is selecting text (a rebuild would drop the selection). */
  function tick() {
    const sel = typeof window !== "undefined" && window.getSelection ? window.getSelection() : null;
    if (sel && !sel.isCollapsed && String(sel).trim()) return;
    rerender();
  }

  function noteSyncResult(res) {
    // ok:false WITHOUT a `status` means the message never reached a working SW.
    ui.bgUnavailable = Boolean(res && res.ok === false && res.status == null);
  }

  async function reload() {
    ui.state = await readState();
    const stored = ui.state[STORAGE_KEYS.MANUAL_OVERRIDES] || {};
    for (const [id, v] of ui.pending) if (stored[id] === v) ui.pending.delete(id);
    rerender();
  }

  function showToast(text, tone = "neutral") {
    ui.toast = { text, tone };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      ui.toast = null;
      rerender();
    }, 3500);
    rerender();
  }

  const api = {
    ui,
    rerender,
    showToast,

    async init() {
      await reload();
      onStateChange(reload);
      // Keep relative labels ("in 3h") fresh.
      setInterval(tick, 60_000);
      const res = await requestSync(false);
      noteSyncResult(res);
      if (ui.bgUnavailable) rerender();
    },

    async refresh() {
      if (ui.localSyncing) return;
      ui.localSyncing = true;
      rerender();
      const res = await requestSync(true);
      ui.localSyncing = false;
      noteSyncResult(res);
      await reload();
    },

    async toggle(id, next) {
      const seq = ++seqCounter;
      toggleSeq.set(id, seq);
      ui.pending.set(id, next);
      rerender();
      const res = await send({ type: "toggleCompleted", id, completed: next });
      // A newer click on the same item superseded this one: let that one own pending/toast.
      if (toggleSeq.get(id) !== seq) return;
      toggleSeq.delete(id);
      if (!res?.ok) {
        ui.pending.delete(id);
        showToast("Couldn’t save that check-off. Please try again.", "warn");
        return;
      }
      await reload();
      if (next) showToast("Checked off", "accent");
    },

    async resetOverride(id) {
      ui.pending.delete(id);
      const res = await send({ type: "clearManualOverride", id });
      if (!res?.ok) showToast("Couldn’t reset. Please try again.", "warn");
      await reload();
    },

    async expand(id) {
      if (ui.expandedIds.has(id)) {
        ui.expandedIds.delete(id);
        rerender();
        return;
      }
      ui.expandedIds.add(id);
      rerender();
      const item = (ui.state?.[STORAGE_KEYS.TERM_DUES] || []).find((d) => d.id === id);
      if (item?.isNew) send({ type: "markItemSeen", id });
    },

    async ackDdl(item) {
      const res = await send({ type: "ackDdlChange", id: item.id, dueAt: item.dueAt ?? null });
      if (!res?.ok) showToast("Couldn’t save. Please try again.", "warn");
      await reload();
    },

    toggleFold(key) {
      if (ui.openFolds.has(key)) ui.openFolds.delete(key);
      else ui.openFolds.add(key);
      rerender();
    },

    setFilter(next) {
      const normalized = next === "tasks" || next === "classes" ? next : "all";
      if (ui.filter === normalized) return;
      ui.filter = normalized;
      rerender();
    },

    toggleAnn(id) {
      const opening = !ui.expandedAnnIds.has(id);
      if (opening) ui.expandedAnnIds.add(id);
      else ui.expandedAnnIds.delete(id);
      rerender();
      if (opening) {
        send({ type: "markNotificationSeen", id }).then(() => reload());
      }
    },

    setNotifFilter(next) {
      const valid = ["all", "grade", "ddl", "announcement", "inbox"];
      const normalized = valid.includes(next) ? next : "all";
      if (ui.notifFilter === normalized) return;
      ui.notifFilter = normalized;
      rerender();
    },

    setPopupTab(next) {
      const normalized = next === "updates" ? "updates" : "dues";
      if (ui.popupTab === normalized) return;
      ui.popupTab = normalized;
      rerender();
    },

    async markAllNotificationsRead(ids = []) {
      if (!Array.isArray(ids) || !ids.length) return;
      await send({ type: "markAllNotificationsSeen", ids });
      await reload();
    },

    setSearch(query) {
      const next = String(query || "");
      if (ui.searchQuery === next) return;
      ui.searchQuery = next;
      rerender();
    },

    toggleGradeCourse(courseId) {
      const cid = String(courseId);
      if (ui.expandedGradeCourseIds.has(cid)) ui.expandedGradeCourseIds.delete(cid);
      else ui.expandedGradeCourseIds.add(cid);
      rerender();
    },

    toggleAllocEditor(courseId) {
      const cid = String(courseId);
      if (ui.editingAllocCourseIds.has(cid)) ui.editingAllocCourseIds.delete(cid);
      else ui.editingAllocCourseIds.add(cid);
      rerender();
    },

    setWhatIf(itemId, rawValue) {
      const key = String(itemId);
      const trimmed = String(rawValue ?? "").trim();
      if (trimmed === "") {
        if (!Object.prototype.hasOwnProperty.call(ui.whatIfScores, key)) return;
        const next = { ...ui.whatIfScores };
        delete next[key];
        ui.whatIfScores = next;
        rerender();
        return;
      }
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed) || parsed < 0) return;
      ui.whatIfScores = { ...ui.whatIfScores, [key]: parsed };
      rerender();
    },

    clearWhatIf() {
      if (!Object.keys(ui.whatIfScores).length) return;
      ui.whatIfScores = {};
      rerender();
    },

    cardCtx(v, { compact = false } = {}) {
      return {
        timeZone: v.timeZone,
        timeZoneLabel: v.timeZoneLabel,
        now: v.now,
        compact,
        expandedIds: ui.expandedIds,
        onToggle: api.toggle,
        onExpand: api.expand,
        onAckDdl: api.ackDdl,
        onResetOverride: api.resetOverride
      };
    }
  };

  return api;
}
