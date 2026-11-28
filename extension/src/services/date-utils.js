/**
 * Timezone-safe date bucketing & formatting utilities.
 *
 * Enforces AGENTS.md v1.1 Section 3 / C6:
 * - Default display timezone is "America/Toronto" (optional "system")
 * - ALL date bucketing uses Intl.DateTimeFormat(..., { timeZone }).formatToParts
 * - NEVER uses local Date.prototype.getDate() / getMonth() / getFullYear()
 * - Handles DST 23h/25h transitions (e.g. 2026-11-01, 2027-03-14) and T04:59:59Z boundaries cleanly
 */

export const DEFAULT_TIME_ZONE = "America/Toronto";

const formatterCache = new Map();

function getPartsFormatter(timeZone) {
  let fmt = formatterCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    });
    formatterCache.set(timeZone, fmt);
  }
  return fmt;
}

/**
 * Resolve `prefs.displayTimeZone` ("America/Toronto" | "system" | IANA string)
 * into a validated IANA timezone name.
 */
export function resolveTimeZone(pref = DEFAULT_TIME_ZONE) {
  let candidate = pref;
  if (!candidate || candidate === "system") {
    try {
      candidate = Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TIME_ZONE;
    } catch {
      candidate = DEFAULT_TIME_ZONE;
    }
  }
  try {
    getPartsFormatter(candidate);
    return candidate;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

function toValidDate(input) {
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }
  if (typeof input === "string" || typeof input === "number") {
    const d = new Date(input);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/**
 * Extract numeric calendar & wall-clock parts in the specified IANA timezone.
 */
export function getDateTimePartsInTimeZone(isoOrDate, timeZone = DEFAULT_TIME_ZONE) {
  const date = toValidDate(isoOrDate);
  if (!date) return null;

  const tz = resolveTimeZone(timeZone);
  const parts = getPartsFormatter(tz).formatToParts(date);
  const map = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }

  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  // Guard against engines returning "24" for midnight
  const hour = Number(map.hour) % 24;
  const minute = Number(map.minute);
  const second = Number(map.second);
  const dateKey = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  return { year, month, day, hour, minute, second, dateKey, timeZone: tz };
}

/**
 * Return "YYYY-MM-DD" calendar key for an instant in the specified timezone.
 */
export function getDateKeyInTimeZone(isoOrDate, timeZone = DEFAULT_TIME_ZONE) {
  const parts = getDateTimePartsInTimeZone(isoOrDate, timeZone);
  return parts ? parts.dateKey : null;
}

/**
 * Exact integer calendar day difference (dateKeyB - dateKeyA), completely immune
 * to DST 23-hour and 25-hour transitions.
 */
export function calendarDayDiff(dateKeyA, dateKeyB) {
  const [yA, mA, dA] = String(dateKeyA).split("-").map(Number);
  const [yB, mB, dB] = String(dateKeyB).split("-").map(Number);
  const utcA = Date.UTC(yA, mA - 1, dA);
  const utcB = Date.UTC(yB, mB - 1, dB);
  return Math.round((utcB - utcA) / 86_400_000);
}

/**
 * Shift a "YYYY-MM-DD" calendar key by `daysDelta` days (pure calendar math).
 */
export function addCalendarDays(dateKey, daysDelta) {
  const [y, m, d] = String(dateKey).split("-").map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + daysDelta));
  const yy = String(shifted.getUTCFullYear()).padStart(4, "0");
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(shifted.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/**
 * Compute a "YYYY-MM-DD" date offset from `now` in the target timezone (for Canvas API windows).
 */
export function formatDateIsoOffset(nowOrDate = new Date(), daysDelta = 0, timeZone = DEFAULT_TIME_ZONE) {
  const baseKey = getDateKeyInTimeZone(nowOrDate, timeZone);
  if (!baseKey) return null;
  return addCalendarDays(baseKey, daysDelta);
}

/**
 * Classify a DueItem's `dueAt` into timeline & calendar buckets using the target timezone.
 *
 * Returns:
 * - bucket: "no_due_date" | "overdue" | "today" | "tomorrow" | "this_week" | "later"
 * - calendarBucket: "no_due_date" | "past_day" | "today" | "tomorrow" | "upcoming"
 * - dayDiff: integer | null (calendar days from today in `timeZone`)
 * - dateKey: "YYYY-MM-DD" | null
 * - isPast: boolean
 */
export function classifyDueBucket(dueAtIso, nowOrIso = new Date(), timeZone = DEFAULT_TIME_ZONE) {
  if (!dueAtIso) {
    return {
      bucket: "no_due_date",
      calendarBucket: "no_due_date",
      dayDiff: null,
      dateKey: null,
      isPast: false
    };
  }

  const dueDate = toValidDate(dueAtIso);
  const nowDate = toValidDate(nowOrIso);
  if (!dueDate || !nowDate) {
    return {
      bucket: "no_due_date",
      calendarBucket: "no_due_date",
      dayDiff: null,
      dateKey: null,
      isPast: false
    };
  }

  const tz = resolveTimeZone(timeZone);
  const dueKey = getDateKeyInTimeZone(dueDate, tz);
  const todayKey = getDateKeyInTimeZone(nowDate, tz);
  const dayDiff = calendarDayDiff(todayKey, dueKey);
  const isPast = dueDate.getTime() < nowDate.getTime();

  let calendarBucket;
  if (dayDiff < 0) calendarBucket = "past_day";
  else if (dayDiff === 0) calendarBucket = "today";
  else if (dayDiff === 1) calendarBucket = "tomorrow";
  else calendarBucket = "upcoming";

  let bucket;
  if (isPast) {
    bucket = "overdue";
  } else if (dayDiff <= 0) {
    bucket = "today";
  } else if (dayDiff === 1) {
    bucket = "tomorrow";
  } else if (dayDiff <= 7) {
    bucket = "this_week";
  } else {
    bucket = "later";
  }

  return {
    bucket,
    calendarBucket,
    dayDiff,
    dateKey: dueKey,
    isPast
  };
}
