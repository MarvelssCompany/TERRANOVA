import type {Wgs84Coordinate} from '@/src/geo/coordinates';

export type ProvenanceKind =
  | 'real-provider'
  | 'open-source'
  | 'user-imported'
  | 'procedural-fallback';

export type VisualizationMode = 'photorealistic-3d' | 'satellite-2d' | 'open-data';

export type CoverageDetailLevel =
  | 'unknown'
  | 'checking'
  | 'high-detail-3d'
  | 'coarse-terrain'
  | 'unavailable';

export type EditableObjectCategory =
  | 'building'
  | 'tree'
  | 'road'
  | 'park'
  | 'infrastructure'
  | 'sensor';

export interface EditableOverlayObject {
  id: string;
  category: EditableObjectCategory;
  name: string;
  localPosition: [number, number, number];
  wgs84: Wgs84Coordinate;
  rotationY: number;
  scale: number;
  createdAtISO: string;
}

export interface GeocodeSearchResult {
  id: string;
  label: string;
  subtitle: string;
  coord: Wgs84Coordinate;
  provenance: ProvenanceKind;
  providerLabel: string;
}

export interface OsmBuildingFootprint {
  id: string;
  name: string;
  buildingTag: string;
  heightM: number;
  heightSource: 'osm-height-tag' | 'osm-levels-tag' | 'tag-estimate';
  floors: number;
  facadeKind: 'glass' | 'concrete' | 'brick' | 'limestone' | 'industrial';
  centroidLocal: [number, number, number];
  centroidWgs84: Wgs84Coordinate;
  footprintAreaM2: number;
  localRing: Array<[number, number]>;
}

export interface OsmRoadSegment {
  id: string;
  name: string;
  highway: string;
  widthM: number;
  pointsLocal: Array<[number, number]>;
}

export interface OsmWaterFeature {
  id: string;
  name: string;
  kind: 'waterbody' | 'waterway' | 'coastline';
  isPolygon: boolean;
  pointsLocal: Array<[number, number]>;
}

export interface OsmParkFeature {
  id: string;
  name: string;
  kind: string;
  pointsLocal: Array<[number, number]>;
  centroidLocal: [number, number];
}

export interface OsmDistrictDataset {
  anchorKey: string;
  fetchedAtISO: string;
  provenance: ProvenanceKind;
  providerLabel: string;
  attributionText: string;
  buildings: OsmBuildingFootprint[];
  roads: OsmRoadSegment[];
  waterFeatures: OsmWaterFeature[];
  parks: OsmParkFeature[];
}

export interface DemElevationGrid {
  anchorKey: string;
  originElevationM: number;
  halfExtentM: number;
  gridSize: number;
  elevationsRelM: Float32Array;
  provenance: ProvenanceKind;
  providerLabel: string;
  attributionText: string;
}

export type ImageryProviderChoice = 'open-satellite' | 'google-2d' | 'procedural';
export type ElevationProviderChoice = 'open-terrarium' | 'procedural';

export interface GoogleAttributionState {
  active: boolean;
  copyrightLine: string;
  status: 'disabled' | 'loading' | 'active' | 'error';
  errorMessage?: string;
}
