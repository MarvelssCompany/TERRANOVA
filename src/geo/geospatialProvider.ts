import type {Wgs84Coordinate} from './coordinates';

export type GeospatialProviderKind = 'local-sample' | 'ogc-3d-tiles' | 'cesium-ion-optional';

export interface GeoJsonGeometry {
  type: 'Point' | 'LineString' | 'Polygon' | 'MultiPolygon';
  coordinates: unknown;
}

export interface GeoJsonFeature {
  type: 'Feature';
  id?: string | number;
  properties: Record<string, unknown> | null;
  geometry: GeoJsonGeometry | null;
}

export interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  name?: string;
  features: GeoJsonFeature[];
}

export interface OptionalTileProviderSpec {
  id: string;
  label: string;
  kind: GeospatialProviderKind;
  endpointUrl?: string;
  requiresCredentials: boolean;
}

export interface TerrainSampler {
  sampleElevationM: (localEastM: number, localNorthM: number) => number;
}

export interface GeospatialProvider {
  readonly id: string;
  readonly label: string;
  readonly kind: GeospatialProviderKind;
  readonly isOfflineReady: boolean;
  getTerrainSampler: (origin: Wgs84Coordinate) => TerrainSampler;
  getDistrictGeoJson: (origin: Wgs84Coordinate, anchorId: string) => GeoJsonFeatureCollection;
}

const optionalProviders = new Map<string, OptionalTileProviderSpec>();

/**
 * Registers an external/optional 3D Tiles or terrain provider (e.g., OGC 3D Tiles or Cesium Ion)
 * without requiring API keys during application startup.
 */
export function registerOptionalTileProvider(spec: OptionalTileProviderSpec): void {
  optionalProviders.set(spec.id, spec);
}

export function listOptionalTileProviders(): OptionalTileProviderSpec[] {
  return Array.from(optionalProviders.values());
}
