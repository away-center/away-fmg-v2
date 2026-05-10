"use client";

import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import type { Deal, DealType, City, Assumptions } from "@/types";
import { DEAL_TYPE_LABELS } from "@/types";
import { emptyDeal } from "@/lib/sampleData";
import { upsertDealAsync } from "@/lib/actions";
import { sumOperatingCosts, formatINR } from "@/lib/calculations";
import { Card, FormField, NumberInput, CurrencyInput, TextInput, Select, Toggle, Button, SectionTitle } from "@/components/ui";

const STEPS = [
  "Basic Info",
  "Property",
  "Seats & Spaces",
  "Pricing",
  "Occupancy",
  "Operating Costs",
  "Capex",
  "Escalations",
  "Deal Structure",
];

export default function CreatePage() {
  const router = useRouter();
  const [deal, setDeal] = useState<Deal>(emptyDeal());
  const [step, setStep] = useState(0);

  const a = deal.assumptions;
  const update = <K extends keyof Assumptions>(key: K, patch: Partial<Assumptions[K]>) => {
    setDeal({
      ...deal,
      assumptions: {
        ...deal.assumptions,
        [key]: { ...(deal.assumptions[key] as object), ...(patch as object) },
      } as Assumptions,
    });
  };

  // Auto-compute carpet area from SBU + loading%
  const onSBUChange = (sbu: number) => {
    const carpet = Math.round(sbu * (1 - a.property.loadingPercentage / 100));
    update("property", { superBuiltUpArea: sbu, carpetArea: carpet });
  };
  const onLoadingChange = (loading: number) => {
    const carpet = Math.round(a.property.superBuiltUpArea * (1 - loading / 100));
    update("property", { loadingPercentage: loading, carpetArea: carpet });
  };

  // Auto-compute total capex from sqft × per-sqft
  const onCapexPerSqftChange = (perSqft: number) => {
    const total = perSqft * a.property.carpetArea;
    update("capex", { capexPerSqft: perSqft, totalCapexYear0: total });
  };

  const totalOpEx = useMemo(() => sumOperatingCosts(a.operatingCosts), [a.operatingCosts]);

  const canSave = deal.name.trim().length >= 3 && deal.microMarket.trim() && deal.buildingName.trim();

  const handleSave = async () => {
    const finalDeal: Deal = {
      ...deal,
      dealType: deal.assumptions.dealStructure.dealType,
      status: "modeling",
      updatedAt: new Date().toISOString(),
    };
    await upsertDealAsync(finalDeal);
    router.push(`/deals/${finalDeal.id}`);
  };

  return (
    <div>
      <div className="mb-8">
        <h1 className="font-display text-4xl font-medium tracking-tight mb-2">New Deal</h1>
        <p className="text-muted text-sm">Step {step + 1} of {STEPS.length} · {STEPS[step]}</p>
        <div className="mt-4 h-1 bg-cream rounded-full overflow-hidden">
          <div
            className="h-full bg-teal transition-all duration-300"
            style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
          />
        </div>
      </div>

      <Card className="p-8">
        {step === 0 && (
          <div className="space-y-5 max-w-2xl">
            <FormField label="Deal Name" required hint="e.g., Koramangala Tech Hub">
              <TextInput value={deal.name} onChange={(v) => setDeal({ ...deal, name: v })} placeholder="Deal name" />
            </FormField>
            <div className="grid grid-cols-2 gap-4">
              <FormField label="City" required>
                <Select<City>
                  value={deal.city}
                  onChange={(v) => setDeal({ ...deal, city: v })}
                  options={[
                    { value: "Bangalore", label: "Bangalore" },
                    { value: "Vizag", label: "Vizag" },
                    { value: "Kolkata", label: "Kolkata" },
                  ]}
                />
              </FormField>
              <FormField label="Micro Market" required>
                <TextInput value={deal.microMarket} onChange={(v) => setDeal({ ...deal, microMarket: v })} placeholder="e.g., Koramangala" />
              </FormField>
            </div>
            <FormField label="Building Name" required>
              <TextInput value={deal.buildingName} onChange={(v) => setDeal({ ...deal, buildingName: v })} placeholder="e.g., Tech Tower, 80 Feet Road" />
            </FormField>
            <FormField label="Deal Type" required>
              <Select<DealType>
                value={deal.assumptions.dealStructure.dealType}
                onChange={(v) => {
                  setDeal({ ...deal, dealType: v });
                  update("dealStructure", { dealType: v });
                }}
                options={Object.entries(DEAL_TYPE_LABELS).map(([value, label]) => ({ value: value as DealType, label }))}
              />
            </FormField>
          </div>
        )}

        {step === 1 && (
          <div className="grid grid-cols-2 gap-x-6 gap-y-5 max-w-3xl">
            <FormField label="Super Built-Up Area (sqft)" required>
              <NumberInput value={a.property.superBuiltUpArea} onChange={onSBUChange} />
            </FormField>
            <FormField label="Loading %" hint="Common areas + walls (typically 25-30%)">
              <NumberInput value={a.property.loadingPercentage} onChange={onLoadingChange} />
            </FormField>
            <FormField label="Carpet Area (sqft)" hint="Auto-calculated">
              <NumberInput value={a.property.carpetArea} onChange={(v) => update("property", { carpetArea: v })} />
            </FormField>
            <FormField label="Rent per Sqft (₹/month)" required>
              <NumberInput value={a.property.rentPerSqft} onChange={(v) => update("property", { rentPerSqft: v })} />
            </FormField>
            <FormField label="CAM per Sqft (₹/month)">
              <NumberInput value={a.property.camPerSqft} onChange={(v) => update("property", { camPerSqft: v })} />
            </FormField>
            <FormField label="Security Deposit (months)">
              <NumberInput value={a.property.securityDeposit} onChange={(v) => update("property", { securityDeposit: v })} />
            </FormField>
            <FormField label="Lock-In (years)">
              <NumberInput value={a.property.lockInYears} onChange={(v) => update("property", { lockInYears: v })} />
            </FormField>
            <FormField label="Annual Escalation %">
              <NumberInput value={a.property.escalationPercentage} onChange={(v) => update("property", { escalationPercentage: v })} />
            </FormField>
            <FormField label="Rent-Free Period (months)">
              <NumberInput value={a.property.rentFreePeriodMonths} onChange={(v) => update("property", { rentFreePeriodMonths: v })} />
            </FormField>
            <FormField label="Brokerage % (of annual rent)">
              <NumberInput value={a.property.brokeragePercentage} onChange={(v) => update("property", { brokeragePercentage: v })} />
            </FormField>
            <FormField label="Market Rent per Sqft (₹/month)" hint="What landlord could lease at conventionally — used for opportunity-cost view">
              <NumberInput value={a.property.marketRentPerSqft ?? 0} onChange={(v) => update("property", { marketRentPerSqft: v })} />
            </FormField>
            <FormField label="Market Rent Escalation %" hint="Independent of the deal escalation">
              <NumberInput value={a.property.marketRentEscalationPercentage ?? 5} onChange={(v) => update("property", { marketRentEscalationPercentage: v })} />
            </FormField>

            <div className="col-span-2 mt-4 pt-4 border-t border-border">
              <h3 className="font-display text-base font-medium mb-1">Escalation rates (annual %)</h3>
              <p className="text-xs text-muted mb-4">Three independent rates. Landlord rent (above) escalates at the property's escalation %. Facilities charge = how Away increases its own pricing year-on-year. Inflation = applied to all opex categories.</p>
              <div className="grid grid-cols-3 gap-4">
                <FormField label="Facilities charge %" hint="Our pricing escalation (e.g. 7)">
                  <NumberInput
                    value={a.escalations?.facilitiesChargePercentage ?? 0}
                    onChange={(v) => update("escalations", { facilitiesChargePercentage: v })}
                  />
                </FormField>
                <FormField label="Inflation %" hint="Drives all opex (e.g. 6)">
                  <NumberInput
                    value={a.escalations?.inflationPercentage ?? 0}
                    onChange={(v) => update("escalations", { inflationPercentage: v })}
                  />
                </FormField>
                <FormField label="Long-term occupancy drift % (Y5+)" hint="Additive bump by Y7 (e.g. 3 = +3pp)">
                  <NumberInput
                    value={a.escalations?.longTermOccupancyDriftPercentage ?? 0}
                    onChange={(v) => update("escalations", { longTermOccupancyDriftPercentage: v })}
                  />
                </FormField>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <CapacityStep deal={deal} update={update} setDeal={setDeal} />
        )}

        {step === 3 && (
          <div className="grid grid-cols-2 gap-x-6 gap-y-5 max-w-3xl">
            <FormField label="Private Office (₹/seat/month)">
              <NumberInput value={a.pricing.privateOfficePerSeatMonthly} onChange={(v) => update("pricing", { privateOfficePerSeatMonthly: v })} />
            </FormField>
            <FormField label="Coworking (₹/seat/month)">
              <NumberInput value={a.pricing.coworkingPerSeatMonthly} onChange={(v) => update("pricing", { coworkingPerSeatMonthly: v })} />
            </FormField>
            <FormField label="Flex Pass (₹/month)">
              <NumberInput value={a.pricing.flexPassPriceMonthly} onChange={(v) => update("pricing", { flexPassPriceMonthly: v })} />
            </FormField>
            <FormField label="Meeting Room (₹/hour)">
              <NumberInput value={a.pricing.meetingRoomHourlyRate} onChange={(v) => update("pricing", { meetingRoomHourlyRate: v })} />
            </FormField>
            <FormField label="Event Rate (₹/event)">
              <NumberInput value={a.pricing.eventRatePerEvent} onChange={(v) => update("pricing", { eventRatePerEvent: v })} />
            </FormField>
            <FormField label="Virtual Office (₹/month)">
              <NumberInput value={a.pricing.virtualOfficeMonthlyPrice} onChange={(v) => update("pricing", { virtualOfficeMonthlyPrice: v })} />
            </FormField>
          </div>
        )}

        {step === 4 && (
          <div className="grid grid-cols-2 gap-x-6 gap-y-5 max-w-3xl">
            <FormField label="Months 1-6 Occupancy %" hint="Enter as decimal (0.40 = 40%)">
              <NumberInput value={a.occupancy.month1To6Occupancy} step={0.05} onChange={(v) => update("occupancy", { month1To6Occupancy: v })} />
            </FormField>
            <FormField label="Months 7-12 Occupancy %">
              <NumberInput value={a.occupancy.month7To12Occupancy} step={0.05} onChange={(v) => update("occupancy", { month7To12Occupancy: v })} />
            </FormField>
            <FormField label="Year 2 Occupancy %">
              <NumberInput value={a.occupancy.year2Occupancy} step={0.05} onChange={(v) => update("occupancy", { year2Occupancy: v })} />
            </FormField>
            <FormField label="Year 3+ Stabilized %">
              <NumberInput value={a.occupancy.year3PlusOccupancy} step={0.05} onChange={(v) => update("occupancy", { year3PlusOccupancy: v })} />
            </FormField>
            <FormField label="Meeting Room Hours/Month">
              <NumberInput value={a.occupancy.meetingRoomBookedHoursPerMonth} onChange={(v) => update("occupancy", { meetingRoomBookedHoursPerMonth: v })} />
            </FormField>
            <FormField label="Events/Month">
              <NumberInput value={a.occupancy.eventsPerMonth} onChange={(v) => update("occupancy", { eventsPerMonth: v })} />
            </FormField>
            <FormField label="Event Capacity Utilization %">
              <NumberInput value={a.occupancy.eventCapacityUtilization} step={0.05} onChange={(v) => update("occupancy", { eventCapacityUtilization: v })} />
            </FormField>
            <FormField label="Virtual Office Units">
              <NumberInput value={a.occupancy.virtualOfficeUnits} onChange={(v) => update("occupancy", { virtualOfficeUnits: v })} />
            </FormField>
          </div>
        )}

        {step === 5 && (
          <div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-5 max-w-3xl">
              {[
                ["staffCostMonthly", "Staff"],
                ["electricityCostMonthly", "Electricity"],
                ["housekeepingCostMonthly", "Housekeeping"],
                ["internetCostMonthly", "Internet"],
                ["coffeeAndPantryCostMonthly", "Coffee & Pantry"],
                ["consumablesCostMonthly", "Consumables"],
                ["repairsMaintenanceCostMonthly", "Repairs & Maintenance"],
                ["marketingCostMonthly", "Marketing"],
                ["softwareCostMonthly", "Software"],
                ["adminCostMonthly", "Admin"],
                ["complianceCostMonthly", "Compliance"],
                ["insuranceCostMonthly", "Insurance"],
                ["miscellaneousCostMonthly", "Miscellaneous"],
              ].map(([key, label]) => (
                <FormField key={key} label={`${label} (₹/month)`}>
                  <NumberInput
                    value={(a.operatingCosts as any)[key]}
                    onChange={(v) => update("operatingCosts", { [key]: v } as any)}
                  />
                </FormField>
              ))}
            </div>
            <div className="mt-6 pt-4 border-t border-border max-w-3xl">
              <div className="flex justify-between items-baseline mb-2">
                <span className="text-sm text-muted">Total Monthly OpEx</span>
                <span className="font-display text-2xl tabular">₹{formatINR(totalOpEx)}</span>
              </div>
              {(() => {
                // Quick sanity: stabilized monthly revenue ≈ private seats × price + coworking seats × price (at year3+ occ)
                const cap = a.areaAndSeats.efficiencySqftPerSeat > 0
                  ? Math.floor(a.property.carpetArea / a.areaAndSeats.efficiencySqftPerSeat) -
                    (a.areaAndSeats.conferenceRooms ?? []).reduce((s, r) => s + (r.capacity || 0), 0)
                  : 0;
                const pPct = a.areaAndSeats.privateSeatPercentage ?? 0.7;
                const cPct = a.areaAndSeats.coworkingSeatPercentage ?? 0.3;
                const sumPct = pPct + cPct || 1;
                const ps = Math.floor((cap * pPct) / sumPct);
                const cs = cap - ps;
                const stabRev = (ps * a.pricing.privateOfficePerSeatMonthly + cs * a.pricing.coworkingPerSeatMonthly) * a.occupancy.year3PlusOccupancy;
                if (stabRev > 0 && totalOpEx > stabRev * 1.5) {
                  return (
                    <div className="text-xs text-bad bg-bad/5 border border-bad/30 rounded p-2 mt-2">
                      ⚠ Total monthly OpEx (₹{formatINR(totalOpEx)}) exceeds 150% of estimated stabilized monthly revenue (₹{formatINR(stabRev)}).
                      Common cause: annual figures entered into monthly fields. Sanity-check before continuing.
                    </div>
                  );
                }
                return null;
              })()}
            </div>
          </div>
        )}

        {step === 6 && (
          <div className="space-y-6 max-w-3xl">
            <div className="grid grid-cols-2 gap-x-6 gap-y-5">
              <FormField label="Capex per Sqft (₹)" hint="Fitout cost per carpet sqft">
                <NumberInput value={a.capex.capexPerSqft} onChange={onCapexPerSqftChange} />
              </FormField>
              <FormField label="Total Capex Year 0 (₹)" hint="Auto-calculated from sqft">
                <CurrencyInput value={a.capex.totalCapexYear0} onChange={(v) => update("capex", { totalCapexYear0: v })} />
              </FormField>
              <FormField label="Reinvestment Year 6 (₹)" hint="Balance-sheet only — does not affect cash flow">
                <CurrencyInput value={a.capex.reinvestmentYear6} onChange={(v) => update("capex", { reinvestmentYear6: v })} />
              </FormField>
              <FormField label="Amortization Years">
                <NumberInput value={a.capex.capexAmortizationYears} onChange={(v) => update("capex", { capexAmortizationYears: v })} />
              </FormField>
            </div>

            <div className="bg-cream rounded-lg p-4 space-y-4">
              <div>
                <h3 className="font-display text-base font-medium">Capex split</h3>
                <p className="text-xs text-muted">Landlord's share is amortized into the landlord payout (capex recovery line). Away's share goes into Away's amortization.</p>
              </div>
              <div className="grid grid-cols-3 gap-4">
                <FormField label="Away contribution %" hint="0.70 = 70%">
                  <NumberInput
                    value={a.capex.awayContributionPercentage}
                    step={0.05}
                    onChange={(v) => update("capex", { awayContributionPercentage: v, landlordContributionPercentage: Math.max(0, 1 - v) })}
                  />
                </FormField>
                <FormField label="Landlord contribution %">
                  <NumberInput
                    value={a.capex.landlordContributionPercentage}
                    step={0.05}
                    onChange={(v) => update("capex", { landlordContributionPercentage: v, awayContributionPercentage: Math.max(0, 1 - v) })}
                  />
                </FormField>
                <FormField label="Capex recovery years" hint="How long landlord recovers their share">
                  <NumberInput value={a.capex.capexRecoveryYears} onChange={(v) => update("capex", { capexRecoveryYears: v })} />
                </FormField>
              </div>
              <div className="grid grid-cols-2 gap-4 pt-3 border-t border-border text-sm tabular">
                <div>
                  <div className="text-xs uppercase tracking-wider text-muted">Away pays</div>
                  <div className="font-display text-lg">₹{formatINR(a.capex.totalCapexYear0 * (a.capex.awayContributionPercentage ?? 1))}</div>
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wider text-muted">Landlord pays</div>
                  <div className="font-display text-lg">₹{formatINR(a.capex.totalCapexYear0 * (a.capex.landlordContributionPercentage ?? 0))}</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {step === 7 && (
          <div className="max-w-3xl space-y-6">
            <div className="bg-cream rounded-lg p-4 text-sm">
              <strong>Three independent escalation rates.</strong> Landlord rent is locked by your lease. Facilities charge is what we raise our prices by yearly. Inflation drives all opex. They're decoupled because they reflect different decisions.
            </div>
            <div className="grid grid-cols-3 gap-x-6 gap-y-5">
              <FormField label="Landlord rent escalation %" hint={`= ${a.property.escalationPercentage}% (set in Property)`}>
                <NumberInput value={a.property.escalationPercentage} onChange={(v) => update("property", { escalationPercentage: v })} />
              </FormField>
              <FormField label="Facilities charge escalation %" hint="How much we raise seat / room / event prices yearly">
                <NumberInput
                  value={a.escalations?.facilitiesChargePercentage ?? 0}
                  onChange={(v) => update("escalations", { facilitiesChargePercentage: v })}
                />
              </FormField>
              <FormField label="Inflation %" hint="Applied to all opex categories">
                <NumberInput
                  value={a.escalations?.inflationPercentage ?? 0}
                  onChange={(v) => update("escalations", { inflationPercentage: v })}
                />
              </FormField>
            </div>

            <div className="pt-4 border-t border-border">
              <h3 className="font-display text-base font-medium mb-1">Long-term occupancy drift</h3>
              <p className="text-xs text-muted mb-3">Stabilized occupancy can drift up over years 3-9. Default 0 = flat at year3+ rate. Try +3pp for mature markets.</p>
              <FormField label="Drift (additive percentage points by Y9)" hint="0 = flat, 3 = stabilized + 3pp by Y9">
                <NumberInput
                  value={a.escalations?.longTermOccupancyDriftPercentage ?? 0}
                  onChange={(v) => update("escalations", { longTermOccupancyDriftPercentage: v })}
                />
              </FormField>
            </div>

            <div className="pt-4 border-t border-border">
              <h3 className="font-display text-base font-medium mb-1">Per-line escalation overrides (optional)</h3>
              <p className="text-xs text-muted mb-3">Leave blank to use the facilities charge rate above. Override if e.g. you raise meeting room rates faster than seat fees.</p>
              <div className="grid grid-cols-3 gap-x-6 gap-y-5">
                <FormField label="Private office price %">
                  <NumberInput
                    value={a.escalations?.privateOfficePriceEscalation ?? a.escalations?.facilitiesChargePercentage ?? 0}
                    onChange={(v) => update("escalations", { privateOfficePriceEscalation: v })}
                  />
                </FormField>
                <FormField label="Coworking price %">
                  <NumberInput
                    value={a.escalations?.coworkingPriceEscalation ?? a.escalations?.facilitiesChargePercentage ?? 0}
                    onChange={(v) => update("escalations", { coworkingPriceEscalation: v })}
                  />
                </FormField>
                <FormField label="Flex pass %">
                  <NumberInput
                    value={a.escalations?.flexPriceEscalation ?? a.escalations?.facilitiesChargePercentage ?? 0}
                    onChange={(v) => update("escalations", { flexPriceEscalation: v })}
                  />
                </FormField>
                <FormField label="Meeting room rate %">
                  <NumberInput
                    value={a.escalations?.meetingRoomRateEscalation ?? a.escalations?.facilitiesChargePercentage ?? 0}
                    onChange={(v) => update("escalations", { meetingRoomRateEscalation: v })}
                  />
                </FormField>
                <FormField label="Event rate %">
                  <NumberInput
                    value={a.escalations?.eventRateEscalation ?? a.escalations?.facilitiesChargePercentage ?? 0}
                    onChange={(v) => update("escalations", { eventRateEscalation: v })}
                  />
                </FormField>
                <FormField label="Virtual office %">
                  <NumberInput
                    value={a.escalations?.virtualOfficeEscalation ?? a.escalations?.facilitiesChargePercentage ?? 0}
                    onChange={(v) => update("escalations", { virtualOfficeEscalation: v })}
                  />
                </FormField>
              </div>
            </div>
          </div>
        )}

        {step === 8 && (
          <div className="space-y-5 max-w-2xl">
            <div className="bg-cream rounded-lg p-4 text-sm">
              <strong>Deal Type:</strong> {DEAL_TYPE_LABELS[a.dealStructure.dealType]}
            </div>

            {a.dealStructure.dealType === "pure_rent" && (
              <div className="grid grid-cols-2 gap-4">
                <FormField label="Monthly Rent (₹)" hint={`Default: ${formatINR(a.property.rentPerSqft * a.property.superBuiltUpArea)}`}>
                  <CurrencyInput value={a.dealStructure.monthlyRent ?? a.property.rentPerSqft * a.property.superBuiltUpArea} onChange={(v) => update("dealStructure", { monthlyRent: v })} />
                </FormField>
                <FormField label="Monthly CAM (₹)">
                  <CurrencyInput value={a.dealStructure.monthlyCAM ?? a.property.camPerSqft * a.property.superBuiltUpArea} onChange={(v) => update("dealStructure", { monthlyCAM: v })} />
                </FormField>
              </div>
            )}

            {(a.dealStructure.dealType === "revenue_share_with_mg" || a.dealStructure.dealType === "revenue_share_without_mg") && (
              <>
                <FormField label="Revenue Share % to Landlord" hint="0.20 = 20% (taken from gross revenue, off the top)">
                  <NumberInput value={a.dealStructure.revenueSharePercentage ?? 0} step={0.05} onChange={(v) => update("dealStructure", { revenueSharePercentage: v })} />
                </FormField>
                {a.dealStructure.dealType === "revenue_share_with_mg" && (
                  <FormField label="Minimum Guarantee (₹/month)" hint="Floor — landlord receives the higher of MG or rev share">
                    <CurrencyInput value={a.dealStructure.minimumGuaranteeMonthly ?? 0} onChange={(v) => update("dealStructure", { minimumGuaranteeMonthly: v })} />
                  </FormField>
                )}
                <FormField label="Profit Share on Top %" hint="Optional — landlord ALSO gets X% of residual EBITDA after rev share. 0 = no stack.">
                  <NumberInput value={a.dealStructure.profitShareOnTopPercentage ?? 0} step={0.05} onChange={(v) => update("dealStructure", { profitShareOnTopPercentage: v })} />
                </FormField>
              </>
            )}

            {(a.dealStructure.dealType === "profit_share_with_mg" || a.dealStructure.dealType === "pure_profit_share") && (
              <>
                <FormField label="Profit Share % to Landlord" hint="0.40 = 40%">
                  <NumberInput value={a.dealStructure.profitSharePercentage ?? 0} step={0.05} onChange={(v) => update("dealStructure", { profitSharePercentage: v })} />
                </FormField>
                {a.dealStructure.dealType === "profit_share_with_mg" && (
                  <FormField label="Minimum Guarantee (₹/month)">
                    <CurrencyInput value={a.dealStructure.minimumGuaranteeMonthly ?? 0} onChange={(v) => update("dealStructure", { minimumGuaranteeMonthly: v })} />
                  </FormField>
                )}
              </>
            )}

            {a.dealStructure.dealType === "managed_fee" && (
              <FormField label="Management Fee (₹/month)">
                <CurrencyInput value={a.dealStructure.managementFeeMonthly ?? 0} onChange={(v) => update("dealStructure", { managementFeeMonthly: v })} />
              </FormField>
            )}

            {a.dealStructure.dealType === "managed_fee_upside" && (
              <>
                <FormField label="Base Management Fee (₹/month)">
                  <CurrencyInput value={a.dealStructure.managementFeeMonthly ?? 0} onChange={(v) => update("dealStructure", { managementFeeMonthly: v })} />
                </FormField>
                <FormField label="Performance Fee % above threshold" hint="0.30 = 30% of upside">
                  <NumberInput value={a.dealStructure.performanceFeePercentage ?? 0} step={0.05} onChange={(v) => update("dealStructure", { performanceFeePercentage: v })} />
                </FormField>
                <FormField label="Performance Threshold (₹/month EBITDA)">
                  <CurrencyInput value={a.dealStructure.performanceFeeThreshold ?? 0} onChange={(v) => update("dealStructure", { performanceFeeThreshold: v })} />
                </FormField>
              </>
            )}
          </div>
        )}
      </Card>

      <div className="flex justify-between mt-6">
        <Button variant="ghost" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}>
          ← Previous
        </Button>
        <div className="flex gap-2">
          {step < STEPS.length - 1 ? (
            <Button onClick={() => setStep(step + 1)}>Next →</Button>
          ) : (
            <Button onClick={handleSave} disabled={!canSave}>
              Save & Generate Model
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

// ----- CapacityStep: capacity flow UI -----

function CapacityStep({
  deal,
  update,
  setDeal,
}: {
  deal: Deal;
  update: <K extends keyof Assumptions>(key: K, patch: Partial<Assumptions[K]>) => void;
  setDeal: (d: Deal) => void;
}) {
  const a = deal.assumptions;
  const carpetArea = a.property.carpetArea || 0;
  const eff = a.areaAndSeats.efficiencySqftPerSeat || 0;
  const totalSeats = eff > 0 ? Math.floor(carpetArea / eff) : 0;
  const conferenceSeats = (a.areaAndSeats.conferenceRooms ?? []).reduce((s, r) => s + (r.capacity || 0), 0);
  const remaining = Math.max(0, totalSeats - conferenceSeats);
  const pPct = a.areaAndSeats.privateSeatPercentage ?? 0.7;
  const cPct = a.areaAndSeats.coworkingSeatPercentage ?? 0.3;
  const sumPct = pPct + cPct;
  const privateSeats = sumPct > 0 ? Math.floor((remaining * pPct) / sumPct) : 0;
  const coworkingSeats = remaining - privateSeats;

  const addRoom = () => {
    const newRooms = [...(a.areaAndSeats.conferenceRooms ?? []), { id: crypto.randomUUID(), capacity: 6 }];
    update("areaAndSeats", { conferenceRooms: newRooms });
  };
  const updateRoom = (id: string, patch: Partial<{ capacity: number; hourlyRate: number }>) => {
    const newRooms = (a.areaAndSeats.conferenceRooms ?? []).map((r) => (r.id === id ? { ...r, ...patch } : r));
    update("areaAndSeats", { conferenceRooms: newRooms });
  };
  const removeRoom = (id: string) => {
    const newRooms = (a.areaAndSeats.conferenceRooms ?? []).filter((r) => r.id !== id);
    update("areaAndSeats", { conferenceRooms: newRooms });
  };

  // Keep commercial.expectedXxx in sync so legacy paths and other tabs see the same numbers
  const syncCommercial = () => {
    setDeal({
      ...deal,
      assumptions: {
        ...deal.assumptions,
        commercial: {
          ...deal.assumptions.commercial,
          expectedPrivateOfficeSeats: privateSeats,
          expectedCoworkingSeats: coworkingSeats,
          expectedMeetingRooms: (a.areaAndSeats.conferenceRooms ?? []).length,
        },
      } as Assumptions,
    });
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="grid grid-cols-2 gap-x-6 gap-y-5">
        <FormField label="Efficiency (sqft per seat)" hint="Common: 35 (dense), 40 (standard), 45 (spacious)">
          <NumberInput value={eff} onChange={(v) => update("areaAndSeats", { efficiencySqftPerSeat: v })} />
        </FormField>
        <FormField label="Carpet Area (sqft)" hint="From property step">
          <NumberInput value={carpetArea} onChange={() => {}} />
        </FormField>
      </div>

      <div className="bg-cream rounded-lg p-4">
        <div className="text-xs uppercase tracking-wider text-muted mb-1">Total seat budget</div>
        <div className="font-display text-2xl tabular">
          {carpetArea.toLocaleString()} sqft ÷ {eff} sqft/seat = <strong>{totalSeats} seats</strong>
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="font-display text-base font-medium">Conference rooms</h3>
            <p className="text-xs text-muted">Each room's capacity subtracts 1-for-1 from the total seat budget.</p>
          </div>
          <Button variant="secondary" onClick={addRoom}>+ Add room</Button>
        </div>
        {(a.areaAndSeats.conferenceRooms ?? []).length === 0 && (
          <div className="text-sm text-muted italic">No conference rooms yet.</div>
        )}
        <div className="space-y-2">
          {(a.areaAndSeats.conferenceRooms ?? []).map((room) => (
            <div key={room.id} className="flex items-end gap-3 bg-white border border-border rounded-lg p-3">
              <div className="flex-1">
                <FormField label="Capacity (seats it eats)">
                  <NumberInput value={room.capacity} onChange={(v) => updateRoom(room.id, { capacity: v })} />
                </FormField>
              </div>
              <div className="flex-1">
                <FormField label="Hourly Rate (₹)">
                  <NumberInput value={room.hourlyRate ?? 0} onChange={(v) => updateRoom(room.id, { hourlyRate: v })} />
                </FormField>
              </div>
              <button onClick={() => removeRoom(room.id)} className="text-bad hover:text-bad/70 px-2 py-1 text-sm mb-1">Remove</button>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-cream rounded-lg p-4">
        <div className="text-xs uppercase tracking-wider text-muted mb-1">After conference</div>
        <div className="font-display text-xl tabular">
          {totalSeats} − {conferenceSeats} = <strong>{remaining} seats remaining</strong>
        </div>
      </div>

      <div>
        <h3 className="font-display text-base font-medium mb-1">Allocate remaining {remaining} seats</h3>
        <p className="text-xs text-muted mb-3">Set each independently. They should sum to 100%; the engine normalises if they don't.</p>
        <div className="grid grid-cols-2 gap-x-6 gap-y-5">
          <FormField label="Private offices %" hint={`= ${privateSeats} seats`}>
            <NumberInput
              value={pPct}
              step={0.05}
              onChange={(v) => update("areaAndSeats", { privateSeatPercentage: v })}
            />
          </FormField>
          <FormField label="Coworking %" hint={`= ${coworkingSeats} seats`}>
            <NumberInput
              value={cPct}
              step={0.05}
              onChange={(v) => update("areaAndSeats", { coworkingSeatPercentage: v })}
            />
          </FormField>
        </div>
        {Math.abs(pPct + cPct - 1) > 0.005 && (
          <div className="mt-2 text-xs text-warn">
            Sum is {((pPct + cPct) * 100).toFixed(0)}% (should be 100%). Engine will normalise proportionally.
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-x-6 gap-y-5 pt-4 border-t border-border">
        <FormField label="Flex Seats (separate from capacity)" hint="Day passes / floating; doesn't subtract from total">
          <NumberInput value={a.commercial.expectedFlexSeats} onChange={(v) => update("commercial", { expectedFlexSeats: v })} />
        </FormField>
      </div>

      <div className="pt-4 border-t border-border space-y-3">
        <Toggle checked={a.commercial.eventPotential} onChange={(v) => update("commercial", { eventPotential: v })} label="Events potential" />
        <Toggle checked={a.commercial.virtualOfficePotential} onChange={(v) => update("commercial", { virtualOfficePotential: v })} label="Virtual office potential" />
        <Toggle checked={a.commercial.cafePotential} onChange={(v) => update("commercial", { cafePotential: v })} label="Cafe potential" />
      </div>

      <div className="text-xs text-muted">
        Final: <strong className="tabular text-ink">{privateSeats} private + {coworkingSeats} coworking + {(a.areaAndSeats.conferenceRooms ?? []).length} conference rooms ({conferenceSeats} seats)</strong>
      </div>
    </div>
  );
}
