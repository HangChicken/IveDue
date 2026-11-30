import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { computeCourseStanding, formatPercent, solveTargetGrade } from "../extension/src/utils/grades.js";
import { buildIcsCalendar } from "../extension/src/utils/ics.js";
import { createGradesView } from "../extension/src/components/grades-view.js";
import { createSettingsView } from "../extension/src/components/settings-view.js";

test("computeCourseStanding handles Ivey 100-pt unweighted courses + Smart Ungraded + What-If + Excused", () => {
  const course = {
    courseId: "1001",
    courseCode: "9047-2 DT",
    courseName: "9047-Digital Transformation",
    applyGroupWeights: false,
    groups: [
      {
        id: "g1",
        name: "Individual Deliverables",
        weight: 0,
        items: [
          { id: "a1", title: "Case Reflection 1", pointsPossible: 20, score: 18, excused: false, omitFromFinalGrade: false },
          { id: "a2", title: "Practice Quiz", pointsPossible: 10, score: 5, excused: false, omitFromFinalGrade: true }
        ]
      },
      {
        id: "g2",
        name: "Team & Final",
        weight: 0,
        items: [
          { id: "a3", title: "Group Handbook", pointsPossible: 35, score: 31.5, excused: false, omitFromFinalGrade: false },
          { id: "a4", title: "Final Exam", pointsPossible: 45, score: null, excused: false, omitFromFinalGrade: false },
          { id: "a5", title: "Medical Excused Quiz", pointsPossible: 5, score: null, excused: true, omitFromFinalGrade: false }
        ]
      }
    ]
  };

  // Smart Ungraded: (18 + 31.5) / (20 + 35) = 49.5 / 55 = 90%
  const base = computeCourseStanding(course);
  assert.equal(base.weighted, false);
  assert.equal(base.earnedPoints, 49.5);
  assert.equal(base.gradedPoints, 55);
  assert.equal(base.totalPoints, 100);
  assert.equal(base.percent, 90);
  assert.equal(base.isWhatIf, false);

  // What-If on ungraded Final Exam: 36 / 45 -> (49.5 + 36) / 100 = 85.5%
  const sim = computeCourseStanding(course, { a4: 36 });
  assert.equal(sim.isWhatIf, true);
  assert.equal(sim.gradedPoints, 100);
  assert.equal(sim.percent, 85.5);

  // Local Ivey Contribution allocation on unweighted course:
  // Written coursework = 90% (assigned remaining 65% weight) + Contribution = 80% (35% weight) -> 86.5%
  const withContribPending = computeCourseStanding(course, {}, { contributionWeight: 35, contributionScore: null });
  assert.equal(withContribPending.hasCustomAllocation, true);
  assert.equal(withContribPending.weighted, true);
  assert.equal(withContribPending.gradedWeight, 65);
  assert.equal(withContribPending.totalWeight, 100);
  assert.equal(withContribPending.percent, 90);

  const withContribScored = computeCourseStanding(course, {}, { contributionWeight: 35, contributionScore: 80 });
  assert.equal(withContribScored.gradedWeight, 100);
  assert.equal(withContribScored.percent, 86.5);
});

test("computeCourseStanding handles Weighted Assignment Groups with Smart Ungraded normalization", () => {
  const weightedCourse = {
    courseId: "6888",
    courseCode: "9084 IEF",
    courseName: "Ivey Essentials Finance",
    applyGroupWeights: true,
    groups: [
      {
        id: "w1",
        name: "Progress Checks",
        weight: 25,
        items: [{ id: "p1", title: "Check 1", pointsPossible: 10, score: 9 }]
      },
      {
        id: "w2",
        name: "Midterm Case",
        weight: 35,
        items: [{ id: "m1", title: "Midterm", pointsPossible: 100, score: 80 }]
      },
      {
        id: "w3",
        name: "Final Exam",
        weight: 40,
        items: [{ id: "f1", title: "Final", pointsPossible: 100, score: null }]
      }
    ]
  };

  // Active weights: 25% at 90% + 35% at 80% = (2250 + 2800) / 60 = 84.166... -> 84.2%
  const st = computeCourseStanding(weightedCourse);
  assert.equal(st.weighted, true);
  assert.equal(st.gradedWeight, 60);
  assert.equal(st.totalWeight, 100);
  assert.equal(st.percent, 84.2);

  assert.equal(formatPercent(st.percent), "84.2%");
  assert.equal(formatPercent(st.percent, { hidden: true }), "•••%");
  assert.equal(formatPercent(null), "—");
});

