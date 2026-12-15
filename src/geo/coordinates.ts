import * as THREE from 'three';

/**
 * WGS84 Ellipsoid Constants
 */
const WGS84_A = 6378137.0; // Semi-major axis (meters)
const WGS84_F = 1 / 298.257223563; // Flattening
const WGS84_E2 = WGS84_F * (2 - WGS84_F); // First eccentricity squared
const WGS84_B = WGS84_A * (1 - WGS84_F); // Semi-minor axis
const WGS84_EP2 = (WGS84_A * WGS84_A - WGS84_B * WGS84_B) / (WGS84_B * WGS84_B);

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export interface Wgs84Coordinate {
  lat: number; // Decimal degrees (-90 to 90)
  lon: number; // Decimal degrees (-180 to 180)
  heightM: number; // Height above WGS84 ellipsoid / local datum (meters)
}

export interface EcefCoordinate {
  x: number;
  y: number;
  z: number;
}

export interface EnuCoordinate {
  east: number;
  north: number;
  up: number;
}

export interface ThreeLocalCoordinate {
  x: number; // +East (meters)
  y: number; // +Up (meters)
  z: number; // -North / +South (meters, right-handed Y-up)
}

/**
 * Converts WGS84 geodetic coordinates (deg, deg, m) to Cesium-compatible ECEF Cartesian3 (meters).
 */
export function wgs84ToEcef(coord: Wgs84Coordinate): EcefCoordinate {
  const latRad = coord.lat * DEG_TO_RAD;
  const lonRad = coord.lon * DEG_TO_RAD;
  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const sinLon = Math.sin(lonRad);
  const cosLon = Math.cos(lonRad);

  const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
  const x = (N + coord.heightM) * cosLat * cosLon;
  const y = (N + coord.heightM) * cosLat * sinLon;
  const z = (N * (1 - WGS84_E2) + coord.heightM) * sinLat;

  return {x, y, z};
}

/**
 * Converts ECEF Cartesian coordinates (meters) to WGS84 geodetic coordinates using Bowring's method.
 */
export function ecefToWgs84(ecef: EcefCoordinate): Wgs84Coordinate {
  const {x, y, z} = ecef;
  const p = Math.sqrt(x * x + y * y);
  const lon = Math.atan2(y, x);

  if (p < 1e-6) {
    return {
      lat: z >= 0 ? 90 : -90,
      lon: 0,
      heightM: Math.abs(z) - WGS84_B,
    };
  }

  const theta = Math.atan2(z * WGS84_A, p * WGS84_B);
  const sinTheta = Math.sin(theta);
  const cosTheta = Math.cos(theta);

  const lat = Math.atan2(
    z + WGS84_EP2 * WGS84_B * sinTheta * sinTheta * sinTheta,
    p - WGS84_E2 * WGS84_A * cosTheta * cosTheta * cosTheta,
  );

  const sinLat = Math.sin(lat);
  const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
  const heightM = p / Math.cos(lat) - N;

  return {
    lat: lat * RAD_TO_DEG,
    lon: lon * RAD_TO_DEG,
    heightM,
  };
}

/**
 * Converts an ECEF point into a Local Tangent Plane (ENU: East, North, Up)
 * anchored at the given WGS84 origin to avoid Float32 precision jitter in Three.js.
 */
export function ecefToEnu(targetEcef: EcefCoordinate, origin: Wgs84Coordinate): EnuCoordinate {
  const originEcef = wgs84ToEcef(origin);
  const dx = targetEcef.x - originEcef.x;
  const dy = targetEcef.y - originEcef.y;
  const dz = targetEcef.z - originEcef.z;

  const latRad = origin.lat * DEG_TO_RAD;
  const lonRad = origin.lon * DEG_TO_RAD;
  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const sinLon = Math.sin(lonRad);
  const cosLon = Math.cos(lonRad);

  const east = -sinLon * dx + cosLon * dy;
  const north = -sinLat * cosLon * dx - sinLat * sinLon * dy + cosLat * dz;
  const up = cosLat * cosLon * dx + cosLat * sinLon * dy + sinLat * dz;

  return {east, north, up};
}

