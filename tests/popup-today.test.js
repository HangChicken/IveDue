import test from "node:test";
import assert from "node:assert/strict";

test("buildTodaySchedule inserts free gaps of 45+ minutes and marks past / now / next", async () => {
  const { buildDueModel } = await import("../extension/src/utils/format.js");
  const { buildTodaySchedule } = await import("../extension/src/components/popup-today.js");
  const cls = (id, start, end) => ({ id, source: "calendar_event", courseId: "1", courseCode: "9084-2 IEF", title: `9084 (Session ${id})`, dueAt: start, endAt: end, submissionTypes: ["none"] });
  const dues = [
    cls("1", "2026-11-30T14:40:00Z", "2026-11-30T16:00:00Z"), // 9:40-11:00
    cls("2", "2026-11-30T16:30:00Z", "2026-11-30T17:50:00Z"), // 11:30-12:50, 30 min gap: not shown
    cls("3", "2026-11-30T19:10:00Z", "2026-11-30T20:30:00Z")  // 2:10-3:30, 80 min gap
  ];
  const now = new Date("2026-11-30T17:00:00Z"); // 12:00, inside class 2
  const rows = buildTodaySchedule(buildDueModel({ dues, now, timeZone: "America/Toronto" }), now, "America/Toronto");
  assert.deepEqual(rows.map((r) => `${r.kind}:${r.state}`), ["class:past", "class:now", "gap:next", "class:next"]);
});
