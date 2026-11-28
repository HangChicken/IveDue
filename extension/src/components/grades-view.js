import { h, icon, extLink } from "../utils/dom.js";
import { courseColorSlot, formatShortDate } from "../utils/format.js";
import { computeCourseStanding, formatPercent } from "../utils/grades.js";

function matchesQuery(course, q) {
  if (!q) return true;
  const hay = [
    course.courseCode,
    course.courseName,
    ...(course.groups || []).flatMap((g) => [g.name, ...(g.items || []).map((i) => i.title)])
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

function fmtNum(n) {
  if (typeof n !== "number" || !Number.isFinite(n)) return "—";
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, "");
}

export function createGradesView({
  grades = [],
  enabledCourseIds = null,
  hideGrades = false,
  whatIfScores = {},
  gradeAllocations = {},
  expandedCourseIds = new Set(),
  editingAllocCourseIds = new Set(),
  searchQuery = "",
  timeZone = "America/Toronto",
  onToggleCourse = () => {},
  onToggleAllocEditor = () => {},
  onSaveAllocation = () => {},
  onToggleHide = () => {},
  onWhatIf = () => {},
  onResetWhatIf = () => {}
} = {}) {
  const wrap = h("div", { class: "td-grades-wrap" });
  const q = String(searchQuery || "").trim().toLowerCase();
  const hasAnyWhatIf = Object.keys(whatIfScores || {}).length > 0;

  const visibleCourses = (Array.isArray(grades) ? grades : []).filter(
    (c) => c && (!enabledCourseIds || enabledCourseIds.has(String(c.courseId))) && matchesQuery(c, q)
  );

  const toolbar = h(
    "div",
    { class: "td-grades-bar" },
    h("p", {
      class: "td-muted td-grades-hint",
      text: "Smart Ungraded standing — pending finals don’t drag down your current average. Click any course to test What-If scores or add Syllabus / Contribution weights."
    }),
    h(
      "div",
      { class: "td-grades-actions" },
      hasAnyWhatIf
        ? h(
            "button",
            {
              class: "td-btn td-btn--ghost td-btn--sm",
              attrs: { type: "button" },
              dataset: { focusKey: "grades:reset-whatif" },
              on: { click: () => onResetWhatIf() }
            },
            icon("undo", { size: 13 }),
            "Reset What-If"
          )
        : null,
      h(
        "button",
        {
          class: "td-btn td-btn--sm",
          attrs: {
            type: "button",
            "aria-pressed": hideGrades ? "true" : "false",
            title: hideGrades ? "Show numeric grades" : "Mask numeric grades for classroom privacy"
          },
          dataset: { focusKey: "grades:privacy" },
          on: { click: () => onToggleHide(!hideGrades) }
        },
        icon(hideGrades ? "eye" : "eyeOff", { size: 14 }),
        hideGrades ? "Show scores" : "Hide scores"
      )
    )
  );
  wrap.append(toolbar);

  // Honest Ivey Contribution & Syllabus notice + ongoing improvement status
  wrap.append(
    h(
      "div",
      { class: "td-beta-note", attrs: { role: "note" } },
      h("span", { class: "td-badge td-badge--subtle", text: "Actively improving" }),
      h(
        "span",
        {},
        "At Ivey, ",
        h("strong", { text: "Class Contribution (often 30%–50%)" }),
        " and exact grading splits usually live inside PDF Course Outlines rather than Canvas’s gradebook. We’re working on deeper syllabus data extraction — meanwhile, expand any course and click ",
        h("strong", { text: "Set syllabus / Contribution %" }),
        " to save your outline’s weights locally."
      )
    )
  );

  if (!visibleCourses.length) {
    wrap.append(
      h(
        "div",
        { class: "td-empty td-empty--lg" },
        icon("barChart", { size: 22 }),
        h("p", {
          text: q
            ? "No courses or assessments match your search."
            : "Grade breakdowns appear here right after your courses sync."
        })
      )
    );
    return wrap;
  }

  const list = h("div", { class: "td-grades-list" });

  for (const course of visibleCourses) {
    const cid = String(course.courseId);
    const courseAlloc = gradeAllocations?.[cid] || null;
    const standing = computeCourseStanding(course, whatIfScores, courseAlloc);
    const expanded = expandedCourseIds.has(cid) || Boolean(q);
    const editingAlloc = editingAllocCourseIds.has(cid);
    const syllabusUrl = `https://learn.ivey.ca/courses/${encodeURIComponent(cid)}/assignments/syllabus`;

    const progressRatio = standing.weighted
      ? standing.totalWeight > 0
        ? Math.min(100, Math.round((standing.gradedWeight / standing.totalWeight) * 100))
        : 0
      : standing.totalPoints > 0
        ? Math.min(100, Math.round((standing.gradedPoints / standing.totalPoints) * 100))
        : 0;

    let subText;
    if (standing.weighted) {
      subText = `${standing.gradedWeight}% of ${standing.totalWeight}% syllabus weight graded · ${standing.gradedCount}/${standing.totalCount} items`;
    } else if (standing.totalPoints > 0) {
      subText = hideGrades
        ? `${standing.gradedPoints} / ${standing.totalPoints} pts graded · ${standing.gradedCount}/${standing.totalCount} items`
        : `${fmtNum(standing.earnedPoints)} / ${fmtNum(standing.gradedPoints)} pts earned (${fmtNum(standing.totalPoints - standing.gradedPoints)} pts ungraded)`;
    } else {
      subText = "No graded items published yet";
    }

    const headBtn = h(
      "button",
      {
        class: "td-grade-head",
        attrs: { type: "button", "aria-expanded": expanded ? "true" : "false", "aria-controls": `grade-panel-${cid}` },
        dataset: { focusKey: `gcourse:${cid}` },
        on: { click: () => onToggleCourse(cid) }
      },
      h(
        "div",
        { class: "td-grade-head-main" },
        h(
          "div",
          { class: "td-grade-title-row" },
          h(
            "span",
            { class: "td-course", dataset: { slot: courseColorSlot(cid) } },
            h("span", { class: "td-course-dot" }),
            course.courseCode || "Course"
          ),
          h("span", { class: "td-grade-cname", text: course.courseName || "" }),
          standing.hasCustomAllocation
            ? h("span", { class: "td-badge td-badge--accent", text: "Syllabus %" })
            : null,
          standing.isWhatIf ? h("span", { class: "td-badge td-badge--warn", text: "What-If" }) : null
        ),
        h("div", { class: "td-grade-meta", text: subText }),
        h("div", { class: "td-grade-meter", attrs: { "aria-hidden": "true" } }, h("span", { class: "td-grade-meter-fill", style: { width: `${progressRatio}%` } }))
      ),
      h(
        "div",
        { class: "td-grade-standing" },
        standing.percent !== null
          ? h("span", {
              class: ["td-grade-pct", standing.isWhatIf && "is-whatif", hideGrades && "is-masked"],
              text: formatPercent(standing.percent, { hidden: hideGrades })
            })
          : h("span", { class: "td-grade-empty-pct", text: "Ungraded" }),
        icon("chevronDown", { size: 14, className: "td-grade-chev" })
      )
    );

    const card = h("section", { class: ["td-grade-card", expanded && "is-expanded"], dataset: { courseId: cid } }, headBtn);

    if (expanded) {
      const panel = h("div", { class: "td-grade-panel", attrs: { id: `grade-panel-${cid}` } });

      // Inline Syllabus & Contribution Allocation Editor
      if (editingAlloc) {
        const contribWeightInput = h("input", {
          class: "td-whatif-input",
          type: "number",
          value:
            typeof courseAlloc?.contributionWeight === "number" && courseAlloc.contributionWeight > 0
              ? String(courseAlloc.contributionWeight)
              : "",
          attrs: { min: "0", max: "100", step: "1", placeholder: "e.g. 35", "aria-label": "Class Contribution weight %" }
        });
        const contribScoreInput = h("input", {
          class: "td-whatif-input",
          type: "number",
          value:
            typeof courseAlloc?.contributionScore === "number"
              ? String(courseAlloc.contributionScore)
              : "",
          attrs: { min: "0", max: "100", step: "0.5", placeholder: "optional", "aria-label": "Estimated Contribution score %" }
        });

        const groupInputs = (course.groups || []).map((g) => {
          const savedW = courseAlloc?.groupWeights?.[g.id];
          const inp = h("input", {
            class: "td-whatif-input",
            type: "number",
            value:
              typeof savedW === "number"
                ? String(savedW)
                : typeof g.weight === "number" && g.weight > 0
                  ? String(g.weight)
                  : "",
            attrs: { min: "0", max: "100", step: "1", placeholder: "auto", "aria-label": `${g.name} weight %` }
          });
          return { groupId: g.id, name: g.name, input: inp };
        });

        const editorBox = h(
          "div",
          { class: "td-alloc-box" },
          h(
            "div",
            { class: "td-alloc-head" },
            h("strong", { text: "Local Syllabus & Contribution Allocation" }),
            extLink(syllabusUrl, { class: "td-link td-alloc-link" }, "Check Course Syllabus ↗")
          ),
          h("p", {
            class: "td-muted td-alloc-desc",
            text: "Tip: If you only enter Class Contribution % (e.g. 35%), IveDue automatically assigns the remaining 65% across your Canvas deliverables."
          }),
          h(
            "div",
            { class: "td-alloc-grid" },
            h(
              "label",
              { class: "td-alloc-row" },
              h("span", { text: "Class Contribution weight (%)" }),
              h("span", { class: "td-whatif-wrap" }, contribWeightInput, h("span", { class: "td-whatif-denom", text: "%" }))
            ),
            h(
              "label",
              { class: "td-alloc-row" },
              h("span", { text: "Estimated Contribution score (%)" }),
              h("span", { class: "td-whatif-wrap" }, contribScoreInput, h("span", { class: "td-whatif-denom", text: "/ 100" }))
            ),
            ...groupInputs.map((gi) =>
              h(
                "label",
                { class: "td-alloc-row" },
                h("span", { text: `${gi.name} weight (%)` }),
                h("span", { class: "td-whatif-wrap" }, gi.input, h("span", { class: "td-whatif-denom", text: "%" }))
              )
            )
          ),
          h(
            "div",
            { class: "td-alloc-actions" },
            h(
              "button",
              {
                class: "td-btn td-btn--accent td-btn--sm",
                attrs: { type: "button" },
                dataset: { focusKey: `alloc:save:${cid}` },
                on: {
                  click: () => {
                    const cwRaw = contribWeightInput.value.trim();
                    const csRaw = contribScoreInput.value.trim();
                    const cw = cwRaw === "" ? 0 : Math.max(0, Math.min(100, Number(cwRaw)));
                    const cs = csRaw === "" ? null : Math.max(0, Math.min(120, Number(csRaw)));
                    const gw = {};
                    for (const gi of groupInputs) {
                      const raw = gi.input.value.trim();
                      if (raw !== "" && Number.isFinite(Number(raw)) && Number(raw) >= 0) {
                        gw[gi.groupId] = Number(raw);
                      }
                    }
                    onSaveAllocation(cid, {
                      contributionWeight: Number.isFinite(cw) ? cw : 0,
                      contributionScore: cs !== null && Number.isFinite(cs) ? cs : null,
                      groupWeights: gw
                    });
                  }
                }
              },
              "Save local weights"
            ),
            standing.hasCustomAllocation
              ? h(
                  "button",
                  {
                    class: "td-btn td-btn--ghost td-btn--sm",
                    attrs: { type: "button" },
                    on: { click: () => onSaveAllocation(cid, null) }
                  },
                  "Reset to Canvas defaults"
                )
              : null,
            h(
              "button",
              {
                class: "td-btn td-btn--ghost td-btn--sm",
                attrs: { type: "button" },
                on: { click: () => onToggleAllocEditor(cid) }
              },
              "Cancel"
            )
          )
        );
        panel.append(editorBox);
      }

      if (!standing.groupSummaries.length) {
        panel.append(h("p", { class: "td-muted td-pad", text: "No published assignments in this course yet." }));
      } else {
        for (const grp of standing.groupSummaries) {
          const filteredItems = q
            ? grp.items.filter(
                (i) =>
                  i.title.toLowerCase().includes(q) ||
                  grp.name.toLowerCase().includes(q) ||
                  (course.courseName || "").toLowerCase().includes(q)
              )
            : grp.items;
          if (!filteredItems.length) continue;

          const grpBlock = h(
            "div",
            { class: "td-grade-group" },
            h(
              "div",
              { class: "td-grade-group-head" },
              h("span", { class: "td-grade-group-name", text: grp.name }),
              grp.weight > 0 ? h("span", { class: "td-badge td-badge--subtle", text: `${fmtNum(grp.weight)}% weight` }) : null,
              grp.percent !== null
                ? h("span", { class: "td-grade-group-pct", text: formatPercent(Math.round(grp.percent * 10) / 10, { hidden: hideGrades }) })
                : null
            ),
            h(
              "ul",
              { class: "td-grade-items", attrs: { role: "list" } },
              filteredItems.map((it) => {
                const pts = typeof it.pointsPossible === "number" && it.pointsPossible > 0 ? it.pointsPossible : null;
                const whatIfVal = Object.prototype.hasOwnProperty.call(whatIfScores, it.id)
                  ? String(whatIfScores[it.id])
                  : "";
                return h(
                  "li",
                  { class: ["td-grade-item", it.isWhatIf && "is-whatif"] },
                  h(
                    "div",
                    { class: "td-grade-item-left" },
                    h("span", { class: "td-grade-item-title", text: it.title }),
                    it.dueAt ? h("span", { class: "td-grade-item-date", text: formatShortDate(it.dueAt, timeZone) }) : null,
                    it.excused ? h("span", { class: "td-badge td-badge--subtle", text: "Excused" }) : null,
                    it.omitFromFinalGrade ? h("span", { class: "td-badge td-badge--subtle", text: "Not in final" }) : null,
                    it.isWhatIf ? h("span", { class: "td-badge td-badge--warn", text: "What-If" }) : null
                  ),
                  h(
                    "div",
                    { class: "td-grade-item-right" },
                    hideGrades
                      ? h("span", { class: "td-muted td-mono", text: it.score !== null ? "•• / ••" : `— / ${pts ? fmtNum(pts) : "—"}` })
                      : pts !== null
                        ? h(
                            "label",
                            { class: "td-whatif-wrap", attrs: { title: "Type a score to simulate What-If standing" } },
                            h("input", {
                              class: ["td-whatif-input", it.isWhatIf && "is-active"],
                              type: "number",
                              value: whatIfVal,
                              attrs: {
                                min: "0",
                                max: String(pts * 1.5),
                                step: "0.5",
                                placeholder: it.score !== null ? fmtNum(it.score) : "—",
                                "aria-label": `What-If score for ${it.title}`
                              },
                              dataset: { focusKey: `whatif:${it.id}` },
                              on: {
                                input: (ev) => onWhatIf(it.id, ev.target.value)
                              }
                            }),
                            h("span", { class: "td-whatif-denom", text: `/ ${fmtNum(pts)}` })
                          )
                        : h("span", { class: "td-muted td-mono", text: it.grade || "—" }),
                    it.url
                      ? extLink(
                          it.url,
                          { class: "td-ann-open", attrs: { "aria-label": `Open ${it.title} in Canvas`, title: "Open in Canvas ↗" } },
                          icon("external", { size: 13 })
                        )
                      : null
                  )
                );
              })
            )
          );
          panel.append(grpBlock);
        }
      }

      panel.append(
        h(
          "div",
          { class: "td-grade-foot" },
          h(
            "button",
            {
              class: "td-btn td-btn--ghost td-btn--sm",
              attrs: { type: "button" },
              dataset: { focusKey: `alloc:toggle:${cid}` },
              on: { click: () => onToggleAllocEditor(cid) }
            },
            icon("settings", { size: 13 }),
            standing.hasCustomAllocation ? "Edit syllabus / Contribution %" : "Set syllabus / Contribution %"
          ),
          h(
            "div",
            { class: "td-grade-foot-links" },
            extLink(syllabusUrl, { class: "td-btn td-btn--ghost td-btn--sm" }, "Course Syllabus", icon("external", { size: 13 })),
            extLink(course.gradesUrl, { class: "td-btn td-btn--sm" }, "Canvas Gradebook", icon("external", { size: 13 }))
          )
        )
      );
      card.append(panel);
    }

    list.append(card);
  }

  wrap.append(list);
  return wrap;
}
