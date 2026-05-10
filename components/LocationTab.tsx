"use client";

import { useEffect, useState, useMemo } from "react";
import dynamic from "next/dynamic";
import type { Deal, Competitor, NearbyAmenity } from "@/types";
import { Card, SectionTitle, Button, FormField, NumberInput, TextInput } from "@/components/ui";
import { patchDealAsync } from "@/lib/actions";
import { formatINR } from "@/lib/calculations";

// Leaflet must be client-side only — Next SSR breaks on `window`
const MapPicker = dynamic(() => import("./MapPicker"), { ssr: false });

const CITY_DEFAULT_CENTERS: Record<string, [number, number]> = {
  Bangalore: [12.9716, 77.5946],
  Vizag: [17.6868, 83.2185],
  Kolkata: [22.5726, 88.3639],
};

export default function LocationTab({ deal, onChange }: { deal: Deal; onChange: () => void }) {
  const [loc, setLoc] = useState(deal.location);
  const [competitors, setCompetitors] = useState<Competitor[]>(deal.competitors ?? []);
  const [amenities, setAmenities] = useState<NearbyAmenity[]>(deal.amenities ?? []);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    setLoc(deal.location);
    setCompetitors(deal.competitors ?? []);
    setAmenities(deal.amenities ?? []);
  }, [deal.id]);

  const center = loc ? [loc.lat, loc.lng] as [number, number] : (CITY_DEFAULT_CENTERS[deal.city] ?? [20.5937, 78.9629]);

  const handlePinChange = (lat: number, lng: number) => {
    const newLoc = { lat, lng };
    setLoc(newLoc);
    patchDealAsync(deal.id, { location: newLoc });
    onChange();
  };

  const fetchCompetitors = async () => {
    if (!loc) return;
    setSearching(true);
    setSearchError(null);
    try {
      const r = await fetch("/api/places/nearby", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lat: loc.lat,
          lng: loc.lng,
          radius: 2000,
          keyword: "coworking space",
        }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Search failed");

      const found: Competitor[] = (data.places ?? []).map((p: any) => {
        // Preserve any manually-entered prices for places we already had
        const existing = competitors.find((c) => c.placeId === p.placeId);
        return {
          placeId: p.placeId,
          name: p.name,
          address: p.address,
          lat: p.lat,
          lng: p.lng,
          distanceMeters: p.distanceMeters,
          rating: p.rating,
          userRatingsTotal: p.userRatingsTotal,
          category: "coworking" as const,
          perSeatPriceMonthly: existing?.perSeatPriceMonthly,
          perSeatPriceNotes: existing?.perSeatPriceNotes,
          lastVerified: existing?.lastVerified,
        };
      });

      setCompetitors(found);
      patchDealAsync(deal.id, { competitors: found });
      onChange();
    } catch (e: any) {
      setSearchError(e.message);
    } finally {
      setSearching(false);
    }
  };

  const fetchAmenities = async () => {
    if (!loc) return;
    setSearching(true);
    setSearchError(null);
    try {
      // Multiple type queries; combine results
      const types = [
        ["transit_station", "subway_station", "bus_station", "train_station"],
        ["restaurant", "cafe"],
        ["bank", "atm"],
      ];
      const results: NearbyAmenity[] = [];
      for (const includedTypes of types) {
        const r = await fetch("/api/places/nearby", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lat: loc.lat, lng: loc.lng, radius: 800, includedTypes }),
        });
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || "Amenity search failed");
        for (const p of data.places ?? []) {
          if (results.find((x) => x.placeId === p.placeId)) continue;
          results.push({
            placeId: p.placeId,
            name: p.name,
            type: p.primaryType ?? p.types?.[0] ?? "amenity",
            lat: p.lat,
            lng: p.lng,
            distanceMeters: p.distanceMeters ?? 0,
            rating: p.rating,
          });
        }
      }
      results.sort((a, b) => a.distanceMeters - b.distanceMeters);
      setAmenities(results);
      patchDealAsync(deal.id, { amenities: results });
      onChange();
    } catch (e: any) {
      setSearchError(e.message);
    } finally {
      setSearching(false);
    }
  };

  const updateCompetitor = (placeId: string, patch: Partial<Competitor>) => {
    const next = competitors.map((c) => (c.placeId === placeId ? { ...c, ...patch, lastVerified: new Date().toISOString() } : c));
    setCompetitors(next);
    patchDealAsync(deal.id, { competitors: next });
    onChange();
  };

  // Compute median competitor price for risk panel
  const benchmarkPrice = useMemo(() => {
    const prices = competitors.map((c) => c.perSeatPriceMonthly).filter((p): p is number => typeof p === "number" && p > 0);
    if (prices.length === 0) return null;
    prices.sort((a, b) => a - b);
    const mid = Math.floor(prices.length / 2);
    return prices.length % 2 === 0 ? (prices[mid - 1] + prices[mid]) / 2 : prices[mid];
  }, [competitors]);

  const ourPrice = deal.assumptions.pricing.privateOfficePerSeatMonthly;
  const priceDelta = benchmarkPrice ? ((ourPrice - benchmarkPrice) / benchmarkPrice) * 100 : null;

  // Group amenities by type
  const transit = amenities.filter((a) => a.type.includes("transit") || a.type.includes("station") || a.type.includes("subway") || a.type.includes("train") || a.type.includes("bus"));
  const food = amenities.filter((a) => a.type.includes("restaurant") || a.type.includes("cafe"));
  const finance = amenities.filter((a) => a.type.includes("bank") || a.type.includes("atm"));

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <SectionTitle hint="Click on the map to pin the property location">Location</SectionTitle>
        <div className="rounded-lg overflow-hidden border border-border" style={{ height: 400 }}>
          <MapPicker center={center} pin={loc ? [loc.lat, loc.lng] : null} onPinChange={handlePinChange} />
        </div>
        {loc ? (
          <div className="text-sm text-muted mt-3 tabular flex items-center gap-4">
            <span>Pinned: {loc.lat.toFixed(5)}, {loc.lng.toFixed(5)}</span>
            <a
              className="text-teal hover:underline"
              href={`https://www.google.com/maps?q=${loc.lat},${loc.lng}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open in Google Maps ↗
            </a>
          </div>
        ) : (
          <div className="text-sm text-muted mt-3">No pin set — click the map to drop one.</div>
        )}
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <SectionTitle>Nearby Competitors</SectionTitle>
            <Button onClick={fetchCompetitors} disabled={!loc || searching} variant="secondary">
              {searching ? "Searching…" : "Search nearby"}
            </Button>
          </div>
          {searchError && <div className="text-sm text-bad mb-3">{searchError}</div>}
          {!loc && <div className="text-sm text-muted">Pin the location first.</div>}
          {loc && competitors.length === 0 && !searching && (
            <div className="text-sm text-muted">No competitors loaded yet. Click "Search nearby" to query Google Places.</div>
          )}
          {competitors.length > 0 && (
            <>
              {benchmarkPrice && (
                <div className={`mb-4 p-3 rounded-lg ${priceDelta != null && Math.abs(priceDelta) > 20 ? "bg-warn/5 border border-warn/30" : "bg-cream"}`}>
                  <div className="text-xs uppercase tracking-wider text-muted mb-1">Price Benchmark</div>
                  <div className="text-sm tabular">
                    Median competitor price: <strong>₹{formatINR(benchmarkPrice)}</strong>/seat/month
                    <br />
                    Our price: <strong>₹{formatINR(ourPrice)}</strong>/seat/month
                    {priceDelta != null && (
                      <span className={`ml-2 ${Math.abs(priceDelta) > 20 ? "text-warn font-medium" : "text-muted"}`}>
                        ({priceDelta > 0 ? "+" : ""}{priceDelta.toFixed(0)}%)
                      </span>
                    )}
                  </div>
                </div>
              )}
              <div className="space-y-3 max-h-96 overflow-y-auto">
                {competitors.slice(0, 10).map((c) => (
                  <div key={c.placeId} className="border border-border rounded-lg p-3">
                    <div className="flex justify-between items-start gap-2 mb-2">
                      <div>
                        <div className="font-medium text-sm">{c.name}</div>
                        <div className="text-xs text-muted">
                          {c.distanceMeters && c.distanceMeters > 0 ? `${(c.distanceMeters / 1000).toFixed(2)} km away` : ""}
                          {c.rating ? ` · ★ ${c.rating} (${c.userRatingsTotal ?? 0})` : ""}
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <FormField label="Their price (₹/seat/mo)">
                        <NumberInput value={c.perSeatPriceMonthly ?? 0} onChange={(v) => updateCompetitor(c.placeId, { perSeatPriceMonthly: v || undefined })} />
                      </FormField>
                      <FormField label="Notes">
                        <TextInput value={c.perSeatPriceNotes ?? ""} onChange={(v) => updateCompetitor(c.placeId, { perSeatPriceNotes: v })} placeholder="e.g. as of last quote" />
                      </FormField>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <SectionTitle>Convenience Score</SectionTitle>
            <Button onClick={fetchAmenities} disabled={!loc || searching} variant="secondary">
              {searching ? "Searching…" : "Refresh"}
            </Button>
          </div>
          {!loc && <div className="text-sm text-muted">Pin the location first.</div>}
          {loc && amenities.length === 0 && !searching && (
            <div className="text-sm text-muted">No amenities loaded. Click Refresh.</div>
          )}
          {amenities.length > 0 && (
            <div className="space-y-4 text-sm">
              <AmenityGroup title="Transit" items={transit} max={5} />
              <AmenityGroup title="Food & Cafes" items={food} max={5} />
              <AmenityGroup title="Banks & ATMs" items={finance} max={5} />
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function AmenityGroup({ title, items, max }: { title: string; items: NearbyAmenity[]; max: number }) {
  if (items.length === 0) return null;
  const closest = items[0];
  return (
    <div>
      <div className="text-xs uppercase tracking-wider text-muted mb-2">
        {title} <span className="ml-2 text-ink">{items.length} found · closest {closest.distanceMeters}m</span>
      </div>
      <ul className="space-y-1">
        {items.slice(0, max).map((a) => (
          <li key={a.placeId} className="flex justify-between gap-2">
            <span className="truncate">{a.name}</span>
            <span className="text-muted text-xs tabular shrink-0">{a.distanceMeters}m</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
