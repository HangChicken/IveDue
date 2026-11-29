import test from "node:test";
import assert from "node:assert/strict";

import {
  SCHEMA_VERSION,
  STORAGE_KEYS,
  computeEffectiveCompleted,
  createMemoryStorage,
  createStorageManager
} from "../extension/src/services/storage-manager.js";

test("computeEffectiveCompleted obeys manualOverrides precedence over autoCompleted", () => {
  const unsubmitted = { id: "assignment-1", autoCompleted: false };
  const autoDone = { id: "assignment-2", autoCompleted: true };

  assert.equal(computeEffectiveCompleted(unsubmitted, {}), false);
  assert.equal(computeEffectiveCompleted(autoDone, {}), true);

  // Manual check-off on fake missing group assignment
  assert.equal(computeEffectiveCompleted(unsubmitted, { "assignment-1": true }), true);
  // Manual uncheck override on an autoCompleted item
  assert.equal(computeEffectiveCompleted(autoDone, { "assignment-2": false }), false);
});

test("atomic manualOverrides serialized queue preserves all concurrent writes", async () => {
  const mem = createMemoryStorage();
  const sm = createStorageManager(mem);

  // Fire 5 concurrent override updates simultaneously (simulating rapid checkbox clicks)
  await Promise.all([
    sm.setManualOverride("assignment-1", true),
    sm.setManualOverride("assignment-2", true),
    sm.setManualOverride("assignment-3", false),
    sm.setManualOverride("calendar_event-4", true),
    sm.setManualOverride("assignment-5", true)
  ]);

  const state = await sm.getFullState();
  assert.equal(state[STORAGE_KEYS.SCHEMA_VERSION], SCHEMA_VERSION);
  assert.deepEqual(state[STORAGE_KEYS.MANUAL_OVERRIDES], {
    "assignment-1": true,
    "assignment-2": true,
    "assignment-3": false,
    "calendar_event-4": true,
    "assignment-5": true
  });

  // toggleCompleted flips effective state cleanly
  await sm.toggleCompleted("assignment-1");
  const afterToggle = await sm.getFullState();
  assert.equal(afterToggle[STORAGE_KEYS.MANUAL_OVERRIDES]["assignment-1"], false);

  await sm.clearManualOverride("assignment-1");
  const afterClear = await sm.getFullState();
  assert.equal("assignment-1" in afterClear[STORAGE_KEYS.MANUAL_OVERRIDES], false);
});

test("commitSyncTransaction strips forbidden completed field and never overwrites manualOverrides", async () => {
  const mem = createMemoryStorage();
  const sm = createStorageManager(mem);

  await sm.setManualOverride("assignment-3002", true);

  await sm.commitSyncTransaction(() => ({
    dues: [
      {
        id: "assignment-3002",
        autoCompleted: false,
        completed: false // Forbidden field injected intentionally to verify defensive stripping
      }
    ],
    termLastSync: "2026-11-28T05:00:00Z"
  }));

  const state = await sm.getFullState();
  assert.equal(state[STORAGE_KEYS.TERM_DUES].length, 1);
  assert.equal("completed" in state[STORAGE_KEYS.TERM_DUES][0], false);
  assert.equal(state[STORAGE_KEYS.MANUAL_OVERRIDES]["assignment-3002"], true);
  assert.equal(
    computeEffectiveCompleted(
      state[STORAGE_KEYS.TERM_DUES][0],
      state[STORAGE_KEYS.MANUAL_OVERRIDES]
    ),
    true
  );
});

