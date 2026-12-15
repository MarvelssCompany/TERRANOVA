import {create} from 'zustand';
import type {Wgs84Coordinate} from '@/src/geo/coordinates';
import type {GeoJsonFeatureCollection} from '@/src/geo/geospatialProvider';
import {
  hasConfiguredGoogleMapsApiKey,
} from '@/src/providers/googleMapsProvider';
import type {
  CoverageDetailLevel,
  DemElevationGrid,
  EditableObjectCategory,
  EditableOverlayObject,
  ElevationProviderChoice,
  GoogleAttributionState,
  ImageryProviderChoice,
  OsmDistrictDataset,
  ProvenanceKind,
  VisualizationMode,
} from '@/src/providers/geospatialDataTypes';

export type TwinViewMode = 'city' | 'earth';
export type QualityPreset = 'performance' | 'balanced' | 'high';
export type CameraPreset = 'aerial' | 'district' | 'street' | 'waterfront' | 'topdown';
export type HandInputMode = 'hybrid' | 'hand-only' | 'mouse-only';
export type CameraPermissionStatus =
  | 'idle'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'unavailable'
  | 'error';
export type HandTrackingStatus =
  | 'inactive'
  | 'loading-model'
  | 'searching'
  | 'tracking'
  | 'paused-fist'
  | 'selection-mode'
  | 'error';

export interface CityAnchor extends Wgs84Coordinate {
  id: string;
  name: string;
  country: string;
  description: string;
  coastalWaterfront: boolean;
  provenance?: ProvenanceKind;
}

export const CITY_ANCHORS: CityAnchor[] = [
  {
    id: 'balikpapan-kalimantan',
    name: 'Balikpapan — East Kalimantan, Indonesia',
    country: 'Indonesia',
    lat: -1.268,
    lon: 116.835,
    heightM: 10,
    description:
      'Coastal harbor and urban hill corridor bordering Balikpapan Bay and Makassar Strait in East Kalimantan.',
    coastalWaterfront: true,
    provenance: 'open-source',
  },
  {
    id: 'balikpapan-center',
    name: 'Balikpapan — Gunung Sari Civic Core',
    country: 'Indonesia',
    lat: -1.2379,
    lon: 116.8529,
    heightM: 22,
    description: 'Inland commercial and residential ridges across central Balikpapan.',
    coastalWaterfront: false,
    provenance: 'open-source',
  },
  {
    id: 'sf-embarcadero',
    name: 'San Francisco — Embarcadero District',
    country: 'United States',
    lat: 37.7955,
    lon: -122.3937,
    heightM: 4,
    description: 'Mixed high-rise financial corridor bordering waterfront promenade and pier basin.',
    coastalWaterfront: true,
    provenance: 'open-source',
  },
  {
    id: 'zurich-limmat',
    name: 'Zurich — Limmatquartier',
    country: 'Switzerland',
    lat: 47.3769,
    lon: 8.5417,
    heightM: 408,
    description: 'Mid-rise European urban fabric with civic plazas, river canal, and tree-lined boulevards.',
    coastalWaterfront: true,
    provenance: 'open-source',
  },
  {
    id: 'tokyo-marunouchi',
    name: 'Tokyo — Marunouchi Precinct',
    country: 'Japan',
    lat: 35.6812,
    lon: 139.7671,
    heightM: 7,
    description: 'High-density transit-oriented commercial blocks with moat waterway and landscaped parkways.',
    coastalWaterfront: true,
    provenance: 'open-source',
  },
  {
    id: 'singapore-marina',
    name: 'Singapore — Marina Bay',
    country: 'Singapore',
    lat: 1.2834,
    lon: 103.8607,
    heightM: 5,
    description: 'Equatorial waterfront district featuring stepped towers, sky-gardens, and bay promenade.',
    coastalWaterfront: true,
    provenance: 'open-source',
  },
  {
    id: 'london-canary',
    name: 'London — Canary Wharf',
    country: 'United Kingdom',
    lat: 51.5054,
    lon: -0.0235,
    heightM: 6,
    description: 'Docklands commercial towers surrounding rectangular dock basins and landscaped parks.',
    coastalWaterfront: true,
    provenance: 'open-source',
  },
];

