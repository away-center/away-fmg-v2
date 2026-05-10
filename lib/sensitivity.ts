/**
 * Sensitivity analysis.
 *
 * tornado(): single-variable sensitivity. For each input, sweep ±X% and record output.
 * grid2D(): two-variable heatmap. Useful for rent × occupancy, etc.
 */

import type { Assumptions, FinancialModel } from "@/types";
import { buildFinancialModel } from "./calculations";
import type { GoalSeekVariable, GoalSeekTarget } from "./goalSeek";

export interface TornadoVariable {
  variable: GoalSeekVariable;
  label: string;
  baseValue: number;
}

export interface TornadoRow {
  variable: GoalSeekVariable;
  label: string;
  baseValue: number;
  lowOutput: number;
  baseOutput: number;
  highOutput: number;
  swing: number; // |highOutput - lowOutput|
}

export interface GridCell {
  xValue: number;
  yValue: number;
  output: number;
}

export interface SensitivityGrid {
  xVar: GoalSeekVariable;
  yVar: GoalSeekVariable;
  target: GoalSeekTarget;
  cells: GridCell[];
  xValues: number[];
  yValues: number[];
}

function setVariable(a: Assumptions, v: GoalSeekVariable, val: number): Assumptions {
  const c = JSON.parse(JSON.stringify(a)) as Assumptions;
  switch (v) {
    case "rentPerSqft":
      c.property.rentPerSqft = val;
      if (c.dealStructure.dealType === "pure_rent" && c.dealStructure.monthlyRent !== undefined) {
        c.dealStructure.monthlyRent = val * c.property.superBuiltUpArea;
      }
      break;
    case "monthlyRent":
      c.dealStructure.monthlyRent = val;
      break;
    case "year3PlusOccupancy":
      c.occupancy.year3PlusOccupancy = val;
      // Also nudge year 2 to avoid weird ramp inversions
      if (c.occupancy.year2Occupancy > val) c.occupancy.year2Occupancy = val * 0.92;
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

function getCurrentValue(a: Assumptions, v: GoalSeekVariable): number {
  switch (v) {
    case "rentPerSqft": return a.property.rentPerSqft;
    case "monthlyRent": return a.dealStructure.monthlyRent ?? a.property.rentPerSqft * a.property.superBuiltUpArea;
    case "year3PlusOccupancy": return a.occupancy.year3PlusOccupancy;
    case "privateOfficePerSeatMonthly": return a.pricing.privateOfficePerSeatMonthly;
    case "coworkingPerSeatMonthly": return a.pricing.coworkingPerSeatMonthly;
    case "minimumGuaranteeMonthly": return a.dealStructure.minimumGuaranteeMonthly ?? 0;
    case "revenueSharePercentage": return a.dealStructure.revenueSharePercentage ?? 0;
  }
}

function getTargetValue(model: FinancialModel, t: GoalSeekTarget): number {
  const km = model.keyMetrics;
  switch (t) {
    case "stabilizedEBITDAMargin": return km.stabilizedEBITDAMargin;
    case "paybackPeriodMonths": return km.paybackPeriodMonths < 0 ? 999 : km.paybackPeriodMonths;
    case "annualStabilizedEBITDA": return km.annualStabilizedEBITDA;
    case "year9Roi": return km.year9Roi;
  }
}

const VARIABLE_LABELS: Record<GoalSeekVariable, string> = {
  rentPerSqft: "Rent per Sqft",
  monthlyRent: "Monthly Rent",
  year3PlusOccupancy: "Stabilized Occupancy",
  privateOfficePerSeatMonthly: "Private Office Price",
  coworkingPerSeatMonthly: "Coworking Price",
  minimumGuaranteeMonthly: "Minimum Guarantee",
  revenueSharePercentage: "Revenue Share %",
};

/**
 * Tornado: for each input variable, vary ±swingPct and measure output change.
 * Returns rows sorted by absolute swing (largest swing = top of tornado).
 */
export function tornado(
  base: Assumptions,
  target: GoalSeekTarget,
  swingPct: number = 0.20
): TornadoRow[] {
  // Pick variables that make sense for this deal type
  const vars: GoalSeekVariable[] = ["year3PlusOccupancy", "privateOfficePerSeatMonthly", "coworkingPerSeatMonthly"];
  if (base.dealStructure.dealType === "pure_rent") vars.push("monthlyRent");
  if (base.dealStructure.dealType === "revenue_share_with_mg" || base.dealStructure.dealType === "profit_share_with_mg") {
    vars.push("minimumGuaranteeMonthly");
  }
  if (base.dealStructure.dealType === "revenue_share_with_mg" || base.dealStructure.dealType === "revenue_share_without_mg") {
    vars.push("revenueSharePercentage");
  }

  const baseModel = buildFinancialModel(base);
  const baseOut = getTargetValue(baseModel, target);

  const rows: TornadoRow[] = vars.map((v) => {
    const baseVal = getCurrentValue(base, v);
    let lowVal = baseVal * (1 - swingPct);
    let highVal = baseVal * (1 + swingPct);
    // Clamp occupancy to [0,1]
    if (v === "year3PlusOccupancy") {
      lowVal = Math.max(0.1, lowVal);
      highVal = Math.min(1, highVal);
    }

    const lowOut = getTargetValue(buildFinancialModel(setVariable(base, v, lowVal)), target);
    const highOut = getTargetValue(buildFinancialModel(setVariable(base, v, highVal)), target);

    return {
      variable: v,
      label: VARIABLE_LABELS[v],
      baseValue: baseVal,
      lowOutput: lowOut,
      baseOutput: baseOut,
      highOutput: highOut,
      swing: Math.abs(highOut - lowOut),
    };
  });

  return rows.sort((a, b) => b.swing - a.swing);
}

/**
 * 2D grid sensitivity. For e.g. rent × occupancy → payback.
 * Returns N×N cells.
 */
export function grid2D(
  base: Assumptions,
  xVar: GoalSeekVariable,
  yVar: GoalSeekVariable,
  target: GoalSeekTarget,
  steps: number = 7,
  xRange?: { min: number; max: number },
  yRange?: { min: number; max: number }
): SensitivityGrid {
  const xBase = getCurrentValue(base, xVar);
  const yBase = getCurrentValue(base, yVar);

  const xR = xRange ?? defaultRangeAround(xVar, xBase);
  const yR = yRange ?? defaultRangeAround(yVar, yBase);

  const xValues: number[] = [];
  const yValues: number[] = [];
  for (let i = 0; i < steps; i++) {
    xValues.push(xR.min + ((xR.max - xR.min) * i) / (steps - 1));
    yValues.push(yR.min + ((yR.max - yR.min) * i) / (steps - 1));
  }

  const cells: GridCell[] = [];
  for (const xv of xValues) {
    for (const yv of yValues) {
      const a1 = setVariable(base, xVar, xv);
      const a2 = setVariable(a1, yVar, yv);
      const out = getTargetValue(buildFinancialModel(a2), target);
      cells.push({ xValue: xv, yValue: yv, output: out });
    }
  }

  return { xVar, yVar, target, cells, xValues, yValues };
}

function defaultRangeAround(v: GoalSeekVariable, base: number) {
  if (v === "year3PlusOccupancy") {
    return { min: Math.max(0.4, base - 0.20), max: Math.min(1, base + 0.10) };
  }
  // ±25% by default
  return { min: base * 0.75, max: base * 1.25 };
}

export const VAR_LABELS = VARIABLE_LABELS;