test("computeCourseStanding respects Canvas drop_lowest and neverDrop rules", () => {
  const courseWithDrops = {
    courseId: "7001",
    courseCode: "9050 QM",
    courseName: "Quantitative Methods",
    applyGroupWeights: true,
    groups: [
      {
        id: "qg",
        name: "Weekly Quizzes",
        weight: 30,
        rules: { dropLowest: 1, dropHighest: 0, neverDrop: ["q1"] },
        items: [
          { id: "q1", title: "Quiz 1 (Mandatory)", pointsPossible: 10, score: 5 },
          { id: "q2", title: "Quiz 2", pointsPossible: 10, score: 6 },
          { id: "q3", title: "Quiz 3", pointsPossible: 10, score: 10 }
        ]
      }
    ]
  };

  // q1 is protected by neverDrop, so q2 (6/10 = 60%) is dropped! Remaining: q1 (5) + q3 (10) = 15/20 = 75%
  const standing = computeCourseStanding(courseWithDrops);
  assert.equal(standing.percent, 75);
  const q2Row = standing.groupSummaries[0].items.find((i) => i.id === "q2");
  assert.equal(q2Row.isDropped, true);
  const q1Row = standing.groupSummaries[0].items.find((i) => i.id === "q1");
  assert.equal(q1Row.isDropped, false);
});

test("buildIcsCalendar exports valid RFC 5545 VEVENTs and skips completed/past entries", () => {
  const entries = [
    {
      completed: false,
      isPast: false,
      item: {
        id: "assignment:1001:501",
        title: "DIGITAL LEADERSHIP HANDBOOK, Group Report",
        courseCode: "9047-2 DT",
        courseName: "9047-Digital Transformation",
        dueAt: "2026-11-30T04:59:00Z",
        pointsPossible: 35,
        assignmentUrl: "https://learn.ivey.ca/courses/1001/assignments/501"
      }
    },
    {
      completed: true,
      isPast: false,
      item: {
        id: "assignment:1001:502",
        title: "Already Submitted Item",
        dueAt: "2026-12-01T04:59:00Z"
      }
    },
    {
      completed: false,
      isPast: false,
      item: {
        id: "event:6888:99",
        title: "9084-2 Final Exam",
        courseCode: "9084 IEF",
        dueAt: "2026-12-03T19:00:00Z",
        endAt: "2026-12-03T22:00:00Z",
        locationName: "Room 1340, Ivey Building"
      }
    }
  ];

  const ics = buildIcsCalendar(entries, { now: new Date("2026-11-28T12:00:00Z") });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART:20261130T045900Z/);
  assert.match(ics, /DTEND:20261130T052900Z/); // 30-min default window
  assert.match(ics, /DTSTART:20261203T190000Z/);
  assert.match(ics, /DTEND:20261203T220000Z/);
  assert.match(ics, /X-WR-TIMEZONE:America\/Toronto/);
  assert.match(ics, /URL:https:\/\/learn\.ivey\.ca\/courses\/1001\/assignments\/501/);
  assert.match(ics, /LOCATION:Room 1340\\, Ivey Building/);
  assert.doesNotMatch(ics, /Already Submitted Item/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
});

