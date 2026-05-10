/**
 * Away Financial Model — Calculation Engine
 *
 * All financial logic lives here as pure functions.
 * No React, no side effects. Test-friendly.
 *
 * Currency: INR (₹). Percentages stored as decimals (0.60 = 60%).
 * Months indexed 1-120. Years 1-10.
 */

import type {
  Assumptions,
  MonthlyRecord,
  AnnualSummary,
  FinancialModel,
  KeyMetrics,
  DealType,
  DealStructureAssumptions,
  ScenarioSet,
  CapacityComputed,
  EscalationAssumptions,
} from "@/types";

/** Compute derived capacity from sqft + efficiency + conference rooms + allocation % */
export function computeCapacity(a: Assumptions): CapacityComputed {
  const eff = a.areaAndSeats.efficiencySqftPerSeat;
  const carpetArea = a.property.carpetArea || a.property.superBuiltUpArea * (1 - a.property.loadingPercentage / 100);
  const totalSeatsRaw = eff > 0 ? Math.floor(carpetArea / eff) : 0;
  const conferenceSeats = (a.areaAndSeats.conferenceRooms ?? []).reduce((s, r) => s + (r.capacity || 0), 0);
  const remainingSeats = Math.max(0, totalSeatsRaw - conferenceSeats);
  const pPct = a.areaAndSeats.privateSeatPercentage ?? 0.7;
  const cPct = a.areaAndSeats.coworkingSeatPercentage ?? 0.3;
  const sum = pPct + cPct;
  const pNorm = sum > 0 ? pPct / sum : 0.7;
  const cNorm = sum > 0 ? cPct / sum : 0.3;
  const privateSeats = Math.floor(remainingSeats * pNorm);
  const coworkingSeats = remainingSeats - privateSeats;
  return {
    totalSeats: totalSeatsRaw,
    conferenceSeats,
    remainingSeats,
    privateOfficeSeats: privateSeats,
    coworkingSeats,
    conferenceRoomCount: (a.areaAndSeats.conferenceRooms ?? []).length,
  };
}

const ANALYSIS_MONTHS = 108; // 9 years
const DEFAULT_COST_ESCALATION = 0.05;

/** Returns occupancy % for a given month based on ramp + optional Y5+ drift */
export function getOccupancyForMonth(
  month: number,
  ramp: { m1_6: number; m7_12: number; y2: number; y3Plus: number },
  longTermDrift: number = 0
): number {
  if (month <= 6) return ramp.m1_6;
  if (month <= 12) return ramp.m7_12;
  if (month <= 24) return ramp.y2;
  // From Y3 onwards: start at y3Plus, drift up linearly to (y3Plus + longTermDrift) by Y9
  const y3PlusBase = ramp.y3Plus;
  if (longTermDrift <= 0) return y3PlusBase;
  const monthsBeyondY3 = month - 24;        // 1..84 across Y3-Y9
  const driftFraction = Math.min(1, monthsBeyondY3 / 60); // full drift reached by month 84 (end of Y7)
  return Math.min(1, y3PlusBase + longTermDrift * driftFraction);
}

/** Compute total monthly operating cost from category fields */
export function sumOperatingCosts(oc: Assumptions["operatingCosts"]): number {
  return (
    oc.staffCostMonthly +
    oc.electricityCostMonthly +
    oc.housekeepingCostMonthly +
    oc.internetCostMonthly +
    oc.coffeeAndPantryCostMonthly +
    oc.consumablesCostMonthly +
    oc.repairsMaintenanceCostMonthly +
    oc.marketingCostMonthly +
    oc.softwareCostMonthly +
    oc.adminCostMonthly +
    oc.complianceCostMonthly +
    oc.insuranceCostMonthly +
    oc.miscellaneousCostMonthly
  );
}

/**
 * Landlord payout calculation by deal type.
 * This is the core branching logic.
 *
 * NEW behaviour:
 *  - For revenue-share types, an optional `profitShareOnTopPercentage` stacks
 *    a profit share on top of the rev-share / MG.
 *  - All deal types include a `capexRecovery` add-on if the landlord put in
 *    capex — they recover their share via the payout, amortized over capexRecoveryYears.
 */