test("ensureOwnerUser wipes term.*, catalog.*, and enabledCourseIds on cross-account login", async () => {
  const mem = createMemoryStorage();
  const sm = createStorageManager(mem);

  const first = await sm.ensureOwnerUser({ id: "100001", name: "User A" });
  assert.equal(first.switched, false);

  await sm.setManualOverride("assignment-3002", true);
  await sm.updatePrefs({ enabledCourseIds: ["1001"], theme: "dark", badgeMode: "urgent" });
  await sm.commitSyncTransaction(() => ({
    catalogCourses: [{ id: "1001", name: "Course A" }],
    dues: [{ id: "assignment-3002", autoCompleted: false }],
    announcements: [{ id: "ann-1", title: "Hi" }],
    knownIds: { "assignment-3002": "2026-11-27T00:00:00Z" },
    dueSnapshotById: { "assignment-3002": "2026-11-30T04:59:59Z" },
    termLastSync: "2026-11-27T00:00:00Z"
  }));

  // Same user re-authenticating does NOT wipe anything
  const same = await sm.ensureOwnerUser({ id: "100001", name: "User A Updated" });
  assert.equal(same.switched, false);
  let state = await sm.getFullState();
  assert.equal(state[STORAGE_KEYS.MANUAL_OVERRIDES]["assignment-3002"], true);
  assert.equal(state[STORAGE_KEYS.TERM_DUES].length, 1);

  // Different user signs in -> MUST wipe all term.*, catalog.*, and enabledCourseIds!
  const switched = await sm.ensureOwnerUser({ id: "200002", name: "User B" });
  assert.equal(switched.switched, true);
  assert.equal(switched.previousUserId, "100001");

  state = await sm.getFullState();
  assert.deepEqual(state[STORAGE_KEYS.USER], { id: "200002", name: "User B" });
  assert.equal(state[STORAGE_KEYS.OWNER_USER_ID], "200002");
  assert.deepEqual(state[STORAGE_KEYS.TERM_DUES], []);
  assert.deepEqual(state[STORAGE_KEYS.TERM_ANNOUNCEMENTS], []);
  assert.deepEqual(state[STORAGE_KEYS.MANUAL_OVERRIDES], {});
  assert.deepEqual(state[STORAGE_KEYS.KNOWN_IDS], {});
  assert.deepEqual(state[STORAGE_KEYS.DUE_SNAPSHOT_BY_ID], {});
  assert.deepEqual(state[STORAGE_KEYS.DDL_CHANGE_ACKS], {});
  assert.deepEqual(state[STORAGE_KEYS.CATALOG_COURSES], []);
  assert.equal(state[STORAGE_KEYS.ENABLED_COURSE_IDS], null);
  assert.equal(state[STORAGE_KEYS.TERM_LAST_SYNC], null);
  // Device UI theme & badgeMode preferences stay intact
  assert.equal(state[STORAGE_KEYS.THEME], "dark");
  assert.equal(state[STORAGE_KEYS.BADGE_MODE], "urgent");
});

test("ackDdlChange and markItemSeen clear UI badges immediately and persist acks", async () => {
  const mem = createMemoryStorage();
  const sm = createStorageManager(mem);

  await sm.commitSyncTransaction(() => ({
    dues: [
      {
        id: "assignment-3002",
        dueAt: "2026-12-02T04:59:59Z",
        previousDueAt: "2026-11-30T04:59:59Z",
        dueChangedAt: "2026-11-28T05:00:00Z",
        isNew: true,
        autoCompleted: false
      }
    ],
    knownIds: { "assignment-3002": "2026-11-28T05:00:00Z" }
  }));

  await sm.ackDdlChange("assignment-3002", "2026-12-02T04:59:59Z");
  await sm.markItemSeen("assignment-3002", new Date("2026-11-28T06:00:00Z"));

  const state = await sm.getFullState();
  const item = state[STORAGE_KEYS.TERM_DUES][0];
  assert.equal(item.previousDueAt, null);
  assert.equal(item.dueChangedAt, null);
  assert.equal(item.isNew, false);
  assert.equal(state[STORAGE_KEYS.DDL_CHANGE_ACKS]["assignment-3002"], "2026-12-02T04:59:59Z");
});

