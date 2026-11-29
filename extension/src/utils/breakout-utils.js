/**
 * Pure Breakout Rooms schedule, free-gap, and local booking helpers
 * (`extension/src/utils/breakout-utils.js`).
 */

import { DEFAULT_TIME_ZONE, getDateKeyInTimeZone, getDateTimePartsInTimeZone } from "../services/date-utils.js";
import { isRoutineScheduleItem } from "./due-rules.js";
import { buildIcsCalendar } from "./ics.js";

export const BREAKOUT_ROOMS_URL =
  "https://learn.ivey.ca/accounts/1/external_tools/735?launch_type=global_navigation&toolId=breakout-rooms-735";

function fmtMinutes(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const suffix = h < 12 ? "AM" : "PM";
  return m === 0 ? `${h12} ${suffix}` : `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function formatMinuteRange(startMin, endMin) {
  return `${fmtMinutes(startMin)} – ${fmtMinutes(endMin)}`;
}

/**
 * Compute busy intervals (classes, exams, saved bookings) and best free gaps on `dateKey`
 * within `[startHour, endHour]` (default 07:00..21:00). Ignores late-night homework DDL
 * timestamps (assignments >= 21:00 or non-event deadlines) so they do not block daytime study gaps.
 */
export function computeDayScheduleAndGaps(
  dues,
  dateKey,
  {
    timeZone = DEFAULT_TIME_ZONE,
    startHour = 7,
    endHour = 21,
    minGapMinutes = 60,
    enabledCourseIds = null,
    roomBookings = []
  } = {}
) {
  const dayStartMin = startHour * 60;
  const dayEndMin = endHour * 60;
  const busy = [];

  for (const item of Array.isArray(dues) ? dues : []) {
    if (!item || !item.dueAt) continue;
    if (enabledCourseIds && item.courseId && !enabledCourseIds.has(String(item.courseId))) continue;
    const isBlock = item.source === "calendar_event" || isRoutineScheduleItem(item);
    if (!isBlock) continue;

    const startParts = getDateTimePartsInTimeZone(item.dueAt, timeZone);
    if (!startParts || startParts.dateKey !== dateKey) continue;

    const sMin = startParts.hour * 60 + startParts.minute;
    let eMin = sMin + 60;
    if (item.endAt) {
      const endParts = getDateTimePartsInTimeZone(item.endAt, timeZone);
      if (endParts && endParts.dateKey === dateKey) {
        const parsedEnd = endParts.hour * 60 + endParts.minute;
        if (parsedEnd > sMin) eMin = parsedEnd;
      } else if (Date.parse(item.endAt) > Date.parse(item.dueAt)) {
        eMin = Math.min(24 * 60, sMin + Math.round((Date.parse(item.endAt) - Date.parse(item.dueAt)) / 60_000));
      }
    }

    const clippedStart = Math.max(dayStartMin, sMin);
    const clippedEnd = Math.min(dayEndMin, eMin);
    if (clippedEnd <= clippedStart) continue;

    busy.push({
      title: item.courseCode ? `${item.courseCode} · ${item.title}` : item.title,
      shortLabel: item.courseCode || item.title || "Busy",
      locationName: item.locationName || null,
      startMin: sMin,
      endMin: eMin,
      clippedStart,
      clippedEnd,
      isRoomBooking: false
    });
  }

  for (const b of Array.isArray(roomBookings) ? roomBookings : []) {
    if (!b || !b.startAt || !b.endAt) continue;
    const bKey = b.dateKey || getDateKeyInTimeZone(b.startAt, timeZone);
    if (bKey !== dateKey) continue;
    const sParts = getDateTimePartsInTimeZone(b.startAt, timeZone);
    const eParts = getDateTimePartsInTimeZone(b.endAt, timeZone);
    if (!sParts || !eParts) continue;
    const sMin = sParts.hour * 60 + sParts.minute;
    const eMin = Math.max(sMin + 60, eParts.hour * 60 + eParts.minute);
    const clippedStart = Math.max(dayStartMin, sMin);
    const clippedEnd = Math.min(dayEndMin, eMin);
    if (clippedEnd <= clippedStart) continue;
    busy.push({
      title: `Breakout Rm ${b.room}`,
      shortLabel: `Rm ${b.room}`,
      locationName: `Room ${b.room}`,
      startMin: sMin,
      endMin: eMin,
      clippedStart,
      clippedEnd,
      isRoomBooking: true
    });
  }

  busy.sort((a, b) => a.clippedStart - b.clippedStart || a.clippedEnd - b.clippedEnd);

  // Merge overlapping spans to locate clean free gaps
  const merged = [];
  for (const b of busy) {
    const last = merged[merged.length - 1];
    if (!last || b.clippedStart > last.end) {
      merged.push({ start: b.clippedStart, end: b.clippedEnd });
    } else if (b.clippedEnd > last.end) {
      last.end = b.clippedEnd;
    }
  }

  const gaps = [];
  let cursor = dayStartMin;
  for (const span of merged) {
    if (span.start - cursor >= minGapMinutes) {
      gaps.push({
        startMin: cursor,
        endMin: span.start,
        durationMin: span.start - cursor,
        startHour: Math.ceil(cursor / 60),
        endHour: Math.floor(span.start / 60),
        canFit2h: span.start - cursor >= 120,
        label: formatMinuteRange(cursor, span.start)
      });
    }
    if (span.end > cursor) cursor = span.end;
  }
  if (dayEndMin - cursor >= minGapMinutes) {
    gaps.push({
      startMin: cursor,
      endMin: dayEndMin,
      durationMin: dayEndMin - cursor,
      startHour: Math.ceil(cursor / 60),
      endHour: Math.floor(dayEndMin / 60),
      canFit2h: dayEndMin - cursor >= 120,
      label: formatMinuteRange(cursor, dayEndMin)
    });
  }

  return { busy, gaps };
}

/**
 * Compute an RFC-5545 / UTC ISO timestamp for a local dateKey + hour + minute in `timeZone`.
 * Resolves DST transitions accurately using Intl.DateTimeFormat!
 */
export function localDateHourToIso(dateKey, hour, minute = 0, timeZone = DEFAULT_TIME_ZONE) {
  const [y, m, d] = String(dateKey || "").split("-").map(Number);
  if (!y || !m || !d) return null;
  let guessMs = Date.UTC(y, m - 1, d, hour, minute, 0);
  // Two-pass fixed-point iteration resolves timezone + DST offset cleanly
  for (let i = 0; i < 2; i += 1) {
    const parts = getDateTimePartsInTimeZone(new Date(guessMs), timeZone);
    if (!parts) break;
    const shownUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, 0);
    const wantedUtc = Date.UTC(y, m - 1, d, hour, minute, 0);
    guessMs += wantedUtc - shownUtc;
  }
  return new Date(guessMs).toISOString();
}

export function formatTeamBookingMessage({ room, dateKey, startHour, durationHours = 2 }) {
  const cleanRoom = String(room || "").trim() || "TBD";
  const [y, m, d] = String(dateKey || "").split("-").map(Number);
  const dayStr =
    y && m && d
      ? new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(
          new Date(Date.UTC(y, m - 1, d))
        )
      : dateKey || "";
  const dur = Math.max(1, Math.min(4, Number(durationHours) || 2));
  const endHour = Number(startHour) + dur;
  return `Breakout Room ${cleanRoom} · ${dayStr} · ${formatMinuteRange(Number(startHour) * 60, endHour * 60)} (${dur}h)`;
}

/** Convert a saved room booking into a DueItem-shaped entry for Agenda & Calendar views. */
export function roomBookingToDueItem(booking) {
  if (!booking || !booking.startAt) return null;
  const room = String(booking.room || "TBD").trim();
  return {
    id: String(booking.id || `room-${booking.dateKey}-${booking.startHour}-${room}`),
    source: "calendar_event",
    courseId: "",
    courseCode: "Breakout",
    courseName: "Breakout Room Booking",
    termName: null,
    title: booking.note ? `Breakout Room ${room} — ${booking.note}` : `Breakout Room ${room}`,
    dueAt: booking.startAt,
    endAt: booking.endAt || null,
    locationName: `Room ${room}`,
    previousDueAt: null,
    dueChangedAt: null,
    unlockAt: null,
    lockAt: null,
    lockedForUser: false,
    lockExplanation: null,
    isNew: false,
    pointsPossible: null,
    submissionTypes: ["none"],
    isGroupTask: false,
    descriptionRawHtml: "",
    assignmentUrl: BREAKOUT_ROOMS_URL,
    courseContentUrl: BREAKOUT_ROOMS_URL,
    courseContentLabel: "Breakout Rooms",
    sessionModule: null,
    submittedAt: null,
    missing: false,
    late: false,
    excused: false,
    autoCompleted: false,
    isRoomBooking: true
  };
}

export function buildBookingIcs(booking, { now = new Date(), timeZone = DEFAULT_TIME_ZONE } = {}) {
  const item = roomBookingToDueItem(booking);
  if (!item) return "";
  return buildIcsCalendar([item], { now, timeZone });
}