export function calculateLandlordPayout(
  grossRevenue: number,
  operatingCosts: number,
  dealType: DealType,
  ds: DealStructureAssumptions,
  monthIndex: number,
  rentFreeMonths: number,
  baseRent: number,
  baseCAM: number,
  escalationAnnual: number,
  capexRecoveryMonthly: number = 0
): number {
  const yearIndex = Math.floor((monthIndex - 1) / 12); // 0 in year 1
  const escalator = Math.pow(1 + escalationAnnual, yearIndex);
  const ebitdaBeforeLandlord = grossRevenue - operatingCosts;

  let baseLandlord = 0;
  let profitShareOnTop = 0;

  switch (dealType) {
    case "pure_rent": {
      if (monthIndex <= rentFreeMonths) baseLandlord = 0;
      else baseLandlord = (ds.monthlyRent ?? baseRent) * escalator + (ds.monthlyCAM ?? baseCAM) * escalator;
      break;
    }
    case "revenue_share_with_mg": {
      const share = (ds.revenueSharePercentage ?? 0) * grossRevenue;
      const mg = (ds.minimumGuaranteeMonthly ?? 0) * escalator;
      baseLandlord = monthIndex <= rentFreeMonths ? Math.max(0, share) : Math.max(mg, share);
      // Optional profit share on top, on residual EBITDA after rev-share/MG paid
      const ptop = ds.profitShareOnTopPercentage ?? 0;
      if (ptop > 0) {
        const residual = ebitdaBeforeLandlord - baseLandlord;
        profitShareOnTop = Math.max(0, residual) * ptop;
      }
      break;
    }
    case "revenue_share_without_mg": {
      baseLandlord = (ds.revenueSharePercentage ?? 0) * grossRevenue;
      const ptop = ds.profitShareOnTopPercentage ?? 0;
      if (ptop > 0) {
        const residual = ebitdaBeforeLandlord - baseLandlord;
        profitShareOnTop = Math.max(0, residual) * ptop;
      }
      break;
    }
    case "profit_share_with_mg": {
      const mg = (ds.minimumGuaranteeMonthly ?? 0) * escalator;
      const share = (ds.profitSharePercentage ?? 0) * Math.max(0, ebitdaBeforeLandlord);
      baseLandlord = monthIndex <= rentFreeMonths ? share : mg + share;
      break;
    }
    case "pure_profit_share": {
      baseLandlord = (ds.profitSharePercentage ?? 0) * Math.max(0, ebitdaBeforeLandlord);
      break;
    }
    case "managed_fee": {
      const fee = (ds.managementFeeMonthly ?? 0) * escalator;
      baseLandlord = Math.max(0, grossRevenue - operatingCosts - fee);
      break;
    }
    case "managed_fee_upside": {
      const fee = (ds.managementFeeMonthly ?? 0) * escalator;
      const thr = ds.performanceFeeThreshold ?? 0;
      const upPct = ds.performanceFeePercentage ?? 0;
      const up = Math.max(0, ebitdaBeforeLandlord - thr) * upPct;
      baseLandlord = Math.max(0, grossRevenue - operatingCosts - (fee + up));
      break;
    }
  }

  return baseLandlord + profitShareOnTop + capexRecoveryMonthly;
}

