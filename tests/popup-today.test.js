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

test("buildWeek counts classes, deadlines and rooms per day; upcomingExams finds exams within 14 days", async () => {
  const { buildDueModel } = await import("../extension/src/utils/format.js");
  const { buildWeek, upcomingExams } = await import("../extension/src/components/popup-today.js");
  const now = new Date("2026-11-30T13:00:00Z"); // Mon 8 AM Toronto
  const dues = [
    { id: "c1", source: "calendar_event", courseId: "1", courseCode: "9084-2 IEF", title: "9084 (Session 11)", dueAt: "2026-11-30T14:40:00Z", endAt: "2026-11-30T16:00:00Z", submissionTypes: ["none"] },
    { id: "a1", source: "assignment", courseId: "1", courseCode: "9084-2 IEF", title: "Quiz prep", dueAt: "2026-12-01T04:59:00Z", submissionTypes: ["online_upload"] },
    { id: "e1", source: "calendar_event", courseId: "2", courseCode: "9086-2 IEO", title: "9086 Final Exam", dueAt: "2026-12-03T19:10:00Z", submissionTypes: ["none"] }
  ];
  const model = buildDueModel({ dues, now, timeZone: "America/Toronto" });
  const week = buildWeek(model, now, "America/Toronto");
  assert.equal(week.length, 7);
  assert.equal(week[0].classes, 1, "Monday has the class");
  assert.equal(week[0].due, 1, "11:59 PM Monday deadline (04:59Z Tue) lands on Monday in Toronto");
  assert.equal(week[3].exam, true, "Thursday flagged as exam day");
  assert.deepEqual(upcomingExams(model, now).map((e) => e.item.id), ["e1"]);
});
