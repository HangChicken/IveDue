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
