// Core domain types for Away Financial Model Generator

export type DealType =
  | "pure_rent"
  | "revenue_share_with_mg"
  | "revenue_share_without_mg"
  | "profit_share_with_mg"
  | "pure_profit_share"
  | "managed_fee"
  | "managed_fee_upside";

export const DEAL_TYPE_LABELS: Record<DealType, string> = {
  pure_rent: "Pure Rent",
  revenue_share_with_mg: "Revenue Share + MG",
  revenue_share_without_mg: "Revenue Share (no MG)",
  profit_share_with_mg: "Profit Share + MG",
  pure_profit_share: "Pure Profit Share",
  managed_fee: "Managed Fee",
  managed_fee_upside: "Managed Fee + Upside",
};

export type DealStatus = "draft" | "modeling" | "decided";
export type DealDecision = "proceed" | "proceed_if_renegotiated" | "reject" | "pending";
export type City = "Bangalore" | "Vizag" | "Kolkata";

export interface PropertyAssumptions {
  superBuiltUpArea: number;
  carpetArea: number;
  loadingPercentage: number;
  rentPerSqft: number;
  camPerSqft: number;
  securityDeposit: number;
  lockInYears: number;
  escalationPercentage: number; // landlord rent escalation (kept name for back-compat)
  rentFreePeriodMonths: number;
  brokeragePercentage: number;
  // Landlord opportunity-cost baseline ("if I'd just leased this conventionally")
  marketRentPerSqft?: number;
  marketRentEscalationPercentage?: number; // separate from the deal escalation
}

/** Three independent escalation rates + line-level overrides + long-term occupancy drift */
export interface EscalationAssumptions {
  // Required — user inputs all three
  facilitiesChargePercentage: number;  // our pricing escalation (seat fees, room rates, events, VO)
  inflationPercentage: number;         // applied to all opex categories
  // Optional per-line overrides; if undefined we fall back to facilitiesChargePercentage
  privateOfficePriceEscalation?: number;
  coworkingPriceEscalation?: number;
  flexPriceEscalation?: number;
  meetingRoomRateEscalation?: number;
  eventRateEscalation?: number;
  virtualOfficeEscalation?: number;
  // Optional Y5+ occupancy drift (additive, in decimal — e.g. 0.03 = +3pp by Y5+)
  longTermOccupancyDriftPercentage?: number;
}

export interface AwaySoftContribution {
  brandReputation: boolean;
  brandReputationNotes?: string;
  marketingInvestment: boolean;
  techAndSystems: boolean;
  operationsTimeLevel: "low" | "medium" | "high";
  contributionNotes?: string;
}

export interface CommercialAssumptions {
  expectedPrivateOfficeSeats: number;
  expectedCoworkingSeats: number;
  expectedFlexSeats: number;
  expectedMeetingRooms: number;
  eventPotential: boolean;
  virtualOfficePotential: boolean;
  cafePotential: boolean;
}

export interface AreaAndSeatAssumptions {
  // Capacity flow (new)
  efficiencySqftPerSeat: number;     // e.g. 40 sqft/seat
  conferenceRooms: ConferenceRoom[]; // each consumes its capacity from total seat budget
  privateSeatPercentage: number;     // 0..1 — share of remaining seats
  coworkingSeatPercentage: number;   // 0..1 — share of remaining seats (private + coworking should = 1)
  // Legacy fields (kept for backwards-compat with existing data; engine no longer relies on them)
  sqftPerPrivateDesk: number;
  sqftPerCoworkingDesk: number;
  sqftPerMeetingRoom: number;
  cafeSqft: number;
  commonAreaSqft: number;
}

export interface ConferenceRoom {
  id: string;
  capacity: number;  // number of seats it eats from the total budget
  hourlyRate?: number; // optional override; otherwise uses pricing.meetingRoomHourlyRate
}

export interface PricingAssumptions {
  privateOfficePerSeatMonthly: number;
  coworkingPerSeatMonthly: number;
  flexPassPriceMonthly: number;
  meetingRoomHourlyRate: number;
  eventRatePerEvent: number;
  virtualOfficeMonthlyPrice: number;
  cafeRevenueSharePercentage: number;
}

export interface OccupancyAssumptions {
  month1To6Occupancy: number;
  month7To12Occupancy: number;
  year2Occupancy: number;
  year3PlusOccupancy: number;
  meetingRoomBookedHoursPerMonth: number;
  eventsPerMonth: number;
  eventCapacityUtilization: number;
  virtualOfficeUnits: number;
}

