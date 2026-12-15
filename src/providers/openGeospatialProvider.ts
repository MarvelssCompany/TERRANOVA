import {wgs84ToThreeLocal, type Wgs84Coordinate} from '@/src/geo/coordinates';
import {
  lonLatToTilePixel,
  lonLatToTileXY,
  terrariumRgbToElevationM,
  tileBoundsWgs84,
} from '@/src/geo/slippyTiles';
import type {
  DemElevationGrid,
  GeocodeSearchResult,
  OsmBuildingFootprint,
  OsmDistrictDataset,
  OsmParkFeature,
  OsmRoadSegment,
  OsmWaterFeature,
} from './geospatialDataTypes';

interface OsmRawNode {
  type: 'node';
  id: number;
  lat: number;
  lon: number;
}

interface OsmRawWay {
  type: 'way';
  id: number;
  nodes: number[];
  tags?: Record<string, string>;
}

interface OsmMapJsonResponse {
  elements?: Array<OsmRawNode | OsmRawWay | {type: string; id: number}>;
}

const osmCache = new Map<string, OsmDistrictDataset>();
const osmInFlight = new Map<string, Promise<OsmDistrictDataset>>();
const demCache = new Map<string, DemElevationGrid>();
const terrariumImageCache = new Map<string, HTMLImageElement>();
const OSM_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function anchorCacheKey(origin: Wgs84Coordinate): string {
  return `${origin.lat.toFixed(4)},${origin.lon.toFixed(4)}`;
}

function parseCoordinateQuery(q: string): Wgs84Coordinate | null {
  const m = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lon = Number(m[2]);
  if (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -85 &&
    lat <= 85 &&
    lon >= -180 &&
    lon <= 180
  ) {
    return {lat, lon, heightM: 8};
  }
  return null;
}

/**
 * Searches real geographic locations via Photon (OSM geocoder) with Open-Meteo fallback
 * and instant direct "lat, lon" parsing.
 */
export async function searchOpenLocations(
  query: string,
  signal?: AbortSignal,
): Promise<GeocodeSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const directCoord = parseCoordinateQuery(trimmed);
  if (directCoord) {
    return [
      {
        id: `coord-${directCoord.lat.toFixed(5)}-${directCoord.lon.toFixed(5)}`,
        label: `Coordinates (${directCoord.lat.toFixed(4)}, ${directCoord.lon.toFixed(4)})`,
        subtitle: 'Direct WGS84 Coordinate Input',
        coord: directCoord,
        provenance: 'real-provider',
        providerLabel: 'Direct WGS84 Coordinates',
      },
    ];
  }

  // Primary: Photon Komoot (OSM-backed geocoder, CORS enabled)
  try {
    const res = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(trimmed)}&limit=6&lang=en`,
      {signal},
    );
    if (res.ok) {
      const data = (await res.json()) as {
        features?: Array<{
          geometry?: {coordinates?: [number, number]};
          properties?: {
            osm_id?: number;
            name?: string;
            city?: string;
            state?: string;
            country?: string;
            osm_value?: string;
          };
        }>;
      };
      const items = (data.features ?? [])
        .map((f, idx): GeocodeSearchResult | null => {
          const coords = f.geometry?.coordinates;
          if (!coords || coords.length < 2) return null;
          const [lon, lat] = coords;
          const p = f.properties ?? {};
          const title = p.name || p.city || p.state || trimmed;
          const subParts = [p.city !== title ? p.city : undefined, p.state, p.country].filter(
            Boolean,
          );
          return {
            id: `photon-${p.osm_id ?? idx}-${lat.toFixed(4)}`,
            label: title,
            subtitle: subParts.join(', ') || p.osm_value || 'OpenStreetMap Place',
            coord: {lat, lon, heightM: 10},
            provenance: 'open-source',
            providerLabel: 'Photon / OpenStreetMap',
          };
        })
        .filter((x): x is GeocodeSearchResult => x !== null);
      if (items.length > 0) return items;
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
  }

  // Secondary: Open-Meteo Geocoding API (CORS enabled)
  try {
    const res = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(trimmed)}&count=6&language=en&format=json`,
      {signal},
    );
    if (res.ok) {
      const data = (await res.json()) as {
        results?: Array<{
          id: number;
          name: string;
          admin1?: string;
          country?: string;
          latitude: number;
          longitude: number;
          elevation?: number;
        }>;
      };
      return (data.results ?? []).map((r) => ({
        id: `om-${r.id}`,
        label: r.name,
        subtitle: [r.admin1, r.country].filter(Boolean).join(', ') || 'Global Gazetteer',
        coord: {
          lat: r.latitude,
          lon: r.longitude,
          heightM: Number.isFinite(r.elevation) ? Number(r.elevation) : 10,
        },
        provenance: 'open-source',
        providerLabel: 'Open-Meteo Gazetteer',
      }));
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
  }

  return [];
}

