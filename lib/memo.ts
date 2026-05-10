import type { Deal, FinancialModel, Recommendation, Assumptions } from "@/types";
import { DEAL_TYPE_LABELS } from "@/types";
import { formatINR, formatINRFull } from "./calculations";

export function generateInternalMemo(
  deal: Deal,
  model: FinancialModel,
  rec: Recommendation
): string {
  const a = deal.assumptions;
  const km = model.keyMetrics;
  const date = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

  const decisionLabel = {
    proceed: "PROCEED",
    proceed_if_renegotiated: "PROCEED IF RENEGOTIATED",
    reject: "REJECT",
    pending: "PENDING",
  }[rec.overallDecision];

  const dealStructureSummary = summarizeDealStructure(a);

  return `AWAY FINANCIAL MODEL  |  INTERNAL INVESTMENT MEMO

Date: ${date}
Prepared by: Away Team

────────────────────────────────────────────────

DEAL SUMMARY

Name:          ${deal.name}
City:          ${deal.city}
Micro Market:  ${deal.microMarket}
Property:      ${deal.buildingName}, ${a.property.superBuiltUpArea.toLocaleString("en-IN")} sqft (SBU)
Deal Type:     ${DEAL_TYPE_LABELS[deal.dealType]}

────────────────────────────────────────────────

PROPERTY OVERVIEW

${a.property.superBuiltUpArea.toLocaleString("en-IN")} sqft super built-up / ${a.property.carpetArea.toLocaleString("en-IN")} sqft carpet (${(100 - a.property.loadingPercentage).toFixed(0)}% efficiency).
Configured for ${a.commercial.expectedPrivateOfficeSeats} private office seats, ${a.commercial.expectedCoworkingSeats} coworking seats, and ${a.commercial.expectedMeetingRooms} meeting rooms.

────────────────────────────────────────────────

COMMERCIAL TERMS

Rent:          ₹${a.property.rentPerSqft}/sqft/month  (₹${formatINR(a.property.rentPerSqft * a.property.superBuiltUpArea)}/month)
CAM:           ₹${a.property.camPerSqft}/sqft/month
Lock-in:       ${a.property.lockInYears} years
Escalation:    ${a.property.escalationPercentage}% annual
Rent Free:     ${a.property.rentFreePeriodMonths} months
Brokerage:     ${a.property.brokeragePercentage}% of annual rent
Security:      ${a.property.securityDeposit} months of rent

────────────────────────────────────────────────

RECOMMENDED DEAL STRUCTURE

${dealStructureSummary}

────────────────────────────────────────────────

FINANCIAL SUMMARY (Base Case, Stabilized)

Annual Gross Revenue:     ₹${formatINR(km.annualStabilizedRevenue)}
Annual Operating Costs:   ₹${formatINR(km.annualStabilizedRevenue - km.annualStabilizedEBITDA - (km.annualStabilizedRevenue * 0))}
Annual EBITDA:            ₹${formatINR(km.annualStabilizedEBITDA)}
EBITDA Margin:            ${(km.stabilizedEBITDAMargin * 100).toFixed(1)}%
Total Capex:              ₹${formatINR(km.totalCapex)}
Payback Period:           ${km.paybackPeriodMonths > 0 ? km.paybackPeriodMonths + " months" : "Not within 9 years"}
Break-Even Occupancy:     ${(km.breakEvenOccupancy * 100).toFixed(1)}%
Year 9 Cumulative Profit: ₹${formatINR(km.year9CumulativeCashProfit)}
Year 9 ROI:               ${(km.year9Roi * 100).toFixed(1)}%

────────────────────────────────────────────────

DEAL SCORE: ${rec.dealScore}/100      RISK SCORE: ${rec.riskScore}/100

────────────────────────────────────────────────

WHAT WORKS

${rec.strengths.length ? rec.strengths.map((s) => `  ✓  ${s}`).join("\n") : "  (none flagged)"}

WHAT IS RISKY

${rec.risks.length ? rec.risks.map((s) => `  !  ${s}`).join("\n") : "  (none flagged)"}

WHAT TO NEGOTIATE

${rec.negotiationPoints.length ? rec.negotiationPoints.map((s) => `  →  ${s}`).join("\n") : "  (none flagged)"}

MISSING INFORMATION

${rec.missingInformation.length ? rec.missingInformation.map((s) => `  ?  ${s}`).join("\n") : "  (none flagged)"}

────────────────────────────────────────────────

OVERALL RECOMMENDATION

>>> ${decisionLabel} <<<

${rec.decisionReasoning.map((r) => "• " + r).join("\n")}

${rec.counterOffer.reasoning ? `\nCOUNTER OFFER\n\n${rec.counterOffer.reasoning}` : ""}
${rec.counterOffer.suggestedMonthlyRent ? `\nSuggested Monthly Rent: ${formatINRFull(rec.counterOffer.suggestedMonthlyRent)}` : ""}
${rec.counterOffer.suggestedRevenueShare ? `\nSuggested Revenue Share: ${(rec.counterOffer.suggestedRevenueShare * 100).toFixed(1)}%` : ""}
${rec.counterOffer.suggestedMinimumGuarantee ? `\nSuggested Minimum Guarantee: ${formatINRFull(rec.counterOffer.suggestedMinimumGuarantee)}/month` : ""}

────────────────────────────────────────────────

End of memo.
`;
}

function summarizeDealStructure(a: Assumptions): string {
  const ds = a.dealStructure;
  switch (ds.dealType) {
    case "pure_rent":
      return `Pure Rent. Monthly rent of ₹${formatINR(ds.monthlyRent ?? a.property.rentPerSqft * a.property.superBuiltUpArea)} + CAM of ₹${formatINR(ds.monthlyCAM ?? a.property.camPerSqft * a.property.superBuiltUpArea)}.`;
    case "revenue_share_with_mg":
      return `Revenue Share with Minimum Guarantee. ${((ds.revenueSharePercentage ?? 0) * 100).toFixed(0)}% of gross revenue, with minimum guarantee of ₹${formatINR(ds.minimumGuaranteeMonthly ?? 0)}/month to landlord.`;
    case "revenue_share_without_mg":
      return `Revenue Share. ${((ds.revenueSharePercentage ?? 0) * 100).toFixed(0)}% of gross revenue to landlord, no minimum guarantee.`;
    case "profit_share_with_mg":
      return `Profit Share with Minimum Guarantee. Landlord receives ₹${formatINR(ds.minimumGuaranteeMonthly ?? 0)}/month plus ${((ds.profitSharePercentage ?? 0) * 100).toFixed(0)}% of EBITDA.`;
    case "pure_profit_share":
      return `Pure Profit Share. ${((ds.profitSharePercentage ?? 0) * 100).toFixed(0)}% of EBITDA to landlord, no minimum.`;
    case "managed_fee":
      return `Managed Fee. Away receives fixed management fee of ₹${formatINR(ds.managementFeeMonthly ?? 0)}/month; landlord retains residual profit.`;
    case "managed_fee_upside":
      return `Managed Fee + Performance Upside. ₹${formatINR(ds.managementFeeMonthly ?? 0)}/month base fee, plus ${((ds.performanceFeePercentage ?? 0) * 100).toFixed(0)}% of EBITDA above ₹${formatINR(ds.performanceFeeThreshold ?? 0)}/month threshold.`;
    default:
      return "Deal structure not configured.";
  }
}