/**
 * Converts Local ENU offsets (meters) back to ECEF Cartesian coordinates (meters).
 */
export function enuToEcef(enu: EnuCoordinate, origin: Wgs84Coordinate): EcefCoordinate {
  const originEcef = wgs84ToEcef(origin);
  const latRad = origin.lat * DEG_TO_RAD;
  const lonRad = origin.lon * DEG_TO_RAD;
  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const sinLon = Math.sin(lonRad);
  const cosLon = Math.cos(lonRad);

  const dx = -sinLon * enu.east - sinLat * cosLon * enu.north + cosLat * cosLon * enu.up;
  const dy = cosLon * enu.east - sinLat * sinLon * enu.north + cosLat * sinLon * enu.up;
  const dz = cosLat * enu.north + sinLat * enu.up;

  return {
    x: originEcef.x + dx,
    y: originEcef.y + dy,
    z: originEcef.z + dz,
  };
}

/**
 * Maps WGS84 geodetic coordinates to Three.js Local World space (meters).
 * Mapping: Three.js +X = East, +Y = Up, -Z = North (right-handed Y-up).
 */
export function wgs84ToThreeLocal(
  target: Wgs84Coordinate,
  origin: Wgs84Coordinate,
): ThreeLocalCoordinate {
  const targetEcef = wgs84ToEcef(target);
  const enu = ecefToEnu(targetEcef, origin);
  return {
    x: enu.east,
    y: enu.up,
    z: -enu.north,
  };
}

/**
 * Maps Three.js Local World coordinates (meters) back to WGS84 geodetic coordinates.
 */
export function threeLocalToWgs84(
  local: ThreeLocalCoordinate,
  origin: Wgs84Coordinate,
): Wgs84Coordinate {
  const enu: EnuCoordinate = {
    east: local.x,
    north: -local.z,
    up: local.y,
  };
  const ecef = enuToEcef(enu, origin);
  return ecefToWgs84(ecef);
}

/**
 * Formats decimal degrees cleanly with N/S/E/W hemisphere suffix.
 */
export function formatLatLon(lat: number, lon: number, decimals = 5): {latStr: string; lonStr: string} {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lonDir = lon >= 0 ? 'E' : 'W';
  return {
    latStr: `${Math.abs(lat).toFixed(decimals)}° ${latDir}`,
    lonStr: `${Math.abs(lon).toFixed(decimals)}° ${lonDir}`,
  };
}

export interface SolarPositionResult {
  azimuthDeg: number; // 0 = North, 90 = East, 180 = South, 270 = West
  altitudeDeg: number; // Elevation above horizon
  directionThree: THREE.Vector3; // Unit vector pointing toward the sun in Three.js (+X East, +Y Up, -Z North)
  isDaylight: boolean;
  sunColor: THREE.Color;
  sunIntensity: number;
  ambientSkyColor: THREE.Color;
  ambientGroundColor: THREE.Color;
  ambientIntensity: number;
  fogColor: THREE.Color;
}

/**
 * Computes deterministic astronomical solar position (NOAA solar equations)
 * for a given date, latitude, longitude, and local solar-zone hour.
 */
