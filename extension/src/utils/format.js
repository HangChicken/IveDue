/**
 * Pure, DOM-free view-model helpers for the UI layer.
 * All calendar math goes through M1 date-utils (Intl + explicit timeZone) — never local getDate().
 */

import {
  DEFAULT_TIME_ZONE,
  addCalendarDays,
  calendarDayDiff,
  classifyDueBucket,
  getDateKeyInTimeZone,
  resolveTimeZone
} from "../services/date-utils.js";
import { computeEffectiveCompleted } from "../services/storage-manager.js";
import {
  classifyCalendarEvent,
  isPastNonSubmittable,
  isRoutineScheduleItem,
  resolveEnabledCourseIdSet
} from "./due-rules.js";
import { roomBookingToDueItem } from "./breakout-utils.js";

const fmtCache = new Map();
function fmt(timeZone, options) {
  const key = `${timeZone}|${JSON.stringify(options)}`;
  let f = fmtCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone, ...options });
    fmtCache.set(key, f);
  }
  return f;
}

function toDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "9073-Digital Essentials 1" → "Digital Essentials 1": the course chip already shows the number. */
export function courseTitle(name) {
  return String(name || "").replace(/^\d{4}[A-Z]?\s*-\s*/, "");
}

export function resolveDisplayTimeZone(pref) {
  return resolveTimeZone(pref || DEFAULT_TIME_ZONE);
}

/** "Sun, Nov 29 · 11:59 PM" */
export function formatDueDateTime(iso, timeZone = DEFAULT_TIME_ZONE) {
  const d = toDate(iso);
  if (!d) return "";
  const tz = resolveTimeZone(timeZone);
  const date = fmt(tz, { weekday: "short", month: "short", day: "numeric" }).format(d);
  return `${date} · ${formatTime(iso, tz)}`;
}

/** "11:59 PM" */
export function formatTime(iso, timeZone = DEFAULT_TIME_ZONE) {
  const d = toDate(iso);
  if (!d) return "";
  return fmt(resolveTimeZone(timeZone), { hour: "numeric", minute: "2-digit" }).format(d);
}

/**
 * Format an event start/end time range in `timeZone`.
 * Returns `{ text, hasRange }` so callers know whether a "Starts " prefix is needed.
 */
export function formatEventTimeRange(startIso, endIso, timeZone = DEFAULT_TIME_ZONE, { compact = false } = {}) {
  const start = toDate(startIso);
  if (!start) return { text: "", hasRange: false };
  const tz = resolveTimeZone(timeZone);
  const end = toDate(endIso);
  const sameDayRange =
    end !== null &&
    end.getTime() > start.getTime() &&
    getDateKeyInTimeZone(start, tz) === getDateKeyInTimeZone(end, tz);

  if (sameDayRange) {
    const range = `${formatTime(startIso, tz)} – ${formatTime(endIso, tz)}`;
    if (compact) return { text: range, hasRange: true };
    const date = fmt(tz, { weekday: "short", month: "short", day: "numeric" }).format(start);
    return { text: `${date} · ${range}`, hasRange: true };
  }

  if (end !== null && end.getTime() > start.getTime()) {
    const startShort = formatShortDate(startIso, tz);
    const endShort = formatShortDate(endIso, tz);
    if (compact) {
      return { text: `${startShort} – ${endShort}`, hasRange: true };
    }
    return {
      text: `${startShort}, ${formatTime(startIso, tz)} – ${endShort}, ${formatTime(endIso, tz)}`,
      hasRange: true
    };
  }

  return {
    text: compact ? formatTime(startIso, tz) : formatDueDateTime(startIso, tz),
    hasRange: false
  };
}

/** "Nov 29" */
export function formatShortDate(iso, timeZone = DEFAULT_TIME_ZONE) {
  const d = toDate(iso);
  if (!d) return "";
  return fmt(resolveTimeZone(timeZone), { month: "short", day: "numeric" }).format(d);
}

/** "EST" / "EDT" / "GMT+8" for the given instant */
export function timeZoneShortName(timeZone = DEFAULT_TIME_ZONE, at = new Date()) {
  const tz = resolveTimeZone(timeZone);
  const part = fmt(tz, { timeZoneName: "short" })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName");
  return part ? part.value : tz;
}

