# Away Financial Model Generator

Real estate deal evaluation tool for Away.center. Models 7 deal structures over a **9-year horizon (108 months)**, runs scenario analysis, generates investment memos, and ships with goal-seek, sensitivity analysis, and location-based competitor lookup.

## Run locally

```bash
npm install
cp .env.local.example .env.local   # then fill in GOOGLE_PLACES_API_KEY
npm run dev
```

Opens at http://localhost:3000. On first visit, the dashboard is empty — click **Load sample deals** to see three pre-built deals (Koramangala, Ramnagar, Mission Row).

## Deploy to Vercel

```bash
npx vercel
```

Then set `GOOGLE_PLACES_API_KEY` in the Vercel project settings → Environment Variables. Without it, the Location tab still loads but competitor/amenity lookups will return a clear error.

## Tabs on the deal detail page

1. **Overview** — stat cards + decision summary + cumulative profit chart
2. **Assumptions** — read-only grouped tables of all inputs
3. **Financial Model** — annual table, monthly table, charts (revenue ramp, EBITDA, cumulative)
4. **Scenarios** — conservative/base/aggressive comparison + 9-year cumulative chart
5. **Sensitivity** ⭐ new — goal-seek, tornado chart, 2D heatmap
6. **Location** ⭐ new — map pin, nearby competitors with manual price entry, convenience score
7. **Recommendation** — score, risk, strengths/risks/negotiation/missing, counter offer
8. **Memo & Export** — formatted memo + CSV / JSON / PDF buttons

## Sensitivity tools

**Goal-seek** uses binary search over the calc engine. Pick a variable to solve for (e.g. "Stabilized Occupancy"), pick a target metric (e.g. "EBITDA Margin = 30%"), and it tells you the input value that hits that target. Detects non-monotonic relationships and flags unreachable targets cleanly instead of returning bogus answers.

**Tornado** sweeps each input ±X% and ranks them by impact on the chosen target. Fattest bar = most sensitive lever to negotiate hardest on.

**2D grid** is a 7×7 heatmap of two inputs against one output. Classic use: rent × stabilized occupancy → payback. Cells colour green-where-good with the gradient auto-flipping when the target is "lower is better" (e.g. payback months).

## Location & competitors

Pin the property on the map (OpenStreetMap tiles, no key required). Then:

- **Search nearby** queries Google Places (server-side) for coworking spaces within 2km. Your team manually enters known per-seat prices. Once you have ≥3 prices, a median benchmark appears at the top with your price's delta vs. market.
- **Convenience score** queries transit, F&B, and banking POIs within 800m.

Why manual prices? No public API gives coworking per-seat MRP. The system gives you the structured list of competitors; your BD/sales team fills in numbers they actually know.

## Market intel (in progress)

`/api/market-intel` endpoint is scaffolded with `manual` and `search` modes. Search currently returns `pendingConfiguration: true` because the source allow-list and refresh cadence are still being decided. Once configured, the deal page will show a Market tab with broker-report snippets and pinned PDFs.

## Environment variables

```
GOOGLE_PLACES_API_KEY=<your key>          # required for Location tab
MARKET_INTEL_ALLOWED_DOMAINS=             # optional, comma-separated
```

Restrict your Places key in Google Cloud Console: HTTP referrers = `your-domain.com/*`, `localhost:3000/*`. Enable: **Places API (New)**.

Cost reality: Nearby Search ~$32/1000, Text Search ~$32/1000, Details ~$17/1000. Each deal opens uses 4-5 calls. ~$13-16 / 100 deals. Server caches 24h per (lat, lng, type) tuple.

## How the engine works

**Modeling.** Builds 108 months of P&L: revenue ramps with the m1-6 / m7-12 / y2 / y3+ occupancy curve, prices escalate annually at the property's escalation rate, opex escalates 5%/yr, capex amortizes over 7 years. Landlord payout branches per deal type — `calculateLandlordPayout` in `lib/calculations.ts` is the switch you'd extend for new deal types.

**Y6 reinvestment.** Stored in the data model and shown in the memo as a planned capital event but does *not* affect operating cash flow — assumed funded from new investment, balance-sheet-only.

**Scenarios.** Conservative = occupancy × 0.85, pricing × 0.95, opex × 1.10, rent × 1.05. Aggressive flips those.

**Recommendation.** Score = 30% payback + 30% margin + 20% terms + 20% (100 − risk). Payback thresholds retuned for 9-year horizon: ≤36mo → 100, ≤84mo → linear taper, >84mo → 0. `proceed` requires score ≥ 70 and risk ≤ 50. `proceed_if_renegotiated` requires score ≥ 50 and risk ≤ 70. Otherwise `reject`.

## What's inside

```
app/
  layout.tsx              header, font loading
  page.tsx                dashboard
  create/page.tsx         8-step new-deal form
  deals/[id]/page.tsx     deal detail with 8 tabs
  api/
    places/nearby/        server-side Google Places proxy
    market-intel/         server-side market intel endpoint
components/
  ui.tsx                  Card, Button, NumberInput, etc.
  SensitivityTab.tsx      goal-seek + tornado + 2D heatmap
  LocationTab.tsx         map pin + competitors + amenities
  MapPicker.tsx           Leaflet client-only map
lib/
  calculations.ts         engine (108-month, scenarios, scoring)
  goalSeek.ts             binary-search inverse solver
  sensitivity.ts          tornado + 2D grid
  memo.ts, storage.ts, sampleData.ts, export.ts
types/index.ts            all TypeScript interfaces
```

## Roadmap

- Wire market-intel to web search once source allow-list is finalised
- Manual broker-report PDF upload + parse
- Postgres + auth for team-wide deal pipeline
- Compare two deals side-by-side