function estimatePolygonArea(ring: Array<[number, number]>): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % ring.length];
    area += x1 * z2 - x2 * z1;
  }
  return Math.abs(area) * 0.5;
}

function parseOsmBuildingHeight(tags: Record<string, string>): {
  heightM: number;
  floors: number;
  heightSource: OsmBuildingFootprint['heightSource'];
} {
  const rawHeight = tags.height ?? tags['building:height'];
  if (rawHeight) {
    const parsed = parseFloat(rawHeight.replace(/[^\d.-]/g, ''));
    if (Number.isFinite(parsed) && parsed > 1.5 && parsed < 900) {
      return {
        heightM: Number(parsed.toFixed(1)),
        floors: Math.max(1, Math.round(parsed / 3.4)),
        heightSource: 'osm-height-tag',
      };
    }
  }

  const rawLevels = Number(tags['building:levels'] ?? tags.levels);
  if (Number.isFinite(rawLevels) && rawLevels > 0 && rawLevels < 200) {
    const floors = Math.round(rawLevels);
    return {
      heightM: Number((floors * 3.45).toFixed(1)),
      floors,
      heightSource: 'osm-levels-tag',
    };
  }

  const bType = (tags.building ?? '').toLowerCase();
  const amenity = (tags.amenity ?? '').toLowerCase();
  if (bType === 'commercial' || bType === 'office' || bType === 'hotel') {
    return {heightM: 18, floors: 5, heightSource: 'tag-estimate'};
  }
  if (bType === 'apartments' || bType === 'residential') {
    return {heightM: 12, floors: 4, heightSource: 'tag-estimate'};
  }
  if (bType === 'industrial' || bType === 'warehouse' || bType === 'hangar') {
    return {heightM: 9.5, floors: 2, heightSource: 'tag-estimate'};
  }
  if (amenity === 'hospital' || amenity === 'university' || bType === 'public' || bType === 'civic') {
    return {heightM: 14, floors: 4, heightSource: 'tag-estimate'};
  }
  return {heightM: 7.2, floors: 2, heightSource: 'tag-estimate'};
}

function classifyBuildingFacade(tags: Record<string, string>, heightM: number): OsmBuildingFootprint['facadeKind'] {
  const b = (tags.building ?? '').toLowerCase();
  const mat = (tags['building:material'] ?? '').toLowerCase();
  if (mat.includes('glass') || heightM >= 22) return 'glass';
  if (mat.includes('brick')) return 'brick';
  if (mat.includes('stone') || b === 'civic' || b === 'public' || b === 'mosque' || b === 'church') {
    return 'limestone';
  }
  if (b === 'industrial' || b === 'warehouse' || mat.includes('metal')) return 'industrial';
  return 'concrete';
}

