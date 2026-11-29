/**
 * Pure UI view-model tests (extension/src/utils/format.js).
 * Must pass under any system TZ — run e.g. `TZ=Asia/Shanghai node --test`.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  buildDueModel,
  buildMonthGrid,
  eventBadgeInfo,
  filterEntries,
  formatDueDateTime,
  formatEventTimeRange,
  formatRelative,
  getDdlChangeInfo,
  getEnabledCourseIdSet,
  getLockInfo,
  groupEntriesByDateKey,
  pickBestEventLink,
  selectAnnouncements,
  shiftMonth,
  submissionTypeLabels,
  timeZoneShortName,
  formatPoints
} from "../extension/src/utils/format.js";

const TZ = "America/Toronto";

function due(id, dueAt, extra = {}) {
  return {
    id, source: "assignment", courseId: "1001", courseCode: "BUS 101-A", courseName: "1001-Digital Strategy",
    termName: "Term 2026 Fall", title: id, dueAt, previousDueAt: null, dueChangedAt: null, unlockAt: null,
    lockAt: null, lockedForUser: false, lockExplanation: null, isNew: false, pointsPossible: 10,
    submissionTypes: ["online_upload"], isGroupTask: false, descriptionRawHtml: "", assignmentUrl: "https://learn.ivey.ca/courses/1001/assignments/1",
    courseContentUrl: "https://learn.ivey.ca/courses/1001/external_tools/501", courseContentLabel: "Session Summary",
    submittedAt: null, missing: false, late: false, excused: false, autoCompleted: false, ...extra
  };
}

describe("timezone-safe formatting", () => {
  test("T04:59:59Z renders as the previous Toronto evening", () => {
    assert.equal(formatDueDateTime("2026-11-30T04:59:59Z", TZ), "Sun, Nov 29 · 11:59 PM");
    assert.equal(formatDueDateTime("2026-11-30T04:59:59Z", "Asia/Shanghai"), "Mon, Nov 30 · 12:59 PM");
  });

  test("DST abbreviations around 2026-11-01 and 2027-03-14", () => {
    assert.equal(timeZoneShortName(TZ, new Date("2026-10-31T12:00:00Z")), "EDT");
    assert.equal(timeZoneShortName(TZ, new Date("2026-11-02T12:00:00Z")), "EST");
    assert.equal(timeZoneShortName(TZ, new Date("2027-03-15T12:00:00Z")), "EDT");
  });

  test("relative labels are calendar-based in display tz", () => {
    const now = new Date("2026-11-29T17:00:00Z"); // Nov 29 12:00 EST
    assert.equal(formatRelative("2026-11-30T04:59:59Z", now, TZ), "in 12h");
    assert.equal(formatRelative("2026-11-30T15:00:00Z", now, TZ), "tomorrow");
    assert.equal(formatRelative("2026-12-03T15:00:00Z", now, TZ), "in 4 days");
    assert.equal(formatRelative("2026-11-29T16:30:00Z", now, TZ), "30 min ago");
    assert.equal(formatRelative("2026-11-27T17:00:00Z", now, TZ), "2 days ago");
  });
});

describe("buildDueModel", () => {
  const now = new Date("2026-11-29T17:00:00Z");
  const dues = [
    due("assignment-1", "2026-11-28T04:59:00Z"),                       // overdue
    due("assignment-2", "2026-11-30T04:59:59Z"),                       // today (Toronto)
    due("assignment-3", "2026-11-30T20:00:00Z"),                       // tomorrow
    due("assignment-4", "2026-12-04T20:00:00Z"),                       // next 7 days
    due("assignment-5", "2026-12-20T20:00:00Z"),                       // later
    due("assignment-6", null),                                         // no due date
    due("assignment-7", "2026-11-25T04:59:00Z", { autoCompleted: true }),
    due("assignment-8", "2026-11-26T04:59:00Z", { missing: true, autoCompleted: false }), // fake missing, manually checked
    due("assignment-9", "2026-12-01T20:00:00Z", { autoCompleted: true }), // auto done but user un-checked
    due("calendar_event-1", "2026-12-01T15:00:00Z", { courseId: "9999", source: "calendar_event" }),
    due("planner_note-1", null, { courseId: "", courseCode: "Personal", source: "planner_note" })
  ];
  const overrides = { "assignment-8": true, "assignment-9": false };
  const model = buildDueModel({ dues, manualOverrides: overrides, now, timeZone: TZ, enabledCourseIds: new Set(["1001"]) });
  const ids = (list) => list.map((e) => e.item.id);
  const section = (k) => model.sections.find((s) => s.key === k).entries;

  test("buckets by Toronto calendar day", () => {
    assert.deepEqual(ids(section("overdue")), ["assignment-1"]);
    assert.deepEqual(ids(section("today")), ["assignment-2"]);
    assert.deepEqual(ids(section("tomorrow")), ["assignment-3"]);
    assert.deepEqual(ids(section("this_week")), ["assignment-9", "assignment-4"]);
    assert.deepEqual(ids(section("later")), ["assignment-5"]);
    assert.deepEqual(ids(model.noDue), ["assignment-6", "planner_note-1"]);
  });

  test("effectiveCompleted: manual override wins in both directions", () => {
    assert.deepEqual(ids(model.completed), ["assignment-8", "assignment-7"]);
    assert.equal(model.entries.find((e) => e.item.id === "assignment-8").isManual, true);
  });

  test("disabled courses are filtered out, personal notes are kept", () => {
    assert.equal(model.entries.some((e) => e.item.courseId === "9999"), false);
    assert.equal(model.counts.urgent, 5);
  });

  test("does not mutate or add `completed` to stored items", () => {
    for (const d of dues) assert.equal(Object.prototype.hasOwnProperty.call(d, "completed"), false);
  });
});

describe("getEnabledCourseIdSet", () => {
  const courses = [{ id: "1", defaultEnabled: true }, { id: "2", defaultEnabled: false }];
  test("null prefs → defaultEnabled", () => assert.deepEqual([...getEnabledCourseIdSet(courses, null)], ["1"]));
  test("courseOverrides toggles courses without breaking new-term defaultEnabled", () => {
    const coursesWithNew = [...courses, { id: "3", defaultEnabled: true }];
    assert.deepEqual([...getEnabledCourseIdSet(coursesWithNew, null, { "1": false, "2": true })], ["2", "3"]);
  });
  test("explicit prefs win", () => assert.deepEqual([...getEnabledCourseIdSet(courses, ["2"])], ["2"]));
  test("no catalog → no filtering", () => assert.equal(getEnabledCourseIdSet([], null), null));
});

describe("lock & DDL messaging", () => {
  const now = new Date("2026-11-29T17:00:00Z");
  test("closed after lockAt", () => {
    assert.equal(getLockInfo(due("a", "2026-11-28T04:59:00Z", { lockAt: "2026-11-29T04:59:00Z" }), now, TZ).tone, "locked");
  });
  test("late window between dueAt and lockAt", () => {
    const info = getLockInfo(due("a", "2026-11-28T04:59:00Z", { lockAt: "2026-12-02T04:59:00Z" }), now, TZ);
    assert.equal(info.tone, "warn");
    assert.match(info.text, /^Late submissions until/);
  });
  test("lockAt == dueAt → hard deadline", () => {
    assert.match(getLockInfo(due("a", "2026-12-05T04:59:00Z", { lockAt: "2026-12-05T04:59:00Z" }), now, TZ).text, /Hard deadline/);
  });
  test("future unlockAt → opens", () => {
    assert.match(getLockInfo(due("a", "2026-12-05T04:59:00Z", { unlockAt: "2026-12-01T13:00:00Z" }), now, TZ).text, /^Opens Tue, Dec 1/);
  });
  test("no lock info by default", () => assert.equal(getLockInfo(due("a", null), now, TZ), null));
  test("DDL changed and removed", () => {
    assert.equal(getDdlChangeInfo(due("a", "2026-12-05T04:59:00Z")), null);
    assert.match(getDdlChangeInfo(due("a", "2026-12-05T04:59:00Z", { previousDueAt: "2026-12-01T04:59:00Z", dueChangedAt: "2026-11-29T00:00:00Z" }), TZ).text, /^Moved from Mon, Nov 30/);
    assert.equal(getDdlChangeInfo(due("a", null, { previousDueAt: "2026-12-01T04:59:00Z", dueChangedAt: "2026-11-29T00:00:00Z" }), TZ).text, "Due date removed");
  });
});

describe("calendar grid", () => {
  test("November 2026 (starts Sunday) → 5 weeks, Sunday-first", () => {
    const g = buildMonthGrid(2026, 11);
    assert.equal(g.length, 5);
    assert.equal(g[0][0].dateKey, "2026-11-01");
    assert.equal(g[4][6].dateKey, "2026-12-05");
    assert.equal(g[4][6].inMonth, false);
  });
  test("March 2027 DST month has contiguous keys", () => {
    const g = buildMonthGrid(2027, 3).flat();
    assert.equal(g[0].dateKey, "2027-02-28");
    assert.ok(g.some((c) => c.dateKey === "2027-03-14" && c.inMonth));
    for (let i = 1; i < g.length; i++) assert.ok(g[i].dateKey > g[i - 1].dateKey);
  });
  test("shiftMonth wraps years", () => {
    assert.deepEqual(shiftMonth(2026, 12, 1), { year: 2027, month: 1 });
    assert.deepEqual(shiftMonth(2027, 1, -1), { year: 2026, month: 12 });
  });
  test("groupEntriesByDateKey uses display-tz dateKey", () => {
    const model = buildDueModel({ dues: [due("assignment-2", "2026-11-30T04:59:59Z")], now: new Date("2026-11-20T12:00:00Z"), timeZone: TZ });
    assert.deepEqual([...groupEntriesByDateKey(model.entries).keys()], ["2026-11-29"]);
  });
});

describe("misc labels", () => {
  test("submission types cover the full Canvas set", () => {
    assert.deepEqual(submissionTypeLabels(["external_tool", "on_paper", "none", "online_upload", "student_annotation", "weird_new_type"]),
      ["External tool", "On paper", "No submission", "File upload", "Annotation", "Weird new type"]);
  });
  test("points", () => {
    assert.equal(formatPoints(35), "35 pts");
    assert.equal(formatPoints(1), "1 pt");
    assert.equal(formatPoints(null), "");
  });
  test("announcements filtered to enabled courses, newest first", () => {
    const list = selectAnnouncements([
      { id: "ann-1", courseId: "1", postedAt: "2026-11-01T00:00:00Z" },
      { id: "ann-2", courseId: "2", postedAt: "2026-11-05T00:00:00Z" },
      { id: "ann-3", courseId: "1", postedAt: "2026-11-03T00:00:00Z" }
    ], new Set(["1"]));
    assert.deepEqual(list.map((a) => a.id), ["ann-3", "ann-1"]);
  });
});

describe("Handoff #006/#007 fixes", () => {
  test("P2-1: 25h DST fall-back day never says '0 days ago'", () => {
    // 2026-11-01 00:15 EDT (04:15Z) → 23:45 EST (2026-11-02T04:45Z): 24.5h, same Toronto day
    const now = new Date("2026-11-02T04:45:00Z");
    assert.equal(formatRelative("2026-11-01T04:15:00Z", now, TZ), "25h ago");
  });

  test("P1-A: past non-submittable items go to `past`, not overdue/urgent", () => {
    const now = new Date("2026-11-29T17:00:00Z");
    const model = buildDueModel({
      dues: [
        due("calendar_event-1", "2026-11-28T15:00:00Z", { source: "calendar_event", submissionTypes: ["none"] }),
        due("assignment-paper", "2026-11-27T15:00:00Z", { submissionTypes: ["on_paper"] }),
        due("assignment-none", "2026-11-26T15:00:00Z", { submissionTypes: ["none"] }),
        due("assignment-real", "2026-11-28T15:00:00Z"),                                     // still overdue
        due("calendar_event-2", "2026-11-30T15:00:00Z", { source: "calendar_event" }),      // future event stays dated
        due("calendar_event-3", "2026-11-28T15:00:00Z", { source: "calendar_event" })       // checked off → completed
      ],
      manualOverrides: { "calendar_event-3": true },
      now,
      timeZone: TZ
    });
    assert.deepEqual(model.past.map((e) => e.item.id), ["calendar_event-1", "assignment-paper", "assignment-none"]);
    assert.deepEqual(model.sections.find((s) => s.key === "overdue").entries.map((e) => e.item.id), ["assignment-real"]);
    assert.deepEqual(model.sections.find((s) => s.key === "tomorrow").entries.map((e) => e.item.id), ["calendar_event-2"]);
    assert.deepEqual(model.completed.map((e) => e.item.id), ["calendar_event-3"]);
    assert.equal(model.counts.urgent, 2);
    assert.equal(model.counts.overdue, 1);
    assert.equal(model.counts.past, 3);
  });

  test("P2-7②: restricted courses are excluded from the enabled set", () => {
    const courses = [{ id: "1", defaultEnabled: true }, { id: "2", defaultEnabled: true, accessRestricted: true }];
    assert.deepEqual([...getEnabledCourseIdSet(courses, null)], ["1"]);
    assert.deepEqual([...getEnabledCourseIdSet(courses, ["1", "2"])], ["1"]);
  });
});

describe("event classification, smart jump links & time ranges", () => {
  const now = new Date("2026-11-29T17:00:00Z");

  test("eventBadgeInfo distinguishes Exam, Class, Office Hours, Review, Presentation, Event", () => {
    assert.deepEqual(eventBadgeInfo({ source: "calendar_event", title: "9047-2 Exam" }), { label: "Exam", tone: "exam" });
    assert.deepEqual(eventBadgeInfo({ source: "calendar_event", title: "9084-Ivey Essentials Finance (Session 10)" }), { label: "Class", tone: "subtle" });
    assert.deepEqual(eventBadgeInfo({ source: "calendar_event", title: "TA Office Hours" }), { label: "Office Hours", tone: "neutral" });
    assert.deepEqual(eventBadgeInfo({ source: "calendar_event", title: "Final Exam Review" }), { label: "Review", tone: "neutral" });
    assert.deepEqual(eventBadgeInfo({ source: "calendar_event", title: "Team Pitch Presentation" }), { label: "Presentation", tone: "accent" });
    assert.deepEqual(eventBadgeInfo({ source: "calendar_event", title: "Guest Speaker" }), { label: "Event", tone: "neutral" });
    assert.equal(eventBadgeInfo({ source: "assignment", title: "Case Memo" }), null);
  });

  test("buildDueModel excludes routine Class sessions from urgent count while keeping Exams & Assignments", () => {
    const model = buildDueModel({
      dues: [
        due("assignment-1", "2026-11-30T04:59:59Z", { title: "DIGITAL LEADERSHIP HANDBOOK" }),
        due("calendar_event-exam", "2026-12-01T14:00:00Z", { source: "calendar_event", title: "9047-2 Exam", submissionTypes: ["none"] }),
        due("calendar_event-s10", "2026-11-30T14:40:00Z", { source: "calendar_event", title: "9084-Ivey Essentials Finance (Session 10)", submissionTypes: ["none"] }),
        due("calendar_event-s11", "2026-12-01T16:30:00Z", { source: "calendar_event", title: "9086-Ivey Essentials Operations (Session 10)", submissionTypes: ["none"] })
      ],
      now,
      timeZone: TZ
    });
    assert.equal(model.counts.urgent, 2);
    assert.equal(model.counts.upcomingExams, 1);
    assert.equal(model.counts.upcomingClasses, 2);
    assert.equal(filterEntries(model.entries, "tasks").length, 2);
    assert.equal(filterEntries(model.entries, "classes").length, 2);
  });

  test("pickBestEventLink jumps straight to Session Page or Modules and falls back to Calendar when empty", () => {
    const sessionEv = {
      source: "calendar_event",
      title: "9084-Ivey Essentials Finance (Session 10)",
      assignmentUrl: "https://learn.ivey.ca/calendar?event_id=6001&include_contexts=course_1001"
    };

    // Pattern 1: direct Session Details page link in description
    const directPage = pickBestEventLink(sessionEv, [
      { href: "https://learn.ivey.ca/courses/1001/pages/7001", text: "Session 10 Details", kind: "page", host: "learn.ivey.ca" }
    ]);
    assert.equal(directPage.url, "https://learn.ivey.ca/courses/1001/pages/7001");
    assert.equal(directPage.shortLabel, "Session");
    assert.equal(directPage.isDirectContent, true);

    // Pattern 2: "Navigate to Modules... Home Page" prefers Modules over Course Home
    const modulesFirst = pickBestEventLink(sessionEv, [
      { href: "https://learn.ivey.ca/courses/1001", text: "Home Page", kind: "canvas", host: "learn.ivey.ca" },
      { href: "https://learn.ivey.ca/courses/1001/modules", text: "Modules", kind: "module", host: "learn.ivey.ca" }
    ]);
    assert.equal(modulesFirst.url, "https://learn.ivey.ca/courses/1001/modules");
    assert.equal(modulesFirst.shortLabel, "Modules");
    assert.equal(modulesFirst.isDirectContent, true);

    // Pattern 3: Exam with no content links (or only external/bare-home links) stays on Calendar
    const examEv = {
      source: "calendar_event",
      title: "9047-2 Exam",
      assignmentUrl: "https://learn.ivey.ca/calendar?event_id=6003&include_contexts=course_1001"
    };
    const fallback = pickBestEventLink(examEv, [
      { href: "https://evil.example/courses/1001/pages/9", text: "Phish", kind: "external", host: "evil.example" },
      { href: "https://learn.ivey.ca/courses/1001", text: "Home Page", kind: "canvas", host: "learn.ivey.ca" }
    ]);
    assert.equal(fallback.url, examEv.assignmentUrl);
    assert.equal(fallback.shortLabel, "Calendar");
    assert.equal(fallback.isCalendarFallback, true);
  });

  test("formatEventTimeRange formats same-day ranges in display timezone and degrades gracefully", () => {
    const full = formatEventTimeRange("2026-11-30T14:40:00Z", "2026-11-30T16:00:00Z", TZ);
    assert.equal(full.hasRange, true);
    assert.equal(full.text, "Mon, Nov 30 · 9:40 AM – 11:00 AM");

    const compact = formatEventTimeRange("2026-11-30T14:40:00Z", "2026-11-30T16:00:00Z", TZ, { compact: true });
    assert.equal(compact.hasRange, true);
    assert.equal(compact.text, "9:40 AM – 11:00 AM");

    const noEnd = formatEventTimeRange("2026-11-30T14:40:00Z", null, TZ);
    assert.equal(noEnd.hasRange, false);
    assert.equal(noEnd.text, "Mon, Nov 30 · 9:40 AM");

    const multiDay = formatEventTimeRange("2026-11-29T14:00:00Z", "2026-12-01T22:00:00Z", TZ);
    assert.equal(multiDay.hasRange, true);
    assert.match(multiDay.text, /Nov 29.*Dec 1/);
  });
});
