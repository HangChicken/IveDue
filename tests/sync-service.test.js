import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  CANVAS_ORIGIN,
  createCanvasClient
} from "../extension/src/api/canvas-client.js";
import {
  computeBadgeSummary,
  handleRuntimeMessage
} from "../extension/src/background.js";
import {
  STORAGE_KEYS,
  computeEffectiveCompleted,
  createMemoryStorage,
  createStorageManager
} from "../extension/src/services/storage-manager.js";
import {
  buildNotificationsFeed,
  buildPlannerCompletionSignals,
  classifyCourses,
  cleanPlainNotificationHtml,
  computeAutoCompleted,
  createSyncService,
  isNonSubmittableOnly,
  mapAnnouncements,
  mapAssignmentGroupsToDueItems,
  mapPlannerSupplements,
  normalizeCourseModules,
  reconcileDueLifecycle,
  resolveContentTab,
  runWithConcurrency
} from "../extension/src/services/sync-service.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function loadFixture(name) {
  return JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", name), "utf8"));
}

const sampleCourses = loadFixture("courses.json");
const sampleTabs1001 = loadFixture("tabs-1001.json");
const sampleGroups1001 = loadFixture("assignment-groups-1001.json");
const samplePlanner1001 = loadFixture("planner-items-1001.json");
const sampleAnnouncements1001 = loadFixture("announcements-1001.json");
const sampleModules1001 = loadFixture("modules-1001.json");
const sampleActivityStream = loadFixture("activity-stream.json");

function jsonRes(data, { status = 200, headers = {} } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    redirected: false,
    url: `${CANVAS_ORIGIN}/api/v1/mock`,
    headers: new Headers({ "content-type": "application/json; charset=utf-8", ...headers }),
    async text() {
      return JSON.stringify(data);
    }
  };
}

test("manifest.json and icons comply strictly with AGENTS.md v1.1 & CWS guardrails", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(repoRoot, "extension", "manifest.json"), "utf8")
  );
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, "IveDue");
  assert.equal(manifest.short_name, "IveDue");
  assert.ok(
    manifest.name.length <= 75,
    `CWS name limit is 75 chars, got ${manifest.name.length}`
  );
  assert.ok(
    manifest.short_name.length <= 12,
    `CWS short_name limit is 12 chars, got ${manifest.short_name.length}`
  );
  assert.match(manifest.description, /not affiliated/i);
  assert.ok(
    manifest.description.length > 0 && manifest.description.length <= 132,
    `CWS description hard limit is 132 chars, got ${manifest.description.length}`
  );
  // `scripting` carries no install warning; the Breakout tool host stays optional (asked on click).
  assert.deepEqual(manifest.permissions, ["storage", "alarms", "scripting"]);
  assert.deepEqual(manifest.host_permissions, ["https://learn.ivey.ca/*"]);
  assert.deepEqual(manifest.optional_host_permissions, ["https://apps2.ivey.ca/*"]);
  assert.equal(Array.isArray(manifest.content_scripts), true);
  assert.equal(manifest.content_scripts.length, 1);
  assert.deepEqual(manifest.content_scripts[0].matches, ["https://learn.ivey.ca/*"]);
  assert.equal(manifest.background.service_worker, "src/background.js");
  assert.equal(manifest.background.type, "module");

  for (const iconPath of Object.values(manifest.icons)) {
    const full = path.join(repoRoot, "extension", iconPath);
    assert.equal(fs.existsSync(full), true, `Missing icon ${iconPath}`);
  }
});

test("computeBadgeSummary excludes past non-submittable items and disabled/restricted courses", () => {
  const now = new Date("2026-11-29T17:00:00Z"); // Nov 29 12:00 EST
  const baseState = {
    [STORAGE_KEYS.DISPLAY_TIME_ZONE]: "America/Toronto",
    [STORAGE_KEYS.CATALOG_COURSES]: [
      { id: "1001", defaultEnabled: true, accessRestricted: false },
      { id: "9999", defaultEnabled: false, accessRestricted: false },
      { id: "8888", defaultEnabled: true, accessRestricted: true }
    ],
    [STORAGE_KEYS.ENABLED_COURSE_IDS]: null,
    [STORAGE_KEYS.MANUAL_OVERRIDES]: {},
    [STORAGE_KEYS.TERM_DUES]: [
      // 1. Past calendar_event (session already happened) -> MUST be excluded from badge!
      {
        id: "calendar_event-1",
        source: "calendar_event",
        courseId: "1001",
        dueAt: "2026-11-26T16:30:00Z",
        submissionTypes: ["none"],
        autoCompleted: false
      },
      // 2. Past on_paper assignment -> MUST be excluded from badge!
      {
        id: "assignment-onpaper",
        source: "assignment",
        courseId: "1001",
        dueAt: "2026-11-25T16:00:00Z",
        submissionTypes: ["on_paper"],
        autoCompleted: false
      },
      // 3. Disabled course overdue item -> MUST be excluded!
      {
        id: "assignment-disabled",
        source: "assignment",
        courseId: "9999",
        dueAt: "2026-11-28T04:59:59Z",
        submissionTypes: ["online_upload"],
        autoCompleted: false
      },
      // 4. Restricted course overdue item -> MUST be excluded!
      {
        id: "assignment-restricted",
        source: "assignment",
        courseId: "8888",
        dueAt: "2026-11-28T04:59:59Z",
        submissionTypes: ["online_upload"],
        autoCompleted: false
      },
      // 5. Upcoming submittable assignment due tonight -> counts toward urgent (calm teal)
      {
        id: "assignment-tonight",
        source: "assignment",
        courseId: "1001",
        dueAt: "2026-11-30T04:59:59Z",
        submissionTypes: ["online_upload"],
        autoCompleted: false
      },
      // 6. Upcoming routine class session -> MUST NOT inflate badge count!
      {
        id: "calendar_event-class",
        source: "calendar_event",
        courseId: "1001",
        title: "9084-Ivey Essentials Finance (Session 10)",
        dueAt: "2026-11-30T14:40:00Z",
        submissionTypes: ["none"],
        autoCompleted: false
      },
      // 7. Upcoming Exam calendar_event -> MUST count toward urgent badge!
      {
        id: "calendar_event-exam",
        source: "calendar_event",
        courseId: "1001",
        title: "9047-2 Exam",
        dueAt: "2026-12-01T14:00:00Z",
        submissionTypes: ["none"],
        autoCompleted: false
      }
    ]
  };

  // Items #5 (assignment) and #7 (exam) count; routine class #6 and past items #1/#2 are excluded!
  const calmBadge = computeBadgeSummary(baseState, now);
  assert.equal(calmBadge.urgentCount, 2);
  assert.equal(calmBadge.hasOverdue, false);
  assert.equal(calmBadge.text, "2");

  // Add a genuinely overdue submittable online_upload assignment -> turns badge red, count = 3
  const withRealOverdue = {
    ...baseState,
    [STORAGE_KEYS.TERM_DUES]: [
      ...baseState[STORAGE_KEYS.TERM_DUES],
      {
        id: "assignment-overdue",
        source: "assignment",
        courseId: "1001",
        dueAt: "2026-11-28T04:59:59Z",
        submissionTypes: ["online_upload"],
        autoCompleted: false
      }
    ]
  };
  const warnBadge = computeBadgeSummary(withRealOverdue, now);
  assert.equal(warnBadge.urgentCount, 3);
  assert.equal(warnBadge.hasOverdue, true);
  assert.equal(warnBadge.text, "3");

  // Manually checking off the overdue group assignment clears hasOverdue immediately!
  const afterCheckoff = computeBadgeSummary(
    {
      ...withRealOverdue,
      [STORAGE_KEYS.MANUAL_OVERRIDES]: { "assignment-overdue": true }
    },
    now
  );
  assert.equal(afterCheckoff.urgentCount, 2);
  assert.equal(afterCheckoff.hasOverdue, false);
  assert.equal(afterCheckoff.text, "2");

  // badgeMode === "urgent" (48h: overdue + today + tomorrow) excludes 2-days-out exam
  const urgentOnly = computeBadgeSummary(
    {
      ...baseState,
      [STORAGE_KEYS.BADGE_MODE]: "urgent"
    },
    now
  );
  assert.equal(urgentOnly.urgentCount, 1);
  assert.equal(urgentOnly.text, "1");

  // badgeMode === "off" hides badge text completely
  const badgeOff = computeBadgeSummary(
    {
      ...withRealOverdue,
      [STORAGE_KEYS.BADGE_MODE]: "off"
    },
    now
  );
  assert.equal(badgeOff.urgentCount, 0);
  assert.equal(badgeOff.text, "");
});

