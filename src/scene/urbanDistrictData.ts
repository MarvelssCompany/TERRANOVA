import {threeLocalToWgs84, type Wgs84Coordinate} from '@/src/geo/coordinates';
import type {CityAnchor} from '@/src/store/useTwinStore';

export type BuildingArchetype =
  | 'curtain-tower'
  | 'stepped-highrise'
  | 'civic-midrise'
  | 'brick-heritage'
  | 'waterfront-pavilion';

export type FacadeMaterialType =
  | 'blue-glass'
  | 'bronze-glass'
  | 'emerald-glass'
  | 'limestone'
  | 'warm-concrete'
  | 'terracotta-brick';

export interface BuildingSpec {
  id: string;
  name: string;
  archetype: BuildingArchetype;
  facadeMaterial: FacadeMaterialType;
  x: number;
  z: number;
  width: number;
  depth: number;
  heightM: number;
  podiumHeightM: number;
  floors: number;
  rotationY: number;
  hasMechanicalPenthouse: boolean;
  hasVerticalFins: boolean;
  wgs84: Wgs84Coordinate;
}

export interface RoadSegmentSpec {
  id: string;
  x: number;
  z: number;
  length: number;
  width: number;
  orientation: 'east-west' | 'north-south';
  lanes: number;
}

export interface ParkZoneSpec {
  id: string;
  name: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  wgs84: Wgs84Coordinate;
}

export interface TreePlacement {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotationY: number;
  tintHex: string;
}

export interface StreetLampPlacement {
  x: number;
  z: number;
  rotationY: number;
}

export interface BenchPlacement {
  x: number;
  z: number;
  rotationY: number;
}

export interface TrafficRoute {
  axis: 'x' | 'z';
  fixedCoord: number;
  minCoord: number;
  maxCoord: number;
  direction: 1 | -1;
}

