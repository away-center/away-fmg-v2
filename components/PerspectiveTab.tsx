"use client";

import { useMemo } from "react";
import type { Deal, FinancialModel } from "@/types";
import { Card, SectionTitle, StatCard } from "@/components/ui";
import { formatINR } from "@/lib/calculations";
import { buildLandlordView, buildAwayInvestmentView } from "@/lib/perspective";

export default function PerspectiveTab({ deal, model }: { deal: Deal; model: FinancialModel }) {
  const lv = useMemo(() => buildLandlordView(deal.assumptions, model), [deal, model]);
  const av = useMemo(() => buildAwayInvestmentView(deal.assumptions, model), [deal, model]);
  const soft = deal.awaySoftContribution;

  const premiumTone: "good" | "warn" | "bad" = lv.premiumOverVanilla > 0 ? "good" : lv.premiumOverVanilla > -lv.vanillaLeaseRevenueOver9Years * 0.20 ? "warn" : "bad";
  const premiumLabel = lv.premiumOverVanilla > 0 ? "Better than vanilla" : "Below vanilla";

  return (
    <div className="space-y-6">
      {/* For the Landlord */}
      <Card className="p-6">
        <div className="mb-4">
          <div className="text-xs uppercase tracking-[0.15em] text-muted">For the Landlord</div>
          <h2 className="font-display text-2xl font-medium">How this deal compares to a vanilla lease</h2>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
          <StatCard
            label="9-Year Landlord Income"
            value={`₹${formatINR(lv.totalLandlordPayoutOver9Years)}`}
            hint="From this deal"
          />
          <StatCard
            label="Vanilla Lease (9 yrs)"
            value={`₹${formatINR(lv.vanillaLeaseRevenueOver9Years)}`}
            hint={`@ ₹${deal.assumptions.property.marketRentPerSqft ?? deal.assumptions.property.rentPerSqft}/sqft`}
          />
          <StatCard
            label="Premium vs Vanilla"
            value={`${lv.premiumOverVanilla >= 0 ? "+" : ""}₹${formatINR(lv.premiumOverVanilla)}`}
            hint={`${(lv.premiumPercentage * 100).toFixed(1)}% — ${premiumLabel}`}
            tone={premiumTone}
          />
          <StatCard
            label="Landlord ROI"
            value={lv.landlordCapexInvested > 0 ? `${(lv.landlordRoi * 100).toFixed(0)}%` : "—"}
            hint={lv.landlordCapexInvested > 0 ? `On ₹${formatINR(lv.landlordCapexInvested)} capex` : "No capex contribution"}
          />
        </div>

        {/* Year-by-year comparison */}
        <div>
          <SectionTitle>Year-by-year comparison</SectionTitle>
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular">
              <thead>
                <tr className="text-xs uppercase tracking-wider text-muted">
                  <th className="text-left py-2">Year</th>
                  <th className="text-right py-2">Deal pays landlord</th>
                  <th className="text-right py-2">Vanilla lease would pay</th>
                  <th className="text-right py-2">Δ</th>
                </tr>
              </thead>
              <tbody>
                {lv.yearByYear.map((y) => (
                  <tr key={y.year} className="border-t border-border">
                    <td className="py-2">Year {y.year}</td>
                    <td className="py-2 text-right">₹{formatINR(y.landlordReceives)}</td>
                    <td className="py-2 text-right text-muted">₹{formatINR(y.vanillaWouldHaveBeen)}</td>
                    <td className={`py-2 text-right ${y.delta >= 0 ? "text-good" : "text-bad"}`}>
                      {y.delta >= 0 ? "+" : ""}₹{formatINR(y.delta)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {lv.premiumOverVanilla < 0 && (
            <div className="mt-4 p-3 rounded-lg bg-warn/5 border border-warn/30 text-sm">
              <strong>Negotiation note:</strong> over 9 years, landlord earns ₹{formatINR(Math.abs(lv.premiumOverVanilla))} less than a vanilla lease at market rent. To pitch this deal, lean on what Away brings beyond cash — see the soft contribution panel below.
            </div>
          )}
        </div>
      </Card>

      {/* For Away */}
      <Card className="p-6">
        <div className="mb-4">
          <div className="text-xs uppercase tracking-[0.15em] text-muted">For Away</div>
          <h2 className="font-display text-2xl font-medium">
            {av.isZeroCapexDeal ? "Pure operating play" : "Capex-and-operate play"}
          </h2>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
          <StatCard
            label="Capex Invested"
            value={`₹${formatINR(av.awayCapexInvested)}`}
            hint={av.isZeroCapexDeal ? "Zero — landlord-funded" : ""}
          />
          <StatCard
            label="Deposit Locked"
            value={`₹${formatINR(av.awayDepositInvested)}`}
            hint={`${deal.assumptions.property.securityDeposit} mo × rent`}
          />
          <StatCard
            label="Total Cash at Risk"
            value={`₹${formatINR(av.totalAwayCashAtRisk)}`}
            hint="Capex + deposit + 6mo opex"
          />
          {av.isZeroCapexDeal ? (
            <StatCard
              label="9-Year Cash Profit"
              value={`₹${formatINR(av.year9CashProfit)}`}
              hint={`${(av.year9RoiOnTotalAtRisk * 100).toFixed(0)}% on cash at risk`}
              tone={av.year9CashProfit > 0 ? "good" : "bad"}
            />
          ) : (
            <StatCard
              label="9-Year ROI"
              value={`${(av.year9RoiOnCapex * 100).toFixed(0)}%`}
              hint={`On ₹${formatINR(av.awayCapexInvested)} capex`}
              tone={av.year9RoiOnCapex > 1.5 ? "good" : av.year9RoiOnCapex > 0.5 ? "warn" : "bad"}
            />
          )}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="bg-cream/60 rounded-lg p-4">
            <div className="text-xs uppercase tracking-wider text-muted mb-2">Payback (vs. capex)</div>
            <div className="font-display text-2xl tabular">
              {av.paybackOnAwayCapex > 0 ? `${av.paybackOnAwayCapex} mo` : av.isZeroCapexDeal ? "n/a" : "Never"}
            </div>
            {av.paybackOnAwayCapex > 0 && (
              <div className="text-xs text-muted">{(av.paybackOnAwayCapex / 12).toFixed(1)} years</div>
            )}
          </div>
          <div className="bg-cream/60 rounded-lg p-4">
            <div className="text-xs uppercase tracking-wider text-muted mb-2">Payback (vs. total at risk)</div>
            <div className="font-display text-2xl tabular">
              {av.paybackOnTotalAtRisk > 0 ? `${av.paybackOnTotalAtRisk} mo` : "Never"}
            </div>
            {av.paybackOnTotalAtRisk > 0 && (
              <div className="text-xs text-muted">{(av.paybackOnTotalAtRisk / 12).toFixed(1)} years — what we'd lose if we walk</div>
            )}
          </div>
        </div>

        {soft && (
          <div className="mt-6 pt-6 border-t border-border">
            <SectionTitle hint="What Away brings beyond capital — useful for justifying lower-capex structures.">
              Away's non-cash contributions
            </SectionTitle>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
              <ContribItem label="Brand reputation" yes={soft.brandReputation} />
              <ContribItem label="Marketing investment" yes={soft.marketingInvestment} />
              <ContribItem label="Tech & systems" yes={soft.techAndSystems} />
              <div>
                <div className="text-xs uppercase tracking-wider text-muted">Operations time</div>
                <div className="font-medium capitalize">{soft.operationsTimeLevel}</div>
              </div>
            </div>
            {soft.contributionNotes && (
              <div className="mt-3 text-sm text-muted italic">{soft.contributionNotes}</div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}

function ContribItem({ label, yes }: { label: string; yes: boolean }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wider text-muted">{label}</div>
      <div className={`font-medium ${yes ? "text-good" : "text-muted"}`}>{yes ? "✓ Yes" : "—"}</div>
    </div>
  );
}