export interface TwinLayers {
  osmBuildings: boolean;
  osmRoadsWaterParks: boolean;
  buildings: boolean; // Procedural illustrative sample buildings (fallback / optional overlay)
  geojson: boolean;
  terrain: boolean;
  roads: boolean;
  parks: boolean;
  vehicles: boolean;
  pedestrians: boolean;
  water: boolean;
  coordinateGrid: boolean;
  userOverlays: boolean;
}

export interface InspectedFeature {
  id: string;
  category: 'building' | 'park' | 'road' | 'water' | 'imported' | 'tiles3d' | 'user-overlay';
  provenance: ProvenanceKind;
  title: string;
  subtitle: string;
  localPosition: [number, number, number];
  wgs84: Wgs84Coordinate;
  metrics: Array<{label: string; value: string}>;
}

export interface ImportedGlbAsset {
  id: string;
  name: string;
  url: string;
  position: [number, number, number];
  rotationY: number;
  scale: number;
  isBuiltInSample?: boolean;
}

export interface Tiles3DMetrics {
  visibleTiles: number;
  finestErrorM: number | null;
  gpuBytesMB: number;
}

const USER_OVERLAYS_STORAGE_KEY = 'terranova_user_overlays_v1';

function loadSavedEditableObjects(): EditableOverlayObject[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(USER_OVERLAYS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as EditableOverlayObject[]) : [];
  } catch {
    return [];
  }
}