/** Build a single monthly record */
export function buildMonthlyRecord(
  month: number,
  a: Assumptions,
  cumulativeCashProfit: number,
  cumulativeOperatingCashFlow: number = 0,
  capacity?: CapacityComputed
): MonthlyRecord {
  const year = Math.ceil(month / 12);
  const yearIndex = year - 1;

  // --- Escalations: read all rates from a.escalations with safe fallbacks ---
  const esc = a.escalations ?? {
    facilitiesChargePercentage: a.property.escalationPercentage,
    inflationPercentage: (a.costEscalationPercentage ?? 0.05) * 100,
  } as EscalationAssumptions;
  const facilitiesEsc = (esc.facilitiesChargePercentage ?? a.property.escalationPercentage) / 100;
  const inflationEsc = (esc.inflationPercentage ?? 5) / 100;
  const escFor = (override?: number) => Math.pow(1 + ((override ?? esc.facilitiesChargePercentage ?? a.property.escalationPercentage) / 100), yearIndex);
  const inflationFactor = Math.pow(1 + inflationEsc, yearIndex);

  // --- Occupancy ramp (with optional long-term drift) ---
  const occupancyRamp = {
    m1_6: a.occupancy.month1To6Occupancy,
    m7_12: a.occupancy.month7To12Occupancy,
    y2: a.occupancy.year2Occupancy,
    y3Plus: a.occupancy.year3PlusOccupancy,
  };
  const longTermDrift = (esc.longTermOccupancyDriftPercentage ?? 0) / 100;
  const occ = getOccupancyForMonth(month, occupancyRamp, longTermDrift);

  // --- Capacity: prefer derived from sqft+efficiency when available; else legacy expectedXxx fields ---
  const cap = capacity ?? computeCapacity(a);
  const usingDerivedCapacity = a.areaAndSeats.efficiencySqftPerSeat > 0;
  const privateSeats = usingDerivedCapacity ? cap.privateOfficeSeats : a.commercial.expectedPrivateOfficeSeats;
  const coworkingSeats = usingDerivedCapacity ? cap.coworkingSeats : a.commercial.expectedCoworkingSeats;
  const flexSeats = a.commercial.expectedFlexSeats;
  const conferenceRooms = a.areaAndSeats.conferenceRooms ?? [];

  // --- Revenue streams (each with its own escalation override or facilities default) ---
  const privateOfficeRevenue =
    privateSeats * a.pricing.privateOfficePerSeatMonthly * occ * escFor(esc.privateOfficePriceEscalation);

  const coworkingRevenue =
    coworkingSeats * a.pricing.coworkingPerSeatMonthly * occ * escFor(esc.coworkingPriceEscalation);

  const flexRevenue =
    flexSeats * a.pricing.flexPassPriceMonthly * occ * escFor(esc.flexPriceEscalation);

  // Conference: each room uses its own hourly (override or global) × monthly hours × ramp factor
  const meetingRoomRevenue = usingDerivedCapacity
    ? conferenceRooms.reduce(
        (sum, r) =>
          sum +
          (r.hourlyRate ?? a.pricing.meetingRoomHourlyRate) *
            a.occupancy.meetingRoomBookedHoursPerMonth *
            Math.min(1, occ + 0.2) *
            escFor(esc.meetingRoomRateEscalation),
        0
      )
    : a.commercial.expectedMeetingRooms *
      a.pricing.meetingRoomHourlyRate *
      a.occupancy.meetingRoomBookedHoursPerMonth *
      Math.min(1, occ + 0.2) *
      escFor(esc.meetingRoomRateEscalation);

  const eventRevenue = a.commercial.eventPotential
    ? a.pricing.eventRatePerEvent *
      a.occupancy.eventsPerMonth *
      a.occupancy.eventCapacityUtilization *
      escFor(esc.eventRateEscalation)
    : 0;

  const virtualOfficeRevenue = a.commercial.virtualOfficePotential
    ? a.occupancy.virtualOfficeUnits * a.pricing.virtualOfficeMonthlyPrice * escFor(esc.virtualOfficeEscalation)
    : 0;

  const cafeRevenue = a.commercial.cafePotential
    ? 50000 * escFor(esc.facilitiesChargePercentage) * (a.pricing.cafeRevenueSharePercentage ?? 0)
    : 0;

  const grossRevenue =
    privateOfficeRevenue +
    coworkingRevenue +
    flexRevenue +
    meetingRoomRevenue +
    eventRevenue +
    virtualOfficeRevenue +
    cafeRevenue;

  // --- Operating costs: inflated using inflation factor ---
  const operatingCosts = sumOperatingCosts(a.operatingCosts) * inflationFactor;
  const ebitdaBeforeLandlord = grossRevenue - operatingCosts;

  // --- Capex split ---
  const totalCapex = a.capex.totalCapexYear0 || a.capex.capexPerSqft * a.property.carpetArea;
  const awayPct = a.capex.awayContributionPercentage ?? 1;
  const landlordPct = a.capex.landlordContributionPercentage ?? 0;
  const awayCapex = totalCapex * awayPct;
  const landlordCapex = totalCapex * landlordPct;

  const awayAmortMonths = a.capex.capexAmortizationYears * 12;
  const monthlyAmortization = awayAmortMonths > 0 ? awayCapex / awayAmortMonths : 0;
  const capexAmortization = month <= awayAmortMonths ? monthlyAmortization : 0;

  const recoveryYears = a.capex.capexRecoveryYears ?? a.capex.capexAmortizationYears;
  const recoveryMonths = recoveryYears * 12;
  const landlordCapexRecoveryMonthly =
    recoveryMonths > 0 && month <= recoveryMonths ? landlordCapex / recoveryMonths : 0;

  // --- Landlord payout (rent escalation kept on its own track) ---
  const landlordPayout = calculateLandlordPayout(
    grossRevenue,
    operatingCosts,
    a.dealStructure.dealType,
    a.dealStructure,
    month,
    a.property.rentFreePeriodMonths,
    a.property.rentPerSqft * a.property.superBuiltUpArea,
    a.property.camPerSqft * a.property.superBuiltUpArea,
    a.property.escalationPercentage / 100,  // landlord rent escalation, NOT facilities
    landlordCapexRecoveryMonthly
  );

  const ebitdaAfterLandlord = grossRevenue - operatingCosts - landlordPayout;

  // --- Non-recurring items ---
  // Brokerage: paid in M1 only, % of annual rent
  const brokeragePaid =
    month === 1
      ? (a.property.brokeragePercentage / 100) *
        12 *
        (a.dealStructure.monthlyRent ?? a.property.rentPerSqft * a.property.superBuiltUpArea)
      : 0;
  // Deposit: locked in M1, returned in M108 (terminal value) — assumes deal ends at end of horizon
  const depositMonths = a.property.securityDeposit ?? 0;
  const monthlyRent = a.dealStructure.monthlyRent ?? a.property.rentPerSqft * a.property.superBuiltUpArea;
  const depositValue = depositMonths * monthlyRent;
  const depositOutflow = month === 1 ? depositValue : 0;
  const depositReturned = month === 108 ? depositValue : 0;

  // Operating cash flow — true cash, includes brokerage and deposit movement
  const operatingCashFlow = ebitdaAfterLandlord - brokeragePaid - depositOutflow + depositReturned;
  // Accounting cash profit — subtracts amortization (non-cash). Kept for legacy charts.
  const cashProfit = operatingCashFlow - capexAmortization;
  const newCumulativeCashProfit = cumulativeCashProfit + cashProfit;
  const newCumulativeOperatingCashFlow = cumulativeOperatingCashFlow + operatingCashFlow;

  return {
    month,
    year,
    privateOfficeOccupancy: occ,
    coworkingOccupancy: occ,
    privateOfficeRevenue: round(privateOfficeRevenue),
    coworkingRevenue: round(coworkingRevenue),
    flexRevenue: round(flexRevenue),
    meetingRoomRevenue: round(meetingRoomRevenue),
    eventRevenue: round(eventRevenue),
    virtualOfficeRevenue: round(virtualOfficeRevenue),
    cafeRevenue: round(cafeRevenue),
    grossRevenue: round(grossRevenue),
    operatingCosts: round(operatingCosts),
    ebitdaBeforeLandlord: round(ebitdaBeforeLandlord),
    landlordPayout: round(landlordPayout),
    ebitdaAfterLandlord: round(ebitdaAfterLandlord),
    brokeragePaid: round(brokeragePaid),
    depositOutflow: round(depositOutflow),
    depositReturned: round(depositReturned),
    capexAmortization: round(capexAmortization),
    operatingCashFlow: round(operatingCashFlow),
    cashProfit: round(cashProfit),
    cumulativeCashProfit: round(newCumulativeCashProfit),
    cumulativeOperatingCashFlow: round(newCumulativeOperatingCashFlow),
  };
}