test("classifyCourses handles real 14 Ivey courses + restricted/unopened courses safely", () => {
  // Append a real Canvas access_restricted_by_date stub (lacks term & course_code!)
  const mixed = [
    ...sampleCourses,
    { id: "9999", name: "9100-Unopened Next Term", access_restricted_by_date: true }
  ];

  const classified = classifyCourses(mixed, {
    now: new Date("2026-11-28T04:30:00Z")
  });

  assert.equal(classified.length, 15);

  const enabled = classified.filter((c) => c.defaultEnabled);
  assert.equal(enabled.length, 9, "Should enable exactly the 9 regular Term 2026 Fall courses");
  assert.ok(enabled.every((c) => c.termName === "Term 2026 Fall"));

  const byId = new Map(classified.map((c) => [c.id, c]));
  // Future Term 2027 Winter courses disabled by default
  assert.equal(byId.get("1010").defaultEnabled, false);
  assert.equal(byId.get("1011").defaultEnabled, false);
  // Non-academic shells disabled by default
  assert.equal(byId.get("1012").defaultEnabled, false); // Career Management
  assert.equal(byId.get("1013").defaultEnabled, false); // Community
  assert.equal(byId.get("1013").courseCode, "COM 901");  // Trimmed trailing space!
  assert.equal(byId.get("1014").defaultEnabled, false); // Conference shell / Term 2025
  // Restricted course safe (no crash on missing term/course_code)
  assert.equal(byId.get("9999").accessRestricted, true);
  assert.equal(byId.get("9999").defaultEnabled, false);
  assert.equal(byId.get("9999").termName, null);
});

test("resolveContentTab resolves real Session Summary tab and honors Modules -> Syllabus -> Home priority", () => {
  // Real course 1001 fixture
  const resolved1001 = resolveContentTab(sampleTabs1001, "1001");
  assert.deepEqual(resolved1001, {
    url: "https://learn.ivey.ca/courses/1001/external_tools/501",
    label: "Session Summary"
  });

  // Modules when no Session Summary (or when Session Summary is hidden)
  const resolvedModules = resolveContentTab(
    [
      { id: "home", label: "Home", html_url: "/courses/7001" },
      { id: "context_external_tool_99", label: "Session Summary", html_url: "/courses/7001/external_tools/99", hidden: true },
      { id: "modules", label: "Modules", html_url: "/courses/7001/modules" },
      { id: "syllabus", label: "Syllabus", html_url: "/courses/7001/assignments/syllabus" }
    ],
    "7001"
  );
  assert.deepEqual(resolvedModules, {
    url: "https://learn.ivey.ca/courses/7001/modules",
    label: "Modules"
  });

  // Syllabus fallback
  const resolvedSyllabus = resolveContentTab(
    [
      { id: "home", label: "Home", html_url: "/courses/7002" },
      { id: "syllabus", label: "Course Syllabus", html_url: "/courses/7002/assignments/syllabus" }
    ],
    "7002"
  );
  assert.deepEqual(resolvedSyllabus, {
    url: "https://learn.ivey.ca/courses/7002/assignments/syllabus",
    label: "Syllabus"
  });

  // Empty tabs fallback
  assert.deepEqual(resolveContentTab([], "7003"), {
    url: "https://learn.ivey.ca/courses/7003",
    label: "Course Home"
  });
});

