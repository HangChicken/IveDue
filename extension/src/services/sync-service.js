/**
 * Canvas Sync Service (SW-only orchestrator — AGENTS.md v1.1 Sections 2 & 3)
 *
 * Implements:
 * - Single-flight in-flight Promise deduplication
 * - Sync TTL (5 min) + per-course /tabs TTL (24 h)
 * - Multi-account isolation via storageManager.ensureOwnerUser
 * - Safe handling of access_restricted_by_date courses + smart defaultEnabled filtering
 * - Per-course Promise.allSettled with max concurrency = 4
 * - Adaptive /tabs resolution (/session\s*summar/i -> modules -> syllabus -> home)
 * - assignment_groups primary mapping + strict autoCompleted formula (0-score missing safe!)
 * - planner/items strict deduplication (drops announcement/assignment/quiz/graded-discussion)
 * - Announcements mapping with readState & urgent keyword highlighting
 * - Atomic lifecycle reconciliation (isNew baseline/24h expiry + DDL Changed + acks)
 * - Zero cache loss on SessionExpiredError / OfflineError
 */

import {
  CANVAS_ORIGIN,
  SessionExpiredError,
  OfflineError,
  CanvasPermissionError,
  absolutizeCanvasUrl
} from "../api/canvas-client.js";
import { DEFAULT_TIME_ZONE, formatDateIsoOffset } from "./date-utils.js";
import { STORAGE_KEYS } from "./storage-manager.js";

export const DEFAULT_SYNC_TTL_MS = 5 * 60 * 1000;
export const DEFAULT_TABS_TTL_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_MODULES_TTL_MS = 6 * 60 * 60 * 1000;
export const NEW_ITEM_WINDOW_MS = 24 * 60 * 60 * 1000;
export const MAX_CONCURRENCY = 4;

export const SHELL_COURSE_RE =
  /\b(career|community|conference|orientation|advising|student\s*life|alumni)\b/i;

export const SESSION_SUMMARY_RE = /session\s*summar/i;

export const URGENT_ANNOUNCEMENT_RE =
  /due|exam|extension|extended|clarification|deadline|submit/i;

const NON_SUBMITTABLE_TYPES = new Set(["none", "on_paper"]);
const ALLOWED_PLANNER_SUPPLEMENT_TYPES = new Set([
  "calendar_event",
  "planner_note",
  "wiki_page",
  "discussion_topic"
]);

/**
 * Locked `autoCompleted` formula (AGENTS.md Section 3):
 * Prevents 0-score Missing false positives (`workflow_state === "graded" && missing === true`).
 */
export function computeAutoCompleted({
  excused = false,
  submittedAt = null,
  workflowState = null,
  missing = false,
  plannerMarkedComplete = false
} = {}) {
  return Boolean(
    excused ||
      submittedAt != null ||
      workflowState === "submitted" ||
      workflowState === "pending_review" ||
      (workflowState === "graded" && !missing) ||
      plannerMarkedComplete === true
  );
}

/**
 * True when an assignment has no online submission mechanism (only `none` / `on_paper` or empty).
 * Such items must NEVER be flagged `missing: true` in DueItem.
 */
export function isNonSubmittableOnly(submissionTypes) {
  if (!Array.isArray(submissionTypes) || submissionTypes.length === 0) return true;
  return submissionTypes.every((t) => NON_SUBMITTABLE_TYPES.has(String(t)));
}

/**
 * Adaptive course content hub resolution (`/courses/:id/tabs`):
 * Priority: label matching /session\s*summar/i -> id === "modules" -> id === "syllabus" -> id === "home".
 * Always resolves relative `html_url` against `origin`.
 */
export function resolveContentTab(tabs, courseId, origin = CANVAS_ORIGIN) {
  const cid = encodeURIComponent(String(courseId));
  const fallbackUrl = absolutizeCanvasUrl(`/courses/${cid}`, origin);

  if (!Array.isArray(tabs) || tabs.length === 0) {
    return { url: fallbackUrl, label: "Course Home" };
  }

  const visibleTabs = tabs.filter((t) => t && t.hidden !== true);

  const sessionSummary = visibleTabs.find((t) =>
    SESSION_SUMMARY_RE.test(String(t.label || ""))
  );
  if (sessionSummary) {
    return {
      url: absolutizeCanvasUrl(sessionSummary.html_url, origin) || fallbackUrl,
      label: "Session Summary"
    };
  }

  const modules = visibleTabs.find((t) => String(t.id || "").toLowerCase() === "modules");
  if (modules) {
    return {
      url: absolutizeCanvasUrl(modules.html_url, origin) || fallbackUrl,
      label: "Modules"
    };
  }

  const syllabus = visibleTabs.find((t) => String(t.id || "").toLowerCase() === "syllabus");
  if (syllabus) {
    return {
      url: absolutizeCanvasUrl(syllabus.html_url, origin) || fallbackUrl,
      label: "Syllabus"
    };
  }

  const home = visibleTabs.find((t) => String(t.id || "").toLowerCase() === "home");
  if (home) {
    return {
      url: absolutizeCanvasUrl(home.html_url, origin) || fallbackUrl,
      label: "Course Home"
    };
  }

  return { url: fallbackUrl, label: "Course Home" };
}

const LEADING_SESSION_RE = /^\s*session\s*#?\s*(\d+)\b/i;
const INLINE_SESSION_RE = /\bsession\s*#?\s*(\d+)\b/i;
const MULTI_SESSIONS_RE = /\bsessions\s*#?\s*\d+\s*(?:&|and|-|–)/i;
const TRAILING_MODULE_DATE_RE =
  /\s*\((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:,?\s*\d{4})?\)\s*$/i;
const END_MARKER_ITEM_RE = /^\s*end\s*:/i;

/**
 * Extract single session number (e.g. "Session 10" or "Session #2") from an event or module title.
 * Returns integer >= 1 or null.
 */
export function extractSessionNumber(text, { leadingOnly = false } = {}) {
  if (typeof text !== "string" || !text) return null;
  if (MULTI_SESSIONS_RE.test(text)) return null;
  const match = leadingOnly ? text.match(LEADING_SESSION_RE) : text.match(INLINE_SESSION_RE);
  if (!match) return null;
  const num = Number.parseInt(match[1], 10);
  return Number.isFinite(num) && num >= 1 ? num : null;
}