/** Calendar-date heading from a "YYYY-MM-DD" key: "Sunday, November 29" */
export function formatDayHeading(dateKey, { withYear = false } = {}) {
  const [y, m, d] = String(dateKey).split("-").map(Number);
  const opts = { weekday: "long", month: "long", day: "numeric" };
  if (withYear) opts.year = "numeric";
  return fmt("UTC", opts).format(new Date(Date.UTC(y, m - 1, d)));
}

/** "November 2026" */
export function formatMonthTitle(year, month) {
  return fmt("UTC", { month: "long", year: "numeric" }).format(new Date(Date.UTC(year, month - 1, 1)));
}

/**
 * Human relative urgency, e.g. "in 45 min", "in 6h", "tomorrow", "in 3 days", "2h ago", "3 days ago".
 * Day granularity is calendar-based in `timeZone`.
 */
export function formatRelative(iso, now = new Date(), timeZone = DEFAULT_TIME_ZONE) {
  const d = toDate(iso);
  if (!d) return "";
  const diffMs = d.getTime() - now.getTime();
  const cls = classifyDueBucket(iso, now, timeZone);
  const absMin = Math.round(Math.abs(diffMs) / 60_000);
  if (diffMs >= 0) {
    if (absMin < 60) return `in ${Math.max(absMin, 1)} min`;
    if (cls.dayDiff === 0) return `in ${Math.round(absMin / 60)}h`;
    if (cls.dayDiff === 1) return "tomorrow";
    return `in ${cls.dayDiff} days`;
  }
  if (absMin < 60) return `${Math.max(absMin, 1)} min ago`;
  // Same calendar day (incl. 25h DST fall-back days) → hours, never "0 days ago"
  if (absMin < 24 * 60 || cls.dayDiff === 0) return `${Math.round(absMin / 60)}h ago`;
  const days = Math.abs(cls.dayDiff);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

export { resolveEnabledCourseIdSet };

/**
 * Enabled course set for UI filtering.
 * Supports legacy `enabledCourseIds` array as well as dynamic `defaultEnabled` + `courseOverrides`.
 * Returns null when no catalog is known yet (show everything).
 */
export function getEnabledCourseIdSet(courses, enabledCourseIds, courseOverrides = null) {
  return resolveEnabledCourseIdSet(courses, enabledCourseIds, courseOverrides);
}

export const AGENDA_SECTIONS = Object.freeze([
  { key: "overdue", label: "Overdue" },
  { key: "today", label: "Today" },
  { key: "tomorrow", label: "Tomorrow" },
  { key: "this_week", label: "Next 7 days" },
  { key: "later", label: "Later" }
]);

/**
 * Build the Agenda view-model.
 * effectiveCompleted is computed here at render time — never stored.
 */
export function buildDueModel({
  dues = [],
  roomBookings = [],
  manualOverrides = {},
  now = new Date(),
  timeZone = DEFAULT_TIME_ZONE,
  enabledCourseIds = null
} = {}) {
  const tz = resolveTimeZone(timeZone);
  const entries = [];
  const combinedItems = [
    ...(Array.isArray(dues) ? dues : []),
    ...(Array.isArray(roomBookings) ? roomBookings.map(roomBookingToDueItem).filter(Boolean) : [])
  ];
  for (const item of combinedItems) {
    if (!item || typeof item.id !== "string") continue;
    // Personal planner notes & room bookings carry courseId "" and are never filtered by course prefs.
    if (enabledCourseIds && item.courseId && !enabledCourseIds.has(String(item.courseId))) continue;
    const completed = computeEffectiveCompleted(item, manualOverrides);
    const cls = classifyDueBucket(item.dueAt, now, tz);
    const isManual = Object.prototype.hasOwnProperty.call(manualOverrides || {}, item.id);
    const isPast = !completed && isPastNonSubmittable(item, now);
    const eventKind = classifyCalendarEvent(item);
    const isClassSession = isRoutineScheduleItem(item);
    entries.push({ item, completed, isManual, isPast, eventKind, isClassSession, cls });
  }

  const byKey = Object.fromEntries(AGENDA_SECTIONS.map((s) => [s.key, []]));
  const noDue = [];
  const completed = [];
  const past = [];
  for (const e of entries) {
    if (e.completed) completed.push(e);
    else if (e.cls.bucket === "no_due_date") noDue.push(e);
    else if (e.isPast) past.push(e);
    else byKey[e.cls.bucket].push(e);
  }

  const asc = (a, b) => Date.parse(a.item.dueAt) - Date.parse(b.item.dueAt);
  for (const list of Object.values(byKey)) list.sort(asc);
  noDue.sort((a, b) => String(a.item.courseCode).localeCompare(String(b.item.courseCode)) || String(a.item.title).localeCompare(String(b.item.title)));
  past.sort((a, b) => Date.parse(b.item.dueAt) - Date.parse(a.item.dueAt));
  completed.sort((a, b) => {
    const da = a.item.dueAt ? Date.parse(a.item.dueAt) : -Infinity;
    const db = b.item.dueAt ? Date.parse(b.item.dueAt) : -Infinity;
    return db - da;
  });

  const sections = AGENDA_SECTIONS.map((s) => ({ ...s, entries: byKey[s.key] }));
  const soonWindow = [...byKey.overdue, ...byKey.today, ...byKey.tomorrow, ...byKey.this_week];
  const openDated = [...soonWindow, ...byKey.later];
  const urgent = soonWindow.filter((e) => !e.isClassSession).length;
  const upcomingClasses = soonWindow.filter((e) => e.isClassSession).length;
  const upcomingExams = soonWindow.filter((e) => e.eventKind === "exam").length;
  const totalClasses = openDated.filter((e) => e.isClassSession).length;
  const totalTasks = openDated.filter((e) => !e.isClassSession).length;
  return {
    entries,
    sections,
    noDue,
    past,
    completed,
    counts: {
      total: entries.length,
      open: entries.length - completed.length - past.length,
      urgent,
      upcomingClasses,
      upcomingExams,
      totalClasses,
      totalTasks,
      overdue: byKey.overdue.length,
      noDue: noDue.length,
      past: past.length,
      completed: completed.length
    }
  };
}

export function filterEntries(entries, filter = "all") {
  if (!Array.isArray(entries)) return [];
  if (filter === "tasks") return entries.filter((e) => !e.isClassSession);
  if (filter === "classes") return entries.filter((e) => e.isClassSession);
  return entries;
}

/** lockAt / unlockAt messaging. Returns null or { tone: "locked"|"warn"|"muted", text } */
export function getLockInfo(item, now = new Date(), timeZone = DEFAULT_TIME_ZONE) {
  if (!item) return null;
  const unlock = toDate(item.unlockAt);
  if (unlock && unlock.getTime() > now.getTime()) {
    return { tone: "muted", text: `Opens ${formatDueDateTime(item.unlockAt, timeZone)}` };
  }
  const lock = toDate(item.lockAt);
  if (!lock) return null;
  const due = toDate(item.dueAt);
  const nowMs = now.getTime();
  if (lock.getTime() <= nowMs) {
    return { tone: "locked", text: `Closed ${formatDueDateTime(item.lockAt, timeZone)}` };
  }
  if (due && Math.abs(lock.getTime() - due.getTime()) < 60_000) {
    return { tone: "muted", text: "Hard deadline · no late submissions" };
  }
  if (due && due.getTime() <= nowMs) {
    return { tone: "warn", text: `Late submissions until ${formatDueDateTime(item.lockAt, timeZone)}` };
  }
  const soon = lock.getTime() - nowMs < 48 * 3_600_000;
  return { tone: soon ? "warn" : "muted", text: `Closes ${formatDueDateTime(item.lockAt, timeZone)}` };
}

/** DDL-changed info for the badge, or null. */
export function getDdlChangeInfo(item, timeZone = DEFAULT_TIME_ZONE) {
  if (!item || !item.dueChangedAt) return null;
  const from = item.previousDueAt ? formatDueDateTime(item.previousDueAt, timeZone) : "no due date";
  const to = item.dueAt ? formatDueDateTime(item.dueAt, timeZone) : "no due date";
  return { from, to, text: item.dueAt ? `Moved from ${from}` : "Due date removed" };
}

const SUBMISSION_LABELS = Object.freeze({
  online_upload: "File upload",
  online_text_entry: "Text entry",
  online_url: "Website URL",
  media_recording: "Media",
  student_annotation: "Annotation",
  online_quiz: "Quiz",
  external_tool: "External tool",
  discussion_topic: "Discussion",
  on_paper: "On paper",
  none: "No submission",
  not_graded: "Not graded",
  wiki_page: "Page"
});

export function submissionTypeLabels(types) {
  if (!Array.isArray(types)) return [];
  const out = [];
  for (const t of types) {
    if (typeof t !== "string" || !t) continue;
    const label = SUBMISSION_LABELS[t] || t.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
    if (!out.includes(label)) out.push(label);
  }
  return out;
}

const SOURCE_LABELS = Object.freeze({
  assignment: null,
  calendar_event: "Event",
  planner_note: "Note",
  wiki_page: "Page",
  discussion_topic: "Discussion"
});

const EVENT_BADGE_MAP = Object.freeze({
  exam: { label: "Exam", tone: "exam" },
  class: { label: "Class", tone: "subtle" },
  office_hours: { label: "Office Hours", tone: "neutral" },
  review: { label: "Review", tone: "neutral" },
  presentation: { label: "Presentation", tone: "accent" },
  event: { label: "Event", tone: "neutral" }
});

export function sourceLabel(source) {
  return SOURCE_LABELS[source] ?? null;
}

export function eventBadgeInfo(item) {
  if (!item) return null;
  if (item.source === "calendar_event") {
    const kind = classifyCalendarEvent(item) || "event";
    return EVENT_BADGE_MAP[kind] || EVENT_BADGE_MAP.event;
  }
  const src = sourceLabel(item.source);
  return src ? { label: src, tone: "neutral" } : null;
}

const OPEN_LABEL_BY_SOURCE = Object.freeze({
  assignment: { label: "Open assignment", shortLabel: "Open" },
  calendar_event: { label: "Open in Calendar", shortLabel: "Calendar" },
  wiki_page: { label: "Open page", shortLabel: "Page" },
  discussion_topic: { label: "Open discussion", shortLabel: "Open" },
  planner_note: { label: "Open in Canvas", shortLabel: "Open" }
});

const EVENT_LINK_PRIORITY = Object.freeze({
  page: 1,
  assignment: 2,
  tool: 3,
  module: 4,
  file: 5,
  canvas: 6
});

const BARE_COURSE_HOME_RE = /^\/courses\/[^/]+\/?$/i;
const CALENDAR_PATH_RE = /^\/calendar(?:\/|$)/i;

/**
 * Resolve the best single-click jump destination for a DueItem.
 * For `calendar_event` items whose sanitized description contains a direct Canvas content link
 * (e.g. a Session Page or Modules link), jump straight there instead of forcing an extra hop
 * through the Canvas Calendar popup. Events without content links stay on Canvas Calendar.
 */
export function pickBestEventLink(item, sanitizedLinks = []) {
  const fallbackMeta = OPEN_LABEL_BY_SOURCE[item?.source] || { label: "Open in Canvas", shortLabel: "Open" };
  const fallbackUrl = item?.assignmentUrl || "";

  if (!item || item.source !== "calendar_event") {
    return {
      url: fallbackUrl,
      label: fallbackMeta.label,
      shortLabel: fallbackMeta.shortLabel,
      isDirectContent: false,
      isCalendarFallback: false
    };
  }

  const eventKind = classifyCalendarEvent(item);
  const isClass = eventKind === "class";
  let best = null;
  let bestRank = Infinity;

  for (const link of Array.isArray(sanitizedLinks) ? sanitizedLinks : []) {
    if (!link || typeof link.href !== "string" || !link.href) continue;
    if (link.href === fallbackUrl) continue;
    const rank = EVENT_LINK_PRIORITY[link.kind];
    if (!rank || rank >= bestRank) continue;

    let parsed;
    try {
      parsed = new URL(link.href);
    } catch {
      continue;
    }
    if (parsed.protocol !== "https:" || parsed.hostname !== "learn.ivey.ca") continue;
    if (CALENDAR_PATH_RE.test(parsed.pathname)) continue;
    if (BARE_COURSE_HOME_RE.test(parsed.pathname)) continue;

    best = link;
    bestRank = rank;
    if (bestRank === 1) break;
  }

  // If no direct Page/Assignment/Tool link was embedded in the description, prefer the exact
  // matched Session Module anchor (#context_module_<id>) over a generic /modules or /calendar jump!
  if (bestRank > 3 && item.sessionModule?.moduleUrl) {
    const sNum = item.sessionModule.sessionNumber;
    return {
      url: item.sessionModule.moduleUrl,
      label: sNum ? `Open Session #${sNum}` : "Open Session Module",
      shortLabel: sNum ? `Session #${sNum}` : "Session",
      isDirectContent: true,
      isCalendarFallback: false
    };
  }

  if (!best) {
    return {
      url: fallbackUrl,
      label: "Open in Calendar",
      shortLabel: "Calendar",
      isDirectContent: false,
      isCalendarFallback: true
    };
  }

  switch (best.kind) {
    case "page":
      return {
        url: best.href,
        label: isClass ? "Open session page" : "Open page",
        shortLabel: isClass ? "Session" : "Page",
        isDirectContent: true,
        isCalendarFallback: false
      };
    case "assignment":
      return {
        url: best.href,
        label: "Open assignment",
        shortLabel: "Assignment",
        isDirectContent: true,
        isCalendarFallback: false
      };
    case "tool":
      return {
        url: best.href,
        label: isClass ? "Open session content" : "Open tool",
        shortLabel: isClass ? "Session" : "Open",
        isDirectContent: true,
        isCalendarFallback: false
      };
    case "module":
      return {
        url: best.href,
        label: "Open Modules",
        shortLabel: "Modules",
        isDirectContent: true,
        isCalendarFallback: false
      };
    case "file":
      return {
        url: best.href,
        label: "Open file",
        shortLabel: "File",
        isDirectContent: true,
        isCalendarFallback: false
      };
    default:
      return {
        url: best.href,
        label: "Open in Canvas",
        shortLabel: "Open",
        isDirectContent: true,
        isCalendarFallback: false
      };
  }
}

export function formatPoints(points) {
  if (typeof points !== "number" || !Number.isFinite(points)) return "";
  const n = Number.isInteger(points) ? String(points) : points.toFixed(1).replace(/\.0$/, "");
  return `${n} pt${points === 1 ? "" : "s"}`;
}

export function courseBadgeText(item) {
  const code = String(item?.courseCode || "").trim();
  return code || String(item?.courseName || "Course").trim();
}

/** Deterministic 0..7 accent slot for a course id (stable across sessions). */
export function courseColorSlot(courseId) {
  let h = 0;
  for (const ch of String(courseId)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 8;
}

/** { year, month } of a "YYYY-MM-DD" key */
export function monthOfDateKey(dateKey) {
  const [year, month] = String(dateKey).split("-").map(Number);
  return { year, month };
}

export function shiftMonth(year, month, delta) {
  const idx = year * 12 + (month - 1) + delta;
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 };
}

/**
 * Month grid of whole weeks (5 or 6 rows × 7) as "YYYY-MM-DD" keys. Pure calendar math.
 * weekStartsOn: 0 = Sunday, 1 = Monday.
 */
export function buildMonthGrid(year, month, { weekStartsOn = 0 } = {}) {
  const firstKey = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01`;
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const lead = (firstDow - weekStartsOn + 7) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const rows = Math.ceil((lead + daysInMonth) / 7);
  const start = addCalendarDays(firstKey, -lead);
  const weeks = [];
  for (let r = 0; r < rows; r++) {
    const week = [];
    for (let c = 0; c < 7; c++) {
      const dateKey = addCalendarDays(start, r * 7 + c);
      const [, m, d] = dateKey.split("-").map(Number);
      week.push({ dateKey, day: d, inMonth: m === month });
    }
    weeks.push(week);
  }
  return weeks;
}

export function weekdayLabels({ weekStartsOn = 0 } = {}) {
  const base = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return [...base.slice(weekStartsOn), ...base.slice(0, weekStartsOn)];
}

/** Group dated entries by their dateKey in the display timezone. */
export function groupEntriesByDateKey(entries) {
  const map = new Map();
  for (const e of entries || []) {
    const key = e?.cls?.dateKey;
    if (!key) continue;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(e);
  }
  for (const list of map.values()) list.sort((a, b) => Date.parse(a.item.dueAt) - Date.parse(b.item.dueAt));
  return map;
}

export function todayKey(now = new Date(), timeZone = DEFAULT_TIME_ZONE) {
  return getDateKeyInTimeZone(now, resolveTimeZone(timeZone));
}

export function daysBetweenKeys(a, b) {
  return calendarDayDiff(a, b);
}

/** Announcements to show: enabled courses, newest first, capped. */
export function selectAnnouncements(announcements, enabledCourseIds, { limit = 8 } = {}) {
  const list = (Array.isArray(announcements) ? announcements : []).filter(
    (a) => a && (!enabledCourseIds || enabledCourseIds.has(String(a.courseId)))
  );
  list.sort((a, b) => (Date.parse(b.postedAt) || 0) - (Date.parse(a.postedAt) || 0));
  return list.slice(0, limit);
}

export function formatScoreBadge(item) {
  if (!item) return "";
  if (typeof item.score === "number" && Number.isFinite(item.score)) {
    const s = Number.isInteger(item.score) ? String(item.score) : item.score.toFixed(1).replace(/\.0$/, "");
    if (typeof item.pointsPossible === "number" && Number.isFinite(item.pointsPossible) && item.pointsPossible > 0) {
      const p = Number.isInteger(item.pointsPossible)
        ? String(item.pointsPossible)
        : item.pointsPossible.toFixed(1).replace(/\.0$/, "");
      return `${s} / ${p}`;
    }
    return `${s} pts`;
  }
  if (typeof item.grade === "string" && item.grade.trim()) return item.grade.trim();
  return "";
}

/**
 * Select unified notifications (grades, DDL changes, announcements, Inbox messages).
 * Falls back gracefully to `announcements` if `term.notifications` hasn't populated yet.
 */
export function selectNotifications(
  notifications,
  announcementsFallback,
  enabledCourseIds,
  seenNotificationIds = {},
  { category = "all", limit = 40 } = {}
) {
  let base = Array.isArray(notifications) && notifications.length ? notifications : null;
  if (!base && Array.isArray(announcementsFallback) && announcementsFallback.length) {
    base = announcementsFallback.map((a) => ({
      id: `notif-ann-${a.courseId || ""}-${String(a.id || "").replace(/^ann-/, "")}`,
      category: "announcement",
      courseId: String(a.courseId || ""),
      courseCode: a.courseCode || "Course",
      title: a.title || "Announcement",
      createdAt: a.postedAt || null,
      url: a.url || "",
      unread: a.readState === "unread",
      isUrgent: Boolean(a.isUrgentKeyword),
      authorName: a.authorName || null,
      score: null,
      pointsPossible: null,
      grade: null,
      bodyRawHtml: typeof a.messageRawHtml === "string" ? a.messageRawHtml : ""
    }));
  }

  const seen = seenNotificationIds && typeof seenNotificationIds === "object" ? seenNotificationIds : {};
  const allowed = (Array.isArray(base) ? base : [])
    .filter((n) => n && (!n.courseId || !enabledCourseIds || enabledCourseIds.has(String(n.courseId))))
    .map((n) => ({
      ...n,
      effectiveUnread: Boolean(n.unread && !seen[n.id])
    }));

  allowed.sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));

  const counts = {
    all: allowed.length,
    unread: allowed.filter((n) => n.effectiveUnread).length,
    grade: allowed.filter((n) => n.category === "grade").length,
    feedback: allowed.filter((n) => n.category === "feedback").length,
    ddl: allowed.filter((n) => n.category === "ddl").length,
    announcement: allowed.filter((n) => n.category === "announcement").length,
    inbox: allowed.filter((n) => n.category === "inbox").length
  };

  const filtered =
    category && category !== "all" ? allowed.filter((n) => n.category === category) : allowed;

  return {
    items: filtered.slice(0, limit),
    allItems: allowed,
    counts
  };
}

export function formatSyncAge(iso, now = new Date()) {
  const d = toDate(iso);
  if (!d) return "Never synced";
  const min = Math.round((now.getTime() - d.getTime()) / 60_000);
  if (min < 1) return "Synced just now";
  if (min < 60) return `Synced ${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `Synced ${h}h ago`;
  return `Synced ${Math.round(h / 24)}d ago`;
}
