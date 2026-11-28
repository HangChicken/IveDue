/**
 * Storage Manager for chrome.storage.local (Schema v1 — AGENTS.md Section 3)
 *
 * Guarantees:
 * - Strictly enforces locked key names and Schema v1 contract
 * - Serializes read-modify-write operations via an internal write queue to prevent lost updates
 * - NEVER stores a `completed` property inside `term.dues` (effectiveCompleted is computed at read time)
 * - Sync writes NEVER overwrite `term.manualOverrides` or `term.ddlChangeAcks`
 * - Cross-account switch (`user.id` change) atomically wipes `term.*`, `catalog.*`, and `prefs.enabledCourseIds`
 */

import { DEFAULT_TIME_ZONE } from "./date-utils.js";

export const SCHEMA_VERSION = 1;

export const STORAGE_KEYS = Object.freeze({
  SCHEMA_VERSION: "schemaVersion",
  USER: "user",
  OWNER_USER_ID: "term.ownerUserId",
  CATALOG_COURSES: "catalog.courses",
  CATALOG_LAST_SYNC: "catalog.lastSync",
  CATALOG_TABS_CACHE: "catalog.tabsCacheByCourseId",
  CATALOG_MODULES_CACHE: "catalog.modulesCacheByCourseId",
  ENABLED_COURSE_IDS: "prefs.enabledCourseIds",
  DISPLAY_TIME_ZONE: "prefs.displayTimeZone",
  THEME: "prefs.theme",
  BADGE_MODE: "prefs.badgeMode",
  HIDE_GRADES: "prefs.hideGrades",
  GRADE_ALLOCATIONS: "prefs.gradeAllocations",
  TERM_DUES: "term.dues",
  TERM_GRADES: "term.grades",
  TERM_ANNOUNCEMENTS: "term.announcements",
  TERM_NOTIFICATIONS: "term.notifications",
  SEEN_NOTIFICATION_IDS: "term.seenNotificationIds",
  MANUAL_OVERRIDES: "term.manualOverrides",
  KNOWN_IDS: "term.knownIds",
  DUE_SNAPSHOT_BY_ID: "term.dueSnapshotById",
  DDL_CHANGE_ACKS: "term.ddlChangeAcks",
  TERM_LAST_SYNC: "term.lastSync",
  SYNC_STATUS: "sync.status"
});

export const ALL_STORAGE_KEYS = Object.freeze(Object.values(STORAGE_KEYS));

export function createDefaultSyncStatus() {
  return {
    state: "idle",
    lastAttemptAt: null,
    lastSuccessAt: null,
    errorMessage: null,
    failedCourseIds: []
  };
}

export function createDefaultState() {
  return {
    [STORAGE_KEYS.SCHEMA_VERSION]: SCHEMA_VERSION,
    [STORAGE_KEYS.USER]: null,
    [STORAGE_KEYS.OWNER_USER_ID]: null,
    [STORAGE_KEYS.CATALOG_COURSES]: [],
    [STORAGE_KEYS.CATALOG_LAST_SYNC]: null,
    [STORAGE_KEYS.CATALOG_TABS_CACHE]: {},
    [STORAGE_KEYS.CATALOG_MODULES_CACHE]: {},
    [STORAGE_KEYS.ENABLED_COURSE_IDS]: null,
    [STORAGE_KEYS.DISPLAY_TIME_ZONE]: DEFAULT_TIME_ZONE,
    [STORAGE_KEYS.THEME]: "auto",
    [STORAGE_KEYS.BADGE_MODE]: "soon",
    [STORAGE_KEYS.HIDE_GRADES]: false,
    [STORAGE_KEYS.GRADE_ALLOCATIONS]: {},
    [STORAGE_KEYS.TERM_DUES]: [],
    [STORAGE_KEYS.TERM_GRADES]: [],
    [STORAGE_KEYS.TERM_ANNOUNCEMENTS]: [],
    [STORAGE_KEYS.TERM_NOTIFICATIONS]: [],
    [STORAGE_KEYS.SEEN_NOTIFICATION_IDS]: {},
    [STORAGE_KEYS.MANUAL_OVERRIDES]: {},
    [STORAGE_KEYS.KNOWN_IDS]: {},
    [STORAGE_KEYS.DUE_SNAPSHOT_BY_ID]: {},
    [STORAGE_KEYS.DDL_CHANGE_ACKS]: {},
    [STORAGE_KEYS.TERM_LAST_SYNC]: null,
    [STORAGE_KEYS.SYNC_STATUS]: createDefaultSyncStatus()
  };
}

