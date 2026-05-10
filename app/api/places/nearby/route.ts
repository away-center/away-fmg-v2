import { NextRequest, NextResponse } from "next/server";

// In-memory cache (resets on server restart). Good enough for v1.
const cache = new Map<string, { data: any; expiresAt: number }>();
const TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export async function POST(req: NextRequest) {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "GOOGLE_PLACES_API_KEY not configured on server. Set it in .env.local" },
      { status: 500 }
    );
  }

  let body;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

  const { lat, lng, radius = 1500, includedTypes, keyword } = body || {};
  if (typeof lat !== "number" || typeof lng !== "number") {
    return NextResponse.json({ error: "lat and lng required" }, { status: 400 });
  }

  const cacheKey = `${lat.toFixed(4)}|${lng.toFixed(4)}|${radius}|${(includedTypes ?? []).join(",")}|${keyword ?? ""}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json({ ...cached.data, cached: true });
  }

  // Use Places API (New) — searchNearby
  // Field mask keeps cost down. We only ask for what we display.
  const fieldMask = [
    "places.id",
    "places.displayName",
    "places.formattedAddress",
    "places.location",
    "places.rating",
    "places.userRatingCount",
    "places.types",
    "places.primaryType",
  ].join(",");

  try {
    const reqBody: any = {
      maxResultCount: 20,
      locationRestriction: {
        circle: { center: { latitude: lat, longitude: lng }, radius },
      },
    };
    if (includedTypes && includedTypes.length > 0) {
      reqBody.includedTypes = includedTypes;
    }

    let endpoint = "https://places.googleapis.com/v1/places:searchNearby";
    let payload = reqBody;

    // If a keyword is provided, fall back to Text Search (Nearby has no text query field)
    if (keyword) {
      endpoint = "https://places.googleapis.com/v1/places:searchText";
      payload = {
        textQuery: keyword,
        locationBias: {
          circle: { center: { latitude: lat, longitude: lng }, radius },
        },
        maxResultCount: 20,
      };
    }

    const r = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": fieldMask,
      },
      body: JSON.stringify(payload),
    });

    if (!r.ok) {
      const text = await r.text();
      return NextResponse.json(
        { error: `Google Places returned ${r.status}`, detail: text },
        { status: r.status }
      );
    }

    const data = await r.json();
    const places = (data.places ?? []).map((p: any) => ({
      placeId: p.id,
      name: p.displayName?.text ?? "",
      address: p.formattedAddress,
      lat: p.location?.latitude,
      lng: p.location?.longitude,
      rating: p.rating,
      userRatingsTotal: p.userRatingCount,
      types: p.types ?? [],
      primaryType: p.primaryType,
      distanceMeters: haversine(lat, lng, p.location?.latitude, p.location?.longitude),
    }));

    const result = { places };
    cache.set(cacheKey, { data: result, expiresAt: Date.now() + TTL_MS });
    return NextResponse.json(result);
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "Unknown error" }, { status: 500 });
  }
}

function haversine(lat1: number, lng1: number, lat2: number, lng2: number): number {
  if (lat2 == null || lng2 == null) return -1;
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}