export interface UrbanDistrictLayout {
  buildings: BuildingSpec[];
  roads: RoadSegmentSpec[];
  parks: ParkZoneSpec[];
  trees: TreePlacement[];
  lamps: StreetLampPlacement[];
  benches: BenchPlacement[];
  trafficRoutes: TrafficRoute[];
  pedestrianLoops: Array<{x: number; z: number; halfW: number; halfD: number}>;
  waterfrontZ: number;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function hashAnchorId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const TREE_TINTS = ['#3d6b35', '#46763b', '#4f7d3f', '#396234', '#578244', '#4b7338'];

const DISTRICT_NAMES = [
  'Harbor Exchange Tower',
  'Meridian Civic Center',
  'Avenue One Residences',
  'North Pier Atrium',
  'Maritime Plaza',
  'Bayside Research Annex',
  'Foundry Lofts',
  'Veridian Financial House',
  'Quayside Commons',
  'Solstice Terrace',
  'Observatory Annex',
  'Creekside Pavilion',
  'Metropolitan Archive',
  'Embarcadero Chambers',
  'Pacific Timber Hall',
  'Promenade Galleries',
];

/**
 * Generates a real-scale metric urban district layout (1 unit = 1 meter)
 * anchored in Local ENU around the active CityAnchor.
 * Grid spacing: 74m block center-to-center with 14m arterial roadways and 4m sidewalks.
 */
export function generateUrbanDistrictLayout(anchor: CityAnchor): UrbanDistrictLayout {
  const rand = seededRandom(hashAnchorId(anchor.id));

  // Road centers along X and Z (east-west and north-south avenues)
  const avenueCoords = [-148, -74, 0, 74, 148];
  const roads: RoadSegmentSpec[] = [];

  for (let i = 0; i < avenueCoords.length; i++) {
    const c = avenueCoords[i];
    roads.push({
      id: `road-ew-${i}`,
      x: 0,
      z: c,
      length: 440,
      width: c === 0 ? 16 : 13,
      orientation: 'east-west',
      lanes: c === 0 ? 4 : 2,
    });
  }

  for (let i = 0; i < avenueCoords.length; i++) {
    const c = avenueCoords[i];
    // North-south avenues terminate neatly at the waterfront promenade (z = 165)
    roads.push({
      id: `road-ns-${i}`,
      x: c,
      z: -24,
      length: 378,
      width: c === 0 ? 16 : 13,
      orientation: 'north-south',
      lanes: c === 0 ? 4 : 2,
    });
  }

  // City blocks lie between consecutive avenue centers
  const blockCenters = [-111, -37, 37, 111];
  const buildings: BuildingSpec[] = [];
  const parks: ParkZoneSpec[] = [];
  const trees: TreePlacement[] = [];
  const benches: BenchPlacement[] = [];
  const lamps: StreetLampPlacement[] = [];
  const pedestrianLoops: Array<{x: number; z: number; halfW: number; halfD: number}> = [];

  const isHighRiseProfile =
    anchor.id.includes('sf') ||
    anchor.id.includes('tokyo') ||
    anchor.id.includes('singapore') ||
    anchor.id.includes('london');

  let nameCursor = 0;

  for (let bxIdx = 0; bxIdx < blockCenters.length; bxIdx++) {
    for (let bzIdx = 0; bzIdx < blockCenters.length; bzIdx++) {
      const cx = blockCenters[bxIdx];
      const cz = blockCenters[bzIdx];

      // Sidewalk loop around each 56m x 56m urban block
      pedestrianLoops.push({x: cx, z: cz, halfW: 28.2, halfD: 28.2});

      // Streetlights at two corners of each block
      lamps.push({x: cx - 27.5, z: cz - 27.5, rotationY: Math.PI * 0.25});
      lamps.push({x: cx + 27.5, z: cz + 27.5, rotationY: -Math.PI * 0.75});

      // Designate central-south and northwest blocks as landscaped civic parks
      const isCentralPark = (bxIdx === 1 && bzIdx === 2) || (bxIdx === 2 && bzIdx === 1);
      if (isCentralPark) {
        const parkName = bxIdx === 1 ? 'Central Civic Commons' : 'Botanical Promenade Square';
        parks.push({
          id: `park-${bxIdx}-${bzIdx}`,
          name: parkName,
          x: cx,
          z: cz,
          width: 52,
          depth: 52,
          wgs84: threeLocalToWgs84({x: cx, y: 0, z: cz}, anchor),
        });

        // Natural clusters of park trees avoiding central pathways
        for (let t = 0; t < 18; t++) {
          const angle = (t / 18) * Math.PI * 2 + rand() * 0.35;
          const radius = 10 + rand() * 13;
          const tx = cx + Math.cos(angle) * radius;
          const tz = cz + Math.sin(angle) * radius;
          if (Math.abs(tx - cx) < 3.5 || Math.abs(tz - cz) < 3.5) {
            continue;
          }
          trees.push({
            x: tx,
            y: 0.16,
            z: tz,
            scale: 0.85 + rand() * 0.45,
            rotationY: rand() * Math.PI * 2,
            tintHex: TREE_TINTS[Math.floor(rand() * TREE_TINTS.length)],
          });
        }

        // Park benches facing cross-paths
        benches.push({x: cx - 6, z: cz - 3.6, rotationY: 0});
        benches.push({x: cx + 6, z: cz + 3.6, rotationY: Math.PI});
        benches.push({x: cx - 3.6, z: cz + 8, rotationY: Math.PI * 0.5});
        benches.push({x: cx + 3.6, z: cz - 8, rotationY: -Math.PI * 0.5});
        continue;
      }

      // Reserve waterfront row blocks (bzIdx === 3) for local sample GeoJSON landmarks
      // and the local sample GLB Transit Pavilion so nothing overlaps
      if (bzIdx === 3) {
        continue;
      }

      // Otherwise subdivide block into 2 architectural parcels with distinct footprints
      const splitHorizontal = rand() > 0.5;
      const parcelOffsets = splitHorizontal
        ? [
            {dx: 0, dz: -12.5, maxW: 44, maxD: 21},
            {dx: 0, dz: 12.5, maxW: 44, maxD: 21},
          ]
        : [
            {dx: -12.5, dz: 0, maxW: 21, maxD: 44},
            {dx: 12.5, dz: 0, maxW: 21, maxD: 44},
          ];

      for (let pIdx = 0; pIdx < parcelOffsets.length; pIdx++) {
        const parcel = parcelOffsets[pIdx];
        const px = cx + parcel.dx;
        const pz = cz + parcel.dz;

        const width = parcel.maxW * (0.76 + rand() * 0.18);
        const depth = parcel.maxD * (0.76 + rand() * 0.18);

        // Step heights down near the waterfront (z > 80) for realistic urban massing
        const distFromCore = Math.hypot(px, pz + 30);
        const coreBias = Math.max(0.25, 1 - distFromCore / 240);
        const baseFloors = isHighRiseProfile
          ? Math.round(6 + coreBias * 22 * rand() + (rand() > 0.72 ? 12 : 0))
          : Math.round(4 + coreBias * 9 * rand());
        const floors = bzIdx === 3 ? Math.min(baseFloors, 8) : Math.max(3, baseFloors);
        const floorHeight = 3.65;
        const heightM = Number((floors * floorHeight).toFixed(1));
        const podiumHeightM = floors >= 10 ? 7.8 : 4.2;

        let archetype: BuildingArchetype = 'civic-midrise';
        let facadeMaterial: FacadeMaterialType = 'limestone';

        if (bzIdx === 3 && rand() > 0.45) {
          archetype = 'waterfront-pavilion';
          facadeMaterial = rand() > 0.5 ? 'emerald-glass' : 'warm-concrete';
        } else if (floors >= 18) {
          archetype = rand() > 0.45 ? 'stepped-highrise' : 'curtain-tower';
          facadeMaterial =
            rand() > 0.6 ? 'blue-glass' : rand() > 0.3 ? 'bronze-glass' : 'emerald-glass';
        } else if (floors >= 10) {
          archetype = 'curtain-tower';
          facadeMaterial = rand() > 0.45 ? 'blue-glass' : 'warm-concrete';
        } else if (rand() > 0.52) {
          archetype = 'brick-heritage';
          facadeMaterial = 'terracotta-brick';
        } else {
          archetype = 'civic-midrise';
          facadeMaterial = rand() > 0.5 ? 'limestone' : 'warm-concrete';
        }

        const label = DISTRICT_NAMES[nameCursor % DISTRICT_NAMES.length];
        nameCursor++;

        buildings.push({
          id: `bldg-${bxIdx}-${bzIdx}-${pIdx}`,
          name: `${label} ${bxIdx + 1}${String.fromCharCode(65 + bzIdx)}`,
          archetype,
          facadeMaterial,
          x: px,
          z: pz,
          width: Number(width.toFixed(1)),
          depth: Number(depth.toFixed(1)),
          heightM,
          podiumHeightM,
          floors,
          rotationY: 0,
          hasMechanicalPenthouse: floors >= 6,
          hasVerticalFins: archetype === 'curtain-tower' || archetype === 'stepped-highrise',
          wgs84: threeLocalToWgs84({x: px, y: 0, z: pz}, anchor),
        });
      }

      // Street trees along block sidewalks
      const treeSpacing = 18;
      for (let offset = -18; offset <= 18; offset += treeSpacing) {
        trees.push({
          x: cx + offset,
          y: 0.16,
          z: cz - 27.2,
          scale: 0.78 + rand() * 0.25,
          rotationY: rand() * Math.PI * 2,
          tintHex: TREE_TINTS[Math.floor(rand() * TREE_TINTS.length)],
        });
        trees.push({
          x: cx + offset,
          y: 0.16,
          z: cz + 27.2,
          scale: 0.78 + rand() * 0.25,
          rotationY: rand() * Math.PI * 2,
          tintHex: TREE_TINTS[Math.floor(rand() * TREE_TINTS.length)],
        });
      }
    }
  }

  // Waterfront promenade trees & benches overlooking the bay/canal at z = 166
  const waterfrontZ = 166;
  for (let wx = -165; wx <= 165; wx += 22) {
    trees.push({
      x: wx,
      y: 0.18,
      z: waterfrontZ - 4.5,
      scale: 0.9 + rand() * 0.3,
      rotationY: rand() * Math.PI * 2,
      tintHex: TREE_TINTS[Math.floor(rand() * TREE_TINTS.length)],
    });
    benches.push({
      x: wx + 8,
      z: waterfrontZ - 2.2,
      rotationY: Math.PI,
    });
  }

  // Right-hand lane traffic routes along primary avenues
  const trafficRoutes: TrafficRoute[] = [];
  for (const c of avenueCoords) {
    // East-west two-way traffic
    trafficRoutes.push({
      axis: 'x',
      fixedCoord: c + 2.8,
      minCoord: -210,
      maxCoord: 210,
      direction: 1,
    });
    trafficRoutes.push({
      axis: 'x',
      fixedCoord: c - 2.8,
      minCoord: -210,
      maxCoord: 210,
      direction: -1,
    });
    // North-south two-way traffic
    trafficRoutes.push({
      axis: 'z',
      fixedCoord: c - 2.8,
      minCoord: -205,
      maxCoord: 152,
      direction: 1,
    });
    trafficRoutes.push({
      axis: 'z',
      fixedCoord: c + 2.8,
      minCoord: -205,
      maxCoord: 152,
      direction: -1,
    });
  }

  return {
    buildings,
    roads,
    parks,
    trees,
    lamps,
    benches,
    trafficRoutes,
    pedestrianLoops,
    waterfrontZ,
  };
}