test("computeAutoCompleted prevents 0-score Missing false completion and covers all Canvas states", () => {
  // CRITICAL P0 (B5): 0-score graded + missing MUST NOT auto-complete!
  assert.equal(
    computeAutoCompleted({
      excused: false,
      submittedAt: null,
      workflowState: "graded",
      missing: true,
      plannerMarkedComplete: false
    }),
    false
  );

  // Graded & NOT missing (e.g. in-class presentation graded without online upload) -> complete
  assert.equal(
    computeAutoCompleted({
      excused: false,
      submittedAt: null,
      workflowState: "graded",
      missing: false
    }),
    true
  );

  // Excused -> complete even if missing flag is true
  assert.equal(
    computeAutoCompleted({ excused: true, workflowState: "unsubmitted", missing: true }),
    true
  );

  // Pending review -> complete
  assert.equal(
    computeAutoCompleted({ workflowState: "pending_review" }),
    true
  );

  // Submitted timestamp present -> complete
  assert.equal(
    computeAutoCompleted({ submittedAt: "2026-11-29T20:00:00Z", workflowState: "unsubmitted" }),
    true
  );

  // Native Canvas Planner override -> complete
  assert.equal(
    computeAutoCompleted({ workflowState: "unsubmitted", plannerMarkedComplete: true }),
    true
  );

  // Non-submittable submissionTypes never flagged missing
  assert.equal(isNonSubmittableOnly(["none"]), true);
  assert.equal(isNonSubmittableOnly(["on_paper"]), true);
  assert.equal(isNonSubmittableOnly(["none", "on_paper"]), true);
  assert.equal(isNonSubmittableOnly(["online_upload"]), false);
  assert.equal(isNonSubmittableOnly(["external_tool"]), false);
});

test("maps real course 1001 assignment_groups, deduplicates real planner_items, and maps real announcements", () => {
  const course1001 = {
    id: "1001",
    courseCode: "BUS 101-A",
    name: "1001-Digital Strategy",
    termName: "Term 2026 Fall",
    contentTabUrl: "https://learn.ivey.ca/courses/1001/external_tools/501",
    contentTabLabel: "Session Summary"
  };

  // Add synthetic edge cases to test quiz_id dedup, graded discussion dedup, ungraded discussion, wiki_page, planner_note, 0-score missing, on_paper missing suppression
  const extendedGroups = [
    ...sampleGroups1001,
    {
      id: "99900",
      name: "Synthetic Edge Cases",
      assignments: [
        {
          id: "88001",
          quiz_id: "55001",
          name: "Classic Quiz 1",
          due_at: "2026-12-03T04:59:59Z",
          lock_at: "2026-12-04T04:59:59Z",
          unlock_at: "2026-12-01T05:00:00Z",
          locked_for_user: true,
          lock_explanation: "This quiz is locked until Dec 1 at 12am.",
          description: null,
          points_possible: 10,
          submission_types: ["online_quiz"],
          html_url: "https://learn.ivey.ca/courses/1001/assignments/88001",
          submission: { workflow_state: "unsubmitted", submitted_at: null, missing: false, late: false, excused: false }
        },
        {
          id: "88002",
          name: "Graded Discussion",
          due_at: "2026-12-02T04:59:59Z",
          points_possible: 5,
          submission_types: ["discussion_topic"],
          html_url: "https://learn.ivey.ca/courses/1001/assignments/88002",
          submission: { workflow_state: "graded", submitted_at: null, missing: true, late: false, excused: false, score: 0 }
        },
        {
          id: "88003",
          name: "In-Class Case Presentation",
          due_at: "2026-11-25T16:00:00Z",
          points_possible: 15,
          submission_types: ["on_paper"],
          html_url: "https://learn.ivey.ca/courses/1001/assignments/88003",
          submission: { workflow_state: "unsubmitted", submitted_at: null, missing: true, late: false, excused: false }
        }
      ]
    }
  ];

  const extendedPlanner = [
    ...samplePlanner1001,
    // Duplicate Classic Quiz via quiz_id 55001 WITH planner_override.marked_complete = true!
    {
      course_id: "1001",
      plannable_type: "quiz",
      plannable_id: "55001",
      plannable: { id: "55001", title: "Classic Quiz 1", due_at: "2026-12-03T04:59:59Z" },
      planner_override: { marked_complete: true },
      html_url: "/courses/1001/quizzes/55001"
    },
    // Duplicate graded discussion via plannable.assignment_id
    {
      course_id: "1001",
      plannable_type: "discussion_topic",
      plannable_id: "77001",
      plannable: { id: "77001", assignment_id: "88002", title: "Graded Discussion" },
      html_url: "/courses/1001/discussion_topics/77001"
    },
    // Ungraded discussion topic with todo_date -> MUST be kept!
    {
      course_id: "1001",
      plannable_type: "discussion_topic",
      plannable_id: "77002",
      plannable: { id: "77002", title: "Pre-class Reflection Thread", todo_date: "2026-12-02T15:00:00Z" },
      html_url: "/courses/1001/discussion_topics/77002"
    },
    // Wiki page with todo_date -> MUST be kept!
    {
      course_id: "1001",
      plannable_type: "wiki_page",
      plannable_id: "175999",
      plannable: { id: "175999", title: "Read Case Prep", todo_date: "2026-12-01T12:00:00Z" },
      html_url: "courses/1001/pages/read-case-prep"
    },
    // Personal planner_note -> MUST be kept!
    {
      course_id: null,
      plannable_type: "planner_note",
      plannable_id: "33001",
      plannable: { id: "33001", title: "Print case deck", todo_date: "2026-11-30T14:00:00Z", details: "Double-sided" },
      html_url: "/calendar"
    }
  ];

  const signals = buildPlannerCompletionSignals(extendedPlanner);
  const { dues: primary, assignmentIds, quizIds } = mapAssignmentGroupsToDueItems(
    extendedGroups,
    course1001,
    { plannerCompletionSignals: signals }
  );

  const supplements = mapPlannerSupplements(extendedPlanner, {
    coursesById: new Map([["1001", course1001]]),
    seenAssignmentIds: assignmentIds,
    seenQuizIds: quizIds
  });

  const all = [...primary, ...supplements];
  const byId = new Map(all.map((d) => [d.id, d]));

  // Verify NO quiz- prefix ever emitted and NO duplicate assignment-3002 or announcement
  assert.equal(all.some((d) => d.id.startsWith("quiz-")), false);
  assert.equal(all.some((d) => d.id.startsWith("announcement-")), false);
  assert.equal(all.filter((d) => d.id === "assignment-3002").length, 1);

  // Real items from course 1001
  assert.equal(byId.get("assignment-3001").dueAt, null); // Undated Contribution
  assert.equal(byId.get("assignment-3001").missing, false);
  assert.equal(byId.get("assignment-3002").isGroupTask, true);
  assert.equal(byId.get("assignment-3002").pointsPossible, 35);
  assert.equal(byId.get("assignment-3002").courseContentLabel, "Session Summary");

  // Real Exam & Session calendar_events preserved from planner with endAt & locationName!
  assert.equal(byId.get("calendar_event-6003").title, "BUS 101 Final Exam");
  assert.equal(byId.get("calendar_event-6003").source, "calendar_event");
  assert.equal(byId.get("calendar_event-6003").endAt, "2026-12-01T18:30:00Z");
  assert.equal(byId.get("calendar_event-6003").locationName, "TBD");
  assert.equal(byId.get("calendar_event-6001").locationName, "Room 101");
  assert.equal(byId.get("calendar_event-6001").endAt, "2026-11-19T19:30:00Z");

  // Classic Quiz inherited planner_override.marked_complete = true and preserved lockExplanation
  assert.equal(byId.get("assignment-88001").autoCompleted, true);
  assert.equal(byId.get("assignment-88001").lockedForUser, true);
  assert.equal(byId.get("assignment-88001").lockExplanation, "This quiz is locked until Dec 1 at 12am.");
  assert.equal(byId.get("assignment-88001").descriptionRawHtml, "");

  // 0-score graded + missing -> NOT autoCompleted!
  assert.equal(byId.get("assignment-88002").autoCompleted, false);
  assert.equal(byId.get("assignment-88002").missing, true);
  assert.equal(byId.has("discussion_topic-77001"), false); // Deduplicated!

  // on_paper never flagged missing
  assert.equal(byId.get("assignment-88003").missing, false);

  // Non-assignment planner supplements kept & absolutized
  assert.equal(byId.get("discussion_topic-77002").source, "discussion_topic");
  assert.equal(byId.get("wiki_page-175999").assignmentUrl, "https://learn.ivey.ca/courses/1001/pages/read-case-prep");
  assert.equal(byId.get("planner_note-33001").courseCode, "Personal");

  // Real announcement mapping (preserves messageRawHtml & authorName for inline sanitized preview)
  const anns = mapAnnouncements(sampleAnnouncements1001, {
    coursesById: new Map([["1001", course1001]])
  });
  assert.equal(anns.length, 1);
  assert.deepEqual(anns[0], {
    id: "ann-5001",
    courseId: "1001",
    courseCode: "BUS 101-A",
    title: "Clarification about the Week 9 Case Assignment",
    postedAt: "2026-11-17T16:23:22Z",
    url: "https://learn.ivey.ca/courses/1001/discussion_topics/5001",
    readState: "unread",
    isUrgentKeyword: true,
    messageRawHtml: "<p>Hi everyone, please review the updated discussion prompts before Thursday's class session.</p>",
    authorName: "Course Instructor"
  });

  // Strict Data Contract key verification (all 29 DueItem keys, NO `completed`)
  const EXPECTED_DUE_KEYS = [
    "assignmentUrl",
    "autoCompleted",
    "courseCode",
    "courseContentLabel",
    "courseContentUrl",
    "courseId",
    "courseName",
    "descriptionRawHtml",
    "dueAt",
    "dueChangedAt",
    "endAt",
    "excused",
    "id",
    "isGroupTask",
    "isNew",
    "late",
    "locationName",
    "lockAt",
    "lockExplanation",
    "lockedForUser",
    "missing",
    "pointsPossible",
    "previousDueAt",
    "sessionModule",
    "source",
    "submissionTypes",
    "submittedAt",
    "termName",
    "title",
    "unlockAt"
  ];
  for (const item of all) {
    assert.deepEqual(Object.keys(item).sort(), EXPECTED_DUE_KEYS);
    assert.equal(typeof item.id, "string");
    assert.equal(typeof item.courseId, "string");
  }

  const EXPECTED_ANN_KEYS = [
    "authorName",
    "courseCode",
    "courseId",
    "id",
    "isUrgentKeyword",
    "messageRawHtml",
    "postedAt",
    "readState",
    "title",
    "url"
  ];
  assert.deepEqual(Object.keys(anns[0]).sort(), EXPECTED_ANN_KEYS);
});