function roadWidthFromHighway(highway: string): number {
  switch (highway) {
    case 'motorway':
    case 'trunk':
      return 14;
    case 'primary':
      return 11.5;
    case 'secondary':
      return 9.5;
    case 'tertiary':
      return 8;
    case 'residential':
    case 'unclassified':
      return 6;
    case 'service':
      return 4;
    case 'footway':
    case 'path':
    case 'pedestrian':
      return 2.6;
    default:
      return 5.5;
  }
}

function waitWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, {once: true});
  });
}

function readStoredOsmDataset(storageKey: string): OsmDistrictDataset | null {
  const tryRead = (store: Storage | undefined): OsmDistrictDataset | null => {
    if (!store) return null;
    try {
      const raw = store.getItem(storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as OsmDistrictDataset;
      const ageMs = Date.now() - Date.parse(parsed.fetchedAtISO || '');
      if (Number.isFinite(ageMs) && ageMs > OSM_CACHE_TTL_MS) {
        store.removeItem(storageKey);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  };
  return (
    tryRead(typeof sessionStorage !== 'undefined' ? sessionStorage : undefined) ??
    tryRead(typeof localStorage !== 'undefined' ? localStorage : undefined)
  );
}

/**
 * Fetches real OpenStreetMap building footprints, road networks, water features,
 * coastline, and parks around `origin` (~760m x 760m) and projects them into Local ENU meters.
 * Uses memory, sessionStorage, and 24h localStorage caching plus 429 retry to avoid OSM rate limiting.
 */
export async function fetchOsmDistrictData(
  origin: Wgs84Coordinate,
  signal?: AbortSignal,
): Promise<OsmDistrictDataset> {
  const key = anchorCacheKey(origin);
  const memHit = osmCache.get(key);
  if (memHit) return memHit;

  const storageKey = `terranova_osm_v1_${key}`;
  const storedHit = readStoredOsmDataset(storageKey);
  if (storedHit) {
    osmCache.set(key, storedHit);
    return storedHit;
  }

  const existingFlight = osmInFlight.get(key);
  if (existingFlight) {
    return existingFlight;
  }

  const requestPromise = (async (): Promise<OsmDistrictDataset> => {
    // ~760m x 760m bounding box (kept safely under OSM 0.6 element cap)
    const dLat = 0.0034;
    const dLon = 0.0034 / Math.max(0.25, Math.cos((origin.lat * Math.PI) / 180));
    const bbox = `${(origin.lon - dLon).toFixed(5)},${(origin.lat - dLat).toFixed(5)},${(origin.lon + dLon).toFixed(5)},${(origin.lat + dLat).toFixed(5)}`;
    const url = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${bbox}`;

    let res = await fetch(url, {signal});
    if (res.status === 429 || res.status === 503) {
      await waitWithAbort(1500, signal);
      res = await fetch(url, {signal});
    }

    if (!res.ok) {
      throw new Error(`OpenStreetMap API returned HTTP ${res.status}`);
    }

  const raw = (await res.json()) as OsmMapJsonResponse;
  const elements = raw.elements ?? [];

  const nodeMap = new Map<number, {lat: number; lon: number}>();
  for (const el of elements) {
    if (el.type === 'node' && 'lat' in el && 'lon' in el) {
      nodeMap.set(el.id, {lat: el.lat, lon: el.lon});
    }
  }

  const buildings: OsmBuildingFootprint[] = [];
  const roads: OsmRoadSegment[] = [];
  const waterFeatures: OsmWaterFeature[] = [];
  const parks: OsmParkFeature[] = [];

  for (const el of elements) {
    if (el.type !== 'way' || !('nodes' in el) || !el.tags) continue;
    const tags = el.tags;

    const projectNodes = (): Array<{local: [number, number]; lat: number; lon: number}> => {
      const pts: Array<{local: [number, number]; lat: number; lon: number}> = [];
      for (const nid of el.nodes) {
        const nd = nodeMap.get(nid);
        if (!nd) continue;
        const p = wgs84ToThreeLocal({lat: nd.lat, lon: nd.lon, heightM: origin.heightM}, origin);
        pts.push({local: [p.x, p.z], lat: nd.lat, lon: nd.lon});
      }
      return pts;
    };

    if (tags.building) {
      const pts = projectNodes();
      if (pts.length < 3) continue;
      const ring = pts.map((p) => p.local);
      const area = estimatePolygonArea(ring);
      if (area < 9) continue;

      let sx = 0;
      let sz = 0;
      let sLat = 0;
      let sLon = 0;
      for (const p of pts) {
        sx += p.local[0];
        sz += p.local[1];
        sLat += p.lat;
        sLon += p.lon;
      }
      const n = pts.length;
      const {heightM, floors, heightSource} = parseOsmBuildingHeight(tags);
      const cx = sx / n;
      const cz = sz / n;

      // Skip footprints outside +-460m from origin for crisp local scene framing
      if (Math.abs(cx) > 460 || Math.abs(cz) > 460) continue;

      buildings.push({
        id: `osm-bldg-${el.id}`,
        name: tags.name || tags['addr:housename'] || `OSM Building #${el.id}`,
        buildingTag: tags.building,
        heightM,
        heightSource,
        floors,
        facadeKind: classifyBuildingFacade(tags, heightM),
        centroidLocal: [cx, heightM * 0.5, cz],
        centroidWgs84: {lat: sLat / n, lon: sLon / n, heightM: origin.heightM},
        footprintAreaM2: Math.round(area),
        localRing: ring,
      });
    } else if (tags.highway) {
      const hw = tags.highway;
      if (hw === 'steps' || hw === 'cycleway') continue;
      const pts = projectNodes();
      if (pts.length < 2) continue;
      roads.push({
        id: `osm-road-${el.id}`,
        name: tags.name || `OSM ${hw} road`,
        highway: hw,
        widthM: roadWidthFromHighway(hw),
        pointsLocal: pts.map((p) => p.local),
      });
    } else if (
      tags.natural === 'water' ||
      tags.natural === 'coastline' ||
      tags.waterway ||
      tags.landuse === 'reservoir'
    ) {
      const pts = projectNodes();
      if (pts.length < 2) continue;
      const first = el.nodes[0];
      const last = el.nodes[el.nodes.length - 1];
      const isPolygon = first === last && pts.length >= 4 && tags.natural !== 'coastline';
      const kind: OsmWaterFeature['kind'] =
        tags.natural === 'coastline'
          ? 'coastline'
          : tags.waterway
            ? 'waterway'
            : 'waterbody';
      waterFeatures.push({
        id: `osm-water-${el.id}`,
        name: tags.name || (kind === 'coastline' ? 'Coastline' : 'Water Feature'),
        kind,
        isPolygon,
        pointsLocal: pts.map((p) => p.local),
      });
    } else if (
      tags.leisure === 'park' ||
      tags.leisure === 'garden' ||
      tags.landuse === 'forest' ||
      tags.natural === 'wood' ||
      tags.landuse === 'grass' ||
      tags.landuse === 'recreation_ground'
    ) {
      const pts = projectNodes();
      if (pts.length < 3) continue;
      const ring = pts.map((p) => p.local);
      let sx = 0;
      let sz = 0;
      for (const [x, z] of ring) {
        sx += x;
        sz += z;
      }
      parks.push({
        id: `osm-park-${el.id}`,
        name: tags.name || 'Green Space / Park',
        kind: tags.leisure || tags.landuse || tags.natural || 'park',
        pointsLocal: ring,
        centroidLocal: [sx / ring.length, sz / ring.length],
      });
    }
  }

  // Keep up to 1,400 nearest/largest footprints to sustain smooth mid-range laptop framerates
  const sortedBuildings = buildings
    .sort((a, b) => {
      const distA = Math.hypot(a.centroidLocal[0], a.centroidLocal[2]);
      const distB = Math.hypot(b.centroidLocal[0], b.centroidLocal[2]);
      return distA - distB;
    })
    .slice(0, 1400);

  const dataset: OsmDistrictDataset = {
    anchorKey: key,
    fetchedAtISO: new Date().toISOString(),
    provenance: 'open-source',
    providerLabel: 'OpenStreetMap (API v0.6)',
    attributionText: '© OpenStreetMap contributors (ODbL)',
    buildings: sortedBuildings,
    roads,
    waterFeatures,
    parks,
  };

    osmCache.set(key, dataset);
    const serialized = JSON.stringify(dataset);
    try {
      sessionStorage.setItem(storageKey, serialized);
    } catch {
      // Ignore quota limits
    }
    try {
      localStorage.setItem(storageKey, serialized);
    } catch {
      // Ignore quota limits
    }

    return dataset;
  })();

  osmInFlight.set(key, requestPromise);
  try {
    return await requestPromise;
  } finally {
    osmInFlight.delete(key);
  }
}