/** Build full monthly array */
export function buildMonthlyData(a: Assumptions, months: number = ANALYSIS_MONTHS): MonthlyRecord[] {
  const records: MonthlyRecord[] = [];
  let cumProfit = 0;
  let cumOpCash = 0;
  for (let m = 1; m <= months; m++) {
    const rec = buildMonthlyRecord(m, a, cumProfit, cumOpCash);
    cumProfit = rec.cumulativeCashProfit;
    cumOpCash = rec.cumulativeOperatingCashFlow;
    records.push(rec);
  }
  return records;
}

/** Aggregate monthly into annual summary */
export function buildAnnualSummary(monthly: MonthlyRecord[]): AnnualSummary[] {
  const years: AnnualSummary[] = [];
  const yearCount = Math.ceil(monthly.length / 12);
  for (let y = 1; y <= yearCount; y++) {
    const slice = monthly.filter((m) => m.year === y);
    const last = slice[slice.length - 1];
    years.push({
      year: y,
      grossRevenue: round(slice.reduce((s, m) => s + m.grossRevenue, 0)),
      operatingCosts: round(slice.reduce((s, m) => s + m.operatingCosts, 0)),
      ebitdaBeforeLandlord: round(slice.reduce((s, m) => s + m.ebitdaBeforeLandlord, 0)),
      landlordPayout: round(slice.reduce((s, m) => s + m.landlordPayout, 0)),
      ebitdaAfterLandlord: round(slice.reduce((s, m) => s + m.ebitdaAfterLandlord, 0)),
      brokeragePaid: round(slice.reduce((s, m) => s + m.brokeragePaid, 0)),
      depositOutflow: round(slice.reduce((s, m) => s + m.depositOutflow, 0)),
      depositReturned: round(slice.reduce((s, m) => s + m.depositReturned, 0)),
      operatingCashFlow: round(slice.reduce((s, m) => s + m.operatingCashFlow, 0)),
      cashProfit: round(slice.reduce((s, m) => s + m.cashProfit, 0)),
      cumulativeCashProfit: last?.cumulativeCashProfit ?? 0,
      cumulativeOperatingCashFlow: last?.cumulativeOperatingCashFlow ?? 0,
    });
  }
  return years;
}