test("GradesView and SettingsView render unified copy, outline editor drafts, dropped badges, and privacy masking", () => {
  const dom = new JSDOM("<!DOCTYPE html><html><body></body></html>");
  globalThis.document = dom.window.document;
  globalThis.Node = dom.window.Node;

  try {
    const sampleGrades = [
      {
        courseId: "1001",
        courseCode: "9047-2 DT",
        courseName: "9047-Digital Transformation",
        gradesUrl: "https://learn.ivey.ca/courses/1001/grades",
        groups: [
          {
            id: "g1",
            name: "Deliverables",
            weight: 0,
            rules: { dropLowest: 1, dropHighest: 0, neverDrop: [] },
            items: [
              {
                id: "a1",
                title: "Case Memo",
                pointsPossible: 20,
                score: 18,
                url: "https://learn.ivey.ca/courses/1001/assignments/1"
              },
              {
                id: "a0",
                title: "Practice Memo",
                pointsPossible: 20,
                score: 10,
                url: "https://learn.ivey.ca/courses/1001/assignments/0"
              }
            ]
          }
        ]
      }
    ];

    const gradesEl = createGradesView({
      grades: sampleGrades,
      expandedCourseIds: new Set(["1001"]),
      editingAllocCourseIds: new Set(["1001"]),
      allocDrafts: { "1001": { contributionWeight: "35", contributionScore: "84", groupWeights: {} } },
      whatIfDrafts: { a1: "18." },
      whatIfScores: { a1: 18 },
      hideGrades: false
    });
    assert.match(gradesEl.textContent, /90%/);
    assert.doesNotMatch(gradesEl.textContent, /Actively improving|Smart Ungraded/i);
    assert.ok(gradesEl.querySelector("details.td-grade-help"), "Expected collapsible outline weights guide");
    assert.match(gradesEl.textContent, /Course outline weights/);
    assert.match(gradesEl.textContent, /Dropped/);
    assert.equal(gradesEl.querySelector('[data-focus-key="alloc:cw:1001"]').value, "35");
    assert.equal(gradesEl.querySelector('[data-focus-key="whatif:a1"]').value, "18.");

    const maskedEl = createGradesView({
      grades: sampleGrades,
      expandedCourseIds: new Set(["1001"]),
      hideGrades: true,
      whatIfScores: {}
    });
    assert.match(maskedEl.textContent, /•••%/);
    assert.equal(maskedEl.querySelector(".td-whatif-input"), null);

    let exported = false;
    const settingsEl = createSettingsView({
      state: {
        "catalog.courses": [
          { id: "1001", courseCode: "DT", name: "Digital", termName: "Term 2026 Fall", defaultEnabled: true },
          { id: "1010", courseCode: "BC", name: "Comms", termName: "Term 2027 Winter", defaultEnabled: false },
          { id: "1012", courseCode: "CAR", name: "Career Hub", termName: "Term 2026 Fall", defaultEnabled: false, isShell: true }
        ]
      },
      ui: {},
      onExportIcs: () => {
        exported = true;
      }
    });
    assert.match(settingsEl.textContent, /Common questions/);
    assert.match(settingsEl.textContent, /Today & tomorrow/);
    assert.match(settingsEl.textContent, /Toronto time \(default\)/);
    assert.match(settingsEl.textContent, /Sign out of IveDue/);
    assert.match(settingsEl.textContent, /Report a problem/);
    assert.match(settingsEl.textContent, /Export \.ics calendar/);
    assert.doesNotMatch(settingsEl.textContent, /chrome\.storage\.local|Smart Ungraded|\bGET\b/);
    settingsEl.querySelector('[data-focus-key="export:ics"]').click();
    assert.equal(exported, true);
    const purifyLink = Array.from(settingsEl.querySelectorAll("a")).find((a) =>
      a.href.includes("github.com/cure53/DOMPurify")
    );
    assert.ok(purifyLink, "Expected DOMPurify credit link in Settings");
  } finally {
    delete globalThis.document;
    delete globalThis.Node;
  }
});

test("solveTargetGrade computes exact required averages across points, weighted, and Class Contribution modes", () => {
  const pointsCourse = {
    courseId: "1001",
    applyGroupWeights: false,
    groups: [
      {
        id: "g1",
        weight: 0,
        items: [
          { id: "a1", title: "Case", pointsPossible: 50, score: 45 }, // 90%
          { id: "a2", title: "Final", pointsPossible: 50, score: null }
        ]
      }
    ]
  };
  const s1 = solveTargetGrade(pointsCourse, 85);
  assert.equal(s1.status, "achievable");
  assert.equal(s1.requiredPercent, 80); // 45 + 0.8*50 = 85

  const unreachable = solveTargetGrade(pointsCourse, 98);
  assert.equal(unreachable.status, "unreachable");
  assert.equal(unreachable.maxPossiblePercent, 95);

  const lockedIn = solveTargetGrade(pointsCourse, 40);
  assert.equal(lockedIn.status, "locked_in");

  // Auto-bridge with Class Contribution (35%) + ungraded Canvas work
  const contribBridge = solveTargetGrade(pointsCourse, 85, {}, { contributionWeight: 35, contributionScore: 80 });
  // Locked: 80 * 35 + 90 * (65 * 0.5) = 2800 + 2925 = 5725; remainingWeight = 32.5; target*100 = 8500 -> (8500-5725)/32.5 = 85.38 -> 85.4
  assert.equal(contribBridge.status, "achievable");
  assert.equal(contribBridge.requiredPercent, 85.4);
});

test("nothing graded yet: the score comes from Learn's gradebook and says so; course name drops the number", () => {
  const course = {
    courseId: "6885",
    courseCode: "9073-1 DE1",
    courseName: "9073-Digital Essentials 1",
    officialCurrentScore: 84.2,
    groups: [{ id: "g", name: "Assignments", weight: 0, items: [{ id: "x", title: "Check-in", pointsPossible: 10, score: null }] }]
  };
  const st = computeCourseStanding(course);
  assert.equal(st.percent, 84.2);
  assert.equal(st.fromLearn, true);
  const dom = new JSDOM("<!DOCTYPE html><html><body></body></html>");
  globalThis.document = dom.window.document;
  globalThis.Node = dom.window.Node;
  let el;
  try {
    el = createGradesView({ grades: [course], expandedCourseIds: new Set(), whatIfScores: {}, hideGrades: false });
  } finally {
    delete globalThis.document;
    delete globalThis.Node;
  }
  assert.match(el.textContent, /Score from Learn’s gradebook/);
  assert.doesNotMatch(el.textContent, /0 \/ 0 pts/);
  assert.match(el.textContent, /Digital Essentials 1/);
  assert.doesNotMatch(el.textContent, /9073-Digital/, "number already in the chip");
});