export function computeSolarPosition(
  dateISO: string,
  latDeg: number,
  lonDeg: number,
  hourLocal: number,
): SolarPositionResult {
  const parsed = new Date(`${dateISO}T12:00:00Z`);
  const startOfYear = new Date(Date.UTC(parsed.getUTCFullYear(), 0, 1));
  const dayOfYear = Math.max(
    1,
    Math.min(366, Math.floor((parsed.getTime() - startOfYear.getTime()) / 86400000) + 1),
  );

  // Approximate local standard time meridian from longitude
  const tzOffsetHours = Math.round(lonDeg / 15);
  const lstm = 15 * tzOffsetHours;

  // Fractional year gamma (radians)
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (hourLocal - 12) / 24);

  // Equation of time (minutes)
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  // Solar declination (radians)
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const timeOffset = eqTime + 4 * (lonDeg - lstm);
  const trueSolarTimeMin = hourLocal * 60 + timeOffset;
  const hourAngleDeg = trueSolarTimeMin / 4 - 180;
  const hourAngleRad = hourAngleDeg * DEG_TO_RAD;

  const latRad = latDeg * DEG_TO_RAD;
  const cosZenith = Math.max(
    -1,
    Math.min(
      1,
      Math.sin(latRad) * Math.sin(decl) +
        Math.cos(latRad) * Math.cos(decl) * Math.cos(hourAngleRad),
    ),
  );
  const zenithRad = Math.acos(cosZenith);
  const altitudeDeg = 90 - zenithRad * RAD_TO_DEG;

  const sinZenith = Math.sin(zenithRad);
  let azimuthDeg = 180;
  if (sinZenith > 1e-5) {
    const cosAz = Math.max(
      -1,
      Math.min(
        1,
        (Math.sin(latRad) * cosZenith - Math.sin(decl)) / (Math.cos(latRad) * sinZenith),
      ),
    );
    const azRad = Math.acos(cosAz);
    azimuthDeg = hourAngleDeg > 0 ? (azRad * RAD_TO_DEG + 180) % 360 : (540 - azRad * RAD_TO_DEG) % 360;
  }

  // Convert (azimuthDeg, altitudeDeg) into Three.js direction (+X East, +Y Up, -Z North)
  const altRad = altitudeDeg * DEG_TO_RAD;
  const azClockRad = azimuthDeg * DEG_TO_RAD;
  const cosAlt = Math.cos(altRad);
  const east = cosAlt * Math.sin(azClockRad);
  const north = cosAlt * Math.cos(azClockRad);
  const up = Math.sin(altRad);

  const directionThree = new THREE.Vector3(east, up, -north).normalize();
  const isDaylight = altitudeDeg > -2;

  // Physically inspired solar color temperature & atmospheric falloff by elevation angle
  const elevNorm = THREE.MathUtils.clamp(altitudeDeg / 55, 0, 1);
  const twilightNorm = THREE.MathUtils.clamp((altitudeDeg + 6) / 14, 0, 1);

  const noonSun = new THREE.Color('#fff7eb');
  const goldenSun = new THREE.Color('#ffb26b');
  const duskSun = new THREE.Color('#ff7a45');

  const sunColor = new THREE.Color();
  if (altitudeDeg > 12) {
    sunColor.lerpColors(goldenSun, noonSun, THREE.MathUtils.clamp((altitudeDeg - 12) / 35, 0, 1));
  } else {
    sunColor.lerpColors(duskSun, goldenSun, THREE.MathUtils.clamp((altitudeDeg + 2) / 14, 0, 1));
  }

  const sunIntensity =
    altitudeDeg <= -2 ? 0.08 : THREE.MathUtils.lerp(0.35, 3.1, Math.pow(elevNorm, 0.55));

  const daySky = new THREE.Color('#a7c7e7');
  const goldenSky = new THREE.Color('#7b8fb5');
  const nightSky = new THREE.Color('#131c2e');
  const ambientSkyColor = new THREE.Color()
    .lerpColors(nightSky, goldenSky, twilightNorm)
    .lerp(daySky, elevNorm);

  const dayGround = new THREE.Color('#4a4944');
  const nightGround = new THREE.Color('#12161f');
  const ambientGroundColor = new THREE.Color().lerpColors(nightGround, dayGround, twilightNorm);

  const ambientIntensity = THREE.MathUtils.lerp(0.32, 0.85, twilightNorm);

  const dayFog = new THREE.Color('#cad8e6');
  const goldenFog = new THREE.Color('#c79f85');
  const nightFog = new THREE.Color('#0f1623');
  const fogColor = new THREE.Color()
    .lerpColors(nightFog, goldenFog, twilightNorm)
    .lerp(dayFog, THREE.MathUtils.smoothstep(altitudeDeg, 4, 28));

  return {
    azimuthDeg,
    altitudeDeg,
    directionThree,
    isDaylight,
    sunColor,
    sunIntensity,
    ambientSkyColor,
    ambientGroundColor,
    ambientIntensity,
    fogColor,
  };
}
