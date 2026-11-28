import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { computeCourseStanding, formatPercent } from "../extension/src/utils/grades.js";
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
  assert.match(ics, /LOCATION:Room 1340\\, Ivey Building/);
  assert.doesNotMatch(ics, /Already Submitted Item/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
});

test("GradesView and SettingsView render privacy masking, What-If inputs, FAQ, and DOMPurify credit in DOM", () => {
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
            items: [
              {
                id: "a1",
                title: "Case Memo",
                pointsPossible: 20,
                score: 18,
                url: "https://learn.ivey.ca/courses/1001/assignments/1"
              }
            ]
          }
        ]
      }
    ];

    const gradesEl = createGradesView({
      grades: sampleGrades,
      expandedCourseIds: new Set(["1001"]),
      hideGrades: false,
      whatIfScores: {}
    });
    assert.match(gradesEl.textContent, /90%/);
    assert.match(gradesEl.textContent, /Actively improving/);
    assert.match(gradesEl.textContent, /Set syllabus \/ Contribution %/);
    assert.ok(gradesEl.querySelector(".td-whatif-input"));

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
      state: {},
      ui: {},
      onExportIcs: () => {
        exported = true;
      }
    });
    assert.match(settingsEl.textContent, /Common questions/);
    assert.match(settingsEl.textContent, /Export \.ics calendar/);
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