test("reconcileDueLifecycle handles initial baseline, 24h isNew expiry, DDL change, ack, and 2nd DDL change", () => {
  const baseItem = {
    id: "assignment-1",
    courseCode: "BUS 101-A",
    title: "Handbook",
    dueAt: "2026-11-30T04:59:59Z",
    autoCompleted: false
  };
  const undatedItem = {
    id: "assignment-2",
    courseCode: "BUS 101-A",
    title: "Contribution",
    dueAt: null,
    autoCompleted: false
  };

  // Initial baseline sync -> items are NOT flagged NEW, undated sorts AFTER dated
  const r1 = reconcileDueLifecycle({
    incomingDues: [undatedItem, baseItem],
    hadPriorSync: false,
    now: new Date("2026-11-27T12:00:00Z")
  });
  assert.deepEqual(r1.dues.map((d) => d.id), ["assignment-1", "assignment-2"]);
  assert.equal(r1.dues[0].isNew, false);
  assert.equal(r1.dues[0].previousDueAt, null);

  // Sync 2: new item appears + assignment-1 deadline pushed back
  const brandNew = {
    id: "assignment-3",
    courseCode: "BUS 101-A",
    title: "Surprise Case",
    dueAt: "2026-12-01T04:59:59Z",
    autoCompleted: false
  };
  const moved1 = { ...baseItem, dueAt: "2026-12-03T04:59:59Z" };

  const r2 = reconcileDueLifecycle({
    incomingDues: [moved1, undatedItem, brandNew],
    previousDues: r1.dues,
    existingKnownIds: r1.knownIds,
    existingDueSnapshotById: r1.dueSnapshotById,
    ddlChangeAcks: {},
    hadPriorSync: true,
    now: new Date("2026-11-27T18:00:00Z")
  });
  const byId2 = new Map(r2.dues.map((d) => [d.id, d]));
  assert.equal(byId2.get("assignment-3").isNew, true);
  assert.equal(byId2.get("assignment-1").previousDueAt, "2026-11-30T04:59:59Z");
  assert.equal(byId2.get("assignment-1").dueChangedAt, "2026-11-27T18:00:00.000Z");

  // Sync 3 (25h later, user acked assignment-1): assignment-3 isNew expires, assignment-1 change cleared
  const r3 = reconcileDueLifecycle({
    incomingDues: [moved1, undatedItem, brandNew],
    previousDues: r2.dues,
    existingKnownIds: r2.knownIds,
    existingDueSnapshotById: r2.dueSnapshotById,
    ddlChangeAcks: { "assignment-1": "2026-12-03T04:59:59Z" },
    hadPriorSync: true,
    now: new Date("2026-11-28T19:00:00Z")
  });
  const byId3 = new Map(r3.dues.map((d) => [d.id, d]));
  assert.equal(byId3.get("assignment-3").isNew, false);
  assert.equal(byId3.get("assignment-1").previousDueAt, null);
  assert.equal(byId3.get("assignment-1").dueChangedAt, null);

  // Sync 4: professor removes deadline (dueAt -> null) -> triggers fresh DDL Changed despite old ack!
  const removedDue = { ...moved1, dueAt: null };
  const r4 = reconcileDueLifecycle({
    incomingDues: [removedDue],
    previousDues: r3.dues,
    existingKnownIds: r3.knownIds,
    existingDueSnapshotById: r3.dueSnapshotById,
    ddlChangeAcks: { "assignment-1": "2026-12-03T04:59:59Z" },
    hadPriorSync: true,
    now: new Date("2026-11-29T10:00:00Z")
  });
  assert.equal(r4.dues[0].previousDueAt, "2026-12-03T04:59:59Z");
  assert.equal(r4.dues[0].dueChangedAt, "2026-11-29T10:00:00.000Z");
});

