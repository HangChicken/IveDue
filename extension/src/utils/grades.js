/**
 * Pure, dependency-free Course Grade, What-If & Ivey Syllabus Allocation calculator
 * (`extension/src/utils/grades.js`).
 *
 * Handles three syllabus models encountered on learn.ivey.ca:
 *   1. Weighted Assignment Groups (`group_weight > 0` in Canvas)
 *   2. Points-Based Courses (`group_weight === 0`, common at Ivey where deliverables sum to 100 pts)
 *   3. Local Syllabus / Contribution Allocation (`courseAllocation`):
 *      Because many Ivey courses define Class Contribution (30%–50%) and final category weights
 *      inside PDF Course Outlines rather than Canvas's gradebook, students can optionally specify
 *      `contributionWeight`, `contributionScore`, and/or `groupWeights` locally.
 *      - If `contributionWeight > 0` and Canvas groups have 0 explicit weights, the remaining
 *        `(100 - contributionWeight)%` is automatically assigned across graded Canvas coursework!
 */

export function isItemGraded(item) {
  if (!item || item.excused || item.omitFromFinalGrade) return false;
  return typeof item.score === "number" && Number.isFinite(item.score);
}

function validWeight(n) {
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Compute live course standing with optional local `whatIfScores` (`Record<itemId, number>`)
 * and optional saved `courseAllocation` (`{ contributionWeight?, contributionScore?, groupWeights? }`).
 */
export function computeCourseStanding(courseGrade, whatIfScores = {}, courseAllocation = null) {
  if (!courseGrade || !Array.isArray(courseGrade.groups)) {
    return {
      percent: null,
      isWhatIf: false,
      hasCustomAllocation: false,
      weighted: false,
      earnedPoints: 0,
      gradedPoints: 0,
      totalPoints: 0,
      gradedWeight: 0,
      totalWeight: 0,
      gradedCount: 0,
      totalCount: 0,
      groupSummaries: []
    };
  }

  const whatIf = whatIfScores && typeof whatIfScores === "object" ? whatIfScores : {};
  const alloc = courseAllocation && typeof courseAllocation === "object" ? courseAllocation : null;
  const customGroupWeights =
    alloc?.groupWeights && typeof alloc.groupWeights === "object" ? alloc.groupWeights : {};
  const contribWeight =
    validWeight(alloc?.contributionWeight) !== null && alloc.contributionWeight > 0
      ? Math.min(100, alloc.contributionWeight)
      : 0;
  const hasCustomGroupWeights = Object.values(customGroupWeights).some(
    (v) => typeof v === "number" && Number.isFinite(v) && v > 0
  );
  const hasCustomAllocation = Boolean(contribWeight > 0 || hasCustomGroupWeights);

  const rawGroups = [...courseGrade.groups];
  if (contribWeight > 0) {
    const cid = String(courseGrade.courseId || "course");
    const savedScore =
      typeof alloc?.contributionScore === "number" && Number.isFinite(alloc.contributionScore)
        ? alloc.contributionScore
        : null;
    rawGroups.push({
      id: `contrib-group:${cid}`,
      name: "Class Contribution (Syllabus)",
      weight: contribWeight,
      isCustomContribution: true,
      items: [
        {
          id: `contrib:${cid}`,
          title: "Class Contribution (from Course Outline)",
          pointsPossible: 100,
          score: savedScore,
          excused: false,
          omitFromFinalGrade: false,
          isCustomContribution: true
        }
      ]
    });
  }

  // First pass: evaluate items & points per group
  let totalEarnedPts = 0;
  let totalGradedPts = 0;
  let totalCoursePts = 0;
  let canvasGradedEarned = 0;
  let canvasGradedPossible = 0;
  let gradedCount = 0;
  let totalCount = 0;
  let isWhatIf = false;

  const evaluatedGroups = rawGroups.map((group) => {
    const overrideW = group.isCustomContribution
      ? contribWeight
      : validWeight(customGroupWeights[group.id]);
    const baseW = typeof group.weight === "number" && group.weight > 0 ? group.weight : 0;
    const weight = overrideW !== null ? overrideW : baseW;

    let gEarned = 0;
    let gGradedPossible = 0;
    let gTotalPossible = 0;
    let gGradedCount = 0;
    let gTotalCount = 0;

    const itemRows = (Array.isArray(group.items) ? group.items : []).map((it) => {
      const pts = typeof it.pointsPossible === "number" && it.pointsPossible > 0 ? it.pointsPossible : 0;
      const hasWhatIf =
        Object.prototype.hasOwnProperty.call(whatIf, it.id) &&
        typeof whatIf[it.id] === "number" &&
        Number.isFinite(whatIf[it.id]);

      const effectiveScore = hasWhatIf ? whatIf[it.id] : isItemGraded(it) ? it.score : null;
      const active = !it.excused && !it.omitFromFinalGrade;

      if (active && pts > 0) {
        gTotalPossible += pts;
        gTotalCount += 1;
        if (!group.isCustomContribution) {
          totalCoursePts += pts;
        }
        totalCount += 1;

        if (effectiveScore !== null) {
          gEarned += effectiveScore;
          gGradedPossible += pts;
          gGradedCount += 1;
          if (!group.isCustomContribution) {
            totalEarnedPts += effectiveScore;
            totalGradedPts += pts;
            canvasGradedEarned += effectiveScore;
            canvasGradedPossible += pts;
          }
          gradedCount += 1;
          if (hasWhatIf) isWhatIf = true;
        }
      } else if (hasWhatIf) {
        isWhatIf = true;
      }

      return {
        ...it,
        effectiveScore,
        isWhatIf: hasWhatIf
      };
    });

    const groupPercent = gGradedPossible > 0 ? (gEarned / gGradedPossible) * 100 : null;
    return {
      id: group.id,
      name: group.name,
      weight,
      isCustomContribution: Boolean(group.isCustomContribution),
      percent: groupPercent,
      earnedPoints: gEarned,
      gradedPoints: gGradedPossible,
      totalPoints: gTotalPossible,
      gradedCount: gGradedCount,
      totalCount: gTotalCount,
      items: itemRows
    };
  });

  // Check if non-contribution groups have any explicit weights
  const nonContribWeightSum = evaluatedGroups
    .filter((g) => !g.isCustomContribution)
    .reduce((acc, g) => acc + g.weight, 0);

  const weighted = Boolean(
    courseGrade.applyGroupWeights || nonContribWeightSum > 0 || contribWeight > 0
  );

  let weightedSum = 0;
  let activeWeightSum = 0;
  let totalWeight = nonContribWeightSum + contribWeight;

  if (weighted) {
    // Auto-bridge: if student set Class Contribution % (e.g. 35%) on an unweighted Ivey course,
    // automatically treat all Canvas deliverables combined as the remaining (100 - 35 = 65)%!
    if (contribWeight > 0 && nonContribWeightSum === 0) {
      const remainderWeight = Math.max(0, 100 - contribWeight);
      totalWeight = remainderWeight + contribWeight;
      if (remainderWeight > 0 && canvasGradedPossible > 0) {
        const courseworkPct = (canvasGradedEarned / canvasGradedPossible) * 100;
        weightedSum += courseworkPct * remainderWeight;
        activeWeightSum += remainderWeight;
      }
      const contribGrp = evaluatedGroups.find((g) => g.isCustomContribution);
      if (contribGrp && contribGrp.percent !== null) {
        weightedSum += contribGrp.percent * contribWeight;
        activeWeightSum += contribWeight;
      }
    } else {
      for (const grp of evaluatedGroups) {
        if (grp.weight > 0 && grp.percent !== null) {
          weightedSum += grp.percent * grp.weight;
          activeWeightSum += grp.weight;
        }
      }
    }
  }

  let percent = null;
  if (weighted) {
    if (activeWeightSum > 0) {
      percent = weightedSum / activeWeightSum;
    }
  } else if (totalGradedPts > 0) {
    percent = (totalEarnedPts / totalGradedPts) * 100;
  }

  if (
    percent === null &&
    !isWhatIf &&
    !hasCustomAllocation &&
    typeof courseGrade.officialCurrentScore === "number" &&
    Number.isFinite(courseGrade.officialCurrentScore)
  ) {
    percent = courseGrade.officialCurrentScore;
  }

  return {
    percent: percent !== null ? Math.round(percent * 10) / 10 : null,
    isWhatIf,
    hasCustomAllocation,
    weighted,
    earnedPoints: Math.round(totalEarnedPts * 100) / 100,
    gradedPoints: Math.round(totalGradedPts * 100) / 100,
    totalPoints: Math.round(totalCoursePts * 100) / 100,
    gradedWeight: Math.round(activeWeightSum * 10) / 10,
    totalWeight: Math.round(totalWeight * 10) / 10,
    gradedCount,
    totalCount,
    groupSummaries: evaluatedGroups
  };
}

export function formatPercent(value, { hidden = false } = {}) {
  if (hidden) return "•••%";
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return `${value.toFixed(1).replace(/\.0$/, "")}%`;
}
