"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Deal } from "@/types";
import { DEAL_TYPE_LABELS } from "@/types";
import { loadDealsAsync, saveDealsAsync, deleteDealAsync, duplicateDealAsync } from "@/lib/actions";
import { SAMPLE_DEALS } from "@/lib/sampleData";
import { buildFinancialModel, formatINR } from "@/lib/calculations";
import { Card, DecisionBadge, Button, SectionTitle } from "@/components/ui";

export default function Dashboard() {
  const [deals, setDeals] = useState<Deal[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [search, setSearch] = useState("");

  useEffect(() => {
    loadDealsAsync().then((d) => {
      setDeals(d);
      setLoaded(true);
    });
  }, []);

  const refresh = async () => setDeals(await loadDealsAsync());

  const handleLoadSamples = async () => {
    const existing = await loadDealsAsync();
    const newOnes = SAMPLE_DEALS.filter((s) => !existing.some((e) => e.id === s.id));
    await saveDealsAsync([...existing, ...newOnes]);
    refresh();
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this deal?")) return;
    await deleteDealAsync(id);
    refresh();
  };

  const handleDuplicate = async (id: string) => {
    await duplicateDealAsync(id);
    refresh();
  };

  const filtered = deals.filter(
    (d) =>
      d.name.toLowerCase().includes(search.toLowerCase()) ||
      d.city.toLowerCase().includes(search.toLowerCase()) ||
      d.microMarket.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div>
      <div className="flex items-end justify-between mb-8">
        <div>
          <h1 className="font-display text-4xl font-medium tracking-tight mb-2">Deal Pipeline</h1>
          <p className="text-muted text-sm">
            {deals.length} {deals.length === 1 ? "deal" : "deals"} in your evaluation queue
          </p>
        </div>
        <div className="flex gap-2">
          {deals.length === 0 && loaded && (
            <Button variant="secondary" onClick={handleLoadSamples}>
              Load sample deals
            </Button>
          )}
          <Link href="/create">
            <Button>+ New deal</Button>
          </Link>
        </div>
      </div>

      {loaded && deals.length === 0 ? (
        <Card className="p-12 text-center">
          <div className="font-display text-xl mb-2">No deals yet</div>
          <p className="text-muted text-sm mb-6 max-w-md mx-auto">
            Start by creating a new deal, or load three sample deals (Koramangala, Ramnagar, Mission Row) to explore the system.
          </p>
          <div className="flex gap-3 justify-center">
            <Link href="/create"><Button>Create your first deal</Button></Link>
            <Button variant="secondary" onClick={handleLoadSamples}>Load samples</Button>
          </div>
        </Card>
      ) : (
        <>
          <div className="mb-4">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search deals by name, city, market..."
              className="w-full max-w-md px-4 py-2.5 bg-white border border-border rounded-lg text-sm focus:border-teal transition-colors"
            />
          </div>
          <Card className="overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-cream border-b border-border">
                <tr className="text-left">
                  <th className="px-5 py-3 font-medium text-xs uppercase tracking-wider text-muted">Deal</th>
                  <th className="px-5 py-3 font-medium text-xs uppercase tracking-wider text-muted">Location</th>
                  <th className="px-5 py-3 font-medium text-xs uppercase tracking-wider text-muted">Type</th>
                  <th className="px-5 py-3 font-medium text-xs uppercase tracking-wider text-muted text-right">Annual EBITDA</th>
                  <th className="px-5 py-3 font-medium text-xs uppercase tracking-wider text-muted text-right">Payback</th>
                  <th className="px-5 py-3 font-medium text-xs uppercase tracking-wider text-muted">Status</th>
                  <th className="px-5 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((deal) => {
                  const model = buildFinancialModel(deal.assumptions);
                  return (
                    <tr key={deal.id} className="border-b border-border last:border-0 hover:bg-cream/50 transition-colors">
                      <td className="px-5 py-4">
                        <Link href={`/deals/${deal.id}`} className="font-medium hover:text-teal">
                          {deal.name}
                        </Link>
                        <div className="text-xs text-muted">{deal.buildingName}</div>
                      </td>
                      <td className="px-5 py-4">
                        <div>{deal.city}</div>
                        <div className="text-xs text-muted">{deal.microMarket}</div>
                      </td>
                      <td className="px-5 py-4 text-xs">{DEAL_TYPE_LABELS[deal.dealType]}</td>
                      <td className="px-5 py-4 text-right tabular">₹{formatINR(model.keyMetrics.annualStabilizedEBITDA)}</td>
                      <td className="px-5 py-4 text-right tabular">
                        {model.keyMetrics.paybackPeriodMonths > 0 ? `${model.keyMetrics.paybackPeriodMonths} mo` : "—"}
                      </td>
                      <td className="px-5 py-4"><DecisionBadge decision={deal.decision} /></td>
                      <td className="px-5 py-4">
                        <div className="flex gap-1.5 justify-end">
                          <button
                            onClick={() => handleDuplicate(deal.id)}
                            className="text-xs text-muted hover:text-ink p-1"
                            title="Duplicate"
                          >
                            ⧉
                          </button>
                          <button
                            onClick={() => handleDelete(deal.id)}
                            className="text-xs text-muted hover:text-bad p-1"
                            title="Delete"
                          >
                            ✕
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </div>
  );
}
