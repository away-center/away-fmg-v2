"use client";

import { useState, useMemo } from "react";
import type { Deal } from "@/types";
import { Card, SectionTitle, Button, FormField, NumberInput, Select } from "@/components/ui";
import { goalSeek, type GoalSeekVariable, type GoalSeekTarget, type GoalSeekResult } from "@/lib/goalSeek";
import { tornado, grid2D, VAR_LABELS, type TornadoRow } from "@/lib/sensitivity";
import { formatINR } from "@/lib/calculations";

// ---------- Goal Seek ----------

const VAR_OPTIONS: { value: GoalSeekVariable; label: string }[] = [
  { value: "rentPerSqft", label: "Rent per Sqft" },
  { value: "monthlyRent", label: "Monthly Rent" },
  { value: "year3PlusOccupancy", label: "Stabilized Occupancy" },
  { value: "privateOfficePerSeatMonthly", label: "Private Office Price" },
  { value: "coworkingPerSeatMonthly", label: "Coworking Price" },
  { value: "minimumGuaranteeMonthly", label: "Minimum Guarantee" },
  { value: "revenueSharePercentage", label: "Revenue Share %" },
];

const TARGET_OPTIONS: { value: GoalSeekTarget; label: string; format: (n: number) => string }[] = [
  { value: "stabilizedEBITDAMargin", label: "Stabilized EBITDA Margin", format: (n) => `${(n * 100).toFixed(1)}%` },
  { value: "paybackPeriodMonths", label: "Payback Period (months)", format: (n) => `${Math.round(n)} mo` },
  { value: "annualStabilizedEBITDA", label: "Annual Stabilized EBITDA", format: (n) => `₹${formatINR(n)}` },
  { value: "year9Roi", label: "Year 9 ROI", format: (n) => `${(n * 100).toFixed(0)}%` },
];

