"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";
import {
  LineChart,
  Line,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import type { Deal, FinancialModel, ScenarioSet, Recommendation } from "@/types";
import { DEAL_TYPE_LABELS } from "@/types";
import { getDealAsync, upsertDealAsync } from "@/lib/actions";
import {
  buildFinancialModel,
  generateScenarioSet,
  buildRecommendation,
  formatINR,
  formatINRFull,
  computeCapacity,
} from "@/lib/calculations";
import { generateInternalMemo } from "@/lib/memo";
import {
  exportMonthlyCSV,
  exportAnnualCSV,
  exportScenarioCSV,
  exportDealJSON,
  exportPDF,
  downloadFile,
} from "@/lib/export";
import { Card, StatCard, DecisionBadge, Button, SectionTitle } from "@/components/ui";
import SensitivityTab from "@/components/SensitivityTab";
import LocationTab from "@/components/LocationTab";
import PerspectiveTab from "@/components/PerspectiveTab";

type Tab = "overview" | "perspective" | "assumptions" | "model" | "scenarios" | "sensitivity" | "location" | "recommendation" | "memo";

export default function DealPage() {
  const params = useParams();
  const router = useRouter();
  const id = params?.id as string;

  const [deal, setDeal] = useState<Deal | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    getDealAsync(id).then((d) => {
      if (!d) {
        setLoaded(true);
        return;
      }
      setDeal(d);
      setLoaded(true);
    });
  }, [id]);

  const model = useMemo<FinancialModel | null>(
    () => (deal ? buildFinancialModel(deal.assumptions) : null),
    [deal]
  );
  const scenarios = useMemo<ScenarioSet | null>(
    () => (deal ? generateScenarioSet(deal.assumptions) : null),
    [deal]
  );
  const recommendation = useMemo<Recommendation | null>(
    () => (deal && model && scenarios ? buildRecommendation(deal.assumptions, model, scenarios) : null),
    [deal, model, scenarios]
  );
  const memo = useMemo(
    () => (deal && model && recommendation ? generateInternalMemo(deal, model, recommendation) : ""),
    [deal, model, recommendation]
  );

  // Persist computed recommendation back to deal
  useEffect(() => {
    if (deal && recommendation && deal.decision !== recommendation.overallDecision) {
      const updated: Deal = { ...deal, decision: recommendation.overallDecision };
      upsertDealAsync(updated);
    }
  }, [recommendation, deal]);

  if (!loaded) return <div className="text-muted">Loading…</div>;
  if (!deal) {
    return (
      <Card className="p-12 text-center">
        <div className="font-display text-xl mb-2">Deal not found</div>
        <p className="text-muted text-sm mb-6">The deal you're looking for doesn't exist or was deleted.</p>
        <Link href="/"><Button>Back to dashboard</Button></Link>
      </Card>
    );
  }
  if (!model || !scenarios || !recommendation) return null;

  const km = model.keyMetrics;

  return (
    <div>
      {/* Header */}
      <div className="flex items-end justify-between mb-8">
        <div>
          <Link href="/" className="text-xs text-muted hover:text-ink mb-2 inline-block">← Dashboard</Link>
          <h1 className="font-display text-4xl font-medium tracking-tight">{deal.name}</h1>
          <div className="text-muted text-sm mt-1">
            {deal.city} · {deal.microMarket} · {deal.buildingName} · {DEAL_TYPE_LABELS[deal.dealType]}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <DecisionBadge decision={recommendation.overallDecision} />
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-6 border-b border-border overflow-x-auto">
        {([
          ["overview", "Overview"],
          ["perspective", "Two Views"],
          ["assumptions", "Assumptions"],
          ["model", "Financial Model"],
          ["scenarios", "Scenarios"],
          ["sensitivity", "Sensitivity"],
          ["location", "Location"],
          ["recommendation", "Recommendation"],
          ["memo", "Memo & Export"],
        ] as [Tab, string][]).map(([t, label]) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px whitespace-nowrap ${
              tab === t ? "border-teal text-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <OverviewTab deal={deal} model={model} recommendation={recommendation} />
      )}
      {tab === "perspective" && <PerspectiveTab deal={deal} model={model} />}
      {tab === "assumptions" && <AssumptionsTab deal={deal} />}
      {tab === "model" && <ModelTab model={model} />}
      {tab === "scenarios" && <ScenariosTab scenarios={scenarios} />}
      {tab === "sensitivity" && <SensitivityTab deal={deal} />}
      {tab === "location" && <LocationTab deal={deal} onChange={() => { getDealAsync(id).then((d) => { if (d) setDeal(d); }); }} />}
      {tab === "recommendation" && <RecommendationTab recommendation={recommendation} />}
      {tab === "memo" && <MemoTab deal={deal} model={model} memo={memo} scenarios={scenarios} />}
    </div>
  );
}

