/**
 * Optional Google Maps Platform Map Tiles API Adapter
 *
 * Strictly optional and disabled unless VITE_GOOGLE_MAPS_API_KEY is configured
 * AND the user selects Photorealistic 3D or Satellite 2D mode.
 *
 * Attribution & Solution ID compliance:
 * - Sends `X-Goog-Maps-Solution-ID: gmp_mcp_codeassist_v1_aistudio` on Map Tiles requests.
 * - Aggregates and sorts `asset.copyright` strings across visible tiles by occurrence frequency.
 * - Queries `/tile/v1/viewport` for accurate 2D satellite copyright attributions.
 * - Never scrapes, caches beyond active viewport display, or reconstructs geometry from Google imagery.
 */

export const GOOGLE_MAPS_SOLUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';
const MAP_TILES_BASE_URL = 'https://tile.googleapis.com';

interface CachedGoogleSession {
  apiKey: string;
  sessionToken: string;
  expiryMs: number;
}

let cachedSatelliteSession: CachedGoogleSession | null = null;

export function getConfiguredGoogleMapsApiKey(): string {
  const key = (import.meta as {env?: Record<string, unknown>}).env?.VITE_GOOGLE_MAPS_API_KEY;
  return typeof key === 'string' ? key.trim() : '';
}

export function hasConfiguredGoogleMapsApiKey(): boolean {
  return getConfiguredGoogleMapsApiKey().length > 0;
}

export function triggerGoogleQuotaExceededIfMatched(status: number, bodyText = ''): void {
  if (
    status === 429 ||
    bodyText.includes('RESOURCE_EXHAUSTED') ||
    bodyText.includes('QuotaExceeded')
  ) {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  }
}

export function formatGoogleTileError(status: number, rawBody: string): string {
  if (status === 403 && rawBody.includes('PERMISSION_DENIED')) {
    return 'Map Tiles API (tile.googleapis.com) returned 403 PERMISSION_DENIED. Enable Map Tiles API and link a billed Google Cloud project (trial keys without Map Tiles API enabled cannot access Photorealistic 3D or 2D tiles).';
  }
  if (status === 403) {
    return 'Google Maps API key rejected (HTTP 403). Check HTTP referrer restrictions and Map Tiles API enablement.';
  }
  if (status === 429 || rawBody.includes('RESOURCE_EXHAUSTED')) {
    return 'Google Maps Platform Map Tiles quota exceeded (HTTP 429).';
  }
  return `Google Map Tiles API error (HTTP ${status}): ${rawBody.slice(0, 140)}`;
}

/**
 * Step 1 helper for Google Map Tiles API 2D Satellite tiles:
 * Creates and caches a `mapType: "satellite"` session token via POST /v1/createSession.
 */
export async function getGoogleSatellite2DSessionToken(
  apiKey = getConfiguredGoogleMapsApiKey(),
): Promise<string> {
  if (!apiKey) {
    throw new Error('VITE_GOOGLE_MAPS_API_KEY is not configured.');
  }

  const now = Date.now();
  if (
    cachedSatelliteSession &&
    cachedSatelliteSession.apiKey === apiKey &&
    cachedSatelliteSession.expiryMs > now + 60_000
  ) {
    return cachedSatelliteSession.sessionToken;
  }

  const res = await fetch(
    `${MAP_TILES_BASE_URL}/v1/createSession?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Maps-Solution-ID': GOOGLE_MAPS_SOLUTION_ID,
      },
      body: JSON.stringify({
        mapType: 'satellite',
        language: 'en-US',
        region: 'US',
      }),
    },
  );

  if (!res.ok) {
    const msg = await res.text().catch(() => res.statusText);
    triggerGoogleQuotaExceededIfMatched(res.status, msg);
    throw new Error(formatGoogleTileError(res.status, msg));
  }

  const data = (await res.json()) as {session?: string; expiry?: string};
  if (!data.session) {
    throw new Error('Google Map Tiles createSession response omitted session token.');
  }

  const expiryMs = data.expiry ? Number(data.expiry) * 1000 : now + 3600_000;
  cachedSatelliteSession = {
    apiKey,
    sessionToken: data.session,
    expiryMs: Number.isFinite(expiryMs) ? expiryMs : now + 3600_000,
  };

  return data.session;
}

export function buildGoogleSatellite2DTileUrl(
  z: number,
  x: number,
  y: number,
  sessionToken: string,
  apiKey = getConfiguredGoogleMapsApiKey(),
): string {
  return `${MAP_TILES_BASE_URL}/v1/2dtiles/${z}/${x}/${y}?session=${encodeURIComponent(
    sessionToken,
  )}&key=${encodeURIComponent(apiKey)}`;
}

/**
 * Fetches official viewport copyright attribution for 2D Satellite tiles from /tile/v1/viewport.
 */
export async function fetchGoogle2DViewportAttribution(
  sessionToken: string,
  bounds: {north: number; south: number; east: number; west: number},
  zoom: number,
  apiKey = getConfiguredGoogleMapsApiKey(),
): Promise<string> {
  try {
    const url =
      `${MAP_TILES_BASE_URL}/tile/v1/viewport?session=${encodeURIComponent(sessionToken)}` +
      `&key=${encodeURIComponent(apiKey)}&zoom=${zoom}` +
      `&north=${bounds.north.toFixed(5)}&south=${bounds.south.toFixed(5)}` +
      `&east=${bounds.east.toFixed(5)}&west=${bounds.west.toFixed(5)}`;
    const res = await fetch(url, {
      headers: {'X-Goog-Maps-Solution-ID': GOOGLE_MAPS_SOLUTION_ID},
    });
    if (!res.ok) return 'Map data © Google';
    const data = (await res.json()) as {copyright?: string};
    return data.copyright?.trim() || 'Map data © Google';
  } catch {
    return 'Map data © Google';
  }
}

/**
 * Aggregates and sorts copyright attributions from visible Google 3D Tiles `asset.copyright` strings
 * according to Map Tiles API documentation (split on `;`, count frequency, sort descending).
 */
export function formatGoogleTileAttributions(copyrightStrings: string[]): string {
  const counts = new Map<string, number>();

  for (const raw of copyrightStrings) {
    if (!raw) continue;
    const parts = raw
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const part of parts) {
      counts.set(part, (counts.get(part) || 0) + 1);
    }
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([source]) => source)
    .join('; ');
}

export function getGooglePhotorealistic3DRootUrl(): string {
  return `${MAP_TILES_BASE_URL}/v1/3dtiles/root.json`;
}
