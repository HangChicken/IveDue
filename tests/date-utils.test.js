import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_TIME_ZONE,
  addCalendarDays,
  calendarDayDiff,
  classifyDueBucket,
  formatDateIsoOffset,
  getDateKeyInTimeZone,
  getDateTimePartsInTimeZone,
  resolveTimeZone
} from "../extension/src/services/date-utils.js";

test("America/Toronto handles real Ivey T04:59:59Z due date as previous evening (Nov 29 23:59:59 EST)", () => {
  // Synthetic fixture: 11:59 PM EST due date stored in UTC as T04:59:59Z
  // Description: "Due Date: November 29th, 2026 at 11:59pm", due_at: "2026-11-30T04:59:59Z"
  const dueAt = "2026-11-30T04:59:59Z";

  const torontoParts = getDateTimePartsInTimeZone(dueAt, "America/Toronto");
  assert.equal(torontoParts.dateKey, "2026-11-29");
  assert.equal(torontoParts.hour, 23);
  assert.equal(torontoParts.minute, 59);
  assert.equal(torontoParts.second, 59);

  // Compare with Asia/Shanghai (UTC+8) — same UTC instant is Nov 30 12:59:59 CST
  const shanghaiParts = getDateTimePartsInTimeZone(dueAt, "Asia/Shanghai");
  assert.equal(shanghaiParts.dateKey, "2026-11-30");
  assert.equal(shanghaiParts.hour, 12);

  // When locked to America/Toronto, at 2026-11-29 14:00 EST (2026-11-29T19:00:00Z), it is TODAY (dayDiff = 0)
  const cls = classifyDueBucket(dueAt, "2026-11-29T19:00:00Z", "America/Toronto");
  assert.equal(cls.dateKey, "2026-11-29");
  assert.equal(cls.dayDiff, 0);
  assert.equal(cls.bucket, "today");
  assert.equal(cls.calendarBucket, "today");
  assert.equal(cls.isPast, false);

  // 1 second past midnight Toronto (2026-11-30T05:00:00Z) rolls over to Nov 30
  assert.equal(getDateKeyInTimeZone("2026-11-30T05:00:00Z", "America/Toronto"), "2026-11-30");
});

test("America/Toronto DST fall-back boundary 2026-11-01 (25-hour day)", () => {
  // Before midnight Oct 31 -> Nov 1 (still EDT = UTC-4)
  assert.equal(getDateKeyInTimeZone("2026-11-01T03:59:59Z", "America/Toronto"), "2026-10-31");
  assert.equal(getDateKeyInTimeZone("2026-11-01T04:00:00Z", "America/Toronto"), "2026-11-01");

  // Clocks fall back at 02:00 EDT -> 01:00 EST (UTC-5), so Nov 1 ends at 2026-11-02T04:59:59Z!
  assert.equal(getDateKeyInTimeZone("2026-11-02T04:59:59Z", "America/Toronto"), "2026-11-01");
  assert.equal(getDateKeyInTimeZone("2026-11-02T05:00:00Z", "America/Toronto"), "2026-11-02");

  // Exact calendar day diff across the 25-hour transition
  const cls = classifyDueBucket(
    "2026-11-02T04:59:59Z", // Nov 1 23:59:59 EST
    "2026-11-01T04:30:00Z", // Nov 1 00:30:00 EDT (24.5 hours earlier, SAME calendar day!)
    "America/Toronto"
  );
  assert.equal(cls.dateKey, "2026-11-01");
  assert.equal(cls.dayDiff, 0);
  assert.equal(cls.bucket, "today");

  // Next day (Nov 2) from Oct 31 is dayDiff = 2 even across DST fallback
  assert.equal(calendarDayDiff("2026-10-31", "2026-11-02"), 2);
});

test("America/Toronto DST spring-forward boundary 2027-03-14 (23-hour day)", () => {
  // Before midnight Mar 13 -> Mar 14 (still EST = UTC-5)
  assert.equal(getDateKeyInTimeZone("2027-03-14T04:59:59Z", "America/Toronto"), "2027-03-13");
  assert.equal(getDateKeyInTimeZone("2027-03-14T05:00:00Z", "America/Toronto"), "2027-03-14");

  // Clocks spring forward at 02:00 EST -> 03:00 EDT (UTC-4), so Mar 14 ends at 2027-03-15T03:59:59Z!
  assert.equal(getDateKeyInTimeZone("2027-03-15T03:59:59Z", "America/Toronto"), "2027-03-14");
  assert.equal(getDateKeyInTimeZone("2027-03-15T04:00:00Z", "America/Toronto"), "2027-03-15");

  // From Mar 13 23:00 EST to Mar 14 23:59 EDT is dayDiff = 1 ("tomorrow") despite only 23.99h elapsed
  const cls = classifyDueBucket(
    "2027-03-15T03:59:59Z", // Mar 14 23:59:59 EDT
    "2027-03-14T04:00:00Z", // Mar 13 23:00:00 EST
    "America/Toronto"
  );
  assert.equal(cls.dateKey, "2027-03-14");
  assert.equal(cls.dayDiff, 1);
  assert.equal(cls.bucket, "tomorrow");
  assert.equal(cls.calendarBucket, "tomorrow");
});

test("classifyDueBucket handles null dueAt, overdue, this_week, later, and invalid timezone fallback", () => {
  const undated = classifyDueBucket(null, "2026-11-27T18:00:00Z", "America/Toronto");
  assert.equal(undated.bucket, "no_due_date");
  assert.equal(undated.dateKey, null);
  assert.equal(undated.dayDiff, null);

  const overdue = classifyDueBucket(
    "2026-11-27T17:00:00Z",
    "2026-11-27T18:00:00Z",
    "America/Toronto"
  );
  assert.equal(overdue.bucket, "overdue");
  assert.equal(overdue.isPast, true);
  assert.equal(overdue.dayDiff, 0);

  const thisWeek = classifyDueBucket(
    "2026-12-01T14:00:00Z", // Upcoming exam event
    "2026-11-27T18:00:00Z",
    "America/Toronto"
  );
  assert.equal(thisWeek.dateKey, "2026-12-01");
  assert.equal(thisWeek.dayDiff, 4);
  assert.equal(thisWeek.bucket, "this_week");

  const later = classifyDueBucket(
    "2026-12-18T23:59:00Z",
    "2026-11-27T18:00:00Z",
    "America/Toronto"
  );
  assert.equal(later.bucket, "later");

  assert.equal(resolveTimeZone("Invalid/Zone_XYZ"), DEFAULT_TIME_ZONE);
  assert.equal(addCalendarDays("2026-11-27", -14), "2026-11-13");
  assert.equal(formatDateIsoOffset("2026-11-28T04:30:00Z", 120, "America/Toronto"), "2027-03-27");
});