// ============ TABS ============

function OverviewTab({ deal, model, recommendation }: { deal: Deal; model: FinancialModel; recommendation: Recommendation }) {
  const km = model.keyMetrics;
  const paybackTone: "good" | "warn" | "bad" =
    km.paybackPeriodMonths < 0 ? "bad" : km.paybackPeriodMonths <= 36 ? "good" : km.paybackPeriodMonths <= 60 ? "warn" : "bad";
  const marginTone: "good" | "warn" | "bad" =
    km.stabilizedEBITDAMargin >= 0.3 ? "good" : km.stabilizedEBITDAMargin >= 0.15 ? "warn" : "bad";

  // ----- Sanity checks: catch likely input typos before they look like real economics -----
  const sanityWarnings: string[] = [];
  const stableMonth = model.monthlyData.find((m) => m.month === 36) ?? model.monthlyData[35];
  const stableRev = stableMonth?.grossRevenue ?? 0;
  if (km.stabilizedEBITDAMargin < -1) {
    // Margin worse than -100% almost always means a unit error
    sanityWarnings.push(`Margin is ${(km.stabilizedEBITDAMargin * 100).toFixed(0)}% — far below zero. This usually means a number was entered with too many zeros (e.g. MG / management fee in lakhs vs. monthly).`);
  }
  const ds = deal.assumptions.dealStructure;
  if (ds.minimumGuaranteeMonthly && stableRev > 0 && ds.minimumGuaranteeMonthly > stableRev * 5) {
    sanityWarnings.push(`Minimum Guarantee (₹${formatINR(ds.minimumGuaranteeMonthly)}/mo) is ${(ds.minimumGuaranteeMonthly / stableRev).toFixed(1)}× your stabilized monthly revenue (₹${formatINR(stableRev)}). Likely typo — check the units.`);
  }
  if (ds.managementFeeMonthly && stableRev > 0 && ds.managementFeeMonthly > stableRev * 2) {
    sanityWarnings.push(`Management Fee (₹${formatINR(ds.managementFeeMonthly)}/mo) is ${(ds.managementFeeMonthly / stableRev).toFixed(1)}× your stabilized monthly revenue. Likely typo — check the units.`);
  }
  if (ds.monthlyRent && stableRev > 0 && ds.monthlyRent > stableRev * 3) {
    sanityWarnings.push(`Monthly rent (₹${formatINR(ds.monthlyRent)}) is ${(ds.monthlyRent / stableRev).toFixed(1)}× your stabilized monthly revenue. Likely typo — check the units.`);
  }

  return (
    <div className="space-y-6">
      {sanityWarnings.length > 0 && (
        <Card className="p-5 bg-bad/5 border-bad/30">
          <div className="font-medium text-bad mb-2">⚠ Possible input error</div>
          <ul className="space-y-1.5 text-sm">
            {sanityWarnings.map((w, i) => <li key={i}>· {w}</li>)}
          </ul>
        </Card>
      )}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          label="Annual Revenue (Stabilized)"
          value={`₹${formatINR(km.annualStabilizedRevenue)}`}
        />
        <StatCard
          label="Annual EBITDA (Stabilized)"
          value={`₹${formatINR(km.annualStabilizedEBITDA)}`}
          tone={marginTone}
          hint={`${(km.stabilizedEBITDAMargin * 100).toFixed(1)}% margin`}
        />
        <StatCard
          label="Payback Period"
          value={km.paybackPeriodMonths > 0 ? `${km.paybackPeriodMonths} mo` : "—"}
          tone={paybackTone}
          hint={km.paybackPeriodMonths > 0 ? `${(km.paybackPeriodMonths / 12).toFixed(1)} years` : "Not within 9y"}
        />
        <StatCard
          label="Year 9 ROI"
          value={`${(km.year9Roi * 100).toFixed(0)}%`}
          hint={`On ₹${formatINR(km.totalCapex)} capex`}
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Card className="p-6">
          <SectionTitle>Decision</SectionTitle>
          <div className="flex items-baseline gap-3 mb-3">
            <DecisionBadge decision={recommendation.overallDecision} />
            <span className="text-xs text-muted">
              Score {recommendation.dealScore}/100 · Risk {recommendation.riskScore}/100
            </span>
          </div>
          <ul className="space-y-1.5 text-sm">
            {recommendation.decisionReasoning.map((r, i) => (
              <li key={i} className="text-muted">· {r}</li>
            ))}
          </ul>
        </Card>

        <Card className="p-6">
          <SectionTitle>Revenue Composition (Stabilized)</SectionTitle>
          <RevenueChart model={model} />
        </Card>
      </div>

      <Card className="p-6">
        <SectionTitle>Cumulative Cash Profit (108 months)</SectionTitle>
        <CumulativeProfitChart model={model} capex={km.totalCapex} />
      </Card>
    </div>
  );
}