function GoalSeekPanel({ deal }: { deal: Deal }) {
  const [variable, setVariable] = useState<GoalSeekVariable>("year3PlusOccupancy");
  const [target, setTarget] = useState<GoalSeekTarget>("stabilizedEBITDAMargin");
  const [targetValue, setTargetValue] = useState<number>(0.30);
  const [result, setResult] = useState<GoalSeekResult | null>(null);

  const targetOpt = TARGET_OPTIONS.find((t) => t.value === target)!;

  const run = () => {
    const r = goalSeek(deal.assumptions, { variable, target, targetValue });
    setResult(r);
  };

  const formatVarValue = (v: GoalSeekVariable, n: number): string => {
    if (v === "year3PlusOccupancy" || v === "revenueSharePercentage") return `${(n * 100).toFixed(1)}%`;
    if (v === "rentPerSqft") return `₹${n.toFixed(0)}/sqft`;
    return `₹${formatINR(n)}`;
  };

  return (
    <Card className="p-6">
      <SectionTitle hint="Solve the inverse problem: what input value gives me the target output?">Goal Seek</SectionTitle>
      <div className="grid grid-cols-3 gap-4 mb-4">
        <FormField label="Solve for">
          <Select<GoalSeekVariable>
            value={variable}
            onChange={setVariable}
            options={VAR_OPTIONS}
          />
        </FormField>
        <FormField label="Target metric">
          <Select<GoalSeekTarget>
            value={target}
            onChange={(v) => {
              setTarget(v);
              // Reset target value to a reasonable default
              if (v === "stabilizedEBITDAMargin") setTargetValue(0.30);
              else if (v === "paybackPeriodMonths") setTargetValue(48);
              else if (v === "annualStabilizedEBITDA") setTargetValue(5000000);
              else if (v === "year9Roi") setTargetValue(2.0);
            }}
            options={TARGET_OPTIONS.map((t) => ({ value: t.value, label: t.label }))}
          />
        </FormField>
        <FormField label="Target value" hint={target === "stabilizedEBITDAMargin" || target === "year9Roi" ? "Decimal (0.30 = 30%)" : undefined}>
          <NumberInput value={targetValue} onChange={setTargetValue} step={target === "stabilizedEBITDAMargin" || target === "year9Roi" ? 0.05 : 1} />
        </FormField>
      </div>
      <Button onClick={run}>Solve</Button>

      {result && (
        <div className={`mt-5 p-4 rounded-lg ${result.found ? "bg-cream" : "bg-bad/5 border border-bad/20"}`}>
          {result.found ? (
            <>
              <div className="text-xs uppercase tracking-wider text-muted mb-1">Solution</div>
              <div className="font-display text-2xl">
                {VAR_LABELS[result.variable]} = <span className="text-teal">{formatVarValue(result.variable, result.inputValue)}</span>
              </div>
              <div className="text-sm text-muted mt-2">
                At this input, {targetOpt.label} = {targetOpt.format(result.achievedValue)} (target: {targetOpt.format(result.targetValue)}). Converged in {result.iterations} iterations.
              </div>
            </>
          ) : (
            <>
              <div className="text-xs uppercase tracking-wider text-bad mb-1">Unreachable</div>
              <div className="text-sm">{result.message}</div>
              {!isNaN(result.inputValue) && (
                <div className="text-sm text-muted mt-2">
                  Closest extreme: {VAR_LABELS[result.variable]} = {formatVarValue(result.variable, result.inputValue)} → {targetOpt.format(result.achievedValue)}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </Card>
  );
}

// ---------- Tornado ----------

function TornadoPanel({ deal }: { deal: Deal }) {
  const [target, setTarget] = useState<GoalSeekTarget>("stabilizedEBITDAMargin");
  const [swingPct, setSwingPct] = useState<number>(0.20);

  const rows = useMemo(() => tornado(deal.assumptions, target, swingPct), [deal, target, swingPct]);
  const maxSwing = Math.max(...rows.map((r) => r.swing), 1e-9);
  const targetOpt = TARGET_OPTIONS.find((t) => t.value === target)!;

  return (
    <Card className="p-6">
      <SectionTitle hint={`Each input swung ±${(swingPct * 100).toFixed(0)}% — bars sorted by impact on ${targetOpt.label}.`}>
        Tornado Sensitivity
      </SectionTitle>
      <div className="flex gap-4 mb-5">
        <div className="flex-1">
          <FormField label="Target metric">
            <Select<GoalSeekTarget>
              value={target}
              onChange={setTarget}
              options={TARGET_OPTIONS.map((t) => ({ value: t.value, label: t.label }))}
            />
          </FormField>
        </div>
        <div className="w-48">
          <FormField label="Swing %" hint="0.20 = ±20%">
            <NumberInput value={swingPct} onChange={setSwingPct} step={0.05} />
          </FormField>
        </div>
      </div>
      <TornadoChart rows={rows} maxSwing={maxSwing} formatter={targetOpt.format} />
    </Card>
  );
}

function TornadoChart({ rows, maxSwing, formatter }: { rows: TornadoRow[]; maxSwing: number; formatter: (n: number) => string }) {
  const center = 50; // % position of base value on the axis
  return (
    <div className="space-y-2">
      {rows.map((r) => {
        const lowDelta = r.lowOutput - r.baseOutput;
        const highDelta = r.highOutput - r.baseOutput;
        const lowPct = (Math.abs(lowDelta) / maxSwing) * 45;
        const highPct = (Math.abs(highDelta) / maxSwing) * 45;
        // direction: which side does each bar go?
        const lowOnLeft = lowDelta < 0;
        const highOnLeft = highDelta < 0;
        return (
          <div key={r.variable} className="grid grid-cols-[180px,1fr,140px] gap-3 items-center">
            <div className="text-sm font-medium">{r.label}</div>
            <div className="relative h-7 bg-cream/60 rounded">
              {/* center line */}
              <div className="absolute top-0 bottom-0" style={{ left: `${center}%`, width: 1, background: "#0E1620" }} />
              {/* low bar */}
              <div
                className="absolute top-1 bottom-1 rounded"
                style={{
                  background: lowOnLeft ? "#B23A2E" : "#2F7D5B",
                  left: lowOnLeft ? `${center - lowPct}%` : `${center}%`,
                  width: `${lowPct}%`,
                  opacity: 0.85,
                }}
                title={`Low: ${formatter(r.lowOutput)}`}
              />
              {/* high bar */}
              <div
                className="absolute top-1 bottom-1 rounded"
                style={{
                  background: highOnLeft ? "#B23A2E" : "#2F7D5B",
                  left: highOnLeft ? `${center - highPct}%` : `${center}%`,
                  width: `${highPct}%`,
                  opacity: 0.85,
                }}
                title={`High: ${formatter(r.highOutput)}`}
              />
            </div>
            <div className="text-xs text-muted tabular text-right">
              {formatter(r.lowOutput)} → {formatter(r.highOutput)}
            </div>
          </div>
        );
      })}
      <div className="grid grid-cols-[180px,1fr,140px] gap-3 mt-3 pt-3 border-t border-border">
        <div className="text-xs text-muted">Base</div>
        <div className="text-xs text-muted text-center">{formatter(rows[0]?.baseOutput ?? 0)}</div>
        <div></div>
      </div>
    </div>
  );
}

// ---------- 2D Grid ----------

function GridPanel({ deal }: { deal: Deal }) {
  const [xVar, setXVar] = useState<GoalSeekVariable>("year3PlusOccupancy");
  const [yVar, setYVar] = useState<GoalSeekVariable>("privateOfficePerSeatMonthly");
  const [target, setTarget] = useState<GoalSeekTarget>("stabilizedEBITDAMargin");

  const grid = useMemo(() => {
    if (xVar === yVar) return null;
    return grid2D(deal.assumptions, xVar, yVar, target, 7);
  }, [deal, xVar, yVar, target]);

  const targetOpt = TARGET_OPTIONS.find((t) => t.value === target)!;

  if (!grid) {
    return (
      <Card className="p-6">
        <SectionTitle>2D Sensitivity Grid</SectionTitle>
        <p className="text-sm text-bad">Pick two different variables.</p>
      </Card>
    );
  }

  const outputs = grid.cells.map((c) => c.output);
  const minOut = Math.min(...outputs);
  const maxOut = Math.max(...outputs);

  // For payback (lower is better) flip the gradient
  const lowerIsBetter = target === "paybackPeriodMonths";

  const colorFor = (v: number): string => {
    if (maxOut === minOut) return "#F2EDE4";
    const t = (v - minOut) / (maxOut - minOut);
    const adjusted = lowerIsBetter ? 1 - t : t;
    // Interpolate cream → teal for high, cream → bad for very low
    if (adjusted >= 0.5) {
      const k = (adjusted - 0.5) * 2; // 0..1
      return `rgb(${Math.round(242 - (242 - 15) * k)}, ${Math.round(237 - (237 - 77) * k)}, ${Math.round(228 - (228 - 74) * k)})`;
    } else {
      const k = (0.5 - adjusted) * 2;
      return `rgb(${Math.round(242 + (178 - 242) * k)}, ${Math.round(237 + (58 - 237) * k)}, ${Math.round(228 + (46 - 228) * k)})`;
    }
  };

  const fmtAxis = (v: GoalSeekVariable, n: number) => {
    if (v === "year3PlusOccupancy" || v === "revenueSharePercentage") return `${(n * 100).toFixed(0)}%`;
    if (v === "rentPerSqft") return `₹${n.toFixed(0)}`;
    return `₹${formatINR(n)}`;
  };

  return (
    <Card className="p-6">
      <SectionTitle hint={`How ${targetOpt.label} responds across ranges of two inputs simultaneously.`}>
        2D Sensitivity
      </SectionTitle>
      <div className="grid grid-cols-3 gap-4 mb-5">
        <FormField label="X axis (columns)">
          <Select<GoalSeekVariable> value={xVar} onChange={setXVar} options={VAR_OPTIONS} />
        </FormField>
        <FormField label="Y axis (rows)">
          <Select<GoalSeekVariable> value={yVar} onChange={setYVar} options={VAR_OPTIONS} />
        </FormField>
        <FormField label="Target metric">
          <Select<GoalSeekTarget>
            value={target}
            onChange={setTarget}
            options={TARGET_OPTIONS.map((t) => ({ value: t.value, label: t.label }))}
          />
        </FormField>
      </div>

      <div className="overflow-x-auto">
        <table className="text-xs tabular border-collapse">
          <thead>
            <tr>
              <th className="p-2 text-right text-muted font-medium" style={{ minWidth: 100 }}>
                {VAR_LABELS[yVar]} ↓ / {VAR_LABELS[xVar]} →
              </th>
              {grid.xValues.map((xv, i) => (
                <th key={i} className="p-2 text-center text-muted font-medium border-b border-border" style={{ minWidth: 80 }}>
                  {fmtAxis(xVar, xv)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.yValues.map((yv, yi) => (
              <tr key={yi}>
                <td className="p-2 text-right text-muted text-xs border-r border-border">{fmtAxis(yVar, yv)}</td>
                {grid.xValues.map((xv, xi) => {
                  const cell = grid.cells.find((c) => Math.abs(c.xValue - xv) < 1e-6 && Math.abs(c.yValue - yv) < 1e-6);
                  if (!cell) return <td key={xi}></td>;
                  return (
                    <td
                      key={xi}
                      className="p-2 text-center font-medium border border-border/50"
                      style={{ background: colorFor(cell.output) }}
                    >
                      {targetOpt.format(cell.output)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="text-xs text-muted mt-3">
        Greener = better, redder = worse. {lowerIsBetter ? "(Lower payback is better, so direction is flipped.)" : ""}
      </div>
    </Card>
  );
}

// ---------- Tab assembly ----------

export default function SensitivityTab({ deal }: { deal: Deal }) {
  return (
    <div className="space-y-6">
      <GoalSeekPanel deal={deal} />
      <TornadoPanel deal={deal} />
      <GridPanel deal={deal} />
    </div>
  );
}
