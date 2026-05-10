import type { Deal, FinancialModel, ScenarioSet } from "@/types";
import { DEAL_TYPE_LABELS } from "@/types";

export function downloadFile(content: string | Blob, filename: string, mime = "text/plain") {
  const blob = typeof content === "string" ? new Blob([content], { type: mime }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvEscape(v: any): string {
  const s = String(v ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function exportMonthlyCSV(model: FinancialModel): string {
  const headers = [
    "Month", "Year", "PrivateOffice%", "Coworking%",
    "PrivateOfficeRev", "CoworkingRev", "FlexRev", "MeetingRoomRev",
    "EventRev", "VirtualOfficeRev", "CafeRev", "GrossRevenue",
    "OperatingCosts", "EBITDABeforeLandlord", "LandlordPayout",
    "EBITDAAfterLandlord", "CapexAmortization", "CashProfit", "CumulativeCashProfit"
  ];
  const rows = model.monthlyData.map((m) => [
    m.month, m.year, (m.privateOfficeOccupancy * 100).toFixed(1), (m.coworkingOccupancy * 100).toFixed(1),
    m.privateOfficeRevenue, m.coworkingRevenue, m.flexRevenue, m.meetingRoomRevenue,
    m.eventRevenue, m.virtualOfficeRevenue, m.cafeRevenue, m.grossRevenue,
    m.operatingCosts, m.ebitdaBeforeLandlord, m.landlordPayout,
    m.ebitdaAfterLandlord, m.capexAmortization, m.cashProfit, m.cumulativeCashProfit,
  ]);
  return [headers.join(","), ...rows.map((r) => r.map(csvEscape).join(","))].join("\n");
}

export function exportAnnualCSV(model: FinancialModel): string {
  const headers = ["Year", "GrossRevenue", "OperatingCosts", "EBITDABeforeLandlord", "LandlordPayout", "EBITDAAfterLandlord", "CashProfit", "CumulativeCashProfit"];
  const rows = model.annualSummary.map((a) => [a.year, a.grossRevenue, a.operatingCosts, a.ebitdaBeforeLandlord, a.landlordPayout, a.ebitdaAfterLandlord, a.cashProfit, a.cumulativeCashProfit]);
  return [headers.join(","), ...rows.map((r) => r.map(csvEscape).join(","))].join("\n");
}

export function exportScenarioCSV(set: ScenarioSet): string {
  const headers = ["Metric", "Conservative", "BaseCase", "Aggressive"];
  const m = (s: ScenarioSet["baseCase"]) => s.keyMetrics;
  const rows: any[][] = [
    ["Annual Stabilized Revenue", m(set.conservative).annualStabilizedRevenue, m(set.baseCase).annualStabilizedRevenue, m(set.aggressive).annualStabilizedRevenue],
    ["Annual Stabilized EBITDA", m(set.conservative).annualStabilizedEBITDA, m(set.baseCase).annualStabilizedEBITDA, m(set.aggressive).annualStabilizedEBITDA],
    ["Stabilized EBITDA Margin %", (m(set.conservative).stabilizedEBITDAMargin * 100).toFixed(1), (m(set.baseCase).stabilizedEBITDAMargin * 100).toFixed(1), (m(set.aggressive).stabilizedEBITDAMargin * 100).toFixed(1)],
    ["Payback Period (months)", m(set.conservative).paybackPeriodMonths, m(set.baseCase).paybackPeriodMonths, m(set.aggressive).paybackPeriodMonths],
    ["Break-Even Occupancy %", (m(set.conservative).breakEvenOccupancy * 100).toFixed(1), (m(set.baseCase).breakEvenOccupancy * 100).toFixed(1), (m(set.aggressive).breakEvenOccupancy * 100).toFixed(1)],
    ["Year 9 Cumulative Profit", m(set.conservative).year9CumulativeCashProfit, m(set.baseCase).year9CumulativeCashProfit, m(set.aggressive).year9CumulativeCashProfit],
    ["Year 9 ROI %", (m(set.conservative).year9Roi * 100).toFixed(1), (m(set.baseCase).year9Roi * 100).toFixed(1), (m(set.aggressive).year9Roi * 100).toFixed(1)],
  ];
  return [headers.join(","), ...rows.map((r) => r.map(csvEscape).join(","))].join("\n");
}

export function exportDealJSON(deal: Deal): string {
  return JSON.stringify(deal, null, 2);
}

export async function exportPDF(deal: Deal, model: FinancialModel, memo: string): Promise<void> {
  const { default: jsPDF } = await import("jspdf");
  await import("jspdf-autotable");

  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 40;
  let y = margin;

  // Title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text("Away Financial Model", margin, y);
  y += 26;
  doc.setFontSize(14);
  doc.setFont("helvetica", "normal");
  doc.text(deal.name, margin, y);
  y += 18;
  doc.setFontSize(10);
  doc.setTextColor(120);
  doc.text(`${deal.city}  ·  ${deal.microMarket}  ·  ${DEAL_TYPE_LABELS[deal.dealType]}`, margin, y);
  doc.setTextColor(0);
  y += 24;

  // Memo body
  doc.setFontSize(9);
  doc.setFont("courier", "normal");
  const lines = doc.splitTextToSize(memo, 515);
  for (const line of lines) {
    if (y > 780) { doc.addPage(); y = margin; }
    doc.text(line, margin, y);
    y += 11;
  }

  // Annual table on a new page
  doc.addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("Annual P&L Summary", margin, margin);

  const annualRows = model.annualSummary.map((a) => [
    `Year ${a.year}`,
    new Intl.NumberFormat("en-IN").format(a.grossRevenue),
    new Intl.NumberFormat("en-IN").format(a.operatingCosts),
    new Intl.NumberFormat("en-IN").format(a.landlordPayout),
    new Intl.NumberFormat("en-IN").format(a.ebitdaAfterLandlord),
    new Intl.NumberFormat("en-IN").format(a.cumulativeCashProfit),
  ]);

  // @ts-ignore — autotable plugin
  doc.autoTable({
    head: [["Period", "Gross Revenue", "OpEx", "Landlord", "EBITDA (Away)", "Cumulative"]],
    body: annualRows,
    startY: margin + 20,
    styles: { font: "helvetica", fontSize: 9, cellPadding: 6 },
    headStyles: { fillColor: [15, 77, 74], textColor: 255 },
    margin: { left: margin, right: margin },
  });

  doc.save(`${deal.name.replace(/\s+/g, "_")}_memo.pdf`);
}