function extractModuleTopic(rawName) {
  const cleaned = String(rawName || "")
    .replace(/^\s*session\s*#?\s*\d+\s*[:\-–—]?\s*/i, "")
    .replace(TRAILING_MODULE_DATE_RE, "")
    .trim();
  return cleaned || null;
}

/**
 * Normalize Canvas `/courses/:id/modules?include[]=items` into compact session-ready metadata.
 * Strips noisy template end markers ("End: Session 2 Prep Work") and empty SubHeaders.
 */
export function normalizeCourseModules(rawModules, courseId, origin = CANVAS_ORIGIN) {
  if (!Array.isArray(rawModules)) return [];
  const cid = encodeURIComponent(String(courseId));
  const out = [];

  for (const mod of rawModules) {
    if (!mod || mod.id == null) continue;
    const modId = String(mod.id);
    const name = String(mod.name || "").trim();
    if (!name) continue;

    const sessionNumber =
      extractSessionNumber(name, { leadingOnly: true }) ?? extractSessionNumber(name);
    const topic = sessionNumber !== null ? extractModuleTopic(name) : null;
    const moduleUrl = absolutizeCanvasUrl(
      `/courses/${cid}/modules#context_module_${encodeURIComponent(modId)}`,
      origin
    );

    const rawItems = Array.isArray(mod.items) ? mod.items : [];
    const stagedItems = [];
    for (const it of rawItems) {
      if (!it || it.id == null) continue;
      const title = String(it.title || "").trim();
      if (!title || END_MARKER_ITEM_RE.test(title)) continue;
      const type = String(it.type || "Page");
      if (type === "SubHeader") {
        stagedItems.push({ id: String(it.id), title, type: "SubHeader", url: null });
        continue;
      }
      const url = absolutizeCanvasUrl(it.html_url || it.external_url || "", origin);
      if (!url) continue;
      stagedItems.push({ id: String(it.id), title, type, url });
    }

    // Drop SubHeaders that have no actionable items underneath them
    const cleanedItems = [];
    for (let i = 0; i < stagedItems.length && cleanedItems.length < 16; i += 1) {
      const cur = stagedItems[i];
      if (cur.type === "SubHeader") {
        const next = stagedItems[i + 1];
        if (!next || next.type === "SubHeader") continue;
      }
      cleanedItems.push(cur);
    }

    out.push({
      id: modId,
      name,
      sessionNumber,
      topic,
      moduleUrl,
      items: cleanedItems
    });
  }

  return out;
}

function extractTermYear(termName) {
  if (typeof termName !== "string") return null;
  const match = termName.match(/\b(20\d{2})\b/);
  return match ? Number(match[1]) : null;
}

/**
 * Normalize Canvas `/courses` payload into `catalog.courses` entries and compute `defaultEnabled`:
 * - `access_restricted_by_date: true` -> `defaultEnabled: false` (safe even when `term`/`course_code` absent)
 * - Non-academic shells (Career / Community / Conference / etc.) -> `defaultEnabled: false`
 * - Future courses starting > 14 days from `now` (e.g. next-term Winter courses) -> `defaultEnabled: false`
 * - Ended courses whose end_at is > 14 days in the past -> `defaultEnabled: false`
 * - Stale past-year terms (e.g. Term 2025 alongside Term 2026 Fall) -> `defaultEnabled: false`
 */
export function classifyCourses(
  rawCourses,
  { now = new Date(), existingTabsCache = {}, origin = CANVAS_ORIGIN } = {}
) {
  if (!Array.isArray(rawCourses)) return [];
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  const futureCutoffMs = nowMs + 14 * 86_400_000;
  const pastCutoffMs = nowMs - 14 * 86_400_000;

  const staged = rawCourses
    .filter((c) => c && c.id != null)
    .map((c) => {
      const id = String(c.id);
      const accessRestricted = Boolean(c.access_restricted_by_date);
      const name = String(c.name || c.course_code || `Course ${id}`).trim();
      const courseCode = String(c.course_code || c.name || `Course ${id}`).trim();
      const termName = c.term?.name ? String(c.term.name).trim() : null;

      const startRaw = c.start_at || c.term?.start_at || null;
      const endRaw = c.end_at || c.term?.end_at || null;
      const startMs = startRaw ? Date.parse(startRaw) : NaN;
      const endMs = endRaw ? Date.parse(endRaw) : NaN;

      const isFuture = !Number.isNaN(startMs) && startMs > futureCutoffMs;
      const isEnded = !Number.isNaN(endMs) && endMs < pastCutoffMs;
      const isShell = SHELL_COURSE_RE.test(`${name} ${courseCode}`);
      const termYear = extractTermYear(termName);

      const cachedTab = existingTabsCache[id];
      const fallbackUrl = absolutizeCanvasUrl(`/courses/${encodeURIComponent(id)}`, origin);

      return {
        id,
        name,
        courseCode,
        termName,
        accessRestricted,
        isFuture,
        isEnded,
        isShell,
        termYear,
        contentTabUrl: cachedTab?.url || fallbackUrl,
        contentTabLabel: cachedTab?.label || "Course Home"
      };
    });

  // Determine the latest active term year among non-restricted, non-shell, current courses
  let maxCurrentYear = null;
  for (const c of staged) {
    if (!c.accessRestricted && !c.isShell && !c.isFuture && !c.isEnded && c.termYear != null) {
      if (maxCurrentYear === null || c.termYear > maxCurrentYear) {
        maxCurrentYear = c.termYear;
      }
    }
  }

  return staged.map((c) => {
    const isStaleTerm =
      maxCurrentYear !== null && c.termYear !== null && c.termYear < maxCurrentYear;
    const defaultEnabled = Boolean(
      !c.accessRestricted && !c.isShell && !c.isFuture && !c.isEnded && !isStaleTerm
    );

    return {
      id: c.id,
      name: c.name,
      courseCode: c.courseCode,
      termName: c.termName,
      accessRestricted: c.accessRestricted,
      defaultEnabled,
      contentTabUrl: c.contentTabUrl,
      contentTabLabel: c.contentTabLabel
    };
  });
}

/**
 * Extract native Canvas planner completion overrides (`planner_override.marked_complete === true`)
 * so primary assignment_groups items inherit them before duplicate planner items are dropped.
 */
export function buildPlannerCompletionSignals(plannerItems) {
  const byAssignmentId = new Set();
  const byQuizId = new Set();

  if (!Array.isArray(plannerItems)) {
    return { byAssignmentId, byQuizId };
  }

  for (const item of plannerItems) {
    if (!item || item.planner_override?.marked_complete !== true) continue;
    const type = item.plannable_type;
    if (type === "assignment" && item.plannable_id != null) {
      byAssignmentId.add(String(item.plannable_id));
    } else if (type === "quiz") {
      if (item.plannable_id != null) byQuizId.add(String(item.plannable_id));
      if (item.plannable?.assignment_id != null) {
        byAssignmentId.add(String(item.plannable.assignment_id));
      }
    } else if (type === "discussion_topic" && item.plannable?.assignment_id != null) {
      byAssignmentId.add(String(item.plannable.assignment_id));
    }
  }

  return { byAssignmentId, byQuizId };
}

/**
 * Map one course's `/assignment_groups?include[]=assignments&include[]=submission` payload
 * into locked `DueItem[]` (NO `completed` property!).
 */
export function mapAssignmentGroupsToDueItems(
  groups,
  course,
  {
    plannerCompletionSignals = { byAssignmentId: new Set(), byQuizId: new Set() },
    origin = CANVAS_ORIGIN
  } = {}
) {
  const dues = [];
  const assignmentIds = new Set();
  const quizIds = new Set();

  if (!Array.isArray(groups) || !course) {
    return { dues, assignmentIds, quizIds };
  }

  for (const group of groups) {
    const assignments = Array.isArray(group?.assignments) ? group.assignments : [];
    for (const a of assignments) {
      if (!a || a.id == null) continue;
      if (a.published === false) continue;

      const rawId = String(a.id);
      if (assignmentIds.has(rawId)) continue;
      assignmentIds.add(rawId);

      const quizId = a.quiz_id != null ? String(a.quiz_id) : null;
      if (quizId) quizIds.add(quizId);

      const submission = a.submission && typeof a.submission === "object" ? a.submission : null;
      const submissionTypes = Array.isArray(a.submission_types)
        ? a.submission_types.map((t) => String(t))
        : [];
      const nonSubmittable = isNonSubmittableOnly(submissionTypes);

      const rawMissing = Boolean(submission?.missing);
      const excused = Boolean(submission?.excused);
      const late = Boolean(submission?.late);
      const submittedAt = submission?.submitted_at || null;
      const workflowState = submission?.workflow_state || null;

      const plannerMarkedComplete =
        plannerCompletionSignals.byAssignmentId.has(rawId) ||
        (quizId !== null && plannerCompletionSignals.byQuizId.has(quizId));

      const autoCompleted = computeAutoCompleted({
        excused,
        submittedAt,
        workflowState,
        missing: rawMissing,
        plannerMarkedComplete
      });

      const assignmentUrl =
        absolutizeCanvasUrl(a.html_url, origin) ||
        absolutizeCanvasUrl(
          `/courses/${encodeURIComponent(course.id)}/assignments/${encodeURIComponent(rawId)}`,
          origin
        );

      dues.push({
        id: `assignment-${rawId}`,
        source: "assignment",
        courseId: String(course.id),
        courseCode: course.courseCode || course.name,
        courseName: course.name,
        termName: course.termName ?? null,
        title: String(a.name || "Untitled Assignment").trim(),
        dueAt: a.due_at || null,
        endAt: null,
        locationName: null,
        previousDueAt: null,
        dueChangedAt: null,
        unlockAt: a.unlock_at || null,
        lockAt: a.lock_at || null,
        lockedForUser: Boolean(a.locked_for_user),
        lockExplanation: a.lock_explanation ? String(a.lock_explanation) : null,
        isNew: false,
        pointsPossible: typeof a.points_possible === "number" ? a.points_possible : null,
        submissionTypes,
        isGroupTask: Boolean(a.group_category_id),
        descriptionRawHtml: typeof a.description === "string" ? a.description : "",
        assignmentUrl,
        courseContentUrl: course.contentTabUrl,
        courseContentLabel: course.contentTabLabel,
        sessionModule: null,
        submittedAt,
        missing: nonSubmittable ? false : rawMissing,
        late,
        excused,
        autoCompleted
      });
    }
  }

  return { dues, assignmentIds, quizIds };
}

function extractOfficialScore(rawCourse) {
  const enrollments = Array.isArray(rawCourse?.enrollments) ? rawCourse.enrollments : [];
  for (const enr of enrollments) {
    if (!enr) continue;
    const score = enr.computed_current_score;
    if (typeof score === "number" && Number.isFinite(score)) {
      return score;
    }
  }
  return null;
}

/**
 * Map a course's `assignment_groups?include[]=assignments&include[]=submission` payload
 * into a structured `CourseGradeSummary` for the Grades & What-If view.
 */
export function mapCourseGradeSummary(
  groups,
  course,
  rawCourse = null,
  { origin = CANVAS_ORIGIN } = {}
) {
  if (!course) return null;
  const cid = encodeURIComponent(String(course.id));
  const gradesUrl = absolutizeCanvasUrl(`/courses/${cid}/grades`, origin) || course.contentTabUrl;
  const mappedGroups = [];

  for (const group of Array.isArray(groups) ? groups : []) {
    if (!group || group.id == null) continue;
    const rawAssignments = Array.isArray(group.assignments) ? group.assignments : [];
    const items = [];

    for (const a of rawAssignments) {
      if (!a || a.id == null || a.published === false) continue;
      const rawId = String(a.id);
      const sub = a.submission && typeof a.submission === "object" ? a.submission : null;
      const score =
        typeof sub?.score === "number" && Number.isFinite(sub.score) ? sub.score : null;
      const grade =
        sub?.grade != null && String(sub.grade).trim() !== "" ? String(sub.grade).trim() : null;
      const pointsPossible =
        typeof a.points_possible === "number" && Number.isFinite(a.points_possible)
          ? a.points_possible
          : null;

      items.push({
        id: `assignment-${rawId}`,
        title: String(a.name || "Untitled Assignment").trim(),
        dueAt: a.due_at || null,
        pointsPossible,
        score,
        grade,
        excused: Boolean(sub?.excused),
        missing: Boolean(sub?.missing),
        omitFromFinalGrade: Boolean(a.omit_from_final_grade),
        url:
          absolutizeCanvasUrl(a.html_url, origin) ||
          absolutizeCanvasUrl(`/courses/${cid}/assignments/${encodeURIComponent(rawId)}`, origin)
      });
    }

    if (!items.length && !(typeof group.group_weight === "number" && group.group_weight > 0)) {
      continue;
    }

    mappedGroups.push({
      id: String(group.id),
      name: String(group.name || "Assignments").trim(),
      weight: typeof group.group_weight === "number" ? group.group_weight : 0,
      items
    });
  }

  return {
    courseId: String(course.id),
    courseCode: course.courseCode || course.name,
    courseName: course.name,
    termName: course.termName ?? null,
    gradesUrl,
    applyGroupWeights: Boolean(rawCourse?.apply_assignment_group_weights),
    officialCurrentScore: extractOfficialScore(rawCourse),
    groups: mappedGroups
  };
}

/**
 * Supplement ONLY non-assignment items from `/planner/items`:
 * - Drops `announcement`, `assignment`, `quiz` (NEVER emits `quiz-` prefix!)
 * - Drops graded `discussion_topic` (when `plannable.assignment_id != null` or matched in `seenAssignmentIds`)
 * - Keeps `calendar_event`, `planner_note`, `wiki_page`, and ungraded `discussion_topic`
 */
export function mapPlannerSupplements(
  plannerItems,
  {
    coursesById = new Map(),
    modulesByCourseId = {},
    seenAssignmentIds = new Set(),
    seenQuizIds = new Set(),
    origin = CANVAS_ORIGIN
  } = {}
) {
  if (!Array.isArray(plannerItems) || plannerItems.length === 0) return [];

  const results = [];
  const emittedIds = new Set();

  for (const item of plannerItems) {
    if (!item || item.plannable_id == null) continue;
    const type = String(item.plannable_type || "");

    // Strictly drop announcements, assignments, quizzes, and unsupported types
    if (!ALLOWED_PLANNER_SUPPLEMENT_TYPES.has(type)) {
      // Defensive check: also explicitly ignore announcement, assignment, quiz
      continue;
    }

    const plannable = item.plannable && typeof item.plannable === "object" ? item.plannable : {};
    const plannableId = String(item.plannable_id);

    // Drop graded discussion topics (already represented via assignment_groups)
    if (type === "discussion_topic") {
      if (plannable.assignment_id != null) continue;
      if (seenAssignmentIds.has(plannableId)) continue;
    }

    // Defensive guard if a planner item carries an assignment_id or quiz_id already seen
    if (plannable.assignment_id != null && seenAssignmentIds.has(String(plannable.assignment_id))) {
      continue;
    }
    if (plannable.quiz_id != null && seenQuizIds.has(String(plannable.quiz_id))) {
      continue;
    }

    const dueId = `${type}-${plannableId}`;
    if (emittedIds.has(dueId)) continue;

    const hasCourseId = item.course_id != null && String(item.course_id) !== "";
    const courseId = hasCourseId ? String(item.course_id) : "";
    const course = hasCourseId ? coursesById.get(courseId) : null;

    // If item belongs to a course that is NOT enabled, skip it
    if (hasCourseId && !course) continue;

    emittedIds.add(dueId);

    const dueAt =
      plannable.due_at ||
      plannable.todo_date ||
      plannable.start_at ||
      item.plannable_date ||
      null;
    const endAt = typeof plannable.end_at === "string" && plannable.end_at ? plannable.end_at : null;
    const locationName =
      typeof plannable.location_name === "string" ? plannable.location_name.trim() || null : null;

    const title = String(plannable.title || plannable.name || "Untitled Item").trim();
    const descriptionRawHtml =
      typeof plannable.description === "string"
        ? plannable.description
        : typeof plannable.details === "string"
          ? plannable.details
          : "";

    const courseContentUrl = course ? course.contentTabUrl : origin;
    const courseContentLabel = course ? course.contentTabLabel : "Course Home";
    const assignmentUrl = absolutizeCanvasUrl(item.html_url, origin) || courseContentUrl;

    let sessionModule = null;
    if (type === "calendar_event" && hasCourseId) {
      const sessionNum = extractSessionNumber(title);
      if (sessionNum !== null) {
        const courseMods = modulesByCourseId?.[courseId]?.modules;
        if (Array.isArray(courseMods)) {
          sessionModule = courseMods.find((m) => m.sessionNumber === sessionNum) || null;
        }
      }
    }

    // Note: in Canvas responses, planner `submissions` is `false` (boolean) on calendar_events
    const subObj =
      item.submissions && typeof item.submissions === "object" ? item.submissions : null;
    const plannerMarkedComplete = item.planner_override?.marked_complete === true;

    const excused = Boolean(subObj?.excused);
    const late = Boolean(subObj?.late);
    const submittedAt = subObj?.submitted ? subObj.posted_at || item.plannable_date || null : null;
    const workflowState = subObj?.graded
      ? "graded"
      : subObj?.submitted
        ? "submitted"
        : null;

    const autoCompleted = computeAutoCompleted({
      excused,
      submittedAt,
      workflowState,
      missing: Boolean(subObj?.missing),
      plannerMarkedComplete
    });

    results.push({
      id: dueId,
      source: type,
      courseId,
      courseCode: course ? course.courseCode : "Personal",
      courseName: course ? course.name : item.context_name || "Personal Note",
      termName: course ? course.termName ?? null : null,
      title,
      dueAt,
      endAt,
      locationName,
      previousDueAt: null,
      dueChangedAt: null,
      unlockAt: plannable.unlock_at || null,
      lockAt: plannable.lock_at || null,
      lockedForUser: Boolean(plannable.locked_for_user),
      lockExplanation: plannable.lock_explanation ? String(plannable.lock_explanation) : null,
      isNew: false,
      pointsPossible: typeof plannable.points_possible === "number" ? plannable.points_possible : null,
      submissionTypes: type === "discussion_topic" ? ["discussion_topic"] : ["none"],
      isGroupTask: Boolean(plannable.group_category_id),
      descriptionRawHtml,
      assignmentUrl,
      courseContentUrl,
      courseContentLabel,
      sessionModule,
      submittedAt,
      missing: false,
      late,
      excused,
      autoCompleted
    });
  }

  return results;
}

/**
 * Map Canvas `/announcements` payload to `AnnouncementItem[]`, sorted newest first.
 */
export function mapAnnouncements(
  rawAnnouncements,
  { coursesById = new Map(), origin = CANVAS_ORIGIN } = {}
) {
  if (!Array.isArray(rawAnnouncements)) return [];

  const seen = new Set();
  const items = [];

  for (const ann of rawAnnouncements) {
    if (!ann || ann.id == null) continue;
    const id = `ann-${String(ann.id)}`;
    if (seen.has(id)) continue;

    const courseId = String(ann.context_code || "").replace(/^course_/, "");
    const course = coursesById.get(courseId);
    if (!course) continue;

    seen.add(id);

    const title = String(ann.title || "Untitled Announcement").trim();
    const postedAt = ann.posted_at || ann.created_at || null;
    const rawRead = ann.read_state;
    const readState = rawRead === "read" || rawRead === "unread" ? rawRead : "unknown";
    const messageRawHtml = typeof ann.message === "string" ? ann.message : "";
    const authorName =
      String(ann.author?.display_name || ann.user_name || "").trim() || null;

    items.push({
      id,
      courseId,
      courseCode: course.courseCode || course.name,
      title,
      postedAt,
      url:
        absolutizeCanvasUrl(ann.html_url || ann.url, origin) ||
        absolutizeCanvasUrl(
          `/courses/${encodeURIComponent(courseId)}/discussion_topics/${encodeURIComponent(String(ann.id))}`,
          origin
        ),
      readState,
      isUrgentKeyword: URGENT_ANNOUNCEMENT_RE.test(title),
      messageRawHtml,
      authorName
    });
  }

  items.sort((a, b) => {
    const tA = a.postedAt ? Date.parse(a.postedAt) : 0;
    const tB = b.postedAt ? Date.parse(b.postedAt) : 0;
    if (tB !== tA) return tB - tA;
    return a.id.localeCompare(b.id);
  });

  return items;
}

function escapeHtmlText(raw) {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeRegExp(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Convert Canvas plain-text email-style notification bodies into clean HTML paragraphs,
 * stripping trailing Canvas email footers and redundant raw URLs.
 */
export function cleanPlainNotificationHtml(rawText) {
  if (typeof rawText !== "string" || !rawText.trim()) return "";
  const cleaned = rawText
    .replace(/\r\n/g, "\n")
    .replace(/\n_{8,}[\s\S]*$/i, "")
    .replace(/\nYou received this email because[\s\S]*$/i, "")
    .replace(/\nClick here to view[^\n]*:\s*\n?https?:\/\/\S+/gi, "")
    .trim();
  if (!cleaned) return "";
  const paragraphs = cleaned
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p>${escapeHtmlText(block).replace(/\n/g, "<br>")}</p>`);
  return paragraphs.join("");
}

function stripTrailingCourseName(rawTitle, course) {
  let t = String(rawTitle || "").replace(/\s{2,}/g, " ").trim();
  if (course?.name) {
    const suffixRe = new RegExp(`\\s*,\\s*${escapeRegExp(course.name)}\\s*$`, "i");
    t = t.replace(suffixRe, "").trim();
  }
  t = t
    .replace(/^Assignment Due Date Changed:\s*/i, "Due Date Changed: ")
    .replace(/^Assignment Created\s*-\s*/i, "New Assignment: ");
  return t || "Course Update";
}

function parseCourseIdFromContext(rawContext) {
  if (!rawContext) return "";
  const m = String(rawContext).match(/^course_(\d+)$/i);
  return m ? m[1] : "";
}

/**
 * Build unified, deduplicated `NotificationItem[]` combining:
 * - Course Announcements (`/announcements` + `activity_stream` Announcement)
 * - Grades & Submission Feedback (`activity_stream` Submission / Grading Message)
 * - Due Date & Assignment Updates (`activity_stream` Message)
 * - Canvas Inbox Messages (`/conversations` + `activity_stream` Conversation)
 */
export function buildNotificationsFeed({
  announcements = [],
  activityStream = [],
  conversations = [],
  coursesById = new Map(),
  enabledCourseIds = null,
  origin = CANVAS_ORIGIN,
  maxItems = 50
} = {}) {
  const results = [];
  const seenIds = new Set();
  const seenAnnKeys = new Set();
  const seenConvIds = new Set();

  const isCourseAllowed = (courseId) => {
    if (!courseId) return true;
    if (enabledCourseIds instanceof Set) return enabledCourseIds.has(String(courseId));
    return coursesById.has(String(courseId));
  };

  // 1. Seed from rich `/announcements` first (carries authorName + full HTML message)
  for (const ann of Array.isArray(announcements) ? announcements : []) {
    if (!ann || !ann.id) continue;
    const rawAnnId = String(ann.id).replace(/^ann-/, "");
    const courseId = String(ann.courseId || "");
    if (!isCourseAllowed(courseId)) continue;
    const annKey = `${courseId}:${rawAnnId}`;
    seenAnnKeys.add(annKey);
    const id = `notif-ann-${courseId}-${rawAnnId}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    results.push({
      id,
      category: "announcement",
      courseId,
      courseCode: ann.courseCode || coursesById.get(courseId)?.courseCode || "Course",
      title: ann.title || "Announcement",
      createdAt: ann.postedAt || null,
      url: ann.url || origin,
      unread: ann.readState === "unread",
      isUrgent: Boolean(ann.isUrgentKeyword),
      authorName: ann.authorName || null,
      score: null,
      pointsPossible: null,
      grade: null,
      bodyRawHtml: typeof ann.messageRawHtml === "string" ? ann.messageRawHtml : ""
    });
  }

  // 2. Map `/users/self/activity_stream` (Submission grades, DDL Messages, extra Announcements, Conversations)
  for (const item of Array.isArray(activityStream) ? activityStream : []) {
    if (!item || item.id == null) continue;
    const type = String(item.type || "");
    const courseId =
      item.course_id != null && String(item.course_id) !== ""
        ? String(item.course_id)
        : parseCourseIdFromContext(item.context_code);

    if (courseId && !isCourseAllowed(courseId)) continue;
    const course = courseId ? coursesById.get(courseId) : null;
    const courseCode = course ? course.courseCode || course.name : courseId ? `Course ${courseId}` : "Inbox";
    const createdAt = item.updated_at || item.created_at || null;
    const unread = item.read_state === false || item.read_state === "unread";
    const url =
      absolutizeCanvasUrl(item.html_url || item.url || "", origin) ||
      (course ? course.contentTabUrl : origin);

    if (type === "Announcement") {
      const rawAnnId = String(item.announcement_id || item.id);
      const annKey = `${courseId}:${rawAnnId}`;
      if (seenAnnKeys.has(annKey)) continue;
      seenAnnKeys.add(annKey);
      const id = `notif-ann-${courseId}-${rawAnnId}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      const title = String(item.title || "Announcement").trim();
      results.push({
        id,
        category: "announcement",
        courseId,
        courseCode,
        title,
        createdAt,
        url,
        unread,
        isUrgent: URGENT_ANNOUNCEMENT_RE.test(title),
        authorName: null,
        score: null,
        pointsPossible: null,
        grade: null,
        bodyRawHtml: typeof item.message === "string" ? item.message : ""
      });
      continue;
    }

    if (type === "Submission") {
      const id = `notif-sub-${String(item.id)}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      const title = String(item.assignment?.name || item.title || "Graded Submission").trim();
      const score = typeof item.score === "number" && Number.isFinite(item.score) ? item.score : null;
      const pointsPossible =
        typeof item.assignment?.points_possible === "number"
          ? item.assignment.points_possible
          : typeof item.points_possible === "number"
            ? item.points_possible
            : null;
      const grade = item.grade != null && String(item.grade).trim() !== "" ? String(item.grade).trim() : null;

      const comments = Array.isArray(item.submission_comments) ? item.submission_comments : [];
      const commentHtml = comments
        .filter((c) => c && typeof c.comment === "string" && c.comment.trim())
        .slice(-3)
        .map((c) => {
          const who = c.author_name ? `<strong>${escapeHtmlText(c.author_name)}:</strong> ` : "";
          return `<p>${who}${escapeHtmlText(c.comment.trim()).replace(/\n/g, "<br>")}</p>`;
        })
        .join("");

      results.push({
        id,
        category: "grade",
        courseId,
        courseCode,
        title,
        createdAt,
        url,
        unread,
        isUrgent: false,
        authorName: comments.length ? String(comments[comments.length - 1]?.author_name || "") || null : null,
        score,
        pointsPossible,
        grade,
        bodyRawHtml: commentHtml
      });
      continue;
    }

    if (type === "Message") {
      const id = `notif-msg-${String(item.id)}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      const notifCat = String(item.notification_category || "");
      const cleanTitle = stripTrailingCourseName(item.title, course);
      const isGradeMsg = /grad(e|ing)|score|feedback/i.test(notifCat) || /\bgrad(ed|e)\b/i.test(cleanTitle);
      const isDdlMsg =
        /due\s*date/i.test(notifCat) ||
        /due\s*date|deadline|new assignment|assignment created|extension/i.test(cleanTitle);

      results.push({
        id,
        category: isGradeMsg ? "grade" : isDdlMsg ? "ddl" : "announcement",
        courseId,
        courseCode,
        title: cleanTitle,
        createdAt,
        url,
        unread,
        isUrgent: isDdlMsg,
        authorName: null,
        score: null,
        pointsPossible: null,
        grade: null,
        bodyRawHtml: cleanPlainNotificationHtml(item.message || "")
      });
      continue;
    }

    if (type === "Conversation") {
      const convId = String(item.conversation_id || item.id);
      if (seenConvIds.has(convId)) continue;
      seenConvIds.add(convId);
      const id = `notif-conv-${convId}`;
      seenIds.add(id);
      const convUrl =
        absolutizeCanvasUrl(item.html_url || `/conversations/${encodeURIComponent(convId)}`, origin) || origin;
      results.push({
        id,
        category: "inbox",
        courseId,
        courseCode: course ? course.courseCode : "Inbox",
        title: String(item.title || item.subject || "Canvas Inbox Message").trim(),
        createdAt,
        url: convUrl,
        unread,
        isUrgent: false,
        authorName: null,
        score: null,
        pointsPossible: null,
        grade: null,
        bodyRawHtml: cleanPlainNotificationHtml(item.latest_messages?.[0]?.message || item.message || "")
      });
    }
  }

  // 3. Map `/conversations` (Canvas Inbox direct messages)
  for (const conv of Array.isArray(conversations) ? conversations : []) {
    if (!conv || conv.id == null) continue;
    const convId = String(conv.id);
    if (seenConvIds.has(convId)) continue;
    seenConvIds.add(convId);
    const id = `notif-conv-${convId}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const courseId = parseCourseIdFromContext(conv.context_code);
    if (courseId && !isCourseAllowed(courseId)) continue;
    const course = courseId ? coursesById.get(courseId) : null;
    const unread = conv.workflow_state === "unread";
    const convUrl = absolutizeCanvasUrl(`/conversations/${encodeURIComponent(convId)}`, origin) || origin;

    results.push({
      id,
      category: "inbox",
      courseId,
      courseCode: course ? course.courseCode : conv.context_name ? String(conv.context_name).trim() : "Inbox",
      title: String(conv.subject || "Canvas Inbox Message").trim() || "Canvas Inbox Message",
      createdAt: conv.last_message_at || conv.last_authored_message_at || null,
      url: convUrl,
      unread,
      isUrgent: false,
      authorName: null,
      score: null,
      pointsPossible: null,
      grade: null,
      bodyRawHtml: cleanPlainNotificationHtml(conv.last_message || "")
    });
  }

  results.sort((a, b) => {
    const tA = a.createdAt ? Date.parse(a.createdAt) : 0;
    const tB = b.createdAt ? Date.parse(b.createdAt) : 0;
    if (tB !== tA) return tB - tA;
    return a.id.localeCompare(b.id);
  });

  return results.slice(0, maxItems);
}

/**
 * Sort `DueItem[]`: dated items ascending by `dueAt`, then undated (`dueAt: null`) items.
 */
export function sortDueItems(dues) {
  return [...dues].sort((a, b) => {
    const aHas = a.dueAt != null && !Number.isNaN(Date.parse(a.dueAt));
    const bHas = b.dueAt != null && !Number.isNaN(Date.parse(b.dueAt));
    if (aHas && !bHas) return -1;
    if (!aHas && bHas) return 1;
    if (aHas && bHas) {
      const diff = Date.parse(a.dueAt) - Date.parse(b.dueAt);
      if (diff !== 0) return diff;
    }
    const codeCmp = String(a.courseCode || "").localeCompare(String(b.courseCode || ""));
    if (codeCmp !== 0) return codeCmp;
    const titleCmp = String(a.title || "").localeCompare(String(b.title || ""));
    if (titleCmp !== 0) return titleCmp;
    return String(a.id).localeCompare(String(b.id));
  });
}

/**
 * Reconcile `isNew` baseline (clearing after 24h) and `DDL Changed` lifecycle (`previousDueAt`,
 * `dueChangedAt`, `ddlChangeAcks`, `dueSnapshotById`) cleanly against freshest stored state.
 */
export function reconcileDueLifecycle({
  incomingDues,
  previousDues = [],
  existingKnownIds = {},
  existingDueSnapshotById = {},
  ddlChangeAcks = {},
  hadPriorSync = false,
  now = new Date()
}) {
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  const nowIso = new Date(nowMs).toISOString();
  const baselineSeenIso = new Date(nowMs - (NEW_ITEM_WINDOW_MS + 3_600_000)).toISOString();

  const isInitialBaseline = !hadPriorSync && Object.keys(existingKnownIds).length === 0;

  const prevById = new Map();
  for (const item of previousDues || []) {
    if (item && item.id) prevById.set(item.id, item);
  }

  const nextKnownIds = { ...existingKnownIds };
  const nextDueSnapshotById = { ...existingDueSnapshotById };

  const enriched = incomingDues.map((item) => {
    const id = item.id;
    const currentDueAt = item.dueAt ?? null;

    // 1. isNew lifecycle
    let isNew = false;
    if (isInitialBaseline) {
      nextKnownIds[id] = baselineSeenIso;
      isNew = false;
    } else if (!Object.prototype.hasOwnProperty.call(nextKnownIds, id)) {
      nextKnownIds[id] = nowIso;
      isNew = true;
    } else {
      const firstSeenMs = Date.parse(nextKnownIds[id]);
      isNew = !Number.isNaN(firstSeenMs) && nowMs - firstSeenMs < NEW_ITEM_WINDOW_MS;
    }

    // 2. DDL Changed lifecycle
    let previousDueAt = null;
    let dueChangedAt = null;

    const hasPrevSnapshot = Object.prototype.hasOwnProperty.call(existingDueSnapshotById, id);
    if (hasPrevSnapshot) {
      const prevSnapDueAt = existingDueSnapshotById[id] ?? null;
      if (prevSnapDueAt !== currentDueAt) {
        // Deadline changed (date->date, null->date, or date->null)
        previousDueAt = prevSnapDueAt;
        dueChangedAt = nowIso;
      } else {
        // Unchanged since last sync: carry forward pending indicator unless acknowledged
        const isAcked =
          Object.prototype.hasOwnProperty.call(ddlChangeAcks, id) &&
          (ddlChangeAcks[id] ?? null) === currentDueAt;
        if (!isAcked) {
          const prevItem = prevById.get(id);
          if (prevItem?.dueChangedAt) {
            previousDueAt = prevItem.previousDueAt ?? null;
            dueChangedAt = prevItem.dueChangedAt;
          }
        }
      }
    }

    nextDueSnapshotById[id] = currentDueAt;

    return {
      ...item,
      isNew,
      previousDueAt,
      dueChangedAt
    };
  });

  return {
    dues: sortDueItems(enriched),
    knownIds: nextKnownIds,
    dueSnapshotById: nextDueSnapshotById
  };
}

/**
 * Run async `worker(item, index)` over `items` with a strict concurrency cap (`limit`).
 * Returns `Promise.allSettled`-shaped results (`{ status: "fulfilled", value }` | `{ status: "rejected", reason }`).
 */
export async function runWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  const workerCount = Math.max(1, Math.min(limit, items.length));
  let cursor = 0;

  async function runWorker() {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      try {
        const value = await worker(items[idx], idx);
        results[idx] = { status: "fulfilled", value };
      } catch (reason) {
        results[idx] = { status: "rejected", reason };
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

/**
 * Create the SW-only Sync Service orchestrator.
 */
export function createSyncService({
  canvasClient,
  storageManager,
  nowProvider = () => new Date(),
  syncTtlMs = DEFAULT_SYNC_TTL_MS,
  tabsTtlMs = DEFAULT_TABS_TTL_MS,
  modulesTtlMs = DEFAULT_MODULES_TTL_MS,
  concurrency = MAX_CONCURRENCY
}) {
  let inFlightSync = null;
  let queuedForcedSync = null;

  async function executeSync({ force = false, forceTabs = false, reason = "ui" } = {}) {
    const startedAt = nowProvider();
    const startedMs = startedAt.getTime();
    const startedIso = startedAt.toISOString();

    const preState = await storageManager.getFullState();
    const lastSyncIso = preState[STORAGE_KEYS.TERM_LAST_SYNC];
    const prevSyncStatus = preState[STORAGE_KEYS.SYNC_STATUS];

    // Respect sync TTL when not forced and previous sync succeeded
    if (!force && lastSyncIso && prevSyncStatus?.state === "ok") {
      const ageMs = startedMs - Date.parse(lastSyncIso);
      if (!Number.isNaN(ageMs) && ageMs >= 0 && ageMs < syncTtlMs) {
        return {
          ok: true,
          skipped: true,
          reason: "fresh_cache",
          lastSync: lastSyncIso,
          counts: {
            courses: preState[STORAGE_KEYS.CATALOG_COURSES].length,
            dues: preState[STORAGE_KEYS.TERM_DUES].length,
            announcements: preState[STORAGE_KEYS.TERM_ANNOUNCEMENTS].length
          }
        };
      }
    }

    await storageManager.setSyncStatus({
      state: "syncing",
      lastAttemptAt: startedIso,
      errorMessage: null
    });

    try {
      // 1. Identify signed-in user & isolate cross-account storage
      const selfData = await canvasClient.getSelf();
      if (!selfData || selfData.id == null) {
        throw new SessionExpiredError("Missing user id in /users/self response", {
          reason: "missing_user_id"
        });
      }

      const ownerResult = await storageManager.ensureOwnerUser({
        id: String(selfData.id),
        name: String(selfData.name || selfData.short_name || "")
      });

      const currentState = await storageManager.getFullState();
      const existingTabsCache = { ...(currentState[STORAGE_KEYS.CATALOG_TABS_CACHE] || {}) };
      const existingModulesCache = { ...(currentState[STORAGE_KEYS.CATALOG_MODULES_CACHE] || {}) };
      const displayTimeZone =
        currentState[STORAGE_KEYS.DISPLAY_TIME_ZONE] || DEFAULT_TIME_ZONE;

      // 2. Fetch active courses & classify defaultEnabled safely
      const rawCourses = await canvasClient.getActiveCourses();
      const catalogCourses = classifyCourses(rawCourses, {
        now: startedAt,
        existingTabsCache,
        origin: canvasClient.origin
      });

      const enabledPref = currentState[STORAGE_KEYS.ENABLED_COURSE_IDS];
      const enabledSet =
        enabledPref === null
          ? new Set(catalogCourses.filter((c) => c.defaultEnabled && !c.accessRestricted).map((c) => c.id))
          : new Set(
              enabledPref
                .map((id) => String(id))
                .filter((id) => {
                  const found = catalogCourses.find((c) => c.id === id);
                  return Boolean(found && !found.accessRestricted);
                })
            );

      const enabledCourses = catalogCourses.filter((c) => enabledSet.has(c.id));
      const contextCodes = enabledCourses.map((c) => `course_${c.id}`);

      // 3. Per-course /tabs (24h TTL), /modules (6h TTL) + /assignment_groups with concurrency = 4
      const updatedTabsCache = { ...existingTabsCache };
      const updatedModulesCache = { ...existingModulesCache };
      const failedCourseIds = [];
      const transientFailedCourseIds = new Set();

      const perCourseResults = await runWithConcurrency(
        enabledCourses,
        concurrency,
        async (course) => {
          // 3a. Resolve /tabs if missing or expired beyond 24h TTL (or explicit forceTabs)
          const cachedTab = updatedTabsCache[course.id];
          const tabAgeMs = cachedTab?.fetchedAt ? startedMs - Date.parse(cachedTab.fetchedAt) : Infinity;
          const needTabs = forceTabs || !cachedTab || Number.isNaN(tabAgeMs) || tabAgeMs >= tabsTtlMs;

          if (needTabs) {
            try {
              const tabs = await canvasClient.getCourseTabs(course.id);
              const resolved = resolveContentTab(tabs, course.id, canvasClient.origin);
              course.contentTabUrl = resolved.url;
              course.contentTabLabel = resolved.label;
              updatedTabsCache[course.id] = {
                url: resolved.url,
                label: resolved.label,
                fetchedAt: startedIso
              };
            } catch (err) {
              if (err instanceof SessionExpiredError || err instanceof OfflineError) {
                throw err;
              }
              // Non-fatal per-course tab failure: keep cached or default Course Home
            }
          }

          // 3b. Resolve /modules?include[]=items (6h TTL or manual force) for session deep-links
          if (typeof canvasClient.getCourseModules === "function") {
            const cachedMod = updatedModulesCache[course.id];
            const modAgeMs = cachedMod?.fetchedAt ? startedMs - Date.parse(cachedMod.fetchedAt) : Infinity;
            const needModules = force || !cachedMod || Number.isNaN(modAgeMs) || modAgeMs >= modulesTtlMs;
            if (needModules) {
              try {
                const rawModules = await canvasClient.getCourseModules(course.id);
                updatedModulesCache[course.id] = {
                  modules: normalizeCourseModules(rawModules, course.id, canvasClient.origin),
                  fetchedAt: startedIso
                };
              } catch (err) {
                if (err instanceof SessionExpiredError || err instanceof OfflineError) {
                  throw err;
                }
                // Non-fatal (e.g. course disables Modules)
              }
            }
          }

          // 3c. Fetch assignment_groups?include[]=assignments&include[]=submission
          const groups = await canvasClient.getCourseAssignmentGroups(course.id);
          return { course, groups };
        }
      );

      // Check if any per-course worker encountered global auth/offline error
      for (const settled of perCourseResults) {
        if (settled.status === "rejected") {
          const err = settled.reason;
          if (err instanceof SessionExpiredError || err instanceof OfflineError) {
            throw err;
          }
        }
      }

      // 4. Fetch planner/items (-14d..+120d), announcements (-21d..+1d), activity_stream & conversations
      const plannerStart = formatDateIsoOffset(startedAt, -14, displayTimeZone);
      const plannerEnd = formatDateIsoOffset(startedAt, 120, displayTimeZone);
      const annStart = formatDateIsoOffset(startedAt, -21, displayTimeZone);
      const annEnd = formatDateIsoOffset(startedAt, 1, displayTimeZone);

      const [plannerSettled, announcementsSettled, streamSettled, convsSettled] =
        await Promise.allSettled([
          canvasClient.getPlannerItems({
            startDate: plannerStart,
            endDate: plannerEnd,
            contextCodes
          }),
          canvasClient.getAnnouncements({
            contextCodes,
            startDate: annStart,
            endDate: annEnd
          }),
          typeof canvasClient.getActivityStream === "function"
            ? canvasClient.getActivityStream({ perPage: 40 })
            : Promise.resolve([]),
          typeof canvasClient.getConversations === "function"
            ? canvasClient.getConversations({ perPage: 20 })
            : Promise.resolve([])
        ]);

      for (const settled of [plannerSettled, announcementsSettled, streamSettled, convsSettled]) {
        if (settled.status === "rejected") {
          const err = settled.reason;
          if (err instanceof SessionExpiredError || err instanceof OfflineError) {
            throw err;
          }
        }
      }

      const plannerItems = plannerSettled.status === "fulfilled" ? plannerSettled.value : [];
      const plannerCompletionSignals = buildPlannerCompletionSignals(plannerItems);

      // 5. Build DueItem[] and CourseGradeSummary[] from primary assignment_groups
      const rawCoursesById = new Map(
        (Array.isArray(rawCourses) ? rawCourses : [])
          .filter((c) => c && c.id != null)
          .map((c) => [String(c.id), c])
      );
      const coursesById = new Map(enabledCourses.map((c) => [c.id, c]));
      const allAssignmentIds = new Set();
      const allQuizIds = new Set();
      const primaryDues = [];
      const mappedGrades = [];

      for (let i = 0; i < perCourseResults.length; i += 1) {
        const course = enabledCourses[i];
        const settled = perCourseResults[i];
        if (settled.status === "fulfilled") {
          const { dues, assignmentIds, quizIds } = mapAssignmentGroupsToDueItems(
            settled.value.groups,
            course,
            { plannerCompletionSignals, origin: canvasClient.origin }
          );
          primaryDues.push(...dues);
          for (const id of assignmentIds) allAssignmentIds.add(id);
          for (const qid of quizIds) allQuizIds.add(qid);

          const gradeSummary = mapCourseGradeSummary(
            settled.value.groups,
            course,
            rawCoursesById.get(course.id) || null,
            { origin: canvasClient.origin }
          );
          if (gradeSummary) mappedGrades.push(gradeSummary);
        } else {
          failedCourseIds.push(course.id);
          if (!(settled.reason instanceof CanvasPermissionError)) {
            transientFailedCourseIds.add(course.id);
          }
        }
      }

      // 6. Supplement non-assignment items from planner/items (strict dedup + Session Module match!)
      const supplementDues = mapPlannerSupplements(plannerItems, {
        coursesById,
        modulesByCourseId: updatedModulesCache,
        seenAssignmentIds: allAssignmentIds,
        seenQuizIds: allQuizIds,
        origin: canvasClient.origin
      });

      const rawCombinedDues = [...primaryDues, ...supplementDues];

      // 7. Map announcements & unified notifications feed (grades, DDL updates, announcements, Inbox)
      const announcementsOk = announcementsSettled.status === "fulfilled";
      const mappedAnnouncements = announcementsOk
        ? mapAnnouncements(announcementsSettled.value, {
            coursesById,
            origin: canvasClient.origin
          })
        : null;

      const allCoursesById = new Map(catalogCourses.map((c) => [c.id, c]));
      const streamOk = streamSettled.status === "fulfilled";
      const convsOk = convsSettled.status === "fulfilled";
      const mappedNotifications =
        announcementsOk || streamOk || convsOk
          ? buildNotificationsFeed({
              announcements: mappedAnnouncements || [],
              activityStream: streamOk ? streamSettled.value : [],
              conversations: convsOk ? convsSettled.value : [],
              coursesById: allCoursesById,
              enabledCourseIds: enabledSet,
              origin: canvasClient.origin
            })
          : null;

      const finishedAt = nowProvider();
      const finishedIso = finishedAt.toISOString();

      // 8. Commit atomically inside storageManager's serialized write queue
      //    (re-reads freshest knownIds / ddlChangeAcks / dueSnapshotById; NEVER overwrites manualOverrides!)
      const finalState = await storageManager.commitSyncTransaction((freshState) => {
        const prevDues = freshState[STORAGE_KEYS.TERM_DUES] || [];
        const prevGrades = freshState[STORAGE_KEYS.TERM_GRADES] || [];
        let duesToReconcile = rawCombinedDues;
        let gradesToSave = mappedGrades;

        // Preserve previously cached dues & grades for courses that had a transient (non-403/404) failure
        if (transientFailedCourseIds.size > 0 && !ownerResult.switched) {
          const existingIds = new Set(duesToReconcile.map((d) => d.id));
          const preserved = prevDues.filter(
            (d) => transientFailedCourseIds.has(d.courseId) && !existingIds.has(d.id)
          );
          if (preserved.length > 0) {
            duesToReconcile = [...duesToReconcile, ...preserved];
          }
          const existingGradeCourseIds = new Set(gradesToSave.map((g) => g.courseId));
          const preservedGrades = prevGrades.filter(
            (g) => transientFailedCourseIds.has(g.courseId) && !existingGradeCourseIds.has(g.courseId)
          );
          if (preservedGrades.length > 0) {
            gradesToSave = [...gradesToSave, ...preservedGrades];
          }
        }

        const reconciled = reconcileDueLifecycle({
          incomingDues: duesToReconcile,
          previousDues: prevDues,
          existingKnownIds: freshState[STORAGE_KEYS.KNOWN_IDS] || {},
          existingDueSnapshotById: freshState[STORAGE_KEYS.DUE_SNAPSHOT_BY_ID] || {},
          ddlChangeAcks: freshState[STORAGE_KEYS.DDL_CHANGE_ACKS] || {},
          hadPriorSync: Boolean(freshState[STORAGE_KEYS.TERM_LAST_SYNC]),
          now: finishedAt
        });

        return {
          catalogCourses,
          catalogLastSync: finishedIso,
          tabsCacheByCourseId: updatedTabsCache,
          modulesCacheByCourseId: updatedModulesCache,
          dues: reconciled.dues,
          grades: gradesToSave,
          announcements:
            mappedAnnouncements !== null
              ? mappedAnnouncements
              : freshState[STORAGE_KEYS.TERM_ANNOUNCEMENTS] || [],
          notifications:
            mappedNotifications !== null
              ? mappedNotifications
              : freshState[STORAGE_KEYS.TERM_NOTIFICATIONS] || [],
          knownIds: reconciled.knownIds,
          dueSnapshotById: reconciled.dueSnapshotById,
          termLastSync: finishedIso,
          syncStatus: {
            state: "ok",
            lastAttemptAt: startedIso,
            lastSuccessAt: finishedIso,
            errorMessage: null,
            failedCourseIds
          }
        };
      });

      return {
        ok: true,
        skipped: false,
        reason,
        switchedAccount: ownerResult.switched,
        lastSync: finishedIso,
        failedCourseIds,
        counts: {
          courses: finalState[STORAGE_KEYS.CATALOG_COURSES].length,
          enabledCourses: enabledCourses.length,
          dues: finalState[STORAGE_KEYS.TERM_DUES].length,
          announcements: finalState[STORAGE_KEYS.TERM_ANNOUNCEMENTS].length
        }
      };
    } catch (err) {
      // NEVER wipe local cache on SessionExpiredError, OfflineError, or transient errors!
      const errState =
        err instanceof SessionExpiredError
          ? "session_expired"
          : err instanceof OfflineError
            ? "offline"
            : "error";

      await storageManager.setSyncStatus({
        state: errState,
        lastAttemptAt: startedIso,
        errorMessage: err?.message || String(err)
      });

      return {
        ok: false,
        status: errState,
        error: err?.message || String(err)
      };
    }
  }

  /**
   * Single-flight sync trigger:
   * - Concurrent non-forced callers share the exact same in-flight Promise.
   * - If a `force: true` call arrives while a sync is already in flight (e.g. user toggled
   *   enabledCourseIds in Settings mid-sync), coalesce into at most one trailing forced run
   *   after the current sync settles — still strictly single-flight, never overlapping.
   */
  function sync(options = {}) {
    if (inFlightSync) {
      if (options.force) {
        if (!queuedForcedSync) {
          queuedForcedSync = inFlightSync
            .catch(() => {})
            .then(() => {
              queuedForcedSync = null;
              return sync({ ...options, force: true });
            });
        }
        return queuedForcedSync;
      }
      return inFlightSync;
    }

    inFlightSync = executeSync(options).finally(() => {
      inFlightSync = null;
    });
    return inFlightSync;
  }

  return {
    sync,
    isSyncing: () => inFlightSync !== null || queuedForcedSync !== null
  };
}
