import { NextRequest, NextResponse } from "next/server";

/**
 * Market Intel endpoint.
 *
 * Two modes:
 * 1. POST { mode: "manual", items: [...] } — store curated items (returned as-is for client to persist)
 * 2. POST { mode: "search", city, microMarket } — placeholder until source allow-list is finalized
 *
 * The actual web search wiring depends on the user's source-allow-list answer
 * from the prior turn. This stub returns a clear "not yet wired" response so
 * the UI can render gracefully.
 */
export async function POST(req: NextRequest) {
  let body;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

  const { mode, items, city, microMarket } = body || {};

  if (mode === "manual") {
    // Echo back — client persists this. Server-side we'd validate URLs etc.
    return NextResponse.json({ items: items ?? [] });
  }

  if (mode === "search") {
    // TODO: wire to web search once the source allow-list is finalized.
    // Placeholder response that the UI can render meaningfully.
    return NextResponse.json({
      items: [],
      pendingConfiguration: true,
      message: `Market intel search for "${microMarket}, ${city}" is pending source-allow-list configuration. See README for setup.`,
    });
  }

  return NextResponse.json({ error: "Unknown mode. Use 'manual' or 'search'." }, { status: 400 });
}