function AssumptionsTab({ deal }: { deal: Deal }) {
  const a = deal.assumptions;
  const cap = computeCapacity(a);
  return (
    <div className="space-y-6">
      <AssumptionGroup title="Property" rows={[
        ["Super Built-Up Area", `${a.property.superBuiltUpArea.toLocaleString()} sqft`],
        ["Carpet Area", `${a.property.carpetArea.toLocaleString()} sqft`],
        ["Loading %", `${a.property.loadingPercentage}%`],
        ["Rent per Sqft", `₹${a.property.rentPerSqft}/month`],
        ["Market Rent per Sqft", `₹${a.property.marketRentPerSqft ?? a.property.rentPerSqft}/month`],
        ["CAM per Sqft", `₹${a.property.camPerSqft}/month`],
        ["Security Deposit", `${a.property.securityDeposit} months`],
        ["Lock-In", `${a.property.lockInYears} years`],
        ["Escalation", `${a.property.escalationPercentage}% annual`],
        ["Market Rent Escalation", `${a.property.marketRentEscalationPercentage ?? a.property.escalationPercentage}% annual`],
        ["Rent-Free", `${a.property.rentFreePeriodMonths} months`],
        ["Brokerage", `${a.property.brokeragePercentage}%`],
      ]} />
      <AssumptionGroup title="Capacity (computed from sqft + efficiency)" rows={[
        ["Efficiency", `${a.areaAndSeats.efficiencySqftPerSeat} sqft/seat`],
        ["Total Seats", cap.totalSeats.toString()],
        ["Conference Rooms", `${cap.conferenceRoomCount} rooms · ${cap.conferenceSeats} seats consumed`],
        ["Remaining Seats", cap.remainingSeats.toString()],
        ["Private Office Seats", `${cap.privateOfficeSeats} (${((a.areaAndSeats.privateSeatPercentage ?? 0.7) * 100).toFixed(0)}%)`],
        ["Coworking Seats", `${cap.coworkingSeats} (${((a.areaAndSeats.coworkingSeatPercentage ?? 0.3) * 100).toFixed(0)}%)`],
      ]} />
      <AssumptionGroup title="Commercial" rows={[
        ["Flex Seats", a.commercial.expectedFlexSeats.toString()],
        ["Events", a.commercial.eventPotential ? "Yes" : "No"],
        ["Virtual Office", a.commercial.virtualOfficePotential ? "Yes" : "No"],
        ["Cafe", a.commercial.cafePotential ? "Yes" : "No"],
      ]} />
      <AssumptionGroup title="Pricing" rows={[
        ["Private Office", `₹${a.pricing.privateOfficePerSeatMonthly.toLocaleString()}/seat/month`],
        ["Coworking", `₹${a.pricing.coworkingPerSeatMonthly.toLocaleString()}/seat/month`],
        ["Flex Pass", `₹${a.pricing.flexPassPriceMonthly.toLocaleString()}/month`],
        ["Meeting Room", `₹${a.pricing.meetingRoomHourlyRate}/hour`],
        ["Event", `₹${a.pricing.eventRatePerEvent.toLocaleString()}/event`],
        ["Virtual Office", `₹${a.pricing.virtualOfficeMonthlyPrice.toLocaleString()}/month`],
      ]} />
      <AssumptionGroup title="Occupancy Ramp" rows={[
        ["Months 1-6", `${(a.occupancy.month1To6Occupancy * 100).toFixed(0)}%`],
        ["Months 7-12", `${(a.occupancy.month7To12Occupancy * 100).toFixed(0)}%`],
        ["Year 2", `${(a.occupancy.year2Occupancy * 100).toFixed(0)}%`],
        ["Year 3+ Stabilized", `${(a.occupancy.year3PlusOccupancy * 100).toFixed(0)}%`],
        ["Meeting Room Hours/Month", a.occupancy.meetingRoomBookedHoursPerMonth.toString()],
        ["Events/Month", a.occupancy.eventsPerMonth.toString()],
        ["Event Utilization", `${(a.occupancy.eventCapacityUtilization * 100).toFixed(0)}%`],
        ["Virtual Office Units", a.occupancy.virtualOfficeUnits.toString()],
      ]} />
      <AssumptionGroup title="Operating Costs" rows={Object.entries(a.operatingCosts).map(([k, v]) => [
        k.replace(/CostMonthly|Monthly/g, "").replace(/([A-Z])/g, " $1").replace(/^./, (s) => s.toUpperCase()),
        `₹${v.toLocaleString()}/month`,
      ])} />
      <AssumptionGroup title="Capex" rows={[
        ["Capex per Sqft", `₹${a.capex.capexPerSqft}`],
        ["Total Capex Y0", `₹${a.capex.totalCapexYear0.toLocaleString()}`],
        ["Away contribution", `${((a.capex.awayContributionPercentage ?? 1) * 100).toFixed(0)}% (₹${(a.capex.totalCapexYear0 * (a.capex.awayContributionPercentage ?? 1)).toLocaleString()})`],
        ["Landlord contribution", `${((a.capex.landlordContributionPercentage ?? 0) * 100).toFixed(0)}% (₹${(a.capex.totalCapexYear0 * (a.capex.landlordContributionPercentage ?? 0)).toLocaleString()})`],
        ["Reinvestment Y6", `₹${a.capex.reinvestmentYear6.toLocaleString()} (balance-sheet only)`],
        ["Amortization", `${a.capex.capexAmortizationYears} years`],
        ["Landlord capex recovery", `${a.capex.capexRecoveryYears ?? a.capex.capexAmortizationYears} years`],
      ]} />
      <AssumptionGroup title="Deal Structure" rows={Object.entries(a.dealStructure)
        .filter(([_, v]) => v !== undefined)
        .map(([k, v]) => [
          k.replace(/([A-Z])/g, " $1").replace(/^./, (s) => s.toUpperCase()),
          typeof v === "number" ? (v < 1 && v > 0 ? `${(v * 100).toFixed(1)}%` : `₹${v.toLocaleString()}`) : String(v),
        ])} />
    </div>
  );
}