test("runWithConcurrency strictly respects max concurrency = 4 and Promise.allSettled isolation", async () => {
  let active = 0;
  let peak = 0;
  const items = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const results = await runWithConcurrency(items, 4, async (n) => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, 10));
    active -= 1;
    if (n === 5) throw new Error("boom");
    return n * 10;
  });

  assert.ok(peak <= 4, `Expected peak concurrency <= 4, got ${peak}`);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 8);
  assert.equal(results[4].status, "rejected");
});

test("end-to-end SyncService + mid-sync checkbox race protection + 401 cache preservation + single-flight dedup", async () => {
  let nowMs = Date.parse("2026-11-28T04:30:00Z");
  let tabsFetchCount = 0;
  let groupsFetchCount = 0;
  let failAuth = false;
  let releaseSyncGate;
  let syncGatePromise = null;

  const client = createCanvasClient({
    fetchImpl: async (url) => {
      if (failAuth) {
        return jsonRes(
          { status: "unauthenticated", errors: [{ message: "user authorization required" }] },
          { status: 401 }
        );
      }
      if (url.endsWith("/api/v1/users/self")) {
        return jsonRes({ id: "100001", name: "Student Example" });
      }
      if (url.includes("/api/v1/courses?")) {
        // Restrict to 2 courses: 1001 (real) + 1002 (will 403 to test per-course isolation!)
        return jsonRes(sampleCourses.filter((c) => c.id === "1001" || c.id === "1002"));
      }
      if (url.includes("/courses/1001/tabs")) {
        tabsFetchCount += 1;
        return jsonRes(sampleTabs1001);
      }
      if (url.includes("/courses/1002/tabs")) {
        return jsonRes({ errors: [{ message: "unauthorized" }] }, { status: 403 });
      }
      if (url.includes("/courses/1001/assignment_groups")) {
        groupsFetchCount += 1;
        if (syncGatePromise) await syncGatePromise;
        return jsonRes(sampleGroups1001);
      }
      if (url.includes("/courses/1002/assignment_groups")) {
        return jsonRes({ errors: [{ message: "unauthorized" }] }, { status: 403 });
      }
      if (url.includes("/api/v1/planner/items")) {
        return jsonRes(samplePlanner1001);
      }
      if (url.includes("/api/v1/announcements")) {
        return jsonRes(sampleAnnouncements1001);
      }
      if (url.includes("/courses/1001/modules")) {
        return jsonRes(sampleModules1001);
      }
      if (url.includes("/courses/1002/modules")) {
        return jsonRes({ errors: [{ message: "unauthorized" }] }, { status: 403 });
      }
      if (url.includes("/api/v1/users/self/activity_stream")) {
        return jsonRes(sampleActivityStream);
      }
      if (url.includes("/api/v1/conversations")) {
        return jsonRes([
          {
            id: "9001",
            subject: "Team 4 Case Check-In",
            workflow_state: "unread",
            last_message: "Hey team, uploaded the final slides!",
            last_message_at: "2026-11-28T02:00:00Z",
            context_code: "course_1001",
            context_name: "1001-Digital Strategy"
          }
        ]);
      }
      if (url.includes("/folders")) return jsonRes([{ id: "10", full_name: "course files/Slides" }]);
      if (url.includes("/files?")) {
        return jsonRes([
          {
            id: "7001",
            display_name: "Deck 1.pptx",
            filename: "Deck_1.pptx",
            folder_id: "10",
            size: 1024,
            url: "https://learn.ivey.ca/files/7001/download"
          }
        ]);
      }
      if (url.includes("/api/v1/files/")) return jsonRes({ id: "7002", display_name: "ModuleFile.pdf", url: "https://learn.ivey.ca/files/7002/download" });
      if (url.includes("/students/submissions")) return jsonRes([]);
      if (url.includes("/users/self/groups")) return jsonRes([{ id: "55", name: "Team 4", course_id: "1001", members_count: 2, users: [{ id: "100001", name: "Student Example" }] }]);
      throw new Error(`Unexpected URL in test: ${url}`);
    }
  });

  const storageManager = createStorageManager(createMemoryStorage());
  const syncService = createSyncService({
    canvasClient: client,
    storageManager,
    nowProvider: () => new Date(nowMs)
  });

  // 1. Initial sync (single-flight: two concurrent calls share 1 fetch pass!)
  const [resA, resB] = await Promise.all([
    handleRuntimeMessage({ type: "sync", force: false }, { service: syncService, storage: storageManager, onStateMutated: async () => {} }),
    handleRuntimeMessage({ type: "sync", force: false }, { service: syncService, storage: storageManager, onStateMutated: async () => {} })
  ]);
  assert.equal(resA.ok, true);
  assert.equal(resB.ok, true);
  assert.equal(groupsFetchCount, 1, "Single-flight must deduplicate concurrent sync calls");
  assert.equal(tabsFetchCount, 1);
  assert.deepEqual(resA.failedCourseIds, ["1002"], "403 course skipped without failing global sync");

  // 2. TTL check: calling non-forced sync 1 min later skips network
  nowMs += 60_000;
  const resSkipped = await syncService.sync({ force: false });
  assert.equal(resSkipped.skipped, true);
  assert.equal(groupsFetchCount, 1);

  // 3. CRITICAL RACE TEST (M3 Audit #3):
  // Start a forced sync, pause it mid-flight, user checks off group assignment-3002, then resume sync!
  syncGatePromise = new Promise((resolve) => {
    releaseSyncGate = resolve;
  });
  const inFlightForced = syncService.sync({ force: true });

  // Wait a microtask tick so sync reaches assignment_groups pause gate
  await new Promise((r) => setTimeout(r, 15));

  // User clicks checkbox WHILE sync is in flight!
  const toggleRes = await handleRuntimeMessage(
    { type: "toggleCompleted", id: "assignment-3002", completed: true },
    { service: syncService, storage: storageManager, onStateMutated: async () => {} }
  );
  assert.equal(toggleRes.ok, true);
  assert.equal(toggleRes.completed, true);

  // Resume and finish forced sync
  releaseSyncGate();
  syncGatePromise = null;
  const forcedRes = await inFlightForced;
  assert.equal(forcedRes.ok, true);
  assert.equal(groupsFetchCount, 2);
  assert.equal(tabsFetchCount, 1, "24h /tabs TTL respected on forced sync!");

  // Verify checkbox DID NOT BOUNCE BACK and NO completed field stored in term.dues!
  const postRaceState = await storageManager.getFullState();
  const handbook = postRaceState[STORAGE_KEYS.TERM_DUES].find((d) => d.id === "assignment-3002");
  assert.ok(handbook);
  assert.equal("completed" in handbook, false);
  assert.equal(postRaceState[STORAGE_KEYS.MANUAL_OVERRIDES]["assignment-3002"], true);
  assert.equal(
    computeEffectiveCompleted(handbook, postRaceState[STORAGE_KEYS.MANUAL_OVERRIDES]),
    true
  );

  // 4. Session expiry (401) MUST preserve cached dues, announcements, and manualOverrides!
  failAuth = true;
  nowMs += 10 * 60_000;
  const expiredRes = await syncService.sync({ force: false });
  assert.equal(expiredRes.ok, false);
  assert.equal(expiredRes.status, "session_expired");

  const after401 = await storageManager.getFullState();
  assert.equal(after401[STORAGE_KEYS.SYNC_STATUS].state, "session_expired");
  assert.ok(after401[STORAGE_KEYS.TERM_DUES].length > 0, "Cached dues MUST survive 401");
  assert.equal(after401[STORAGE_KEYS.TERM_ANNOUNCEMENTS].length, 1);
  assert.equal(after401[STORAGE_KEYS.MANUAL_OVERRIDES]["assignment-3002"], true);

  // 5. Trailing forced-sync coalescing: calling updatePrefs (force: true) mid-sync runs 1 clean trailing pass
  failAuth = false;
  syncGatePromise = new Promise((resolve) => {
    releaseSyncGate = resolve;
  });
  const firstRun = syncService.sync({ force: true });
  await new Promise((r) => setTimeout(r, 15));

  // Mid-flight: user mutes all courses via updatePrefs -> triggers queued forced sync
  const prefsPromise = handleRuntimeMessage(
    { type: "updatePrefs", prefs: { enabledCourseIds: [] } },
    { service: syncService, storage: storageManager, onStateMutated: async () => {} }
  );

  releaseSyncGate();
  syncGatePromise = null;
  await firstRun;
  const prefsRes = await prefsPromise;
  assert.equal(prefsRes.ok, true);
  assert.deepEqual(prefsRes.state[STORAGE_KEYS.ENABLED_COURSE_IDS], []);
  assert.deepEqual(prefsRes.state[STORAGE_KEYS.TERM_DUES], []);
  // manualOverrides still survives course toggle & clearCache!
  assert.equal(prefsRes.state[STORAGE_KEYS.MANUAL_OVERRIDES]["assignment-3002"], true);

  const clearRes = await handleRuntimeMessage(
    { type: "clearCache", includeOverrides: false },
    { service: syncService, storage: storageManager, onStateMutated: async () => {} }
  );
  assert.equal(clearRes.ok, true);
  assert.equal(clearRes.state[STORAGE_KEYS.MANUAL_OVERRIDES]["assignment-3002"], true);
});

