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
import { BREAKOUT_ROOMS_URL } from "./breakout-utils.js";

const STALE_SYNCING_MS = 3 * 60 * 1000;

export function createController({ render }) {
  const ui = {
    state: null,
    pending: new Map(), // id -> boolean
    expandedIds: new Set(),
    expandedAnnIds: new Set(),
    expandedGradeCourseIds: new Set(),
    editingAllocCourseIds: new Set(),
    allocDrafts: {}, // courseId -> { contributionWeight, contributionScore, groupWeights }
    targetDrafts: {}, // courseId -> raw target % string
    selectedFileIds: new Set(),
    fileCourseFilter: "all",
    fileExtFilter: "all",
    omniOpen: false,
    omniIdx: 0,
    openFolds: new Set(),
    filter: "all", // "all" | "tasks" | "classes"
    notifFilter: "all", // "all" | "grade" | "feedback" | "ddl" | "announcement" | "inbox"
    popupTab: "dues", // "dues" | "updates"
    searchQueries: { dues: "", files: "", teams: "", grades: "", updates: "" },
    searchQuery: "",
    whatIfScores: {}, // itemId -> number
    whatIfDrafts: {}, // itemId -> raw string
    localSyncing: false,
    bgUnavailable: false, // SW didn't answer the last sync request
    toast: null,
    confirmCancelId: null // room booking awaiting "Yes, cancel"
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
    const enabled = getEnabledCourseIdSet(
      state[STORAGE_KEYS.CATALOG_COURSES],
      state[STORAGE_KEYS.ENABLED_COURSE_IDS],
      state[STORAGE_KEYS.COURSE_OVERRIDES]
    );
    const model = buildDueModel({
      dues: state[STORAGE_KEYS.TERM_DUES],
      roomBookings: state[STORAGE_KEYS.TERM_ROOM_BOOKINGS],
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

  /** Timer tick: skip while user is selecting text or actively typing in a form field. */
  function tick() {
    const sel = typeof window !== "undefined" && window.getSelection ? window.getSelection() : null;
    if (sel && !sel.isCollapsed && String(sel).trim()) return;
    const activeTag = typeof document !== "undefined" ? document.activeElement?.tagName : null;
    if (activeTag === "INPUT" || activeTag === "TEXTAREA") return;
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

  /** action: optional { label, run } shown as a button in the toast (e.g. Undo); such toasts stay 6 s. */
  function showToast(text, tone = "neutral", action = null) {
    ui.toast = { text, tone, action };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      ui.toast = null;
      rerender();
    }, action ? 6000 : 3500);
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
      if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
        document.addEventListener("visibilitychange", () => {
          if (document.hidden || !ui.state) return;
          const st = ui.state[STORAGE_KEYS.SYNC_STATUS]?.state;
          const needsRecovery = st === "session_expired" || st === "error" || st === "offline";
          const lastSyncMs = ui.state[STORAGE_KEYS.TERM_LAST_SYNC]
            ? Date.parse(ui.state[STORAGE_KEYS.TERM_LAST_SYNC])
            : NaN;
          const stale = !Number.isFinite(lastSyncMs) || Date.now() - lastSyncMs >= 5 * 60_000;
          if (needsRecovery || stale) {
            requestSync(needsRecovery).then((r) => {
              noteSyncResult(r);
              if (ui.bgUnavailable) rerender();
            });
          }
        });
      }
      if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
        window.addEventListener("online", () => {
          requestSync(true).then((r) => {
            noteSyncResult(r);
            reload();
          });
        });
      }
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

    async toggle(id, next, undo = false) {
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
      if (next) showToast("Done", "accent", { label: "Undo", run: () => api.toggle(id, false, true) });
      else if (undo) showToast("Back on your list", "neutral");
    },

    askCancelRoom(id) {
      ui.confirmCancelId = id;
      rerender();
    },

    /** Hand a confirmed cancellation to the Breakout tool script, then open Breakout Rooms. */
    async cancelRoom(booking) {
      ui.confirmCancelId = null;
      const ids = String(booking?.id || "").replace(/^rb-/, "").split("+").filter(Boolean);
      const res = await send({ type: "queueRoomCancel", ids, label: `room ${booking?.room || ""}`.trim() });
      if (!res?.ok) return showToast("Couldn’t start the cancellation.", "warn");
      if (typeof chrome !== "undefined" && chrome.tabs?.create) chrome.tabs.create({ url: BREAKOUT_ROOMS_URL });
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
        const seen = ui.state?.[STORAGE_KEYS.SEEN_NOTIFICATION_IDS] || {};
        if (!seen[id]) {
          send({ type: "markNotificationSeen", id }).then(() => reload());
        }
      }
    },

    setNotifFilter(next) {
      const valid = ["all", "grade", "feedback", "ddl", "announcement", "inbox"];
      const normalized = valid.includes(next) ? next : "all";
      if (ui.notifFilter === normalized) return;
      ui.notifFilter = normalized;
      rerender();
    },

    setFileCourseFilter(next) {
      const val = String(next || "all");
      if (ui.fileCourseFilter === val) return;
      ui.fileCourseFilter = val;
      rerender();
    },

    setFileExtFilter(next) {
      const valid = ["all", "pdf", "slides", "sheet", "doc"];
      const val = valid.includes(next) ? next : "all";
      if (ui.fileExtFilter === val) return;
      ui.fileExtFilter = val;
      rerender();
    },

    toggleFileSelection(id, checked) {
      const fid = String(id);
      if (checked) ui.selectedFileIds.add(fid);
      else ui.selectedFileIds.delete(fid);
      rerender();
    },

    selectManyFiles(ids = [], checked = true) {
      for (const id of ids) {
        if (checked) ui.selectedFileIds.add(String(id));
        else ui.selectedFileIds.delete(String(id));
      }
      rerender();
    },

    clearSelectedFiles() {
      if (!ui.selectedFileIds.size) return;
      ui.selectedFileIds.clear();
      rerender();
    },

    setTargetGrade(courseId, rawValue) {
      const cid = String(courseId);
      const val = String(rawValue ?? "");
      if (val !== "" && !/^\d*\.?\d*$/.test(val.trim())) return;
      ui.targetDrafts = { ...ui.targetDrafts, [cid]: val };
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

    getSearch(viewKey = "dues") {
      if (viewKey && Object.prototype.hasOwnProperty.call(ui.searchQueries, viewKey)) {
        return ui.searchQueries[viewKey];
      }
      return ui.searchQuery || "";
    },

    setSearch(query, viewKey = "dues") {
      const next = String(query || "");
      const key = viewKey && Object.prototype.hasOwnProperty.call(ui.searchQueries, viewKey) ? viewKey : "dues";
      if (ui.searchQueries[key] === next && ui.searchQuery === next) return;
      ui.searchQueries[key] = next;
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
      if (ui.editingAllocCourseIds.has(cid)) {
        ui.editingAllocCourseIds.delete(cid);
        delete ui.allocDrafts[cid];
      } else {
        ui.editingAllocCourseIds.add(cid);
      }
      rerender();
    },

    setAllocDraft(courseId, draft) {
      const cid = String(courseId);
      ui.allocDrafts[cid] = draft;
    },

    clearAllocDraft(courseId) {
      delete ui.allocDrafts[String(courseId)];
    },

    setWhatIf(itemId, rawValue) {
      const key = String(itemId);
      const raw = String(rawValue ?? "");
      const trimmed = raw.trim();
      if (trimmed === "") {
        const hadScore = Object.prototype.hasOwnProperty.call(ui.whatIfScores, key);
        const hadDraft = Object.prototype.hasOwnProperty.call(ui.whatIfDrafts, key);
        if (!hadScore && !hadDraft) return;
        const nextScores = { ...ui.whatIfScores };
        const nextDrafts = { ...ui.whatIfDrafts };
        delete nextScores[key];
        delete nextDrafts[key];
        ui.whatIfScores = nextScores;
        ui.whatIfDrafts = nextDrafts;
        rerender();
        return;
      }
      if (!/^\d*\.?\d*$/.test(trimmed)) return;
      ui.whatIfDrafts = { ...ui.whatIfDrafts, [key]: raw };
      if (trimmed.endsWith(".")) {
        // Keep trailing dot in draft without triggering premature NaN/rerender disruption
        return;
      }
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed) || parsed < 0) return;
      ui.whatIfScores = { ...ui.whatIfScores, [key]: parsed };
      rerender();
    },

    clearWhatIf() {
      if (!Object.keys(ui.whatIfScores).length && !Object.keys(ui.whatIfDrafts).length) return;
      ui.whatIfScores = {};
      ui.whatIfDrafts = {};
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