/** Find first month where cumulative operating cash flow >= initial Away capex */
export function calculatePaybackPeriod(monthly: MonthlyRecord[], capex: number): number {
  // Use cumulativeOperatingCashFlow which already includes brokerage outflow and deposit lockup.
  // Payback is when real cash inflows recover the upfront cash outlay.
  for (const m of monthly) {
    if (m.cumulativeOperatingCashFlow >= capex) return m.month;
  }
  return -1;
}

/**
 * Approximate break-even occupancy using stabilized year economics.
 * Solves: occupancy * stabilizedRevenuePerOccPoint = stabilizedCosts + landlordPayoutAtThatOcc
 * Numerically: linear scan.
 */
export function calculateBreakEvenOccupancy(a: Assumptions): number {
  for (let occ = 0; occ <= 1.01; occ += 0.01) {
    const test = { ...a, occupancy: { ...a.occupancy, year3PlusOccupancy: occ } };
    const monthly = buildMonthlyData(test, 36); // year 3 stabilized check
    const m36 = monthly[35];
    if (m36 && m36.ebitdaAfterLandlord >= 0) return occ;
  }
  return 1;
}

/** Maximum monthly rent the deal can sustain at stabilized occupancy with target margin */
export function calculateMaxAffordableRent(a: Assumptions, targetMargin = 0.25): number {
  const monthly = buildMonthlyData(a, 36);
  const stable = monthly[35];
  if (!stable) return 0;
  const targetProfit = stable.grossRevenue * targetMargin;
  const max = stable.grossRevenue - stable.operatingCosts - targetProfit;
  return round(Math.max(0, max));
}

export function calculateKeyMetrics(a: Assumptions, monthly: MonthlyRecord[]): KeyMetrics {
  const totalCapex = a.capex.totalCapexYear0 || a.capex.capexPerSqft * a.property.carpetArea;
  const awayPct = a.capex.awayContributionPercentage ?? 1;
  const awayCapex = totalCapex * awayPct;
  const stableMonth = monthly.find((m) => m.month === 36) ?? monthly[monthly.length - 1];
  const month108 = monthly.find((m) => m.month === 108);
  const stabilizedMargin =
    stableMonth.grossRevenue > 0
      ? stableMonth.ebitdaAfterLandlord / stableMonth.grossRevenue
      : 0;

  // Two payback views:
  //  - paybackPeriodMonths uses cumulativeOperatingCashFlow vs awayCapex (preferred — true cash basis)
  //  - paybackPeriodMonthsOnCashFlow same metric, named explicitly so UI can show both labels
  const paybackOnOpCash = calculatePaybackPeriod(monthly, awayCapex);

  // Legacy: payback measured against ebitdaAfterLandlord (no brokerage/deposit drag)
  let paybackOnEbitda = -1;
  let cumEbitda = 0;
  for (const m of monthly) {
    cumEbitda += m.ebitdaAfterLandlord;
    if (cumEbitda >= awayCapex) { paybackOnEbitda = m.month; break; }
  }

  return {
    paybackPeriodMonths: paybackOnEbitda,                 // legacy / EBITDA-based
    paybackPeriodMonthsOnCashFlow: paybackOnOpCash,       // true cash basis
    breakEvenOccupancy: calculateBreakEvenOccupancy(a),
    maxAffordableRent: calculateMaxAffordableRent(a),
    stabilizedEBITDAMargin: stabilizedMargin,
    stabilizedMonthlyEBITDA: stableMonth.ebitdaAfterLandlord,
    year9CumulativeCashProfit: month108?.cumulativeCashProfit ?? 0,
    year9CumulativeOperatingCashFlow: month108?.cumulativeOperatingCashFlow ?? 0,
    year9Roi: awayCapex > 0 ? (month108?.cumulativeCashProfit ?? 0) / awayCapex : 0,
    year9RoiOnOperatingCashFlow: awayCapex > 0 ? (month108?.cumulativeOperatingCashFlow ?? 0) / awayCapex : 0,
    totalCapex,
    annualStabilizedRevenue: round(stableMonth.grossRevenue * 12),
    annualStabilizedEBITDA: round(stableMonth.ebitdaAfterLandlord * 12),
  };
}