function persistEditableObjects(items: EditableOverlayObject[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(USER_OVERLAYS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

const HAS_GOOGLE_KEY_AT_BOOT = hasConfiguredGoogleMapsApiKey();
const INITIAL_VIZ_MODE: VisualizationMode = HAS_GOOGLE_KEY_AT_BOOT
  ? 'photorealistic-3d'
  : 'open-data';

interface TwinState {
  activeView: TwinViewMode;
  visualizationMode: VisualizationMode;
  qualityPreset: QualityPreset;
  anchor: CityAnchor;
  cameraPreset: CameraPreset;
  cameraRequestNonce: number;
  liveCameraWgs84: Wgs84Coordinate;
  solarDateISO: string;
  solarHourLocal: number;
  simulationRunning: boolean;
  layers: TwinLayers;
  inspectedFeature: InspectedFeature | null;
  importedAssets: ImportedGlbAsset[];
  customGeoJsonDatasets: GeoJsonFeatureCollection[];
  hudCollapsed: boolean;

  // Real-world Geospatial Providers & Provenance
  imageryProvider: ImageryProviderChoice;
  elevationProvider: ElevationProviderChoice;
  google2DSatelliteEnabled: boolean;
  google3DTilesEnabled: boolean;
  showIllustrativeFallback: boolean;
  dataSourcesPanelOpen: boolean;
  tiles3DCoverage: CoverageDetailLevel;
  tiles3DMetrics: Tiles3DMetrics;

  osmDataset: OsmDistrictDataset | null;
  osmStatus: 'idle' | 'loading' | 'ready' | 'offline-fallback';
  osmError: string | null;

  demGrid: DemElevationGrid | null;
  demStatus: 'idle' | 'loading' | 'ready' | 'offline-fallback';

  satelliteStatus: 'idle' | 'loading' | 'ready' | 'offline-fallback';
  satelliteAttribution: string;
  googleAttribution: GoogleAttributionState;

  // TERRA NOVA Independent Overlay Editing Mode
  editingModeEnabled: boolean;
  activeEditTool: EditableObjectCategory;
  editableObjects: EditableOverlayObject[];
  selectedEditableId: string | null;

  // Webcam Hand Gesture Control UI state (discrete status only; zero per-frame React updates)
  handControlOpen: boolean;
  handControlEnabled: boolean;
  handInputMode: HandInputMode;
  handCameraStatus: CameraPermissionStatus;
  handTrackingStatus: HandTrackingStatus;
  activeGestureLabel: string;
  handErrorMessage: string | null;

  setActiveView: (view: TwinViewMode) => void;
  setVisualizationMode: (mode: VisualizationMode) => void;
  setQualityPreset: (preset: QualityPreset) => void;
  setAnchor: (anchor: CityAnchor) => void;
  flyToLocation: (coord: Wgs84Coordinate, label: string, countryOrRegion?: string) => void;
  flyToLocationFromEarth: (coord: Wgs84Coordinate, label: string) => void;
  requestCameraPreset: (preset: CameraPreset) => void;
  setLiveCameraWgs84: (coord: Wgs84Coordinate) => void;
  setSolarDateISO: (dateISO: string) => void;
  setSolarHourLocal: (hour: number) => void;
  toggleSimulationRunning: () => void;
  toggleLayer: (layer: keyof TwinLayers) => void;
  setInspectedFeature: (feature: InspectedFeature | null) => void;
  addImportedAsset: (asset: ImportedGlbAsset) => void;
  removeImportedAsset: (id: string) => void;
  updateImportedAssetTransform: (
    id: string,
    patch: Partial<Pick<ImportedGlbAsset, 'position' | 'rotationY' | 'scale'>>,
  ) => void;
  addCustomGeoJsonDataset: (dataset: GeoJsonFeatureCollection) => void;
  setHudCollapsed: (collapsed: boolean) => void;

  setImageryProvider: (choice: ImageryProviderChoice) => void;
  setElevationProvider: (choice: ElevationProviderChoice) => void;
  setGoogle2DSatelliteEnabled: (enabled: boolean) => void;
  setGoogle3DTilesEnabled: (enabled: boolean) => void;
  setShowIllustrativeFallback: (show: boolean) => void;
  setDataSourcesPanelOpen: (open: boolean) => void;
  setTiles3DCoverage: (coverage: CoverageDetailLevel) => void;
  setTiles3DMetrics: (metrics: Tiles3DMetrics) => void;
  setOsmState: (patch: {
    dataset: OsmDistrictDataset | null;
    status: TwinState['osmStatus'];
    error?: string | null;
  }) => void;
  setDemState: (patch: {grid: DemElevationGrid | null; status: TwinState['demStatus']}) => void;
  setSatelliteState: (patch: {
    status: TwinState['satelliteStatus'];
    attribution: string;
  }) => void;
  setGoogleAttribution: (patch: GoogleAttributionState) => void;

  setEditingModeEnabled: (enabled: boolean) => void;
  setActiveEditTool: (tool: EditableObjectCategory) => void;
  addEditableObject: (obj: EditableOverlayObject) => void;
  updateEditableObject: (
    id: string,
    patch: Partial<Pick<EditableOverlayObject, 'name' | 'localPosition' | 'rotationY' | 'scale'>>,
  ) => void;
  removeEditableObject: (id: string) => void;
  setSelectedEditableId: (id: string | null) => void;
  clearEditableObjects: () => void;

  setHandControlOpen: (open: boolean) => void;
  setHandControlEnabled: (enabled: boolean) => void;
  setHandInputMode: (mode: HandInputMode) => void;
  setHandTelemetry: (patch: {
    cameraStatus?: CameraPermissionStatus;
    trackingStatus?: HandTrackingStatus;
    gestureLabel?: string;
    errorMessage?: string | null;
  }) => void;
}

export const useTwinStore = create<TwinState>((set) => ({
  activeView: 'city',
  visualizationMode: INITIAL_VIZ_MODE,
  qualityPreset: 'balanced',
  anchor: CITY_ANCHORS[0],
  cameraPreset: 'aerial',
  cameraRequestNonce: 0,
  liveCameraWgs84: {
    lat: CITY_ANCHORS[0].lat,
    lon: CITY_ANCHORS[0].lon,
    heightM: 185,
  },
  solarDateISO: '2026-06-21',
  solarHourLocal: 15.25,
  simulationRunning: true,
  layers: {
    osmBuildings: true,
    osmRoadsWaterParks: true,
    buildings: false, // Enabled automatically as fallback when offline/no OSM footprints
    geojson: true,
    terrain: true,
    roads: false, // Illustrative grid hidden when real OSM roads/satellite surface are loaded
    parks: false,
    vehicles: false,
    pedestrians: false,
    water: false,
    coordinateGrid: false,
    userOverlays: true,
  },
  inspectedFeature: null,
  importedAssets: [],
  customGeoJsonDatasets: [],
  hudCollapsed: false,

  imageryProvider: 'open-satellite',
  elevationProvider: 'open-terrarium',
  google2DSatelliteEnabled: false,
  google3DTilesEnabled: INITIAL_VIZ_MODE === 'photorealistic-3d',
  showIllustrativeFallback: false,
  dataSourcesPanelOpen: false,
  tiles3DCoverage: INITIAL_VIZ_MODE === 'photorealistic-3d' ? 'checking' : 'unknown',
  tiles3DMetrics: {
    visibleTiles: 0,
    finestErrorM: null,
    gpuBytesMB: 0,
  },

  osmDataset: null,
  osmStatus: 'loading',
  osmError: null,
  demGrid: null,
  demStatus: 'loading',
  satelliteStatus: 'loading',
  satelliteAttribution: 'Imagery: Esri, Maxar, Earthstar Geographics',
  googleAttribution: {
    active: false,
    copyrightLine: '',
    status: INITIAL_VIZ_MODE === 'photorealistic-3d' ? 'loading' : 'disabled',
  },

  editingModeEnabled: false,
  activeEditTool: 'building',
  editableObjects: loadSavedEditableObjects(),
  selectedEditableId: null,

  handControlOpen: false,
  handControlEnabled: false,
  handInputMode: 'hybrid',
  handCameraStatus: 'idle',
  handTrackingStatus: 'inactive',
  activeGestureLabel: 'Inactive',
  handErrorMessage: null,

  setActiveView: (activeView) => set({activeView}),
  setVisualizationMode: (mode) =>
    set(() => {
      const hasKey = hasConfiguredGoogleMapsApiKey();
      if (mode === 'photorealistic-3d') {
        return {
          visualizationMode: 'photorealistic-3d',
          google3DTilesEnabled: true,
          google2DSatelliteEnabled: false,
          imageryProvider: 'open-satellite',
          showIllustrativeFallback: false,
          tiles3DCoverage: hasKey ? 'checking' : 'unavailable',
          tiles3DMetrics: {visibleTiles: 0, finestErrorM: null, gpuBytesMB: 0},
          googleAttribution: hasKey
            ? {
                active: false,
                copyrightLine: 'Connecting to Google Photorealistic 3D Tiles...',
                status: 'loading',
              }
            : {
                active: false,
                copyrightLine: '',
                status: 'error',
                errorMessage:
                  'Google Maps API key not configured. Configure VITE_GOOGLE_MAPS_API_KEY or switch to Open Data / Offline.',
              },
        };
      }
      if (mode === 'satellite-2d') {
        return {
          visualizationMode: 'satellite-2d',
          google3DTilesEnabled: false,
          google2DSatelliteEnabled: hasKey,
          imageryProvider: hasKey ? 'google-2d' : 'open-satellite',
          showIllustrativeFallback: false,
          tiles3DCoverage: 'unknown',
          tiles3DMetrics: {visibleTiles: 0, finestErrorM: null, gpuBytesMB: 0},
          googleAttribution: hasKey
            ? {
                active: false,
                copyrightLine: 'Loading Google Satellite 2D Tiles...',
                status: 'loading',
              }
            : {
                active: false,
                copyrightLine: '',
                status: 'error',
                errorMessage:
                  'Google Maps API key not configured. Configure VITE_GOOGLE_MAPS_API_KEY or switch to Open Data / Offline.',
              },
        };
      }
      return {
        visualizationMode: 'open-data',
        google3DTilesEnabled: false,
        google2DSatelliteEnabled: false,
        imageryProvider: 'open-satellite',
        tiles3DCoverage: 'unknown',
        tiles3DMetrics: {visibleTiles: 0, finestErrorM: null, gpuBytesMB: 0},
        googleAttribution: {
          active: false,
          copyrightLine: '',
          status: 'disabled',
        },
      };
    }),
  setQualityPreset: (qualityPreset) => set({qualityPreset}),
  setAnchor: (anchor) =>
    set((s) => ({
      anchor,
      inspectedFeature: null,
      cameraRequestNonce: s.cameraRequestNonce + 1,
      liveCameraWgs84: {lat: anchor.lat, lon: anchor.lon, heightM: 185},
      showIllustrativeFallback: false,
      osmStatus: 'loading',
      demStatus: 'loading',
      satelliteStatus: 'loading',
      tiles3DCoverage: s.google3DTilesEnabled ? 'checking' : 'unknown',
      tiles3DMetrics: {visibleTiles: 0, finestErrorM: null, gpuBytesMB: 0},
    })),
  flyToLocation: (coord, label, countryOrRegion = 'Geographic Search') =>
    set((s) => ({
      anchor: {
        id: `loc-${coord.lat.toFixed(4)}-${coord.lon.toFixed(4)}`,
        name: label,
        country: countryOrRegion,
        lat: coord.lat,
        lon: coord.lon,
        heightM: coord.heightM,
        description: `Real-world digital twin centered at ${label}.`,
        coastalWaterfront: true,
        provenance: 'open-source',
      },
      cameraPreset: 'aerial',
      cameraRequestNonce: s.cameraRequestNonce + 1,
      inspectedFeature: null,
      liveCameraWgs84: {lat: coord.lat, lon: coord.lon, heightM: 185},
      showIllustrativeFallback: false,
      osmStatus: 'loading',
      demStatus: 'loading',
      satelliteStatus: 'loading',
      tiles3DCoverage: s.google3DTilesEnabled ? 'checking' : 'unknown',
      tiles3DMetrics: {visibleTiles: 0, finestErrorM: null, gpuBytesMB: 0},
    })),
  flyToLocationFromEarth: (coord, label) =>
    set((s) => ({
      anchor: {
        id: `custom-${coord.lat.toFixed(4)}-${coord.lon.toFixed(4)}`,
        name: label,
        country: 'Geographic Anchor',
        lat: coord.lat,
        lon: coord.lon,
        heightM: coord.heightM,
        description: 'Local ENU digital twin anchored directly from Earth Explorer coordinates.',
        coastalWaterfront: true,
        provenance: 'open-source',
      },
      activeView: 'city',
      cameraPreset: 'aerial',
      cameraRequestNonce: s.cameraRequestNonce + 1,
      inspectedFeature: null,
      showIllustrativeFallback: false,
      osmStatus: 'loading',
      demStatus: 'loading',
      satelliteStatus: 'loading',
      tiles3DCoverage: s.google3DTilesEnabled ? 'checking' : 'unknown',
      tiles3DMetrics: {visibleTiles: 0, finestErrorM: null, gpuBytesMB: 0},
    })),
  requestCameraPreset: (cameraPreset) =>
    set((s) => ({
      cameraPreset,
      cameraRequestNonce: s.cameraRequestNonce + 1,
    })),
  setLiveCameraWgs84: (liveCameraWgs84) => set({liveCameraWgs84}),
  setSolarDateISO: (solarDateISO) => set({solarDateISO}),
  setSolarHourLocal: (solarHourLocal) => set({solarHourLocal}),
  toggleSimulationRunning: () => set((s) => ({simulationRunning: !s.simulationRunning})),
  toggleLayer: (layer) =>
    set((s) => ({
      layers: {...s.layers, [layer]: !s.layers[layer]},
    })),
  setInspectedFeature: (inspectedFeature) => set({inspectedFeature}),
  addImportedAsset: (asset) =>
    set((s) => ({importedAssets: [...s.importedAssets, asset]})),
  removeImportedAsset: (id) =>
    set((s) => {
      const target = s.importedAssets.find((a) => a.id === id);
      if (target && target.url.startsWith('blob:')) {
        URL.revokeObjectURL(target.url);
      }
      return {
        importedAssets: s.importedAssets.filter((a) => a.id !== id),
        inspectedFeature: s.inspectedFeature?.id === id ? null : s.inspectedFeature,
      };
    }),
  updateImportedAssetTransform: (id, patch) =>
    set((s) => ({
      importedAssets: s.importedAssets.map((a) => (a.id === id ? {...a, ...patch} : a)),
    })),
  addCustomGeoJsonDataset: (dataset) =>
    set((s) => ({
      customGeoJsonDatasets: [...s.customGeoJsonDatasets, dataset],
    })),
  setHudCollapsed: (hudCollapsed) => set({hudCollapsed}),

  setImageryProvider: (imageryProvider) =>
    set((s) => {
      if (s.google3DTilesEnabled) {
        return {imageryProvider};
      }
      const nextGoogle2d = imageryProvider === 'google-2d';
      return {
        imageryProvider,
        google2DSatelliteEnabled: nextGoogle2d,
        visualizationMode: nextGoogle2d ? 'satellite-2d' : 'open-data',
      };
    }),
  setElevationProvider: (elevationProvider) => set({elevationProvider}),
  setGoogle2DSatelliteEnabled: (google2DSatelliteEnabled) =>
    set((s) => {
      if (google2DSatelliteEnabled) {
        return {
          visualizationMode: 'satellite-2d',
          google3DTilesEnabled: false,
          google2DSatelliteEnabled: true,
          imageryProvider: 'google-2d',
          tiles3DCoverage: 'unknown',
        };
      }
      return {
        google2DSatelliteEnabled: false,
        imageryProvider: 'open-satellite',
        visualizationMode: s.google3DTilesEnabled ? 'photorealistic-3d' : 'open-data',
      };
    }),
  setGoogle3DTilesEnabled: (google3DTilesEnabled) =>
    set((s) => {
      if (google3DTilesEnabled) {
        return {
          visualizationMode: 'photorealistic-3d',
          google3DTilesEnabled: true,
          google2DSatelliteEnabled: false,
          imageryProvider: 'open-satellite',
          tiles3DCoverage: hasConfiguredGoogleMapsApiKey() ? 'checking' : 'unavailable',
        };
      }
      return {
        google3DTilesEnabled: false,
        tiles3DCoverage: 'unknown',
        tiles3DMetrics: {visibleTiles: 0, finestErrorM: null, gpuBytesMB: 0},
        visualizationMode: s.google2DSatelliteEnabled ? 'satellite-2d' : 'open-data',
      };
    }),
  setShowIllustrativeFallback: (showIllustrativeFallback) => set({showIllustrativeFallback}),
  setDataSourcesPanelOpen: (dataSourcesPanelOpen) => set({dataSourcesPanelOpen}),
  setTiles3DCoverage: (tiles3DCoverage) => set({tiles3DCoverage}),
  setTiles3DMetrics: (tiles3DMetrics) => set({tiles3DMetrics}),
  setOsmState: ({dataset, status, error = null}) =>
    set({
      osmDataset: dataset,
      osmStatus: status,
      osmError: error,
    }),
  setDemState: ({grid, status}) =>
    set({
      demGrid: grid,
      demStatus: status,
    }),
  setSatelliteState: ({status, attribution}) =>
    set({
      satelliteStatus: status,
      satelliteAttribution: attribution,
    }),
  setGoogleAttribution: (googleAttribution) => set({googleAttribution}),

  setEditingModeEnabled: (editingModeEnabled) => set({editingModeEnabled}),
  setActiveEditTool: (activeEditTool) => set({activeEditTool}),
  addEditableObject: (obj) =>
    set((s) => {
      const next = [...s.editableObjects, obj];
      persistEditableObjects(next);
      return {
        editableObjects: next,
        selectedEditableId: obj.id,
      };
    }),
  updateEditableObject: (id, patch) =>
    set((s) => {
      const next = s.editableObjects.map((o) => (o.id === id ? {...o, ...patch} : o));
      persistEditableObjects(next);
      return {editableObjects: next};
    }),
  removeEditableObject: (id) =>
    set((s) => {
      const next = s.editableObjects.filter((o) => o.id !== id);
      persistEditableObjects(next);
      return {
        editableObjects: next,
        selectedEditableId: s.selectedEditableId === id ? null : s.selectedEditableId,
        inspectedFeature: s.inspectedFeature?.id === id ? null : s.inspectedFeature,
      };
    }),
  setSelectedEditableId: (selectedEditableId) => set({selectedEditableId}),
  clearEditableObjects: () =>
    set((s) => {
      persistEditableObjects([]);
      return {
        editableObjects: [],
        selectedEditableId: null,
        inspectedFeature:
          s.inspectedFeature?.category === 'user-overlay' ? null : s.inspectedFeature,
      };
    }),

  setHandControlOpen: (handControlOpen) => set({handControlOpen}),
  setHandControlEnabled: (handControlEnabled) => set({handControlEnabled}),
  setHandInputMode: (handInputMode) => set({handInputMode}),
  setHandTelemetry: (patch) =>
    set((s) => ({
      handCameraStatus: patch.cameraStatus ?? s.handCameraStatus,
      handTrackingStatus: patch.trackingStatus ?? s.handTrackingStatus,
      activeGestureLabel: patch.gestureLabel ?? s.activeGestureLabel,
      handErrorMessage: patch.errorMessage !== undefined ? patch.errorMessage : s.handErrorMessage,
    })),
}));