/**
 * Locked effective completion formula (AGENTS.md Section 3):
 *   effectiveCompleted = (id in manualOverrides) ? manualOverrides[id] : autoCompleted
 */
export function computeEffectiveCompleted(dueItem, manualOverrides = {}) {
  if (!dueItem || typeof dueItem !== "object") return false;
  if (manualOverrides && Object.prototype.hasOwnProperty.call(manualOverrides, dueItem.id)) {
    return Boolean(manualOverrides[dueItem.id]);
  }
  return Boolean(dueItem.autoCompleted);
}

/**
 * Defensively strip any forbidden `completed` field from DueItem objects before persisting.
 */
function stripCompletedFromDues(dues) {
  if (!Array.isArray(dues)) return [];
  return dues.map((item) => {
    if (!item || typeof item !== "object") return item;
    if (!Object.prototype.hasOwnProperty.call(item, "completed")) return item;
    const { completed: _forbidden, ...clean } = item;
    return clean;
  });
}

/**
 * In-memory chrome.storage.local-compatible adapter for Node unit tests.
 */
export function createMemoryStorage(initial = {}) {
  const store = new Map();
  for (const [k, v] of Object.entries(initial)) {
    store.set(k, structuredClone(v));
  }

  return {
    async get(keys) {
      if (keys == null) {
        const out = {};
        for (const [k, v] of store.entries()) out[k] = structuredClone(v);
        return out;
      }
      if (typeof keys === "string") {
        return store.has(keys) ? { [keys]: structuredClone(store.get(keys)) } : {};
      }
      if (Array.isArray(keys)) {
        const out = {};
        for (const k of keys) {
          if (store.has(k)) out[k] = structuredClone(store.get(k));
        }
        return out;
      }
      if (typeof keys === "object") {
        const out = {};
        for (const [k, defVal] of Object.entries(keys)) {
          out[k] = store.has(k) ? structuredClone(store.get(k)) : structuredClone(defVal);
        }
        return out;
      }
      return {};
    },

    async set(items) {
      for (const [k, v] of Object.entries(items || {})) {
        store.set(k, structuredClone(v));
      }
    },

    async remove(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) store.delete(k);
    },

    async clear() {
      store.clear();
    }
  };
}

function getDefaultStorageArea() {
  if (typeof chrome !== "undefined" && chrome?.storage?.local) {
    return chrome.storage.local;
  }
  return createMemoryStorage();
}

