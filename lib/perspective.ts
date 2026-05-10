/**
 * Dual-perspective analysis:
 *   - Landlord view: what the landlord earns vs. what they'd have earned with a vanilla lease
 *   - Away view: what's at risk and what's earned, framed differently for capex vs. zero-capex deals
 */

import type {
  Assumptions,
  FinancialModel,
  LandlordView,
  AwayInvestmentView,
} from "@/types";
import { sumOperatingCosts } from "./calculations";

/** Sum of landlord payouts across the 108-month horizon */
function totalLandlordPayout(model: FinancialModel): number {
  return model.monthlyData.reduce((s, m) => s + m.landlordPayout, 0);
}

/** Vanilla lease: rent/sqft × SBU × 12, escalated annually for 9 years */
function vanillaLeaseRevenue9Years(a: Assumptions): number {
  const marketRentPerSqft = a.property.marketRentPerSqft ?? a.property.rentPerSqft;
  const escalation = (a.property.marketRentEscalationPercentage ?? a.property.escalationPercentage) / 100;
  const monthlyRent = marketRentPerSqft * a.property.superBuiltUpArea;
  const monthlyCAM = a.property.camPerSqft * a.property.superBuiltUpArea;
  let total = 0;
  for (let year = 0; year < 9; year++) {
    const escalator = Math.pow(1 + escalation, year);
    total += (monthlyRent + monthlyCAM) * 12 * escalator;
  }
  return total;
}

/** Per-year breakdown for the landlord view chart */
function yearByYearComparison(a: Assumptions, model: FinancialModel) {
  const marketRentPerSqft = a.property.marketRentPerSqft ?? a.property.rentPerSqft;
  const escalation = (a.property.marketRentEscalationPercentage ?? a.property.escalationPercentage) / 100;
  const monthlyRent = marketRentPerSqft * a.property.superBuiltUpArea;
  const monthlyCAM = a.property.camPerSqft * a.property.superBuiltUpArea;

  return model.annualSummary.slice(0, 9).map((annual) => {
    const yearIdx = annual.year - 1;
    const escalator = Math.pow(1 + escalation, yearIdx);
    const vanillaYear = (monthlyRent + monthlyCAM) * 12 * escalator;
    const landlordYear = annual.landlordPayout;
    return {
      year: annual.year,
      landlordReceives: Math.round(landlordYear),
      vanillaWouldHaveBeen: Math.round(vanillaYear),
      delta: Math.round(landlordYear - vanillaYear),
    };
  });
}

export function buildLandlordView(a: Assumptions, model: FinancialModel): LandlordView {
  const totalCapex = a.capex.totalCapexYear0 || a.capex.capexPerSqft * a.property.carpetArea;
  const landlordPct = a.capex.landlordContributionPercentage ?? 0;
  const landlordCapex = totalCapex * landlordPct;

  const totalPayout = totalLandlordPayout(model);
  const vanilla = vanillaLeaseRevenue9Years(a);
  const premium = totalPayout - vanilla;
  const landlordReturn = totalPayout - landlordCapex; // net of their own contribution
  const roi = landlordCapex > 0 ? landlordReturn / landlordCapex : (totalPayout > 0 ? Infinity : 0);

  return {
    totalLandlordPayoutOver9Years: Math.round(totalPayout),
    vanillaLeaseRevenueOver9Years: Math.round(vanilla),
    premiumOverVanilla: Math.round(premium),
    premiumPercentage: vanilla > 0 ? premium / vanilla : 0,
    landlordCapexInvested: Math.round(landlordCapex),
    landlordTotalReturn: Math.round(landlordReturn),
    landlordRoi: roi,
    yearByYear: yearByYearComparison(a, model),
  };
}

export function buildAwayInvestmentView(a: Assumptions, model: FinancialModel): AwayInvestmentView {
  const totalCapex = a.capex.totalCapexYear0 || a.capex.capexPerSqft * a.property.carpetArea;
  const awayPct = a.capex.awayContributionPercentage ?? 1;
  const awayCapex = totalCapex * awayPct;

  // Security deposit = N months of rent
  const monthlyRent = a.property.rentPerSqft * a.property.superBuiltUpArea;
  const depositValue = monthlyRent * (a.property.securityDeposit ?? 0);

  // Walk-away cost: deposit (recoverable, but at risk of forfeiture) + 6 months opex
  const sixMonthsOpex = sumOperatingCosts(a.operatingCosts) * 6;
  const totalAtRisk = awayCapex + depositValue + sixMonthsOpex;

  // Payback against awayCapex (existing) and against totalAtRisk (new — useful for zero-capex deals)
  const paybackVsCapex = paybackPeriodAgainst(model, awayCapex);
  const paybackVsRisk = paybackPeriodAgainst(model, totalAtRisk);

  const month108 = model.monthlyData.find((m) => m.month === 108);
  const cum = month108?.cumulativeCashProfit ?? 0;

  return {
    awayCapexInvested: Math.round(awayCapex),
    awayDepositInvested: Math.round(depositValue),
    totalAwayCashAtRisk: Math.round(totalAtRisk),
    paybackOnAwayCapex: paybackVsCapex,
    paybackOnTotalAtRisk: paybackVsRisk,
    year9CashProfit: Math.round(cum),
    year9RoiOnCapex: awayCapex > 0 ? cum / awayCapex : 0,
    year9RoiOnTotalAtRisk: totalAtRisk > 0 ? cum / totalAtRisk : 0,
    isZeroCapexDeal: awayCapex < 1,
  };
}

function paybackPeriodAgainst(model: FinancialModel, threshold: number): number {
  if (threshold <= 0) return 0;
  let cum = 0;
  for (const m of model.monthlyData) {
    cum += m.ebitdaAfterLandlord;
    if (cum >= threshold) return m.month;
  }
  return -1;
}