/** Build a full FinancialModel */
export function buildFinancialModel(a: Assumptions, scenarioName = "Base Case"): FinancialModel {
  const monthlyData = buildMonthlyData(a);
  const annualSummary = buildAnnualSummary(monthlyData);
  const keyMetrics = calculateKeyMetrics(a, monthlyData);
  return { scenarioName, monthlyData, annualSummary, keyMetrics };
}

/** Apply scenario multipliers to a base set of assumptions */
export function applyScenarioMultipliers(
  base: Assumptions,
  multipliers: { occupancy: number; pricing: number; operatingCosts: number; rent: number }
): Assumptions {
  const cloned: Assumptions = JSON.parse(JSON.stringify(base));
  cloned.occupancy.month1To6Occupancy = clamp(cloned.occupancy.month1To6Occupancy * multipliers.occupancy, 0, 1);
  cloned.occupancy.month7To12Occupancy = clamp(cloned.occupancy.month7To12Occupancy * multipliers.occupancy, 0, 1);
  cloned.occupancy.year2Occupancy = clamp(cloned.occupancy.year2Occupancy * multipliers.occupancy, 0, 1);
  cloned.occupancy.year3PlusOccupancy = clamp(cloned.occupancy.year3PlusOccupancy * multipliers.occupancy, 0, 1);

  cloned.pricing.privateOfficePerSeatMonthly *= multipliers.pricing;
  cloned.pricing.coworkingPerSeatMonthly *= multipliers.pricing;
  cloned.pricing.flexPassPriceMonthly *= multipliers.pricing;

  // Scale all op-cost categories by multiplier
  const oc = cloned.operatingCosts;
  (Object.keys(oc) as (keyof typeof oc)[]).forEach((k) => {
    oc[k] = oc[k] * multipliers.operatingCosts;
  });

  cloned.property.rentPerSqft *= multipliers.rent;
  if (cloned.dealStructure.monthlyRent) cloned.dealStructure.monthlyRent *= multipliers.rent;
  if (cloned.dealStructure.minimumGuaranteeMonthly)
    cloned.dealStructure.minimumGuaranteeMonthly *= multipliers.rent;

  return cloned;
}

/** Generate the full conservative/base/aggressive scenario set */
export function generateScenarioSet(base: Assumptions): ScenarioSet {
  return {
    conservative: buildFinancialModel(
      applyScenarioMultipliers(base, {
        occupancy: 0.85,
        pricing: 0.95,
        operatingCosts: 1.10,
        rent: 1.05,
      }),
      "Conservative"
    ),
    baseCase: buildFinancialModel(base, "Base Case"),
    aggressive: buildFinancialModel(
      applyScenarioMultipliers(base, {
        occupancy: 1.15,
        pricing: 1.10,
        operatingCosts: 0.95,
        rent: 0.95,
      }),
      "Aggressive"
    ),
  };
}

// --- helpers ---
export function round(n: number): number {
  return Math.round(n);
}
function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n));
}

// --- Recommendation engine ---
import type { Recommendation, DealDecision, CounterOffer } from "@/types";

