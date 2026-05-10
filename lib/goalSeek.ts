/**
 * Goal-seek: find the input value that produces a target output.
 *
 * Uses binary search over the existing calc engine. For monotonic outputs
 * (margin vs rent, payback vs occupancy, etc.) this converges in ~30 iterations.
 */

import type { Assumptions, FinancialModel } from "@/types";
import { buildFinancialModel } from "./calculations";

export type GoalSeekVariable =
  | "rentPerSqft"
  | "monthlyRent"
  | "year3PlusOccupancy"
  | "privateOfficePerSeatMonthly"
  | "coworkingPerSeatMonthly"
  | "minimumGuaranteeMonthly"
  | "revenueSharePercentage";

export type GoalSeekTarget =
  | "stabilizedEBITDAMargin"
  | "paybackPeriodMonths"
  | "annualStabilizedEBITDA"
  | "year9Roi";

export interface GoalSeekRequest {
  variable: GoalSeekVariable;
  target: GoalSeekTarget;
  targetValue: number;
  searchRange?: { min: number; max: number };
}

export interface GoalSeekResult {
  found: boolean;
  variable: GoalSeekVariable;
  inputValue: number;
  achievedValue: number;
  targetValue: number;
  iterations: number;
  message: string;
}

const DEFAULT_RANGES: Record<GoalSeekVariable, { min: number; max: number }> = {
  rentPerSqft: { min: 10, max: 500 },
  monthlyRent: { min: 0, max: 10000000 },
  year3PlusOccupancy: { min: 0.3, max: 1 },
  privateOfficePerSeatMonthly: { min: 2000, max: 30000 },
  coworkingPerSeatMonthly: { min: 1000, max: 25000 },
  minimumGuaranteeMonthly: { min: 0, max: 5000000 },
  revenueSharePercentage: { min: 0, max: 0.6 },
};

function setVariable(a: Assumptions, v: GoalSeekVariable, val: number): Assumptions {
  const c = JSON.parse(JSON.stringify(a)) as Assumptions;
  switch (v) {
    case "rentPerSqft":
      c.property.rentPerSqft = val;
      // Also update derived monthlyRent if pure_rent
      if (c.dealStructure.dealType === "pure_rent" && c.dealStructure.monthlyRent !== undefined) {
        c.dealStructure.monthlyRent = val * c.property.superBuiltUpArea;
      }
      break;
    case "monthlyRent":
      c.dealStructure.monthlyRent = val;
      break;
    case "year3PlusOccupancy":
      c.occupancy.year3PlusOccupancy = val;
      break;
    case "privateOfficePerSeatMonthly":
      c.pricing.privateOfficePerSeatMonthly = val;
      break;
    case "coworkingPerSeatMonthly":
      c.pricing.coworkingPerSeatMonthly = val;
      break;
    case "minimumGuaranteeMonthly":
      c.dealStructure.minimumGuaranteeMonthly = val;
      break;
    case "revenueSharePercentage":
      c.dealStructure.revenueSharePercentage = val;
      break;
  }
  return c;
}

function getTarget(model: FinancialModel, t: GoalSeekTarget): number {
  const km = model.keyMetrics;
  switch (t) {
    case "stabilizedEBITDAMargin":
      return km.stabilizedEBITDAMargin;
    case "paybackPeriodMonths":
      // Treat -1 (never pays back) as a very large number for solver purposes
      return km.paybackPeriodMonths < 0 ? 999 : km.paybackPeriodMonths;
    case "annualStabilizedEBITDA":
      return km.annualStabilizedEBITDA;
    case "year9Roi":
      return km.year9Roi;
  }
}

/**
 * Determine direction: increasing the variable, does the target rise or fall?
 * We probe at min and max of the range.
 */
function detectMonotonicity(
  base: Assumptions,
  v: GoalSeekVariable,
  t: GoalSeekTarget,
  range: { min: number; max: number }
): "increasing" | "decreasing" | "non-monotonic" {
  const lowVal = getTarget(buildFinancialModel(setVariable(base, v, range.min)), t);
  const highVal = getTarget(buildFinancialModel(setVariable(base, v, range.max)), t);
  const midVal = getTarget(
    buildFinancialModel(setVariable(base, v, (range.min + range.max) / 2)),
    t
  );

  if (lowVal < midVal && midVal < highVal) return "increasing";
  if (lowVal > midVal && midVal > highVal) return "decreasing";
  return "non-monotonic";
}

export function goalSeek(base: Assumptions, req: GoalSeekRequest): GoalSeekResult {
  const range = req.searchRange ?? DEFAULT_RANGES[req.variable];
  const direction = detectMonotonicity(base, req.variable, req.target, range);

  if (direction === "non-monotonic") {
    return {
      found: false,
      variable: req.variable,
      inputValue: NaN,
      achievedValue: NaN,
      targetValue: req.targetValue,
      iterations: 0,
      message: `Relationship between ${req.variable} and ${req.target} is not monotonic in the search range — solver can't proceed safely.`,
    };
  }

  // Check feasibility: target must lie between min and max outputs
  const minOut = getTarget(buildFinancialModel(setVariable(base, req.variable, range.min)), req.target);
  const maxOut = getTarget(buildFinancialModel(setVariable(base, req.variable, range.max)), req.target);
  const lowOut = Math.min(minOut, maxOut);
  const highOut = Math.max(minOut, maxOut);

  if (req.targetValue < lowOut || req.targetValue > highOut) {
    const closer = Math.abs(req.targetValue - lowOut) < Math.abs(req.targetValue - highOut) ? minOut : maxOut;
    const closerInput = closer === minOut ? range.min : range.max;
    return {
      found: false,
      variable: req.variable,
      inputValue: closerInput,
      achievedValue: closer,
      targetValue: req.targetValue,
      iterations: 0,
      message: `Target unreachable in range. At the closest extreme (${req.variable}=${closerInput.toFixed(2)}), ${req.target}=${closer.toFixed(4)}.`,
    };
  }

  // Binary search
  let lo = range.min;
  let hi = range.max;
  const targetIncreases = direction === "increasing";
  let iter = 0;
  let bestVal = (lo + hi) / 2;
  let bestOut = NaN;

  while (iter < 60 && hi - lo > 1e-6) {
    const mid = (lo + hi) / 2;
    const out = getTarget(buildFinancialModel(setVariable(base, req.variable, mid)), req.target);
    bestVal = mid;
    bestOut = out;

    const overshoot = targetIncreases ? out > req.targetValue : out < req.targetValue;
    if (overshoot) hi = mid;
    else lo = mid;
    iter++;

    if (Math.abs(out - req.targetValue) < Math.abs(req.targetValue) * 0.001 + 1e-3) break;
  }

  return {
    found: true,
    variable: req.variable,
    inputValue: bestVal,
    achievedValue: bestOut,
    targetValue: req.targetValue,
    iterations: iter,
    message: `Converged in ${iter} iterations.`,
  };
}