test("courseToggle, gradeAllocationPatch, clearTermDataForExpiredSession, and signOut work atomically", async () => {
  const mem = createMemoryStorage();
  const sm = createStorageManager(mem);

  await sm.ensureOwnerUser({ id: "100001", name: "Student A" });
  await sm.updatePrefs({
    displayTimeZone: "Asia/Shanghai",
    theme: "dark",
    badgeMode: "urgent",
    hideGrades: true,
    enabledCourseIds: ["1001"],
    courseToggle: { courseId: "1002", enabled: true }
  });

  await Promise.all([
    sm.updatePrefs({ gradeAllocationPatch: { courseId: "1001", allocation: { contributionWeight: 35, contributionScore: 84, groupWeights: {} } } }),
    sm.updatePrefs({ gradeAllocationPatch: { courseId: "1002", allocation: { contributionWeight: 40, contributionScore: null, groupWeights: {} } } })
  ]);

  let st = await sm.getFullState();
  assert.equal(st[STORAGE_KEYS.ENABLED_COURSE_IDS], null);
  assert.deepEqual(st[STORAGE_KEYS.COURSE_OVERRIDES], { "1002": true });
  assert.equal(st[STORAGE_KEYS.GRADE_ALLOCATIONS]["1001"].contributionWeight, 35);
  assert.equal(st[STORAGE_KEYS.GRADE_ALLOCATIONS]["1002"].contributionWeight, 40);

  await sm.commitSyncTransaction(() => ({
    catalogCourses: [{ id: "1001", name: "Course A" }],
    activeTermKey: "2026-4",
    dues: [{ id: "assignment-1", autoCompleted: false }],
    grades: [{ courseId: "1001", groups: [] }],
    announcements: [{ id: "ann-1" }],
    notifications: [{ id: "notif-1" }],
    termLastSync: "2026-11-28T05:00:00Z"
  }));
  await sm.setManualOverride("assignment-1", true);

  // Stale expired session auto-clear wipes cached term/user data while keeping device prefs & check-offs
  await sm.clearTermDataForExpiredSession({
    sessionExpiredSince: "2026-11-20T05:00:00Z",
    lastAttemptAt: "2026-11-28T05:00:00Z",
    errorMessage: "401"
  });
  st = await sm.getFullState();
  assert.equal(st[STORAGE_KEYS.USER], null);
  assert.deepEqual(st[STORAGE_KEYS.TERM_DUES], []);
  assert.deepEqual(st[STORAGE_KEYS.TERM_GRADES], []);
  assert.deepEqual(st[STORAGE_KEYS.TERM_NOTIFICATIONS], []);
  assert.equal(st[STORAGE_KEYS.TERM_LAST_SYNC], null);
  assert.equal(st[STORAGE_KEYS.SYNC_STATUS].state, "session_expired");
  assert.equal(st[STORAGE_KEYS.SYNC_STATUS].sessionExpiredSince, "2026-11-20T05:00:00Z");
  assert.equal(st[STORAGE_KEYS.MANUAL_OVERRIDES]["assignment-1"], true);
  assert.equal(st[STORAGE_KEYS.THEME], "dark");

  // Full Sign out of IveDue wipes overrides & account allocations too, keeping device UI prefs
  await sm.signOut();
  st = await sm.getFullState();
  assert.equal(st[STORAGE_KEYS.OWNER_USER_ID], null);
  assert.deepEqual(st[STORAGE_KEYS.MANUAL_OVERRIDES], {});
  assert.deepEqual(st[STORAGE_KEYS.GRADE_ALLOCATIONS], {});
  assert.deepEqual(st[STORAGE_KEYS.COURSE_OVERRIDES], {});
  assert.equal(st[STORAGE_KEYS.THEME], "dark");
  assert.equal(st[STORAGE_KEYS.HIDE_GRADES], true);
});

test("saveRoomBooking, deleteRoomBooking, and v1.3 Canvas enhancement prefs work atomically", async () => {
  const mem = createMemoryStorage();
  const sm = createStorageManager(mem);

  await sm.updatePrefs({
    canvasDarkMode: "on",
    canvasBreakoutHelper: true,
    canvasSidebarDeclutter: false,
    favoriteRooms: ["1231", "1237", "1231"]
  });

  await sm.saveRoomBooking({
    room: "1231",
    dateKey: "2026-11-30",
    startHour: 14,
    durationHours: 2,
    startAt: "2026-11-30T19:00:00Z",
    endAt: "2026-11-30T21:00:00Z",
    note: "Finance case"
  });

  let st = await sm.getFullState();
  assert.equal(st[STORAGE_KEYS.CANVAS_DARK_MODE], "on");
  assert.equal(st[STORAGE_KEYS.CANVAS_SIDEBAR_DECLUTTER], false);
  assert.deepEqual(st[STORAGE_KEYS.FAVORITE_ROOMS], ["1231", "1237"]);
  assert.equal(st[STORAGE_KEYS.TERM_ROOM_BOOKINGS].length, 1);
  const bookingId = st[STORAGE_KEYS.TERM_ROOM_BOOKINGS][0].id;

  await sm.deleteRoomBooking(bookingId);
  st = await sm.getFullState();
  assert.deepEqual(st[STORAGE_KEYS.TERM_ROOM_BOOKINGS], []);
});
