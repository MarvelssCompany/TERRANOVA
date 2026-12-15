import * as THREE from 'three';
import {wgs84ToEcef, type Wgs84Coordinate} from './coordinates';

const DEG_TO_RAD = Math.PI / 180;

export interface SlippyTileCoord {
  z: number;
  x: number;
  y: number;
}

export interface TileGeoBounds {
  north: number;
  south: number;
  west: number;
  east: number;
}

/**
 * Converts WGS84 lon/lat (degrees) to Web Mercator Slippy Tile (x, y) at zoom z.
 */
export function lonLatToTileXY(lonDeg: number, latDeg: number, z: number): SlippyTileCoord {
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, latDeg));
  const n = Math.pow(2, z);
  const x = Math.floor(((lonDeg + 180) / 360) * n);
  const latRad = clampedLat * DEG_TO_RAD;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n,
  );
  return {
    z,
    x: ((x % n) + n) % n,
    y: Math.max(0, Math.min(n - 1, y)),
  };
}

/**
 * Converts a Slippy Tile (z, x, y) back to its WGS84 bounding box (degrees).
 */
export function tileBoundsWgs84(z: number, x: number, y: number): TileGeoBounds {
  const n = Math.pow(2, z);
  const west = (x / n) * 360 - 180;
  const east = ((x + 1) / n) * 360 - 180;
  const northRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n)));
  const southRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 1)) / n)));
  return {
    north: (northRad * 180) / Math.PI,
    south: (southRad * 180) / Math.PI,
    west,
    east,
  };
}

/**
 * Fractional pixel coordinate (px, py in [0..tileSize]) inside Slippy tile (z, x, y) for a WGS84 point.
 */
export function lonLatToTilePixel(
  lonDeg: number,
  latDeg: number,
  z: number,
  tileX: number,
  tileY: number,
  tileSize = 256,
): {px: number; py: number} {
  const n = Math.pow(2, z);
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, latDeg));
  const latRad = clampedLat * DEG_TO_RAD;
  const exactX = ((lonDeg + 180) / 360) * n;
  const exactY =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return {
    px: (exactX - tileX) * tileSize,
    py: (exactY - tileY) * tileSize,
  };
}

/**
 * Decodes AWS/Mapzen Terrarium RGB elevation value to meters above sea level.
 */
export function terrariumRgbToElevationM(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

/**
 * Builds an exact 4x4 Matrix transforming WGS84 ECEF coordinates (meters)
 * into TERRA NOVA's Local ENU Three.js world (+X = East, +Y = Up, -Z = North)
 * anchored at `origin`. Used to align ECEF OGC 3D Tiles without Float32 jitter.
 */
export function buildEcefToThreeLocalMatrix(origin: Wgs84Coordinate): THREE.Matrix4 {
  const originEcef = wgs84ToEcef(origin);
  const latRad = origin.lat * DEG_TO_RAD;
  const lonRad = origin.lon * DEG_TO_RAD;
  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const sinLon = Math.sin(lonRad);
  const cosLon = Math.cos(lonRad);

  // Local Three.js basis axes expressed in ECEF:
  // X_local = East  = (-sinLon, cosLon, 0)
  // Y_local = Up    = (cosLat*cosLon, cosLat*sinLon, sinLat)
  // Z_local = South = (sinLat*cosLon, sinLat*sinLon, -cosLat)  [since North = -Z_local]
  const rotMat = new THREE.Matrix4().set(
    -sinLon, cosLon, 0, 0,
    cosLat * cosLon, cosLat * sinLon, sinLat, 0,
    sinLat * cosLon, sinLat * sinLon, -cosLat, 0,
    0, 0, 0, 1,
  );

  const transMat = new THREE.Matrix4().makeTranslation(
    -originEcef.x,
    -originEcef.y,
    -originEcef.z,
  );

  return rotMat.multiply(transMat);
}
