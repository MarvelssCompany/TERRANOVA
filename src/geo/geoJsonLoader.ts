import * as THREE from 'three';
import {wgs84ToThreeLocal, type Wgs84Coordinate} from './coordinates';
import type {GeoJsonFeature, GeoJsonFeatureCollection} from './geospatialProvider';

export interface ParsedGeoJsonBuilding {
  id: string;
  name: string;
  category: 'building' | 'civic' | 'commercial' | 'residential';
  heightM: number;
  floors: number;
  facade: string;
  centroidLocal: [number, number, number];
  centroidWgs84: Wgs84Coordinate;
  footprintAreaM2: number;
  localRings: Array<Array<[number, number]>>; // [x, z] points in Local ENU meters
}

export interface ParsedGeoJsonCollection {
  buildings: ParsedGeoJsonBuilding[];
  sourceName: string;
}

function computePolygonArea(ring: Array<[number, number]>): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % ring.length];
    area += x1 * z2 - x2 * z1;
  }
  return Math.abs(area) * 0.5;
}

function extractRings(feature: GeoJsonFeature): Array<Array<[number, number]>> {
  if (!feature.geometry) return [];
  const {type, coordinates} = feature.geometry;
  if (type === 'Polygon' && Array.isArray(coordinates) && Array.isArray(coordinates[0])) {
    return [coordinates[0] as Array<[number, number]>];
  }
  if (type === 'MultiPolygon' && Array.isArray(coordinates)) {
    const rings: Array<Array<[number, number]>> = [];
    for (const poly of coordinates as Array<Array<Array<[number, number]>>>) {
      if (Array.isArray(poly) && Array.isArray(poly[0])) {
        rings.push(poly[0]);
      }
    }
    return rings;
  }
  return [];
}

/**
 * Projects an RFC 7946 GeoJSON FeatureCollection (WGS84 lon/lat) into Local ENU
 * Three.js meter coordinates relative to the active anchor origin.
 */
export function projectGeoJsonToLocalEnu(
  collection: GeoJsonFeatureCollection,
  origin: Wgs84Coordinate,
): ParsedGeoJsonCollection {
  const buildings: ParsedGeoJsonBuilding[] = [];

  collection.features.forEach((feature, idx) => {
    const lonLatRings = extractRings(feature);
    if (lonLatRings.length === 0) return;

    const props = feature.properties ?? {};
    const rawLevels = Number(props['building:levels'] ?? props.levels ?? props.floors ?? 4);
    const floors = Number.isFinite(rawLevels) && rawLevels > 0 ? Math.round(rawLevels) : 4;
    const rawHeight = Number(props.height ?? props.heightM ?? floors * 3.6);
    const heightM = Number.isFinite(rawHeight) && rawHeight > 1 ? rawHeight : 14.4;

    const localRings: Array<Array<[number, number]>> = [];
    let sumX = 0;
    let sumZ = 0;
    let totalPts = 0;
    let totalLon = 0;
    let totalLat = 0;

    for (const ring of lonLatRings) {
      const projectedRing: Array<[number, number]> = [];
      for (const coord of ring) {
        const lon = Number(coord[0]);
        const lat = Number(coord[1]);
        if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
        const local = wgs84ToThreeLocal({lat, lon, heightM: origin.heightM}, origin);
        projectedRing.push([local.x, local.z]);
        sumX += local.x;
        sumZ += local.z;
        totalLon += lon;
        totalLat += lat;
        totalPts++;
      }
      if (projectedRing.length >= 3) {
        localRings.push(projectedRing);
      }
    }

    if (localRings.length === 0 || totalPts === 0) return;

    const footprintAreaM2 = localRings.reduce((acc, r) => acc + computePolygonArea(r), 0);
    const name = String(props.name ?? props.title ?? `GeoJSON Parcel ${idx + 1}`);
    const facade = String(props.facade ?? props.material ?? 'limestone');
    const rawUse = String(props.use ?? props.building ?? 'building').toLowerCase();
    const category: ParsedGeoJsonBuilding['category'] =
      rawUse.includes('civic') || rawUse.includes('museum') || rawUse.includes('transit')
        ? 'civic'
        : rawUse.includes('commercial') || rawUse.includes('office')
          ? 'commercial'
          : rawUse.includes('res')
            ? 'residential'
            : 'building';

    buildings.push({
      id: String(feature.id ?? `geojson-${idx}`),
      name,
      category,
      heightM: Number(heightM.toFixed(1)),
      floors,
      facade,
      centroidLocal: [sumX / totalPts, heightM * 0.5, sumZ / totalPts],
      centroidWgs84: {
        lat: totalLat / totalPts,
        lon: totalLon / totalPts,
        heightM: origin.heightM,
      },
      footprintAreaM2: Math.round(footprintAreaM2),
      localRings,
    });
  });

  return {
    buildings,
    sourceName: collection.name ?? 'GeoJSON District Layer',
  };
}

/**
 * Builds a beveled Three.js ExtrudeGeometry in Local ENU space from a [x, z] ring.
 * Maps Shape (x, y = -z) and rotates -PI/2 around X so extrusion rises cleanly along +Y.
 */
export function buildExtrudedPolygonGeometry(
  ring: Array<[number, number]>,
  heightM: number,
  bevelSize = 0.25,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  ring.forEach(([x, z], idx) => {
    const sy = -z;
    if (idx === 0) {
      shape.moveTo(x, sy);
    } else {
      shape.lineTo(x, sy);
    }
  });
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(1, heightM),
    bevelEnabled: bevelSize > 0,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 2,
    steps: 1,
  });

  geom.rotateX(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}