test("normalizes real Session #N modules, matches calendar_event sessions, and builds unified notifications feed", () => {
  const course1001 = {
    id: "1001",
    courseCode: "9084-2 IEF",
    name: "9084-Ivey Essentials Finance",
    termName: "Term 2026 Fall",
    contentTabUrl: "https://learn.ivey.ca/courses/1001/modules",
    contentTabLabel: "Modules"
  };

  // 1. Real module normalization strips "End: ..." markers and extracts Session #10 topic & anchor URL
  const normalizedMods = normalizeCourseModules(sampleModules1001, "1001");
  assert.equal(normalizedMods.length, 2);
  const s10 = normalizedMods.find((m) => m.sessionNumber === 10);
  assert.ok(s10);
  assert.equal(s10.topic, "Introduction to Capital Markets - Debt and Bonds");
  assert.equal(s10.moduleUrl, "https://learn.ivey.ca/courses/1001/modules#context_module_20130");
  assert.deepEqual(
    s10.items.map((i) => i.title),
    [
      "Prep Work",
      "Lecture: Introduction to Capital Markets - Debt and Bonds",
      "Post Work",
      "Progress Check Questions 1: Intro to Debt and Bonds Lecture (Session 10)"
    ]
  );

  // 2. Planner calendar_event "Session 10" automatically binds to Session #10 module!
  const supplements = mapPlannerSupplements(samplePlanner1001, {
    coursesById: new Map([["1001", course1001]]),
    modulesByCourseId: { "1001": { modules: normalizedMods } }
  });
  const evS10 = supplements.find((d) => d.id === "calendar_event-6002");
  assert.ok(evS10?.sessionModule);
  assert.equal(evS10.sessionModule.sessionNumber, 10);
  assert.equal(evS10.sessionModule.moduleUrl, "https://learn.ivey.ca/courses/1001/modules#context_module_20130");

  // 3. Unified notifications feed deduplicates announcements, cleans plain-text DDL emails, maps Grades & Inbox
  const anns = mapAnnouncements(sampleAnnouncements1001, {
    coursesById: new Map([["1001", course1001]])
  });
  // Also include a duplicate Announcement 5001 in activityStream to prove deduplication
  const streamWithDup = [
    ...sampleActivityStream,
    {
      id: "4999999",
      type: "Announcement",
      course_id: "1001",
      announcement_id: "5001",
      title: "Clarification about the Week 9 Case Assignment",
      read_state: false,
      created_at: "2026-11-17T16:23:22Z",
      html_url: "https://learn.ivey.ca/courses/1001/announcements/5001"
    }
  ];
  const convs = [
    {
      id: "9001",
      subject: "Team 4 Case Check-In",
      workflow_state: "unread",
      last_message: "Hey team, uploaded the final slides!",
      last_message_at: "2026-11-28T02:00:00Z",
      context_code: "course_1001"
    }
  ];

  const feed = buildNotificationsFeed({
    announcements: anns,
    activityStream: streamWithDup,
    conversations: convs,
    coursesById: new Map([["1001", course1001]]),
    enabledCourseIds: new Set(["1001"])
  });

  // 1 inbox + 1 grade + 2 DDL messages + 2 distinct announcements (5001 deduped + 67578) = 6 items
  assert.equal(feed.length, 6);
  assert.equal(feed[0].category, "inbox");
  assert.equal(feed[0].url, "https://learn.ivey.ca/conversations/9001");
  assert.equal(feed[0].unread, true);

  const gradeNotif = feed.find((n) => n.category === "grade");
  assert.ok(gradeNotif);
  assert.equal(gradeNotif.score, 18.5);
  assert.equal(gradeNotif.pointsPossible, 20);
  assert.match(gradeNotif.bodyRawHtml, /Strong valuation breakdown/);

  const ddlNotif = feed.find((n) => n.id === "notif-msg-4322706");
  assert.ok(ddlNotif);
  assert.equal(ddlNotif.category, "ddl");
  // Stripped trailing ", 9084-Ivey Essentials Finance" and email footer!
  assert.doesNotMatch(ddlNotif.title, /9084-Ivey Essentials Finance/);
  assert.doesNotMatch(ddlNotif.bodyRawHtml, /You received this email|Click here to view/i);
  assert.match(ddlNotif.bodyRawHtml, /No Due Date/);

  // Verify cleanPlainNotificationHtml escapes HTML entities safely and strips 8+ underscore footers
  assert.equal(
    cleanPlainNotificationHtml("Score <20> & good\n____________\nYou received this email because..."),
    "<p>Score &lt;20&gt; &amp; good</p>"
  );

  // S-01: Long Canvas Inbox message body is truncated to a clean summary
  const longFeed = buildNotificationsFeed({
    conversations: [
      {
        id: "9002",
        subject: "Long thread",
        workflow_state: "unread",
        last_message: "A".repeat(260) + "\n____________\nYou received this email because...",
        last_message_at: "2026-11-28T03:00:00Z",
        context_code: "course_1001"
      }
    ],
    coursesById: new Map([["1001", course1001]]),
    enabledCourseIds: new Set(["1001"])
  });
  assert.ok(longFeed[0].bodyRawHtml.length < 210, `Expected truncated summary, got length ${longFeed[0].bodyRawHtml.length}`);
  assert.match(longFeed[0].bodyRawHtml, /…<\/p>$/);
});

