/**
 * Shared, dependency-free due rules (safe to import from the Service Worker too).
 *
 * Steve's decision (Handoff #008, P1-A): a dated item whose time has passed and that
 * cannot be submitted online is NOT overdue. It goes to a collapsed "Past" section and
 * never counts toward urgent/badge totals.
 *   - non-assignment sources: calendar_event, wiki_page, planner_note, (ungraded) discussion_topic
 *   - assignments whose submissionTypes ⊆ {"none", "on_paper"}
 */

const NON_SUBMITTABLE_TYPES = new Set(["none", "on_paper", "not_graded"]);

const OFFICE_HOURS_RE = /\boffice\s*hours?\b/i;
const REVIEW_EVENT_RE = /\b(review\s*session|exam\s+review|mid[- ]?term\s+review|q\s*&\s*a|help\s*session)\b/i;
const EXAM_EVENT_RE = /\b(?:final|mid[- ]?term)?\s*exam(?:ination)?s?\b|\bmid[- ]?term\b|\bin-class\s+(?:test|exam|assessment)\b|\bquiz(?:zes)?\b/i;
const PRESENTATION_EVENT_RE = /\bpresentation\b|\bpitch\b|\bcase\s+comp(?:etition)?\b/i;
const DEADLINE_HINT_RE = /\b(due|deadline|submission|hand[- ]?in|deliverable)\b/i;
const CLASS_EVENT_RE = /\(\s*session\s*\d+\b|\bsession\s*#?\d+\b|\blecture\s*\d*\b|\bclass\s+\d+\b|\bseminar\b|\btutorial\b|\blab\s*\d*\b/i;

const ROUTINE_SCHEDULE_KINDS = new Set(["class", "office_hours", "review"]);

export function isNonSubmittable(item) {
  if (!item) return false;
  if (item.source && item.source !== "assignment") return true;
  const types = Array.isArray(item.submissionTypes) ? item.submissionTypes : [];
  return types.length === 0 || types.every((t) => NON_SUBMITTABLE_TYPES.has(t));
}

/** True when `item.dueAt` is in the past and the item can't be submitted. */
export function isPastNonSubmittable(item, now = new Date()) {
  if (!item || !item.dueAt) return false;
  const due = Date.parse(item.dueAt);
  if (!Number.isFinite(due)) return false;
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  return due < nowMs && isNonSubmittable(item);
}

/**
 * Fine-grained subtype for `calendar_event` items based on title.
 * Urgent/graded items (exams, presentations, deadline reminders) are checked before routine classes
 * so events like "Session 5 - Group Presentation" or "Class Contribution Reflection Due" are never
 * silenced as routine classes.
 * Returns null for non-calendar items, or: "exam" | "class" | "office_hours" | "review" | "presentation" | "event".
 */
export function classifyCalendarEvent(item) {
  if (!item || item.source !== "calendar_event") return null;
  const title = String(item.title || "").trim();
  if (!title) return "event";
  if (OFFICE_HOURS_RE.test(title)) return "office_hours";
  if (REVIEW_EVENT_RE.test(title)) return "review";
  if (EXAM_EVENT_RE.test(title)) return "exam";
  if (PRESENTATION_EVENT_RE.test(title)) return "presentation";
  if (DEADLINE_HINT_RE.test(title)) return "event";
  if (CLASS_EVENT_RE.test(title)) return "class";
  return "event";
}

/**
 * Routine schedule items (class sessions, office hours, review sessions) belong on the
 * timeline/calendar for quick access, but should not inflate "due soon" / toolbar badge counts.
 * Exams, presentations, generic events, and all assignments still count.
 */
export function isRoutineScheduleItem(item) {
  const kind = classifyCalendarEvent(item);
  return kind !== null && ROUTINE_SCHEDULE_KINDS.has(kind);
}

/**
 * Shared enabled-course resolution for UI, Service Worker badge, and SyncService:
 * - Always excludes `accessRestricted` courses
 * - Legacy explicit `enabledCourseIds` array wins when present
 * - Otherwise starts from `defaultEnabled` and applies per-course `courseOverrides` (`true`/`false`)
 *   so new-term courses automatically enable when a new semester begins.
 */
export function resolveEnabledCourseIdSet(courses, enabledCourseIds, courseOverrides = null) {
  const list = Array.isArray(courses) ? courses : [];
  const restricted = new Set(
    list.filter((c) => c && c.accessRestricted).map((c) => String(c.id))
  );
  if (Array.isArray(enabledCourseIds)) {
    return new Set(enabledCourseIds.map(String).filter((id) => !restricted.has(id)));
  }
  if (list.length === 0) return null;

  const overrides =
    courseOverrides && typeof courseOverrides === "object" ? courseOverrides : {};
  const enabled = new Set();
  for (const c of list) {
    if (!c || c.id == null || c.accessRestricted) continue;
    const id = String(c.id);
    if (Object.prototype.hasOwnProperty.call(overrides, id)) {
      if (overrides[id] === true) enabled.add(id);
    } else if (c.defaultEnabled) {
      enabled.add(id);
    }
  }
  return enabled;
}