export function buildRecommendation(
  a: Assumptions,
  baseModel: FinancialModel,
  scenarios: ScenarioSet
): Recommendation {
  const km = baseModel.keyMetrics;
  const strengths: string[] = [];
  const risks: string[] = [];
  const negotiation: string[] = [];
  const missing: string[] = [];

  // --- Scoring (0-100) ---
  // Payback (retuned for 9-year horizon): <=36mo → 100, 36-84 → linear, >84 → 0
  const paybackScore = km.paybackPeriodMonths < 0
    ? 0
    : km.paybackPeriodMonths <= 36
    ? 100
    : km.paybackPeriodMonths <= 84
    ? Math.round(100 - ((km.paybackPeriodMonths - 36) * 100) / 48)
    : 0;

  // EBITDA margin: >35% → 100, 20-35 linear, <15 → 0
  const marginScore =
    km.stabilizedEBITDAMargin >= 0.35
      ? 100
      : km.stabilizedEBITDAMargin >= 0.15
      ? Math.round(((km.stabilizedEBITDAMargin - 0.15) / 0.20) * 100)
      : 0;

  // Landlord terms — based on lock-in + escalation + rent-free
  let termsScore = 50;
  if (a.property.lockInYears <= 3) termsScore += 15;
  if (a.property.lockInYears > 5) termsScore -= 15;
  if (a.property.escalationPercentage <= 5) termsScore += 10;
  if (a.property.escalationPercentage > 8) termsScore -= 15;
  if (a.property.rentFreePeriodMonths >= 3) termsScore += 15;
  if (a.property.rentFreePeriodMonths === 0) termsScore -= 10;
  termsScore = clamp(termsScore, 0, 100);

  // Risk score — break-even occupancy and conservative case viability
  const conservativePayback = scenarios.conservative.keyMetrics.paybackPeriodMonths;
  let riskScore = 30;
  if (km.breakEvenOccupancy > 0.65) riskScore += 25;
  else if (km.breakEvenOccupancy > 0.5) riskScore += 10;
  if (conservativePayback < 0 || conservativePayback > 108) riskScore += 20;
  if (a.property.lockInYears > 5) riskScore += 10;
  if (km.stabilizedEBITDAMargin < 0.15) riskScore += 25;
  riskScore = clamp(riskScore, 0, 100);

  const dealScore = Math.round(0.30 * paybackScore + 0.30 * marginScore + 0.20 * termsScore + 0.20 * (100 - riskScore));

  // --- Strengths / Risks ---
  if (km.stabilizedEBITDAMargin >= 0.30) strengths.push(`Strong stabilized EBITDA margin of ${pct(km.stabilizedEBITDAMargin)}`);
  if (km.paybackPeriodMonths > 0 && km.paybackPeriodMonths <= 48) strengths.push(`Quick payback of ${km.paybackPeriodMonths} months`);
  if (a.property.rentFreePeriodMonths >= 3) strengths.push(`Generous ${a.property.rentFreePeriodMonths}-month rent-free period`);
  if (km.breakEvenOccupancy <= 0.5) strengths.push(`Low break-even occupancy at ${pct(km.breakEvenOccupancy)} provides safety margin`);
  if (a.property.escalationPercentage <= 5) strengths.push(`Moderate ${a.property.escalationPercentage}% annual escalation`);

  if (km.paybackPeriodMonths < 0 || km.paybackPeriodMonths > 84) risks.push(`Payback period exceeds 7 years (${km.paybackPeriodMonths < 0 ? 'never within horizon' : km.paybackPeriodMonths + ' months'})`);
  if (km.stabilizedEBITDAMargin < 0.20) risks.push(`Thin stabilized margin of ${pct(km.stabilizedEBITDAMargin)} — limited buffer`);
  if (km.breakEvenOccupancy > 0.65) risks.push(`High break-even occupancy of ${pct(km.breakEvenOccupancy)} — vulnerable to demand shocks`);
  if (a.property.lockInYears > 5) risks.push(`Long ${a.property.lockInYears}-year lock-in limits flexibility`);
  if (conservativePayback < 0) risks.push(`Conservative scenario doesn't pay back within 9-year horizon`);
  if (a.property.escalationPercentage > 7) risks.push(`Aggressive ${a.property.escalationPercentage}% escalation compounds rapidly`);

  // --- Negotiation points ---
  if (a.property.escalationPercentage > 5) negotiation.push(`Push escalation down to 5% (currently ${a.property.escalationPercentage}%)`);
  if (a.property.rentFreePeriodMonths < 3) negotiation.push(`Request 3-6 months rent-free for fitout period`);
  if (a.property.lockInYears > 3) negotiation.push(`Negotiate exit clause after year 3 with 6-month notice`);
  if (a.property.brokeragePercentage > 4) negotiation.push(`Brokerage of ${a.property.brokeragePercentage}% is high — push toward 2-3%`);
  if (a.dealStructure.dealType === "pure_rent") negotiation.push(`Explore revenue share structure to share downside risk with landlord`);
  if (km.stabilizedEBITDAMargin < 0.25) negotiation.push(`Headline rent unsustainable — pursue ${pct(0.25)}+ margin terms`);

  // --- Missing info ---
  if (!a.commercial.cafePotential && a.commercial.expectedPrivateOfficeSeats > 100) missing.push("Cafe partnership potential at scale not evaluated");
  if (a.capex.capexPerSqft === 0) missing.push("Capex per sqft not benchmarked against recent fitouts");
  if (!a.property.brokeragePercentage) missing.push("Brokerage terms unclear");
  missing.push("Final landlord credit check + property title verification");
  missing.push("Local market rate benchmarks for seat pricing validation");

  // --- Decision logic ---
  let decision: DealDecision;
  if (dealScore >= 70 && riskScore <= 50) decision = "proceed";
  else if (dealScore >= 50 && riskScore <= 70) decision = "proceed_if_renegotiated";
  else decision = "reject";

  // --- Counter offer ---
  const counter: CounterOffer = buildCounterOffer(a, km, decision);

  // --- Reasoning bullets ---
  const reasoning: string[] = [
    `Deal score: ${dealScore}/100, risk score: ${riskScore}/100`,
    `Stabilized EBITDA margin: ${pct(km.stabilizedEBITDAMargin)}`,
    `Payback: ${km.paybackPeriodMonths > 0 ? km.paybackPeriodMonths + ' months' : 'Not within 9 years'}`,
    `Break-even occupancy: ${pct(km.breakEvenOccupancy)}`,
  ];

  return {
    overallDecision: decision,
    decisionReasoning: reasoning,
    dealScore,
    riskScore,
    strengths,
    risks,
    negotiationPoints: negotiation,
    missingInformation: missing,
    counterOffer: counter,
    internalMemo: "", // filled by memo generator
  };
}