function AssumptionGroup({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <Card className="p-6">
      <h3 className="font-display text-lg font-medium mb-4">{title}</h3>
      <div className="grid grid-cols-2 gap-x-8 gap-y-2 text-sm">
        {rows.map(([k, v], i) => (
          <div key={i} className="flex justify-between border-b border-border/50 py-1.5">
            <span className="text-muted">{k}</span>
            <span className="tabular font-medium">{v}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function ModelTab({ model }: { model: FinancialModel }) {
  const [view, setView] = useState<"monthly" | "annual" | "charts">("annual");
  return (
    <div>
      <div className="flex gap-1 mb-4">
        {(["annual", "monthly", "charts"] as const).map((v) => (
          <button
            key={v}
            onClick={() => setView(v)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md uppercase tracking-wider ${
              view === v ? "bg-ink text-paper" : "bg-cream text-muted hover:text-ink"
            }`}
          >
            {v}
          </button>
        ))}
      </div>

      {view === "annual" && (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-cream border-b border-border">
              <tr>
                <th className="px-4 py-3 text-left text-xs uppercase tracking-wider text-muted font-medium">Year</th>
                <th className="px-4 py-3 text-right text-xs uppercase tracking-wider text-muted font-medium">Revenue</th>
                <th className="px-4 py-3 text-right text-xs uppercase tracking-wider text-muted font-medium">OpEx</th>
                <th className="px-4 py-3 text-right text-xs uppercase tracking-wider text-muted font-medium">Landlord</th>
                <th className="px-4 py-3 text-right text-xs uppercase tracking-wider text-muted font-medium">EBITDA (Away)</th>
                <th className="px-4 py-3 text-right text-xs uppercase tracking-wider text-muted font-medium">Brokerage</th>
                <th className="px-4 py-3 text-right text-xs uppercase tracking-wider text-muted font-medium">Deposit Δ</th>
                <th className="px-4 py-3 text-right text-xs uppercase tracking-wider text-muted font-medium">Op Cash Flow</th>
                <th className="px-4 py-3 text-right text-xs uppercase tracking-wider text-muted font-medium">Cum Op Cash</th>
              </tr>
            </thead>
            <tbody>
              {model.annualSummary.map((y) => {
                const depDelta = y.depositReturned - y.depositOutflow;
                return (
                  <tr key={y.year} className="border-b border-border last:border-0 tabular">
                    <td className="px-4 py-3 font-medium">Year {y.year}</td>
                    <td className="px-4 py-3 text-right">₹{formatINR(y.grossRevenue)}</td>
                    <td className="px-4 py-3 text-right">₹{formatINR(y.operatingCosts)}</td>
                    <td className="px-4 py-3 text-right text-muted">₹{formatINR(y.landlordPayout)}</td>
                    <td className="px-4 py-3 text-right font-medium">₹{formatINR(y.ebitdaAfterLandlord)}</td>
                    <td className="px-4 py-3 text-right text-muted">{y.brokeragePaid > 0 ? `−₹${formatINR(y.brokeragePaid)}` : "—"}</td>
                    <td className={`px-4 py-3 text-right ${depDelta < 0 ? "text-bad" : depDelta > 0 ? "text-good" : "text-muted"}`}>{depDelta !== 0 ? `${depDelta > 0 ? "+" : "−"}₹${formatINR(Math.abs(depDelta))}` : "—"}</td>
                    <td className={`px-4 py-3 text-right font-medium ${y.operatingCashFlow >= 0 ? "" : "text-bad"}`}>₹{formatINR(y.operatingCashFlow)}</td>
                    <td className={`px-4 py-3 text-right ${y.cumulativeOperatingCashFlow >= 0 ? "text-good" : "text-bad"}`}>
                      ₹{formatINR(y.cumulativeOperatingCashFlow)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {view === "monthly" && (
        <Card className="overflow-x-auto">
          <table className="w-full text-xs tabular">
            <thead className="bg-cream border-b border-border sticky top-0">
              <tr>
                <th className="px-3 py-2 text-left font-medium uppercase tracking-wider text-muted">M</th>
                <th className="px-3 py-2 text-right font-medium uppercase tracking-wider text-muted">Occ</th>
                <th className="px-3 py-2 text-right font-medium uppercase tracking-wider text-muted">Revenue</th>
                <th className="px-3 py-2 text-right font-medium uppercase tracking-wider text-muted">OpEx</th>
                <th className="px-3 py-2 text-right font-medium uppercase tracking-wider text-muted">EBITDA pre-LL</th>
                <th className="px-3 py-2 text-right font-medium uppercase tracking-wider text-muted">Landlord</th>
                <th className="px-3 py-2 text-right font-medium uppercase tracking-wider text-muted">EBITDA Away</th>
                <th className="px-3 py-2 text-right font-medium uppercase tracking-wider text-muted">Cum.</th>
              </tr>
            </thead>
            <tbody>
              {model.monthlyData.map((m) => (
                <tr key={m.month} className="border-b border-border/50 hover:bg-cream/40">
                  <td className="px-3 py-1.5">{m.month}</td>
                  <td className="px-3 py-1.5 text-right">{(m.privateOfficeOccupancy * 100).toFixed(0)}%</td>
                  <td className="px-3 py-1.5 text-right">₹{formatINR(m.grossRevenue)}</td>
                  <td className="px-3 py-1.5 text-right">₹{formatINR(m.operatingCosts)}</td>
                  <td className="px-3 py-1.5 text-right">₹{formatINR(m.ebitdaBeforeLandlord)}</td>
                  <td className="px-3 py-1.5 text-right text-muted">₹{formatINR(m.landlordPayout)}</td>
                  <td className="px-3 py-1.5 text-right font-medium">₹{formatINR(m.ebitdaAfterLandlord)}</td>
                  <td className={`px-3 py-1.5 text-right ${m.cumulativeCashProfit >= 0 ? "text-good" : "text-bad"}`}>
                    ₹{formatINR(m.cumulativeCashProfit)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {view === "charts" && (
        <div className="grid grid-cols-1 gap-6">
          <Card className="p-6">
            <SectionTitle>Monthly Revenue Streams</SectionTitle>
            <RevenueRampChart model={model} />
          </Card>
          <Card className="p-6">
            <SectionTitle>Monthly EBITDA Trajectory</SectionTitle>
            <EBITDARampChart model={model} />
          </Card>
          <Card className="p-6">
            <SectionTitle>Cumulative Cash Profit</SectionTitle>
            <CumulativeProfitChart model={model} capex={model.keyMetrics.totalCapex} />
          </Card>
        </div>
      )}
    </div>
  );
}

function ScenariosTab({ scenarios }: { scenarios: ScenarioSet }) {
  const tones: Record<string, string> = {
    Conservative: "border-l-4 border-l-bad",
    "Base Case": "border-l-4 border-l-teal",
    Aggressive: "border-l-4 border-l-good",
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[scenarios.conservative, scenarios.baseCase, scenarios.aggressive].map((s) => {
          const km = s.keyMetrics;
          return (
            <Card key={s.scenarioName} className={`p-6 ${tones[s.scenarioName]}`}>
              <div className="text-xs uppercase tracking-[0.15em] text-muted mb-1">{s.scenarioName}</div>
              <div className="font-display text-2xl font-medium mb-4 tabular">
                ₹{formatINR(km.annualStabilizedEBITDA)}
                <span className="text-xs text-muted ml-1 font-sans">/ year</span>
              </div>
              <dl className="space-y-2 text-sm tabular">
                <div className="flex justify-between"><dt className="text-muted">Revenue</dt><dd>₹{formatINR(km.annualStabilizedRevenue)}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">EBITDA Margin</dt><dd>{(km.stabilizedEBITDAMargin * 100).toFixed(1)}%</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Payback</dt><dd>{km.paybackPeriodMonths > 0 ? `${km.paybackPeriodMonths} mo` : "—"}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Break-even Occ.</dt><dd>{(km.breakEvenOccupancy * 100).toFixed(0)}%</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Y9 Cumulative</dt><dd>₹{formatINR(km.year9CumulativeCashProfit)}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Y9 ROI</dt><dd>{(km.year9Roi * 100).toFixed(0)}%</dd></div>
              </dl>
            </Card>
          );
        })}
      </div>

      <Card className="p-6">
        <SectionTitle>Cumulative Profit Across Scenarios</SectionTitle>
        <ScenarioComparisonChart scenarios={scenarios} />
      </Card>
    </div>
  );
}

function RecommendationTab({ recommendation: r }: { recommendation: Recommendation }) {
  return (
    <div className="space-y-6">
      <Card className="p-8">
        <div className="flex items-start justify-between">
          <div>
            <DecisionBadge decision={r.overallDecision} />
            <h2 className="font-display text-3xl font-medium mt-3">
              {r.overallDecision === "proceed" && "Proceed to LOI"}
              {r.overallDecision === "proceed_if_renegotiated" && "Proceed if Renegotiated"}
              {r.overallDecision === "reject" && "Recommend Reject"}
              {r.overallDecision === "pending" && "Pending Review"}
            </h2>
            <ul className="mt-4 space-y-1 text-sm text-muted">
              {r.decisionReasoning.map((reason, i) => <li key={i}>· {reason}</li>)}
            </ul>
          </div>
          <div className="flex gap-6">
            <Gauge label="Deal Score" value={r.dealScore} good />
            <Gauge label="Risk Score" value={r.riskScore} />
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <ListCard title="What works" items={r.strengths} icon="✓" tone="good" />
        <ListCard title="What is risky" items={r.risks} icon="!" tone="warn" />
        <ListCard title="What to negotiate" items={r.negotiationPoints} icon="→" tone="info" />
        <ListCard title="Missing information" items={r.missingInformation} icon="?" tone="muted" />
      </div>

      {(r.counterOffer.suggestedMonthlyRent || r.counterOffer.suggestedRevenueShare || r.counterOffer.suggestedMinimumGuarantee || r.counterOffer.reasoning) && (
        <Card className="p-6 bg-cream/50">
          <SectionTitle hint="Suggested counter-offer terms">Counter Offer</SectionTitle>
          <div className="space-y-2 text-sm">
            {r.counterOffer.suggestedMonthlyRent && (
              <div className="flex justify-between">
                <span className="text-muted">Suggested Monthly Rent</span>
                <span className="font-medium tabular">{formatINRFull(r.counterOffer.suggestedMonthlyRent)}</span>
              </div>
            )}
            {r.counterOffer.suggestedRevenueShare && (
              <div className="flex justify-between">
                <span className="text-muted">Suggested Revenue Share</span>
                <span className="font-medium tabular">{(r.counterOffer.suggestedRevenueShare * 100).toFixed(1)}%</span>
              </div>
            )}
            {r.counterOffer.suggestedMinimumGuarantee && (
              <div className="flex justify-between">
                <span className="text-muted">Suggested Minimum Guarantee</span>
                <span className="font-medium tabular">{formatINRFull(r.counterOffer.suggestedMinimumGuarantee)}/month</span>
              </div>
            )}
            {r.counterOffer.reasoning && <p className="pt-3 border-t border-border text-muted">{r.counterOffer.reasoning}</p>}
          </div>
        </Card>
      )}
    </div>
  );
}

function MemoTab({ deal, model, memo, scenarios }: { deal: Deal; model: FinancialModel; memo: string; scenarios: ScenarioSet }) {
  const handleCopy = () => {
    navigator.clipboard.writeText(memo);
    alert("Memo copied to clipboard");
  };
  const handlePrint = () => window.print();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 no-print">
        <Button onClick={handleCopy} variant="secondary">Copy memo</Button>
        <Button onClick={handlePrint} variant="secondary">Print</Button>
        <Button onClick={() => exportPDF(deal, model, memo)} variant="secondary">Export PDF</Button>
        <Button onClick={() => downloadFile(exportMonthlyCSV(model), `${deal.name}_monthly.csv`, "text/csv")} variant="secondary">Monthly CSV</Button>
        <Button onClick={() => downloadFile(exportAnnualCSV(model), `${deal.name}_annual.csv`, "text/csv")} variant="secondary">Annual CSV</Button>
        <Button onClick={() => downloadFile(exportScenarioCSV(scenarios), `${deal.name}_scenarios.csv`, "text/csv")} variant="secondary">Scenario CSV</Button>
        <Button onClick={() => downloadFile(exportDealJSON(deal), `${deal.name}.json`, "application/json")} variant="secondary">Full JSON</Button>
      </div>
      <Card className="p-10 max-w-4xl mx-auto bg-white">
        <pre className="font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-ink">{memo}</pre>
      </Card>
    </div>
  );
}

// ============ HELPERS ============

function ListCard({ title, items, icon, tone }: { title: string; items: string[]; icon: string; tone: "good" | "warn" | "info" | "muted" }) {
  const colors = {
    good: "text-good",
    warn: "text-warn",
    info: "text-teal",
    muted: "text-muted",
  };
  return (
    <Card className="p-6">
      <h3 className="font-display text-lg font-medium mb-3">{title}</h3>
      <ul className="space-y-2 text-sm">
        {items.length === 0 && <li className="text-muted italic">None flagged</li>}
        {items.map((item, i) => (
          <li key={i} className="flex gap-2">
            <span className={`${colors[tone]} font-bold`}>{icon}</span>
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Gauge({ label, value, good }: { label: string; value: number; good?: boolean }) {
  // For deal score, higher is better. For risk score, higher is worse — invert color.
  const isPositive = good ? value >= 60 : value <= 40;
  const color = isPositive ? "#2F7D5B" : value > (good ? 40 : 60) ? "#C97A1A" : "#B23A2E";
  return (
    <div className="text-center">
      <div className="relative w-20 h-20">
        <svg className="w-20 h-20 -rotate-90">
          <circle cx="40" cy="40" r="34" fill="none" stroke="#E5DFD3" strokeWidth="6" />
          <circle
            cx="40"
            cy="40"
            r="34"
            fill="none"
            stroke={color}
            strokeWidth="6"
            strokeDasharray={`${(value / 100) * 213.6} 213.6`}
            strokeLinecap="round"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center font-display text-xl font-medium tabular" style={{ color }}>
          {value}
        </div>
      </div>
      <div className="text-[10px] uppercase tracking-wider text-muted mt-1">{label}</div>
    </div>
  );
}

// ============ CHARTS ============

function RevenueChart({ model }: { model: FinancialModel }) {
  const stable = model.monthlyData[35] ?? model.monthlyData[model.monthlyData.length - 1];
  const data = [
    { name: "Private Office", value: stable.privateOfficeRevenue },
    { name: "Coworking", value: stable.coworkingRevenue },
    { name: "Flex", value: stable.flexRevenue },
    { name: "Meeting Rooms", value: stable.meetingRoomRevenue },
    { name: "Events", value: stable.eventRevenue },
    { name: "Virtual Office", value: stable.virtualOfficeRevenue },
    { name: "Cafe", value: stable.cafeRevenue },
  ].filter((d) => d.value > 0);

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} layout="vertical" margin={{ left: 10 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E5DFD3" />
        <XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={(v) => formatINR(v)} />
        <YAxis dataKey="name" type="category" tick={{ fontSize: 11 }} width={90} />
        <Tooltip formatter={(v: number) => formatINRFull(v)} />
        <Bar dataKey="value" fill="#0F4D4A" radius={[0, 4, 4, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function RevenueRampChart({ model }: { model: FinancialModel }) {
  const data = model.monthlyData.map((m) => ({
    month: m.month,
    "Private Office": m.privateOfficeRevenue,
    Coworking: m.coworkingRevenue,
    Flex: m.flexRevenue,
    "Meeting Rooms": m.meetingRoomRevenue,
    Events: m.eventRevenue,
    "Virtual Office": m.virtualOfficeRevenue,
  }));
  return (
    <ResponsiveContainer width="100%" height={300}>
      <AreaChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E5DFD3" />
        <XAxis dataKey="month" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => formatINR(v)} />
        <Tooltip formatter={(v: number) => formatINRFull(v)} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Area type="monotone" dataKey="Private Office" stackId="1" stroke="#0F4D4A" fill="#0F4D4A" fillOpacity={0.7} />
        <Area type="monotone" dataKey="Coworking" stackId="1" stroke="#1F7A78" fill="#1F7A78" fillOpacity={0.7} />
        <Area type="monotone" dataKey="Flex" stackId="1" stroke="#3FA39E" fill="#3FA39E" fillOpacity={0.7} />
        <Area type="monotone" dataKey="Meeting Rooms" stackId="1" stroke="#E85D2F" fill="#E85D2F" fillOpacity={0.7} />
        <Area type="monotone" dataKey="Events" stackId="1" stroke="#C97A1A" fill="#C97A1A" fillOpacity={0.7} />
        <Area type="monotone" dataKey="Virtual Office" stackId="1" stroke="#6B6558" fill="#6B6558" fillOpacity={0.7} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

function EBITDARampChart({ model }: { model: FinancialModel }) {
  const data = model.monthlyData.map((m) => ({
    month: m.month,
    "EBITDA pre-Landlord": m.ebitdaBeforeLandlord,
    "EBITDA Away": m.ebitdaAfterLandlord,
  }));
  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E5DFD3" />
        <XAxis dataKey="month" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => formatINR(v)} />
        <Tooltip formatter={(v: number) => formatINRFull(v)} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Bar dataKey="EBITDA pre-Landlord" fill="#1F7A78" />
        <Bar dataKey="EBITDA Away" fill="#0F4D4A" />
      </BarChart>
    </ResponsiveContainer>
  );
}

function CumulativeProfitChart({ model, capex }: { model: FinancialModel; capex: number }) {
  const data = model.monthlyData.map((m) => ({
    month: m.month,
    cumulative: m.cumulativeCashProfit,
    capexLine: -capex,
  }));
  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E5DFD3" />
        <XAxis dataKey="month" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => formatINR(v)} />
        <Tooltip formatter={(v: number) => formatINRFull(v)} />
        <Line type="monotone" dataKey="cumulative" stroke="#0F4D4A" strokeWidth={2.5} dot={false} name="Cumulative cash profit" />
      </LineChart>
    </ResponsiveContainer>
  );
}

function ScenarioComparisonChart({ scenarios }: { scenarios: ScenarioSet }) {
  const months = scenarios.baseCase.monthlyData.length;
  const data = Array.from({ length: months }, (_, i) => ({
    month: i + 1,
    Conservative: scenarios.conservative.monthlyData[i].cumulativeCashProfit,
    "Base Case": scenarios.baseCase.monthlyData[i].cumulativeCashProfit,
    Aggressive: scenarios.aggressive.monthlyData[i].cumulativeCashProfit,
  }));
  return (
    <ResponsiveContainer width="100%" height={320}>
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E5DFD3" />
        <XAxis dataKey="month" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => formatINR(v)} />
        <Tooltip formatter={(v: number) => formatINRFull(v)} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Line type="monotone" dataKey="Conservative" stroke="#B23A2E" strokeWidth={2} dot={false} />
        <Line type="monotone" dataKey="Base Case" stroke="#0F4D4A" strokeWidth={2.5} dot={false} />
        <Line type="monotone" dataKey="Aggressive" stroke="#2F7D5B" strokeWidth={2} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