export function createStorageManager(storageArea = getDefaultStorageArea()) {
  let writeQueue = Promise.resolve();

  function enqueueWrite(task) {
    const run = writeQueue.then(task, task);
    // Keep the queue alive even if one task rejects
    writeQueue = run.catch(() => {});
    return run;
  }

  async function readRaw(keys) {
    return storageArea.get(keys);
  }

  async function getFullState() {
    const defaults = createDefaultState();
    const raw = await readRaw(ALL_STORAGE_KEYS);
    return {
      ...defaults,
      ...raw,
      [STORAGE_KEYS.SCHEMA_VERSION]: raw[STORAGE_KEYS.SCHEMA_VERSION] ?? SCHEMA_VERSION,
      [STORAGE_KEYS.CATALOG_COURSES]: Array.isArray(raw[STORAGE_KEYS.CATALOG_COURSES])
        ? raw[STORAGE_KEYS.CATALOG_COURSES]
        : [],
      [STORAGE_KEYS.CATALOG_TABS_CACHE]:
        raw[STORAGE_KEYS.CATALOG_TABS_CACHE] && typeof raw[STORAGE_KEYS.CATALOG_TABS_CACHE] === "object"
          ? raw[STORAGE_KEYS.CATALOG_TABS_CACHE]
          : {},
      [STORAGE_KEYS.CATALOG_MODULES_CACHE]:
        raw[STORAGE_KEYS.CATALOG_MODULES_CACHE] && typeof raw[STORAGE_KEYS.CATALOG_MODULES_CACHE] === "object"
          ? raw[STORAGE_KEYS.CATALOG_MODULES_CACHE]
          : {},
      [STORAGE_KEYS.TERM_DUES]: Array.isArray(raw[STORAGE_KEYS.TERM_DUES])
        ? raw[STORAGE_KEYS.TERM_DUES]
        : [],
      [STORAGE_KEYS.TERM_GRADES]: Array.isArray(raw[STORAGE_KEYS.TERM_GRADES])
        ? raw[STORAGE_KEYS.TERM_GRADES]
        : [],
      [STORAGE_KEYS.HIDE_GRADES]: Boolean(raw[STORAGE_KEYS.HIDE_GRADES]),
      [STORAGE_KEYS.TERM_ANNOUNCEMENTS]: Array.isArray(raw[STORAGE_KEYS.TERM_ANNOUNCEMENTS])
        ? raw[STORAGE_KEYS.TERM_ANNOUNCEMENTS]
        : [],
      [STORAGE_KEYS.TERM_NOTIFICATIONS]: Array.isArray(raw[STORAGE_KEYS.TERM_NOTIFICATIONS])
        ? raw[STORAGE_KEYS.TERM_NOTIFICATIONS]
        : [],
      [STORAGE_KEYS.SEEN_NOTIFICATION_IDS]:
        raw[STORAGE_KEYS.SEEN_NOTIFICATION_IDS] && typeof raw[STORAGE_KEYS.SEEN_NOTIFICATION_IDS] === "object"
          ? raw[STORAGE_KEYS.SEEN_NOTIFICATION_IDS]
          : {},
      [STORAGE_KEYS.MANUAL_OVERRIDES]:
        raw[STORAGE_KEYS.MANUAL_OVERRIDES] && typeof raw[STORAGE_KEYS.MANUAL_OVERRIDES] === "object"
          ? raw[STORAGE_KEYS.MANUAL_OVERRIDES]
          : {},
      [STORAGE_KEYS.KNOWN_IDS]:
        raw[STORAGE_KEYS.KNOWN_IDS] && typeof raw[STORAGE_KEYS.KNOWN_IDS] === "object"
          ? raw[STORAGE_KEYS.KNOWN_IDS]
          : {},
      [STORAGE_KEYS.DUE_SNAPSHOT_BY_ID]:
        raw[STORAGE_KEYS.DUE_SNAPSHOT_BY_ID] && typeof raw[STORAGE_KEYS.DUE_SNAPSHOT_BY_ID] === "object"
          ? raw[STORAGE_KEYS.DUE_SNAPSHOT_BY_ID]
          : {},
      [STORAGE_KEYS.DDL_CHANGE_ACKS]:
        raw[STORAGE_KEYS.DDL_CHANGE_ACKS] && typeof raw[STORAGE_KEYS.DDL_CHANGE_ACKS] === "object"
          ? raw[STORAGE_KEYS.DDL_CHANGE_ACKS]
          : {},
      [STORAGE_KEYS.SYNC_STATUS]: {
        ...createDefaultSyncStatus(),
        ...(raw[STORAGE_KEYS.SYNC_STATUS] || {})
      }
    };
  }

  /**
   * Ensure the storage belongs to `nextUser.id`.
   * If a DIFFERENT user signs in on the same Chrome profile, atomically wipe
   * `term.*`, `catalog.*`, and `prefs.enabledCourseIds` to prevent cross-account leakage!
   */
  function ensureOwnerUser(nextUser) {
    return enqueueWrite(async () => {
      const nextId = String(nextUser.id);
      const normalizedUser = {
        id: nextId,
        name: String(nextUser.name || "")
      };

      const stored = await readRaw([STORAGE_KEYS.OWNER_USER_ID, STORAGE_KEYS.SCHEMA_VERSION]);
      const prevOwnerId =
        stored[STORAGE_KEYS.OWNER_USER_ID] != null
          ? String(stored[STORAGE_KEYS.OWNER_USER_ID])
          : null;

      if (prevOwnerId !== null && prevOwnerId !== nextId) {
        await storageArea.set({
          [STORAGE_KEYS.SCHEMA_VERSION]: SCHEMA_VERSION,
          [STORAGE_KEYS.USER]: normalizedUser,
          [STORAGE_KEYS.OWNER_USER_ID]: nextId,
          [STORAGE_KEYS.CATALOG_COURSES]: [],
          [STORAGE_KEYS.CATALOG_LAST_SYNC]: null,
          [STORAGE_KEYS.CATALOG_TABS_CACHE]: {},
          [STORAGE_KEYS.CATALOG_MODULES_CACHE]: {},
          [STORAGE_KEYS.ENABLED_COURSE_IDS]: null,
          [STORAGE_KEYS.GRADE_ALLOCATIONS]: {},
          [STORAGE_KEYS.TERM_DUES]: [],
          [STORAGE_KEYS.TERM_GRADES]: [],
          [STORAGE_KEYS.TERM_ANNOUNCEMENTS]: [],
          [STORAGE_KEYS.TERM_NOTIFICATIONS]: [],
          [STORAGE_KEYS.SEEN_NOTIFICATION_IDS]: {},
          [STORAGE_KEYS.MANUAL_OVERRIDES]: {},
          [STORAGE_KEYS.KNOWN_IDS]: {},
          [STORAGE_KEYS.DUE_SNAPSHOT_BY_ID]: {},
          [STORAGE_KEYS.DDL_CHANGE_ACKS]: {},
          [STORAGE_KEYS.TERM_LAST_SYNC]: null
        });
        return { switched: true, previousUserId: prevOwnerId, user: normalizedUser };
      }

      await storageArea.set({
        [STORAGE_KEYS.SCHEMA_VERSION]: SCHEMA_VERSION,
        [STORAGE_KEYS.USER]: normalizedUser,
        [STORAGE_KEYS.OWNER_USER_ID]: nextId
      });
      return { switched: false, previousUserId: prevOwnerId, user: normalizedUser };
    });
  }

  /**
   * Atomically set `term.manualOverrides[id] = Boolean(completed)`.
   */
  function setManualOverride(id, completed) {
    return enqueueWrite(async () => {
      const itemId = String(id);
      const stored = await readRaw([STORAGE_KEYS.MANUAL_OVERRIDES]);
      const overrides = { ...(stored[STORAGE_KEYS.MANUAL_OVERRIDES] || {}) };
      overrides[itemId] = Boolean(completed);
      await storageArea.set({
        [STORAGE_KEYS.SCHEMA_VERSION]: SCHEMA_VERSION,
        [STORAGE_KEYS.MANUAL_OVERRIDES]: overrides
      });
      return { id: itemId, completed: overrides[itemId], manualOverrides: overrides };
    });
  }

  /**
   * Atomically toggle (or explicitly set) manual completion override for `id`.
   */
  function toggleCompleted(id, explicitCompleted) {
    return enqueueWrite(async () => {
      const itemId = String(id);
      const stored = await readRaw([STORAGE_KEYS.MANUAL_OVERRIDES, STORAGE_KEYS.TERM_DUES]);
      const overrides = { ...(stored[STORAGE_KEYS.MANUAL_OVERRIDES] || {}) };
      const dues = Array.isArray(stored[STORAGE_KEYS.TERM_DUES]) ? stored[STORAGE_KEYS.TERM_DUES] : [];
      const item = dues.find((d) => d.id === itemId);

      let nextVal;
      if (typeof explicitCompleted === "boolean") {
        nextVal = explicitCompleted;
      } else {
        const currentEffective = item
          ? computeEffectiveCompleted(item, overrides)
          : Boolean(overrides[itemId]);
        nextVal = !currentEffective;
      }

      overrides[itemId] = nextVal;
      await storageArea.set({
        [STORAGE_KEYS.SCHEMA_VERSION]: SCHEMA_VERSION,
        [STORAGE_KEYS.MANUAL_OVERRIDES]: overrides
      });
      return { id: itemId, completed: nextVal, manualOverrides: overrides };
    });
  }

  /**
   * Atomically clear a single manual override so item falls back to `autoCompleted`.
   */
  function clearManualOverride(id) {
    return enqueueWrite(async () => {
      const itemId = String(id);
      const stored = await readRaw([STORAGE_KEYS.MANUAL_OVERRIDES]);
      const overrides = { ...(stored[STORAGE_KEYS.MANUAL_OVERRIDES] || {}) };
      delete overrides[itemId];
      await storageArea.set({
        [STORAGE_KEYS.SCHEMA_VERSION]: SCHEMA_VERSION,
        [STORAGE_KEYS.MANUAL_OVERRIDES]: overrides
      });
      return { id: itemId, manualOverrides: overrides };
    });
  }

  /**
   * Atomically acknowledge a deadline change for `id` at `acknowledgedDueAt` (ISO string | null),
   * and immediately clear `previousDueAt`/`dueChangedAt` on the cached DueItem.
   */
  function ackDdlChange(id, acknowledgedDueAt) {
    return enqueueWrite(async () => {
      const itemId = String(id);
      const stored = await readRaw([STORAGE_KEYS.DDL_CHANGE_ACKS, STORAGE_KEYS.TERM_DUES]);
      const acks = { ...(stored[STORAGE_KEYS.DDL_CHANGE_ACKS] || {}) };
      acks[itemId] = acknowledgedDueAt ?? null;

      const dues = Array.isArray(stored[STORAGE_KEYS.TERM_DUES]) ? stored[STORAGE_KEYS.TERM_DUES] : [];
      let duesChanged = false;
      const updatedDues = dues.map((d) => {
        if (d.id === itemId && (d.dueAt ?? null) === (acknowledgedDueAt ?? null)) {
          if (d.previousDueAt !== null || d.dueChangedAt !== null) {
            duesChanged = true;
            return { ...d, previousDueAt: null, dueChangedAt: null };
          }
        }
        return d;
      });

      const patch = {
        [STORAGE_KEYS.SCHEMA_VERSION]: SCHEMA_VERSION,
        [STORAGE_KEYS.DDL_CHANGE_ACKS]: acks
      };
      if (duesChanged) {
        patch[STORAGE_KEYS.TERM_DUES] = stripCompletedFromDues(updatedDues);
      }

      await storageArea.set(patch);
      return { id: itemId, acknowledgedDueAt: acks[itemId], ddlChangeAcks: acks };
    });
  }

  /**
   * Mark an item as seen/expanded so its `isNew` badge clears immediately.
   */
  function markItemSeen(id, now = new Date()) {
    return enqueueWrite(async () => {
      const itemId = String(id);
      const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
      const seenBeforeWindowIso = new Date(nowMs - 25 * 3_600_000).toISOString();

      const stored = await readRaw([STORAGE_KEYS.KNOWN_IDS, STORAGE_KEYS.TERM_DUES]);
      const knownIds = { ...(stored[STORAGE_KEYS.KNOWN_IDS] || {}) };
      knownIds[itemId] = seenBeforeWindowIso;

      const dues = Array.isArray(stored[STORAGE_KEYS.TERM_DUES]) ? stored[STORAGE_KEYS.TERM_DUES] : [];
      let duesChanged = false;
      const updatedDues = dues.map((d) => {
        if (d.id === itemId && d.isNew) {
          duesChanged = true;
          return { ...d, isNew: false };
        }
        return d;
      });

      const patch = {
        [STORAGE_KEYS.SCHEMA_VERSION]: SCHEMA_VERSION,
        [STORAGE_KEYS.KNOWN_IDS]: knownIds
      };
      if (duesChanged) {
        patch[STORAGE_KEYS.TERM_DUES] = stripCompletedFromDues(updatedDues);
      }

      await storageArea.set(patch);
      return { id: itemId, knownIds };
    });
  }

  /**
   * Mark one notification item as locally read in IveDue (does not mutate Canvas).
   */
  function markNotificationSeen(id) {
    return enqueueWrite(async () => {
      const itemId = String(id);
      const stored = await readRaw([STORAGE_KEYS.SEEN_NOTIFICATION_IDS]);
      const seen = { ...(stored[STORAGE_KEYS.SEEN_NOTIFICATION_IDS] || {}) };
      seen[itemId] = true;
      await storageArea.set({
        [STORAGE_KEYS.SCHEMA_VERSION]: SCHEMA_VERSION,
        [STORAGE_KEYS.SEEN_NOTIFICATION_IDS]: seen
      });
      return { id: itemId, seenNotificationIds: seen };
    });
  }

  /**
   * Mark multiple notification IDs as locally read at once.
   */
  function markAllNotificationsSeen(ids = []) {
    return enqueueWrite(async () => {
      const stored = await readRaw([STORAGE_KEYS.SEEN_NOTIFICATION_IDS]);
      const seen = { ...(stored[STORAGE_KEYS.SEEN_NOTIFICATION_IDS] || {}) };
      for (const rawId of Array.isArray(ids) ? ids : []) {
        if (rawId != null && rawId !== "") seen[String(rawId)] = true;
      }
      await storageArea.set({
        [STORAGE_KEYS.SCHEMA_VERSION]: SCHEMA_VERSION,
        [STORAGE_KEYS.SEEN_NOTIFICATION_IDS]: seen
      });
      return { seenNotificationIds: seen };
    });
  }

  /**
   * Atomically update user preferences (`enabledCourseIds`, `displayTimeZone`, `theme`, `badgeMode`).
   */
  function updatePrefs({ enabledCourseIds, displayTimeZone, theme, badgeMode, hideGrades, gradeAllocations } = {}) {
    return enqueueWrite(async () => {
      const patch = { [STORAGE_KEYS.SCHEMA_VERSION]: SCHEMA_VERSION };
      if (enabledCourseIds !== undefined) {
        patch[STORAGE_KEYS.ENABLED_COURSE_IDS] =
          enabledCourseIds === null
            ? null
            : Array.from(new Set(enabledCourseIds.map((id) => String(id))));
      }
      if (displayTimeZone !== undefined) {
        patch[STORAGE_KEYS.DISPLAY_TIME_ZONE] =
          displayTimeZone === "system" ? "system" : String(displayTimeZone || DEFAULT_TIME_ZONE);
      }
      if (theme !== undefined && ["light", "dark", "auto"].includes(theme)) {
        patch[STORAGE_KEYS.THEME] = theme;
      }
      if (badgeMode !== undefined && ["soon", "urgent", "off"].includes(badgeMode)) {
        patch[STORAGE_KEYS.BADGE_MODE] = badgeMode;
      }
      if (typeof hideGrades === "boolean") {
        patch[STORAGE_KEYS.HIDE_GRADES] = hideGrades;
      }
      if (gradeAllocations !== undefined && gradeAllocations && typeof gradeAllocations === "object") {
        patch[STORAGE_KEYS.GRADE_ALLOCATIONS] = gradeAllocations;
      }
      await storageArea.set(patch);
      return getFullState();
    });
  }

  /**
   * Update `sync.status` without touching cached dues, announcements, or manualOverrides.
   */
  function setSyncStatus(partialStatus) {
    return enqueueWrite(async () => {
      const stored = await readRaw([STORAGE_KEYS.SYNC_STATUS]);
      const nextStatus = {
        ...createDefaultSyncStatus(),
        ...(stored[STORAGE_KEYS.SYNC_STATUS] || {}),
        ...partialStatus
      };
      await storageArea.set({
        [STORAGE_KEYS.SCHEMA_VERSION]: SCHEMA_VERSION,
        [STORAGE_KEYS.SYNC_STATUS]: nextStatus
      });
      return nextStatus;
    });
  }

  /**
   * Commit a completed sync inside the serialized write queue.
   * Accepts a `prepare(freshState)` callback so lifecycle diffs (`isNew`, `DDL Changed`)
   * always read the freshest `knownIds`, `ddlChangeAcks`, and `dueSnapshotById` right before writing,
   * and NEVER touches `term.manualOverrides` or `term.ddlChangeAcks`.
   */
  function commitSyncTransaction(prepareFn) {
    return enqueueWrite(async () => {
      const freshState = await getFullState();
      const result = await prepareFn(freshState);
      if (!result) return freshState;

      const patch = {
        [STORAGE_KEYS.SCHEMA_VERSION]: SCHEMA_VERSION
      };
      if (result.catalogCourses !== undefined) {
        patch[STORAGE_KEYS.CATALOG_COURSES] = result.catalogCourses;
      }
      if (result.catalogLastSync !== undefined) {
        patch[STORAGE_KEYS.CATALOG_LAST_SYNC] = result.catalogLastSync;
      }
      if (result.tabsCacheByCourseId !== undefined) {
        patch[STORAGE_KEYS.CATALOG_TABS_CACHE] = result.tabsCacheByCourseId;
      }
      if (result.modulesCacheByCourseId !== undefined) {
        patch[STORAGE_KEYS.CATALOG_MODULES_CACHE] = result.modulesCacheByCourseId;
      }
      if (result.dues !== undefined) {
        patch[STORAGE_KEYS.TERM_DUES] = stripCompletedFromDues(result.dues);
      }
      if (result.grades !== undefined) {
        patch[STORAGE_KEYS.TERM_GRADES] = Array.isArray(result.grades) ? result.grades : [];
      }
      if (result.announcements !== undefined) {
        patch[STORAGE_KEYS.TERM_ANNOUNCEMENTS] = result.announcements;
      }
      if (result.notifications !== undefined) {
        patch[STORAGE_KEYS.TERM_NOTIFICATIONS] = result.notifications;
      }
      if (result.knownIds !== undefined) {
        patch[STORAGE_KEYS.KNOWN_IDS] = result.knownIds;
      }
      if (result.dueSnapshotById !== undefined) {
        patch[STORAGE_KEYS.DUE_SNAPSHOT_BY_ID] = result.dueSnapshotById;
      }
      if (result.termLastSync !== undefined) {
        patch[STORAGE_KEYS.TERM_LAST_SYNC] = result.termLastSync;
      }
      if (result.syncStatus !== undefined) {
        patch[STORAGE_KEYS.SYNC_STATUS] = {
          ...createDefaultSyncStatus(),
          ...result.syncStatus
        };
      }

      await storageArea.set(patch);
      return getFullState();
    });
  }

  /**
   * Clear cached Canvas data (e.g. from Settings). Preserves `manualOverrides` & `prefs` by default.
   */
  function clearCache({ includeOverrides = false, includePrefs = false } = {}) {
    return enqueueWrite(async () => {
      const patch = {
        [STORAGE_KEYS.SCHEMA_VERSION]: SCHEMA_VERSION,
        [STORAGE_KEYS.CATALOG_COURSES]: [],
        [STORAGE_KEYS.CATALOG_LAST_SYNC]: null,
        [STORAGE_KEYS.CATALOG_TABS_CACHE]: {},
        [STORAGE_KEYS.CATALOG_MODULES_CACHE]: {},
        [STORAGE_KEYS.TERM_DUES]: [],
        [STORAGE_KEYS.TERM_GRADES]: [],
        [STORAGE_KEYS.TERM_ANNOUNCEMENTS]: [],
        [STORAGE_KEYS.TERM_NOTIFICATIONS]: [],
        [STORAGE_KEYS.KNOWN_IDS]: {},
        [STORAGE_KEYS.DUE_SNAPSHOT_BY_ID]: {},
        [STORAGE_KEYS.DDL_CHANGE_ACKS]: {},
        [STORAGE_KEYS.TERM_LAST_SYNC]: null,
        [STORAGE_KEYS.SYNC_STATUS]: createDefaultSyncStatus()
      };
      if (includeOverrides) {
        patch[STORAGE_KEYS.MANUAL_OVERRIDES] = {};
        patch[STORAGE_KEYS.SEEN_NOTIFICATION_IDS] = {};
      }
      if (includePrefs) {
        patch[STORAGE_KEYS.ENABLED_COURSE_IDS] = null;
        patch[STORAGE_KEYS.DISPLAY_TIME_ZONE] = DEFAULT_TIME_ZONE;
        patch[STORAGE_KEYS.THEME] = "auto";
        patch[STORAGE_KEYS.BADGE_MODE] = "soon";
        patch[STORAGE_KEYS.HIDE_GRADES] = false;
        patch[STORAGE_KEYS.GRADE_ALLOCATIONS] = {};
      }
      await storageArea.set(patch);
      return getFullState();
    });
  }

  return {
    getFullState,
    ensureOwnerUser,
    setManualOverride,
    toggleCompleted,
    clearManualOverride,
    ackDdlChange,
    markItemSeen,
    markNotificationSeen,
    markAllNotificationsSeen,
    updatePrefs,
    setSyncStatus,
    commitSyncTransaction,
    clearCache
  };
}