function buildCounterOffer(a: Assumptions, km: KeyMetrics, decision: DealDecision): CounterOffer {
  if (decision === "proceed") {
    return { reasoning: "Terms are acceptable as offered. Proceed to LOI." };
  }
  if (decision === "reject") {
    return { reasoning: "Economics are not viable even with reasonable concessions. Recommend declining." };
  }
  // renegotiate path
  const counter: CounterOffer = {
    reasoning: "",
  };
  const baseRent = a.property.rentPerSqft * a.property.superBuiltUpArea;
  const targetRent = km.maxAffordableRent;
  if (a.dealStructure.dealType === "pure_rent" && targetRent < baseRent) {
    counter.suggestedMonthlyRent = round(targetRent);
    counter.reasoning = `Suggested monthly rent of ₹${formatINR(targetRent)} (vs. current ₹${formatINR(baseRent)}) preserves a 25% target margin at stabilized occupancy.`;
  } else if (a.dealStructure.dealType === "revenue_share_with_mg") {
    counter.suggestedRevenueShare = Math.max(0.10, (a.dealStructure.revenueSharePercentage ?? 0) - 0.05);
    counter.suggestedMinimumGuarantee = round((a.dealStructure.minimumGuaranteeMonthly ?? 0) * 0.85);
    counter.reasoning = `Reduce revenue share by 500 bps and trim MG by ~15% to improve unit economics.`;
  } else {
    counter.reasoning = `Renegotiate landlord economics to deliver stabilized margin of 25%+. Specific lever depends on landlord posture.`;
  }
  return counter;
}

function pct(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}

export function formatINR(n: number): string {
  if (n >= 10000000) return `${(n / 10000000).toFixed(2)} Cr`;
  if (n >= 100000) return `${(n / 100000).toFixed(2)} L`;
  return new Intl.NumberFormat("en-IN").format(Math.round(n));
}

export function formatINRFull(n: number): string {
  return `₹${new Intl.NumberFormat("en-IN").format(Math.round(n))}`;
}