test("Winter term auto-switching across Nov, Dec overlap, Jan rollover, same-year rollover, and full-year courses", async () => {
  const mixedWithFullYear = [
    ...sampleCourses,
    {
      id: "1099",
      name: "1099-Ivey Field Project (Full Year)",
      course_code: "BUS 999",
      workflow_state: "available",
      start_at: "2026-09-01T05:00:00Z",
      end_at: "2027-04-30T04:00:00Z",
      term: { id: "410", name: "Term 2026-2027" }
    }
  ];

  // 1. Nov 28, 2026: Fall 2026 + Full-year enabled; Winter 2027 (>14d away) disabled
  const nov = new Map(classifyCourses(mixedWithFullYear, { now: new Date("2026-11-28T12:00:00Z") }).map((c) => [c.id, c]));
  assert.equal(nov.get("1001").defaultEnabled, true);
  assert.equal(nov.get("1010").defaultEnabled, false);
  assert.equal(nov.get("1099").defaultEnabled, true);

  // 2. Dec 20, 2026 (within 14d of Jan 1): Fall stays ON (exams finishing!) AND Winter turns ON!
  const dec20 = new Map(classifyCourses(mixedWithFullYear, { now: new Date("2026-12-20T12:00:00Z") }).map((c) => [c.id, c]));
  assert.equal(dec20.get("1001").defaultEnabled, true, "Fall MUST remain enabled during Dec overlap");
  assert.equal(dec20.get("1010").defaultEnabled, true, "Winter opens within 14 days of start");
  assert.equal(dec20.get("1099").defaultEnabled, true);

  // 3. Jan 2, 2027 (Winter started!): Fall 2026 flips OFF automatically even with end_at: null; Winter + Full-year stay ON!
  const jan2 = new Map(classifyCourses(mixedWithFullYear, { now: new Date("2027-01-02T12:00:00Z") }).map((c) => [c.id, c]));
  assert.equal(jan2.get("1001").defaultEnabled, false, "Fall MUST auto-disable once Winter starts");
  assert.equal(jan2.get("1010").defaultEnabled, true);
  assert.equal(jan2.get("1011").defaultEnabled, true);
  assert.equal(jan2.get("1099").defaultEnabled, true, "Multi-year 2026-2027 course MUST stay active in Winter");

  // 4. Same-year rollover: Winter 2027 vs Fall 2027 (no start_at on Fall, or started Sep 2027) -> Winter flips OFF!
  const sameYear = classifyCourses(
    [
      { id: "w1", name: "Winter Course", term: { name: "Term 2027 Winter" }, start_at: "2027-01-01T05:00:00Z", end_at: null },
      { id: "f1", name: "Fall Course", term: { name: "Term 2027 Fall" }, start_at: "2027-09-01T05:00:00Z", end_at: null }
    ],
    { now: new Date("2027-09-10T12:00:00Z") }
  );
  const syById = new Map(sameYear.map((c) => [c.id, c]));
  assert.equal(syById.get("w1").defaultEnabled, false);
  assert.equal(syById.get("f1").defaultEnabled, true);

  // 5. End-to-end SyncService rollover: legacy enabledCourseIds from Fall auto-migrates to Winter on Jan 2!
  let currentNow = Date.parse("2026-11-28T12:00:00Z");
  const client = createCanvasClient({
    fetchImpl: async (url) => {
      if (url.endsWith("/api/v1/users/self")) return jsonRes({ id: "100001", name: "Student" });
      if (url.includes("/api/v1/courses?")) return jsonRes(sampleCourses.filter((c) => ["1001", "1010"].includes(c.id)));
      if (url.includes("/tabs")) return jsonRes([]);
      if (url.includes("/modules")) return jsonRes([]);
      if (url.includes("/assignment_groups")) return jsonRes([]);
      if (url.includes("/planner/items")) return jsonRes([]);
      if (url.includes("/announcements")) return jsonRes([]);
      if (url.includes("/activity_stream")) return jsonRes([]);
      if (url.includes("/conversations")) return jsonRes([]);
      if (url.includes("/folders") || url.includes("/files") || url.includes("/students/submissions") || url.includes("/groups")) return jsonRes([]);
      throw new Error(`Unexpected ${url}`);
    }
  });
  const sm = createStorageManager(createMemoryStorage());
  await sm.updatePrefs({ enabledCourseIds: ["1001"] });
  const svc = createSyncService({ canvasClient: client, storageManager: sm, nowProvider: () => new Date(currentNow) });
  await svc.sync({ force: true });
  let state = await sm.getFullState();
  assert.equal(state[STORAGE_KEYS.ACTIVE_TERM_KEY], "2026-4");
  assert.deepEqual(state[STORAGE_KEYS.ENABLED_COURSE_IDS], ["1001"]);

  // Advance clock to Jan 2, 2027: Fall 1001 is no longer active -> migrates enabledCourseIds to null so Winter 1010 activates!
  currentNow = Date.parse("2027-01-02T12:00:00Z");
  const rolloverRes = await svc.sync({ force: true });
  assert.equal(rolloverRes.ok, true);
  state = await sm.getFullState();
  assert.equal(state[STORAGE_KEYS.ACTIVE_TERM_KEY], "2027-1");
  assert.equal(state[STORAGE_KEYS.ENABLED_COURSE_IDS], null);
});