export interface OperatingCostsAssumptions {
  staffCostMonthly: number;
  electricityCostMonthly: number;
  housekeepingCostMonthly: number;
  internetCostMonthly: number;
  coffeeAndPantryCostMonthly: number;
  consumablesCostMonthly: number;
  repairsMaintenanceCostMonthly: number;
  marketingCostMonthly: number;
  softwareCostMonthly: number;
  adminCostMonthly: number;
  complianceCostMonthly: number;
  insuranceCostMonthly: number;
  miscellaneousCostMonthly: number;
}

export interface CapexAssumptions {
  capexPerSqft: number;
  totalCapexYear0: number;
  reinvestmentYear6: number;
  capexAmortizationYears: number;
  // New: capex split between Away and landlord
  awayContributionPercentage: number;     // 0..1; default 1.0 (Away pays all)
  landlordContributionPercentage: number; // 0..1; landlord recovers via capex_recovery line in payout
  capexRecoveryYears: number;             // how long landlord recovers their share over (default = amortization years)
}

export interface DealStructureAssumptions {
  dealType: DealType;
  monthlyRent?: number;
  monthlyCAM?: number;
  revenueSharePercentage?: number;
  minimumGuaranteeMonthly?: number;
  profitSharePercentage?: number;
  // New: optional profit-share LAYER on top of revenue share (stacked)
  // When dealType is revenue_share_with_mg or revenue_share_without_mg AND this is set,
  // landlord receives:
  //   max(MG, rev_share * gross)  [the existing rev share]
  //   PLUS  profitShareOnTopPercentage * residual EBITDA after rev share is paid
  profitShareOnTopPercentage?: number;
  managementFeeMonthly?: number;
  performanceFeePercentage?: number;
  performanceFeeThreshold?: number;
}

export interface Assumptions {
  property: PropertyAssumptions;
  commercial: CommercialAssumptions;
  areaAndSeats: AreaAndSeatAssumptions;
  pricing: PricingAssumptions;
  occupancy: OccupancyAssumptions;
  operatingCosts: OperatingCostsAssumptions;
  capex: CapexAssumptions;
  dealStructure: DealStructureAssumptions;
  escalations: EscalationAssumptions;
  /** @deprecated — replaced by escalations.inflationPercentage. Kept for back-compat. */
  costEscalationPercentage?: number;
}

export interface CapacityComputed {
  totalSeats: number;
  conferenceSeats: number;
  remainingSeats: number;
  privateOfficeSeats: number;
  coworkingSeats: number;
  conferenceRoomCount: number;
}

export interface MonthlyRecord {
  month: number;
  year: number;
  privateOfficeOccupancy: number;
  coworkingOccupancy: number;
  privateOfficeRevenue: number;
  coworkingRevenue: number;
  flexRevenue: number;
  meetingRoomRevenue: number;
  eventRevenue: number;
  virtualOfficeRevenue: number;
  cafeRevenue: number;
  grossRevenue: number;
  operatingCosts: number;
  ebitdaBeforeLandlord: number;
  landlordPayout: number;
  ebitdaAfterLandlord: number;
  // Non-recurring items (zero in most months)
  brokeragePaid: number;          // Y0/M1: Away pays broker (cash out)
  depositOutflow: number;         // M1: deposit locked (cash out, recoverable)
  depositReturned: number;        // M108: deposit returned (cash in, terminal value)
  // Two profit lines — one mixes amortization, one is pure cash
  capexAmortization: number;      // accounting line, non-cash
  operatingCashFlow: number;      // ebitdaAfterLandlord − brokeragePaid − depositOutflow + depositReturned (real cash)
  cashProfit: number;             // operatingCashFlow − capexAmortization (accounting profit, retained for back-compat)
  cumulativeCashProfit: number;   // running sum of cashProfit
  cumulativeOperatingCashFlow: number;  // running sum of operatingCashFlow (used for payback)
}

export interface AnnualSummary {
  year: number;
  grossRevenue: number;
  operatingCosts: number;
  ebitdaBeforeLandlord: number;
  landlordPayout: number;
  ebitdaAfterLandlord: number;
  brokeragePaid: number;
  depositOutflow: number;
  depositReturned: number;
  operatingCashFlow: number;
  cashProfit: number;
  cumulativeCashProfit: number;
  cumulativeOperatingCashFlow: number;
}

