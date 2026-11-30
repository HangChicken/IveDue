import { h, icon, extLink } from "../utils/dom.js";
import { courseColorSlot, courseTitle, formatShortDate } from "../utils/format.js";
import { computeCourseStanding, formatPercent, solveTargetGrade } from "../utils/grades.js";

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
  whatIfDrafts = {},
  gradeAllocations = {},
  allocDrafts = {},
  targetDrafts = {},
  expandedCourseIds = new Set(),
  editingAllocCourseIds = new Set(),
  searchQuery = "",
  timeZone = "America/Toronto",
  onToggleCourse = () => {},
  onToggleAllocEditor = () => {},
  onAllocDraftChange = () => {},
  onSaveAllocation = () => {},
  onToggleHide = () => {},
  onWhatIf = () => {},
  onResetWhatIf = () => {},
  onTargetChange = () => {}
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
      text: "Current grade counts graded work only. Expand a course for What-If scores or outline weights."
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
            title: "Mask grades across Grades, Updates, and the popup"
          },
          dataset: { focusKey: "grades:privacy" },
          on: { click: () => onToggleHide(!hideGrades) }
        },
        icon(hideGrades ? "eye" : "eyeOff", { size: 14 }),
        hideGrades ? "Show grades" : "Hide grades"
      )
    )
  );
  wrap.append(toolbar);

  wrap.append(
    h(
      "details",
      { class: "td-grade-help" },
      h(
        "summary",
        { class: "td-grade-help-q" },
        h("span", { text: "How Ivey outline weights & Class Contribution work" }),
        icon("chevronDown", { size: 14, className: "td-faq-chev" })
      ),
      h("p", {
        class: "td-grade-help-a",
        text: "Open a course’s Course Outline tab on Learn once and IveDue copies the Class Contribution share in (Ivey tools must be connected). You can also type it under Course outline weights."
      })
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
    // Ivey's Course Outline tool is external tool 763 in every course.
    const outlineUrl = `https://learn.ivey.ca/courses/${encodeURIComponent(cid)}/external_tools/763`;
    const fromOutline = courseAlloc?.source === "outline";

    const progressRatio = standing.weighted
      ? standing.totalWeight > 0
        ? Math.min(100, Math.round((standing.gradedWeight / standing.totalWeight) * 100))
        : 0
      : standing.totalPoints > 0
        ? Math.min(100, Math.round((standing.gradedPoints / standing.totalPoints) * 100))
        : 0;

    let subText;
    if (standing.fromLearn) {
      subText = "Score from Learn’s gradebook · nothing graded shows here yet";
    } else if (standing.weighted) {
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
          h("span", { class: "td-grade-cname", text: courseTitle(course.courseName) }),
          standing.hasCustomAllocation
            ? h("span", { class: "td-badge td-badge--accent", text: "Outline weights" })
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

      // Inline Course Outline Weights Editor (preserves typed drafts across re-renders via allocDrafts + focusKey)
      if (editingAlloc) {
        const draft = allocDrafts?.[cid] || {};
        const initialCw =
          typeof draft.contributionWeight === "string"
            ? draft.contributionWeight
            : typeof courseAlloc?.contributionWeight === "number" && courseAlloc.contributionWeight > 0
              ? String(courseAlloc.contributionWeight)
              : "";
        const initialCs =
          typeof draft.contributionScore === "string"
            ? draft.contributionScore
            : typeof courseAlloc?.contributionScore === "number"
              ? String(courseAlloc.contributionScore)
              : "";
        const initialGw = {};
        for (const g of course.groups || []) {
          if (typeof draft.groupWeights?.[g.id] === "string") {
            initialGw[g.id] = draft.groupWeights[g.id];
          } else {
            const savedW = courseAlloc?.groupWeights?.[g.id];
            initialGw[g.id] =
              typeof savedW === "number"
                ? String(savedW)
                : typeof g.weight === "number" && g.weight > 0
                  ? String(g.weight)
                  : "";
          }
        }

        const syncDraft = () => {
          const gwDraft = {};
          for (const gi of groupInputs) gwDraft[gi.groupId] = gi.input.value;
          onAllocDraftChange(cid, {
            contributionWeight: contribWeightInput.value,
            contributionScore: contribScoreInput.value,
            groupWeights: gwDraft
          });
        };

        const contribWeightInput = h("input", {
          class: "td-whatif-input",
          type: "text",
          value: initialCw,
          attrs: { inputmode: "decimal", placeholder: "e.g. 35", "aria-label": "Class Contribution weight %" },
          dataset: { focusKey: `alloc:cw:${cid}` },
          on: { input: syncDraft }
        });
        const contribScoreInput = h("input", {
          class: "td-whatif-input",
          type: hideGrades ? "password" : "text",
          value: initialCs,
          attrs: { inputmode: "decimal", placeholder: "optional", "aria-label": "Estimated Contribution score %" },
          dataset: { focusKey: `alloc:cs:${cid}` },
          on: { input: syncDraft }
        });

        const groupInputs = (course.groups || []).map((g) => {
          const inp = h("input", {
            class: "td-whatif-input",
            type: "text",
            value: initialGw[g.id] ?? "",
            attrs: { inputmode: "decimal", placeholder: "auto", "aria-label": `${g.name} weight %` },
            dataset: { focusKey: `alloc:gw:${cid}:${g.id}` },
            on: { input: syncDraft }
          });
          return { groupId: g.id, name: g.name, input: inp };
        });

        const editorBox = h(
          "div",
          { class: "td-alloc-box" },
          h(
            "div",
            { class: "td-alloc-head" },
            h("strong", { text: "Course outline weights" }),
            extLink(outlineUrl, { class: "td-link td-alloc-link" }, "Open course outline ↗")
          ),
          fromOutline ? h("p", { class: "td-muted td-alloc-desc", text: "Filled in from the course outline. Editing it here keeps your version." }) : null,
          h("p", {
            class: "td-muted td-alloc-desc",
            text: "Enter Class Contribution % (e.g. 35) to automatically allocate the remaining 65% across your graded work on Learn."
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
              "Save weights"
            ),
            standing.hasCustomAllocation
              ? h(
                  "button",
                  {
                    class: "td-btn td-btn--ghost td-btn--sm",
                    attrs: { type: "button" },
                    on: { click: () => onSaveAllocation(cid, null) }
                  },
                  "Reset"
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
              grp.rules?.dropLowest > 0 ? h("span", { class: "td-badge td-badge--subtle", text: `Drop lowest ${grp.rules.dropLowest}` }) : null,
              grp.percent !== null
                ? h("span", { class: "td-grade-group-pct", text: formatPercent(Math.round(grp.percent * 10) / 10, { hidden: hideGrades }) })
                : null
            ),
            h(
              "ul",
              { class: "td-grade-items", attrs: { role: "list" } },
              filteredItems.map((it) => {
                const pts = typeof it.pointsPossible === "number" && it.pointsPossible > 0 ? it.pointsPossible : null;
                const whatIfVal = Object.prototype.hasOwnProperty.call(whatIfDrafts || {}, it.id)
                  ? String(whatIfDrafts[it.id])
                  : Object.prototype.hasOwnProperty.call(whatIfScores, it.id)
                    ? String(whatIfScores[it.id])
                    : "";
                return h(
                  "li",
                  { class: ["td-grade-item", it.isWhatIf && "is-whatif", it.isDropped && "is-dropped"] },
                  h(
                    "div",
                    { class: "td-grade-item-left" },
                    h("span", { class: "td-grade-item-title", text: it.title }),
                    it.dueAt ? h("span", { class: "td-grade-item-date", text: formatShortDate(it.dueAt, timeZone) }) : null,
                    it.excused ? h("span", { class: "td-badge td-badge--subtle", text: "Excused" }) : null,
                    it.omitFromFinalGrade ? h("span", { class: "td-badge td-badge--subtle", text: "Not in final" }) : null,
                    it.isDropped ? h("span", { class: "td-badge td-badge--subtle", text: "Dropped" }) : null,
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
                            { class: "td-whatif-wrap", attrs: { title: "Type a score to simulate What-If grade" } },
                            h("input", {
                              class: ["td-whatif-input", it.isWhatIf && "is-active"],
                              type: "text",
                              value: whatIfVal,
                              attrs: {
                                inputmode: "decimal",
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
                          { class: "td-ann-open", attrs: { "aria-label": `Open ${it.title} in Learn`, title: "Open in Learn ↗" } },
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

      // Target Grade Solver strip
      const targetRaw = typeof targetDrafts?.[cid] === "string" ? targetDrafts[cid] : "";
      const targetNum = targetRaw.trim() !== "" ? Number(targetRaw.trim()) : null;
      const targetSol =
        targetNum !== null && Number.isFinite(targetNum)
          ? solveTargetGrade(course, targetNum, whatIfScores, courseAlloc)
          : null;

      let solText = "";
      let solTone = "neutral";
      if (targetSol) {
        if (hideGrades) {
          solText = "Unhide grades to calculate required average.";
        } else if (targetSol.status === "no_items") {
          solText = "No weighted deliverables available yet.";
        } else if (targetSol.status === "complete") {
          solText = `All graded (${fmtNum(targetSol.minPossiblePercent)}%) — target reached.`;
          solTone = "accent";
        } else if (targetSol.status === "locked_in") {
          solText = `Locked in: even 0% on remaining work finishes above ${fmtNum(targetSol.targetPercent)}%.`;
          solTone = "accent";
        } else if (targetSol.status === "unreachable") {
          solText =
            targetSol.remainingCount > 0
              ? `Max possible is ${fmtNum(targetSol.maxPossiblePercent)}% (with 100% on remaining ${fmtNum(targetSol.remainingWeight)}%).`
              : `Final standing is ${fmtNum(targetSol.minPossiblePercent)}%.`;
          solTone = "warn";
        } else if (targetSol.status === "achievable") {
          solText = `Average ${fmtNum(targetSol.requiredPercent)}% across remaining ${fmtNum(targetSol.remainingWeight)}% (${targetSol.remainingCount} item${targetSol.remainingCount === 1 ? "" : "s"}) to hit ${fmtNum(targetSol.targetPercent)}%.`;
          solTone = "accent";
        }
      }

      panel.append(
        h(
          "div",
          { class: "td-target-box" },
          h(
            "div",
            { class: "td-target-row" },
            h(
              "span",
              { class: "td-target-label" },
              icon("target", { size: 13 }),
              h("span", { text: "Target course grade" })
            ),
            h(
              "div",
              { class: "td-target-controls" },
              h(
                "span",
                { class: "td-whatif-wrap" },
                h("input", {
                  class: "td-target-input",
                  type: "text",
                  value: targetRaw,
                  attrs: { inputmode: "decimal", placeholder: "85", "aria-label": `Target grade percentage for ${course.courseCode}` },
                  dataset: { focusKey: `target:${cid}` },
                  on: { input: (ev) => onTargetChange(cid, ev.target.value) }
                }),
                h("span", { class: "td-whatif-denom", text: "%" })
              ),
              ...[80, 85, 90].map((preset) =>
                h("button", {
                  class: ["td-btn td-btn--ghost td-btn--sm", targetRaw === String(preset) && "is-active"],
                  attrs: { type: "button" },
                  text: `${preset}%`,
                  on: { click: () => onTargetChange(cid, targetRaw === String(preset) ? "" : String(preset)) }
                })
              )
            )
          ),
          solText ? h("div", { class: ["td-target-out", `is-${solTone}`], text: solText }) : null
        )
      );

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
            standing.hasCustomAllocation ? (fromOutline ? "Outline weights (from outline)" : "Edit outline weights") : "Course outline weights"
          ),
          h(
            "div",
            { class: "td-grade-foot-links" },
            extLink(outlineUrl, { class: "td-btn td-btn--ghost td-btn--sm" }, "Course outline", icon("external", { size: 13 })),
            extLink(course.gradesUrl, { class: "td-btn td-btn--sm" }, "Grades on Learn", icon("external", { size: 13 }))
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