function loadCorsImage(url: string): Promise<HTMLImageElement> {
  const existing = terrariumImageCache.get(url);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return Promise.resolve(existing);
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      terrariumImageCache.set(url, img);
      resolve(img);
    };
    img.onerror = () => reject(new Error(`Failed to load tile image: ${url}`));
    img.src = url;
  });
}

/**
 * Fetches real elevation data around `origin` from AWS/Mapzen Terrarium RGB elevation tiles
 * (free, CORS-enabled, no API key required) and builds a Local ENU terrain height grid.
 */
export async function fetchTerrariumElevationGrid(
  origin: Wgs84Coordinate,
  halfExtentM = 1100,
  gridSize = 97,
): Promise<DemElevationGrid> {
  const key = `${anchorCacheKey(origin)}-${halfExtentM}-${gridSize}`;
  const cached = demCache.get(key);
  if (cached) return cached;

  const zoom = 13;
  const centerTile = lonLatToTileXY(origin.lon, origin.lat, zoom);
  const centerBounds = tileBoundsWgs84(zoom, centerTile.x, centerTile.y);
  const dLonDeg = (centerBounds.east - centerBounds.west) * 0.5;
  const dLatDeg = (centerBounds.north - centerBounds.south) * 0.5;

  // Determine if our 2.2 km patch spans neighboring tiles (load up to 3x3 neighborhood)
  const tileCoords: Array<{x: number; y: number}> = [];
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      tileCoords.push({x: centerTile.x + dx, y: centerTile.y + dy});
    }
  }

  // Only load tiles actually needed for our bounding box
  const approxDegSpan = halfExtentM / 111000;
  const neededTiles = tileCoords.filter(({x, y}) => {
    const b = tileBoundsWgs84(zoom, x, y);
    return (
      b.east >= origin.lon - approxDegSpan * 1.4 &&
      b.west <= origin.lon + approxDegSpan * 1.4 &&
      b.north >= origin.lat - approxDegSpan * 1.4 &&
      b.south <= origin.lat + approxDegSpan * 1.4
    );
  });

  const tileDataList = await Promise.all(
    neededTiles.map(async ({x, y}) => {
      const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${zoom}/${x}/${y}.png`;
      const img = await loadCorsImage(url);
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, 256, 256).data;
      return {x, y, bounds: tileBoundsWgs84(zoom, x, y), data: imageData};
    }),
  );

  const sampleWgs84Elevation = (latDeg: number, lonDeg: number): number => {
    const tile = tileDataList.find(
      (t) =>
        lonDeg >= t.bounds.west &&
        lonDeg <= t.bounds.east &&
        latDeg >= t.bounds.south &&
        latDeg <= t.bounds.north,
    ) ?? tileDataList[0];

    const {px, py} = lonLatToTilePixel(lonDeg, latDeg, zoom, tile.x, tile.y, 256);
    const ix = Math.max(0, Math.min(254, Math.floor(px)));
    const iy = Math.max(0, Math.min(254, Math.floor(py)));
    const fx = Math.max(0, Math.min(1, px - ix));
    const fy = Math.max(0, Math.min(1, py - iy));

    const readPx = (xIdx: number, yIdx: number) => {
      const off = (yIdx * 256 + xIdx) * 4;
      return terrariumRgbToElevationM(tile.data[off], tile.data[off + 1], tile.data[off + 2]);
    };

    const e00 = readPx(ix, iy);
    const e10 = readPx(ix + 1, iy);
    const e01 = readPx(ix, iy + 1);
    const e11 = readPx(ix + 1, iy + 1);
    const top = e00 * (1 - fx) + e10 * fx;
    const bot = e01 * (1 - fx) + e11 * fx;
    return top * (1 - fy) + bot * fy;
  };

  const originElevationM = sampleWgs84Elevation(origin.lat, origin.lon);
  const elevationsRelM = new Float32Array(gridSize * gridSize);

  const cosLat = Math.max(0.2, Math.cos((origin.lat * Math.PI) / 180));
  const metersPerDegLat = 111132;
  const metersPerDegLon = 111320 * cosLat;

  for (let row = 0; row < gridSize; row++) {
    const northM = halfExtentM - (row / (gridSize - 1)) * (halfExtentM * 2);
    const latDeg = origin.lat + northM / metersPerDegLat;
    for (let col = 0; col < gridSize; col++) {
      const eastM = -halfExtentM + (col / (gridSize - 1)) * (halfExtentM * 2);
      const lonDeg = origin.lon + eastM / metersPerDegLon;
      const absElev = sampleWgs84Elevation(latDeg, lonDeg);
      elevationsRelM[row * gridSize + col] = absElev - originElevationM;
    }
  }

  // Silence unused variable lint if center tile bounds weren't further queried
  void dLonDeg;
  void dLatDeg;

  const grid: DemElevationGrid = {
    anchorKey: anchorCacheKey(origin),
    originElevationM: Number(originElevationM.toFixed(1)),
    halfExtentM,
    gridSize,
    elevationsRelM,
    provenance: 'open-source',
    providerLabel: 'AWS / Mapzen Terrarium DEM (Zoom 13)',
    attributionText: 'Terrain elevation: Mapzen / AWS Open Data (SRTM/ETOPO1)',
  };

  demCache.set(key, grid);
  return grid;
}

/**
 * Samples a pre-fetched DemElevationGrid smoothly at any Local ENU (x = East, z = -North) point.
 */
export function sampleDemGridHeightM(grid: DemElevationGrid, localX: number, localZ: number): number {
  const half = grid.halfExtentM;
  const n = grid.gridSize;
  const northM = -localZ;

  const u = Math.max(0, Math.min(1, (localX + half) / (half * 2)));
  const v = Math.max(0, Math.min(1, (half - northM) / (half * 2)));

  const fc = u * (n - 1);
  const fr = v * (n - 1);
  const c0 = Math.min(n - 2, Math.floor(fc));
  const r0 = Math.min(n - 2, Math.floor(fr));
  const fx = fc - c0;
  const fy = fr - r0;

  const h00 = grid.elevationsRelM[r0 * n + c0];
  const h10 = grid.elevationsRelM[r0 * n + c0 + 1];
  const h01 = grid.elevationsRelM[(r0 + 1) * n + c0];
  const h11 = grid.elevationsRelM[(r0 + 1) * n + c0 + 1];

  const top = h00 * (1 - fx) + h10 * fx;
  const bot = h01 * (1 - fx) + h11 * fx;
  return top * (1 - fy) + bot * fy;
}

export function getEsriSatelliteTileUrl(z: number, x: number, y: number): string {
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
}

export const OPEN_SATELLITE_ATTRIBUTION =
  'Imagery: Esri, Maxar, Earthstar Geographics, and the GIS User Community';
