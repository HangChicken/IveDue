import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classifyCalendarEvent,
  isNonSubmittable,
  isPastNonSubmittable,
  isRoutineScheduleItem
} from "../extension/src/utils/due-rules.js";

const now = new Date("2026-11-29T17:00:00Z");

test("non-assignment sources are non-submittable", () => {
  for (const source of ["calendar_event", "wiki_page", "planner_note", "discussion_topic"]) {
    assert.equal(isNonSubmittable({ source, submissionTypes: ["none"] }), true, source);
  }
});

test("assignments are non-submittable only when every type is none/on_paper", () => {
  assert.equal(isNonSubmittable({ source: "assignment", submissionTypes: ["on_paper"] }), true);
  assert.equal(isNonSubmittable({ source: "assignment", submissionTypes: ["none", "on_paper"] }), true);
  assert.equal(isNonSubmittable({ source: "assignment", submissionTypes: ["online_upload", "on_paper"] }), false);
  assert.equal(isNonSubmittable({ source: "assignment", submissionTypes: [] }), true);
  assert.equal(isNonSubmittable({ source: "assignment", submissionTypes: ["external_tool"] }), false);
});

test("isPastNonSubmittable needs a valid past dueAt", () => {
  const ev = { source: "calendar_event", submissionTypes: ["none"] };
  assert.equal(isPastNonSubmittable({ ...ev, dueAt: "2026-11-29T16:59:00Z" }, now), true);
  assert.equal(isPastNonSubmittable({ ...ev, dueAt: "2026-11-29T17:01:00Z" }, now), false);
  assert.equal(isPastNonSubmittable({ ...ev, dueAt: null }, now), false);
  assert.equal(isPastNonSubmittable({ ...ev, dueAt: "garbage" }, now), false);
  assert.equal(isPastNonSubmittable(null, now), false);
});

test("classifyCalendarEvent distinguishes exams, classes, office hours, reviews, presentations, and generic events", () => {
  const ev = (title) => ({ source: "calendar_event", title });
  assert.equal(classifyCalendarEvent({ source: "assignment", title: "Final Exam" }), null);
  assert.equal(classifyCalendarEvent(ev("9047-2 Exam")), "exam");
  assert.equal(classifyCalendarEvent(ev("BUS 101 Final Exam")), "exam");
  assert.equal(classifyCalendarEvent(ev("Finance Midterm")), "exam");
  assert.equal(classifyCalendarEvent(ev("9084-Ivey Essentials Finance (Session 10)")), "class");
  assert.equal(classifyCalendarEvent(ev("1001-Digital Strategy (Session 9)")), "class");
  assert.equal(classifyCalendarEvent(ev("Lecture 4: Valuation")), "class");
  assert.equal(classifyCalendarEvent(ev("Professor Office Hours")), "office_hours");
  assert.equal(classifyCalendarEvent(ev("Midterm Review Session")), "review");
  assert.equal(classifyCalendarEvent(ev("Exam Review")), "review");
  assert.equal(classifyCalendarEvent(ev("Capstone Group Presentation")), "presentation");
  assert.equal(classifyCalendarEvent(ev("Session 5 - Group Presentation")), "presentation");
  assert.equal(classifyCalendarEvent(ev("Session 8 Pitch")), "presentation");
  assert.equal(classifyCalendarEvent(ev("Class Contribution Reflection Due")), "event");
  assert.equal(classifyCalendarEvent(ev("Session 10 Deliverable Due")), "event");
  assert.equal(classifyCalendarEvent(ev("Alumni Fireside Chat")), "event");

  // Only routine schedule items are excluded from urgent badge counts; exams & generic events still count!
  assert.equal(isRoutineScheduleItem(ev("9084-Ivey Essentials Finance (Session 10)")), true);
  assert.equal(isRoutineScheduleItem(ev("Professor Office Hours")), true);
  assert.equal(isRoutineScheduleItem(ev("Midterm Review Session")), true);
  assert.equal(isRoutineScheduleItem(ev("9047-2 Exam")), false);
  assert.equal(isRoutineScheduleItem(ev("Capstone Group Presentation")), false);
  assert.equal(isRoutineScheduleItem(ev("Session 5 - Group Presentation")), false);
  assert.equal(isRoutineScheduleItem(ev("Session 8 Pitch")), false);
  assert.equal(isRoutineScheduleItem(ev("Class Contribution Reflection Due")), false);
  assert.equal(isRoutineScheduleItem(ev("Session 10 Deliverable Due")), false);
  assert.equal(isRoutineScheduleItem(ev("Alumni Fireside Chat")), false);
  assert.equal(isRoutineScheduleItem({ source: "assignment", title: "Session 10 Case Prep" }), false);
});

test("due-rules.js has no imports (safe for the Service Worker)", async () => {
  const { readFile } = await import("node:fs/promises");
  const src = await readFile(new URL("../extension/src/utils/due-rules.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /^\s*import\s/m);
});