test("S-01 7-day stale session_expired auto-clears term cache, and background tab recovery works", async () => {
  const { handleCanvasTabUpdated, SYNC_ALARM_PERIOD_MINUTES } = await import("../extension/src/background.js");
  assert.equal(SYNC_ALARM_PERIOD_MINUTES, 20);

  let nowMs = Date.parse("2026-11-28T12:00:00Z");
  let failAuth = false;
  const client = createCanvasClient({
    fetchImpl: async (url) => {
      if (failAuth) return jsonRes({ status: "unauthenticated" }, { status: 401 });
      if (url.endsWith("/api/v1/users/self")) return jsonRes({ id: "100001", name: "Student" });
      if (url.includes("/api/v1/courses?")) return jsonRes([sampleCourses[1]]);
      if (url.includes("/tabs")) return jsonRes(sampleTabs1001);
      if (url.includes("/modules")) return jsonRes([]);
      if (url.includes("/assignment_groups")) return jsonRes(sampleGroups1001);
      if (url.includes("/planner/items")) return jsonRes([]);
      if (url.includes("/announcements")) return jsonRes([]);
      if (url.includes("/activity_stream")) return jsonRes([]);
      if (url.includes("/conversations")) return jsonRes([]);
      if (url.includes("/folders") || url.includes("/files") || url.includes("/students/submissions") || url.includes("/groups")) return jsonRes([]);
      throw new Error(`Unexpected ${url}`);
    }
  });
  const sm = createStorageManager(createMemoryStorage());
  const svc = createSyncService({ canvasClient: client, storageManager: sm, nowProvider: () => new Date(nowMs) });
  await svc.sync({ force: true });

  failAuth = true;
  nowMs += 60 * 60_000;
  await svc.sync({ force: true });
  let st = await sm.getFullState();
  assert.equal(st[STORAGE_KEYS.SYNC_STATUS].state, "session_expired");
  assert.ok(st[STORAGE_KEYS.TERM_DUES].length > 0, "Recent expiry preserves cache");

  // 8 days later, still expired -> auto-clears cached Canvas data
  nowMs += 8 * 86_400_000;
  await svc.sync({ force: true });
  st = await sm.getFullState();
  assert.deepEqual(st[STORAGE_KEYS.TERM_DUES], []);
  assert.deepEqual(st[STORAGE_KEYS.TERM_GRADES], []);
  assert.equal(st[STORAGE_KEYS.USER], null);

  // User visits learn.ivey.ca/courses/1001 after signing in -> tab recovery syncs automatically!
  failAuth = false;
  const ignored = await handleCanvasTabUpdated(
    1,
    { status: "complete" },
    { url: "https://learn.ivey.ca/login" },
    { service: svc, storage: sm, onStateMutated: async () => {}, nowMs: () => nowMs }
  );
  assert.equal(ignored.triggered, false);

  const recovered = await handleCanvasTabUpdated(
    1,
    { status: "complete" },
    { url: "https://learn.ivey.ca/courses/1001" },
    { service: svc, storage: sm, onStateMutated: async () => {}, nowMs: () => nowMs }
  );
  assert.equal(recovered.triggered, true);
  st = await sm.getFullState();
  assert.equal(st[STORAGE_KEYS.SYNC_STATUS].state, "ok");
  assert.ok(st[STORAGE_KEYS.TERM_DUES].length > 0);
});
