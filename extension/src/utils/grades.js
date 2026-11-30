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

      if (hasWhatIf) isWhatIf = true;

      return {
        ...it,
        effectiveScore,
        isWhatIf: hasWhatIf,
        isDropped: false,
        _pts: pts,
        _active: active
      };
    });

    // Apply Canvas assignment_group drop_lowest / drop_highest rules when graded droppable items exceed drop count
    const rules = group.rules && typeof group.rules === "object" ? group.rules : null;
    const dropLowest = Math.max(0, Number(rules?.dropLowest) || 0);
    const dropHighest = Math.max(0, Number(rules?.dropHighest) || 0);
    const neverDropSet = new Set(Array.isArray(rules?.neverDrop) ? rules.neverDrop.map(String) : []);
    if (!group.isCustomContribution && (dropLowest > 0 || dropHighest > 0)) {
      const droppable = itemRows.filter(
        (r) => r._active && r._pts > 0 && r.effectiveScore !== null && !neverDropSet.has(String(r.id))
      );
      const totalDrops = dropLowest + dropHighest;
      if (droppable.length > totalDrops) {
        const sortedByPct = [...droppable].sort(
          (a, b) => a.effectiveScore / a._pts - b.effectiveScore / b._pts
        );
        for (let i = 0; i < dropLowest; i += 1) {
          sortedByPct[i].isDropped = true;
        }
        for (let i = 0; i < dropHighest; i += 1) {
          sortedByPct[sortedByPct.length - 1 - i].isDropped = true;
        }
      }
    }

    for (const row of itemRows) {
      if (row._active && row._pts > 0 && !row.isDropped) {
        gTotalPossible += row._pts;
        gTotalCount += 1;
        if (!group.isCustomContribution) {
          totalCoursePts += row._pts;
        }
        totalCount += 1;

        if (row.effectiveScore !== null) {
          gEarned += row.effectiveScore;
          gGradedPossible += row._pts;
          gGradedCount += 1;
          if (!group.isCustomContribution) {
            totalEarnedPts += row.effectiveScore;
            totalGradedPts += row._pts;
            canvasGradedEarned += row.effectiveScore;
            canvasGradedPossible += row._pts;
          }
          gradedCount += 1;
        }
      }
      delete row._pts;
      delete row._active;
    }

    const groupPercent = gGradedPossible > 0 ? (gEarned / gGradedPossible) * 100 : null;
    return {
      id: group.id,
      name: group.name,
      weight,
      rules: rules ? { dropLowest, dropHighest } : null,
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
  let fromLearn = false; // nothing graded is visible here, so the number is Learn's own course score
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
    fromLearn = true;
  }

  return {
    percent: percent !== null ? Math.round(percent * 10) / 10 : null,
    fromLearn,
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

/**
 * Target Grade Solver:
 * Computes the uniform percentage `x` needed across all remaining ungraded items
 * (including ungraded Class Contribution when configured) to finish at `targetPercent`.
 */
export function solveTargetGrade(courseGrade, targetPercent, whatIfScores = {}, courseAllocation = null) {
  const target = Number(targetPercent);
  if (!Number.isFinite(target) || target < 0 || target > 120) return null;

  const standing = computeCourseStanding(courseGrade, whatIfScores, courseAllocation);
  const groups = standing.groupSummaries || [];

  // Mode 1: Points-based (unweighted) course
  if (!standing.weighted) {
    if (standing.totalPoints <= 0) {
      return {
        status: "no_items",
        targetPercent: target,
        requiredPercent: null,
        minPossiblePercent: null,
        maxPossiblePercent: null,
        remainingWeight: 0,
        remainingPoints: 0,
        remainingCount: 0
      };
    }
    const remainingPoints = Math.max(0, standing.totalPoints - standing.gradedPoints);
    const remainingCount = Math.max(0, standing.totalCount - standing.gradedCount);
    const round1 = (n) => Math.round(n * 10) / 10;

    if (remainingPoints <= 0.0001) {
      const locked = standing.percent ?? 0;
      return {
        status: locked + 0.05 >= target ? "complete" : "unreachable",
        targetPercent: target,
        requiredPercent: null,
        minPossiblePercent: round1(locked),
        maxPossiblePercent: round1(locked),
        remainingWeight: 0,
        remainingPoints: 0,
        remainingCount: 0
      };
    }

    const minPossible = (standing.earnedPoints / standing.totalPoints) * 100;
    const maxPossible = ((standing.earnedPoints + remainingPoints) / standing.totalPoints) * 100;
    const requiredPts = (target / 100) * standing.totalPoints - standing.earnedPoints;
    const reqPct = (requiredPts / remainingPoints) * 100;

    return {
      status: reqPct <= 0 ? "locked_in" : reqPct > 100 ? "unreachable" : "achievable",
      targetPercent: target,
      requiredPercent: round1(Math.max(0, reqPct)),
      minPossiblePercent: round1(minPossible),
      maxPossiblePercent: round1(maxPossible),
      remainingWeight: round1((remainingPoints / standing.totalPoints) * 100),
      remainingPoints: round1(remainingPoints),
      remainingCount
    };
  }

  // Mode 2 & 3: Weighted (explicit Canvas weights and/or Ivey Class Contribution auto-bridge)
  const nonContribWithWeight = groups.filter((g) => !g.isCustomContribution && g.weight > 0);
  const contribGrp = groups.find((g) => g.isCustomContribution);
  const contribW = contribGrp ? contribGrp.weight : 0;

  let effectiveTotalWeight = 0;
  let lockedWeightedPctSum = 0;
  let remainingWeight = 0;
  let remainingPoints = 0;
  let remainingCount = 0;

  if (contribW > 0 && nonContribWithWeight.length === 0) {
    // Auto-bridge: contribW + remaining Canvas coursework
    const courseworkW = Math.max(0, 100 - contribW);
    const canvasGroups = groups.filter((g) => !g.isCustomContribution);
    let cEarned = 0;
    let cGradedPts = 0;
    let cTotalPts = 0;
    let cRemCount = 0;
    for (const g of canvasGroups) {
      cEarned += g.earnedPoints;
      cGradedPts += g.gradedPoints;
      cTotalPts += g.totalPoints;
      cRemCount += Math.max(0, g.totalCount - g.gradedCount);
    }

    if (courseworkW > 0 && cTotalPts > 0) {
      effectiveTotalWeight += courseworkW;
      const doneW = (cGradedPts / cTotalPts) * courseworkW;
      const remW = ((cTotalPts - cGradedPts) / cTotalPts) * courseworkW;
      if (cGradedPts > 0) lockedWeightedPctSum += (cEarned / cGradedPts) * 100 * doneW;
      remainingWeight += remW;
      remainingPoints += Math.max(0, cTotalPts - cGradedPts);
      remainingCount += cRemCount;
    }

    if (contribGrp && contribGrp.weight > 0) {
      effectiveTotalWeight += contribGrp.weight;
      if (contribGrp.percent !== null) {
        lockedWeightedPctSum += contribGrp.percent * contribGrp.weight;
      } else {
        remainingWeight += contribGrp.weight;
        remainingPoints += 100;
        remainingCount += 1;
      }
    }
  } else {
    for (const g of groups) {
      if (g.weight <= 0 || g.totalPoints <= 0) continue;
      effectiveTotalWeight += g.weight;
      const doneW = (g.gradedPoints / g.totalPoints) * g.weight;
      const remW = Math.max(0, ((g.totalPoints - g.gradedPoints) / g.totalPoints) * g.weight);
      if (g.gradedPoints > 0) {
        lockedWeightedPctSum += (g.earnedPoints / g.totalPoints) * 100 * doneW;
      }
      remainingWeight += remW;
      remainingPoints += Math.max(0, g.totalPoints - g.gradedPoints);
      remainingCount += Math.max(0, g.totalCount - g.gradedCount);
    }
  }

  const round1 = (n) => Math.round(n * 10) / 10;
  if (effectiveTotalWeight <= 0) {
    return {
      status: "no_items",
      targetPercent: target,
      requiredPercent: null,
      minPossiblePercent: null,
      maxPossiblePercent: null,
      remainingWeight: 0,
      remainingPoints: 0,
      remainingCount: 0
    };
  }

  if (remainingWeight <= 0.0001) {
    const locked = lockedWeightedPctSum / effectiveTotalWeight;
    return {
      status: locked + 0.05 >= target ? "complete" : "unreachable",
      targetPercent: target,
      requiredPercent: null,
      minPossiblePercent: round1(locked),
      maxPossiblePercent: round1(locked),
      remainingWeight: 0,
      remainingPoints: 0,
      remainingCount: 0
    };
  }

  const minPossible = lockedWeightedPctSum / effectiveTotalWeight;
  const maxPossible = (lockedWeightedPctSum + 100 * remainingWeight) / effectiveTotalWeight;
  const reqPct = (target * effectiveTotalWeight - lockedWeightedPctSum) / remainingWeight;

  return {
    status: reqPct <= 0 ? "locked_in" : reqPct > 100 ? "unreachable" : "achievable",
    targetPercent: target,
    requiredPercent: round1(Math.max(0, reqPct)),
    minPossiblePercent: round1(minPossible),
    maxPossiblePercent: round1(maxPossible),
    remainingWeight: round1((remainingWeight / effectiveTotalWeight) * 100),
    remainingPoints: round1(remainingPoints),
    remainingCount
  };
}