export interface KeyMetrics {
  paybackPeriodMonths: number;
  paybackPeriodMonthsOnCashFlow: number; // payback using real cash flow (incl. brokerage + deposit)
  breakEvenOccupancy: number;
  maxAffordableRent: number;
  stabilizedEBITDAMargin: number;
  stabilizedMonthlyEBITDA: number;
  year9CumulativeCashProfit: number;
  year9CumulativeOperatingCashFlow: number;
  year9Roi: number;
  year9RoiOnOperatingCashFlow: number;
  totalCapex: number;
  annualStabilizedRevenue: number;
  annualStabilizedEBITDA: number;
}

export interface FinancialModel {
  scenarioName: string;
  monthlyData: MonthlyRecord[];
  annualSummary: AnnualSummary[];
  keyMetrics: KeyMetrics;
}

export interface ScenarioSet {
  conservative: FinancialModel;
  baseCase: FinancialModel;
  aggressive: FinancialModel;
}

export interface CounterOffer {
  suggestedMonthlyRent?: number;
  suggestedRevenueShare?: number;
  suggestedMinimumGuarantee?: number;
  suggestedManagementFee?: number;
  reasoning: string;
}

export interface LandlordView {
  totalLandlordPayoutOver9Years: number;
  vanillaLeaseRevenueOver9Years: number;
  premiumOverVanilla: number; // (A) - (B). Positive = better than vanilla rental for landlord.
  premiumPercentage: number;  // premium / vanilla
  landlordCapexInvested: number;
  landlordTotalReturn: number; // payouts - their capex contribution
  landlordRoi: number;          // landlordTotalReturn / landlordCapexInvested
  yearByYear: { year: number; landlordReceives: number; vanillaWouldHaveBeen: number; delta: number }[];
}

export interface AwayInvestmentView {
  awayCapexInvested: number;
  awayDepositInvested: number; // security deposit money
  totalAwayCashAtRisk: number; // capex + deposit + 6mo opex (walk-away cost)
  paybackOnAwayCapex: number; // months
  paybackOnTotalAtRisk: number; // months — fallback for zero-capex deals
  year9CashProfit: number;
  year9RoiOnCapex: number;       // null/undefined when awayCapex == 0
  year9RoiOnTotalAtRisk: number; // always defined
  isZeroCapexDeal: boolean;
}

export interface Recommendation {
  overallDecision: DealDecision;
  decisionReasoning: string[];
  dealScore: number;
  riskScore: number;
  strengths: string[];
  risks: string[];
  negotiationPoints: string[];
  missingInformation: string[];
  counterOffer: CounterOffer;
  internalMemo: string;
}

export interface DealLocation {
  lat: number;
  lng: number;
  formattedAddress?: string;
  placeId?: string;
}

export interface Competitor {
  placeId: string;
  name: string;
  address?: string;
  lat: number;
  lng: number;
  distanceMeters?: number;
  rating?: number;
  userRatingsTotal?: number;
  category: "coworking" | "office_space" | "other";
  // Manual entry by Away team — not from API
  perSeatPriceMonthly?: number;
  perSeatPriceNotes?: string;
  lastVerified?: string;
}

export interface NearbyAmenity {
  placeId: string;
  name: string;
  type: string; // 'transit_station' | 'subway_station' | 'restaurant' | 'bank' | etc.
  lat: number;
  lng: number;
  distanceMeters: number;
  rating?: number;
}

export interface MarketIntelItem {
  id: string;
  title: string;
  url?: string;
  source: string; // 'web_search' | 'jll' | 'anarock' | 'manual_upload' | etc.
  snippet: string;
  fetchedAt: string;
  pinned: boolean; // user-curated reports stay pinned across refreshes
}

export interface MarketIntel {
  items: MarketIntelItem[];
  lastRefreshedAt?: string;
}

export interface Deal {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  city: City;
  microMarket: string;
  buildingName: string;
  dealType: DealType;
  status: DealStatus;
  decision: DealDecision;
  decisionNotes: string;
  assumptions: Assumptions;
  baselineFinancials?: FinancialModel;
  scenarioComparison?: ScenarioSet;
  recommendation?: Recommendation;
  // New in v2
  location?: DealLocation;
  competitors?: Competitor[];
  amenities?: NearbyAmenity[];
  marketIntel?: MarketIntel;
  // New in v3
  awaySoftContribution?: AwaySoftContribution;
}
