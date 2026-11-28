/**
 * Pure, dependency-free Course Grade & What-If calculator (`extension/src/utils/grades.js`).
 *
 * Handles both syllabus models used on learn.ivey.ca:
 *   1. Weighted Assignment Groups (`weighted === true`, when group weights > 0):
 *      Computes each active group's percentage over graded (or What-If) items, then normalizes
 *      over the sum of weights of groups that have at least one graded/What-If item ("Smart Ungraded").
 *   2. Points-Based Courses (`weighted === false`, common at Ivey where total points = 100):
 *      Computes total earned points / total graded (or What-If) pointsPossible, while also
 *      reporting total graded points vs remaining ungraded points.
 */

export function isItemGraded(item) {
  if (!item || item.excused || item.omitFromFinalGrade) return false;
  return typeof item.score === "number" && Number.isFinite(item.score);
}

/**
 * Compute live course standing with optional local `whatIfScores` (`Record<itemId, number>`).
 */
export function computeCourseStanding(courseGrade, whatIfScores = {}) {
  if (!courseGrade || !Array.isArray(courseGrade.groups)) {
    return {
      percent: null,
      isWhatIf: false,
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
  const totalGroupWeight = courseGrade.groups.reduce(
    (acc, g) => acc + (typeof g.weight === "number" && g.weight > 0 ? g.weight : 0),
    0
  );
  const weighted = Boolean(courseGrade.applyGroupWeights || totalGroupWeight > 0);

  let totalEarnedPts = 0;
  let totalGradedPts = 0;
  let totalCoursePts = 0;
  let weightedSum = 0;
  let activeWeightSum = 0;
  let gradedCount = 0;
  let totalCount = 0;
  let isWhatIf = false;

  const groupSummaries = courseGrade.groups.map((group) => {
    const weight = typeof group.weight === "number" && group.weight > 0 ? group.weight : 0;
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
        totalCoursePts += pts;
        totalCount += 1;

        if (effectiveScore !== null) {
          gEarned += effectiveScore;
          gGradedPossible += pts;
          gGradedCount += 1;
          totalEarnedPts += effectiveScore;
          totalGradedPts += pts;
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
    if (weighted && weight > 0 && groupPercent !== null) {
      weightedSum += groupPercent * weight;
      activeWeightSum += weight;
    }

    return {
      id: group.id,
      name: group.name,
      weight,
      percent: groupPercent,
      earnedPoints: gEarned,
      gradedPoints: gGradedPossible,
      totalPoints: gTotalPossible,
      gradedCount: gGradedCount,
      totalCount: gTotalCount,
      items: itemRows
    };
  });

  let percent = null;
  if (weighted) {
    if (activeWeightSum > 0) {
      percent = weightedSum / activeWeightSum;
    }
  } else if (totalGradedPts > 0) {
    percent = (totalEarnedPts / totalGradedPts) * 100;
  }

  // If no individual scores are posted yet (or instructor hides item weights) but Canvas provided
  // an official computed score and no What-If is active, surface the official standing.
  if (
    percent === null &&
    !isWhatIf &&
    typeof courseGrade.officialCurrentScore === "number" &&
    Number.isFinite(courseGrade.officialCurrentScore)
  ) {
    percent = courseGrade.officialCurrentScore;
  }

  return {
    percent: percent !== null ? Math.round(percent * 10) / 10 : null,
    isWhatIf,
    weighted,
    earnedPoints: Math.round(totalEarnedPts * 100) / 100,
    gradedPoints: Math.round(totalGradedPts * 100) / 100,
    totalPoints: Math.round(totalCoursePts * 100) / 100,
    gradedWeight: Math.round(activeWeightSum * 10) / 10,
    totalWeight: Math.round(totalGroupWeight * 10) / 10,
    gradedCount,
    totalCount,
    groupSummaries
  };
}

export function formatPercent(value, { hidden = false } = {}) {
  if (hidden) return "•••%";
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return `${value.toFixed(1).replace(/\.0$/, "")}%`;
}
