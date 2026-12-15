import {useEffect, useMemo, useState} from 'react';
import {
  Building2,
  Camera,
  ChevronDown,
  ChevronUp,
  Layers,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCw,
  SlidersHorizontal,
  Sun,
  Trash2,
} from 'lucide-react';
import {generateSampleArchitecturalGlbUrl} from '@/src/engine/proceduralGlbBuilder';
import {computeSolarPosition, formatLatLon} from '@/src/geo/coordinates';
import type {
  EditableObjectCategory,
  VisualizationMode,
} from '@/src/providers/geospatialDataTypes';
import {
  CITY_ANCHORS,
  useTwinStore,
  type CameraPreset,
  type QualityPreset,
  type TwinLayers,
} from '@/src/store/useTwinStore';

type DockTab = 'camera' | 'edit' | 'solar' | 'layers' | 'assets';

const VIZ_MODE_TABS: Array<{id: VisualizationMode; label: string}> = [
  {id: 'photorealistic-3d', label: 'Photorealistic 3D'},
  {id: 'satellite-2d', label: 'Satellite 2D'},
  {id: 'open-data', label: 'Open Data'},
];

const CAMERA_TABS: Array<{id: CameraPreset; label: string}> = [
  {id: 'aerial', label: 'Aerial'},
  {id: 'district', label: 'District'},
  {id: 'street', label: 'Street'},
  {id: 'waterfront', label: 'Waterfront'},
  {id: 'topdown', label: 'Top-Down'},
];

const EDIT_TOOLS: Array<{id: EditableObjectCategory; label: string}> = [
  {id: 'building', label: 'Building'},
  {id: 'tree', label: 'Tree'},
  {id: 'road', label: 'Road'},
  {id: 'park', label: 'Park'},
  {id: 'infrastructure', label: 'Infrastructure'},
  {id: 'sensor', label: 'Sensor'},
];

const LAYER_ITEMS: Array<{key: keyof TwinLayers; label: string}> = [
  {key: 'osmBuildings', label: 'OSM Buildings'},
  {key: 'osmRoadsWaterParks', label: 'OSM Roads & Water'},
  {key: 'terrain', label: 'Terrain & Satellite'},
  {key: 'userOverlays', label: 'User Overlays'},
  {key: 'geojson', label: 'GeoJSON'},
  {key: 'coordinateGrid', label: 'ENU Grid'},
];

function formatHour(hour: number): string {
  const h = Math.floor(hour);
  const m = Math.round((hour - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m === 60 ? 0 : m).padStart(2, '0')}`;
}

export function BottomControlDock() {
  const [activeTab, setActiveTab] = useState<DockTab>('camera');
  const [spawningSample, setSpawningSample] = useState(false);

  const activeView = useTwinStore((s) => s.activeView);
  const visualizationMode = useTwinStore((s) => s.visualizationMode);
  const setVisualizationMode = useTwinStore((s) => s.setVisualizationMode);
  const anchor = useTwinStore((s) => s.anchor);
  const setAnchor = useTwinStore((s) => s.setAnchor);
  const liveCameraWgs84 = useTwinStore((s) => s.liveCameraWgs84);
  const cameraPreset = useTwinStore((s) => s.cameraPreset);
  const requestCameraPreset = useTwinStore((s) => s.requestCameraPreset);
  const solarDateISO = useTwinStore((s) => s.solarDateISO);
  const solarHourLocal = useTwinStore((s) => s.solarHourLocal);
  const setSolarDateISO = useTwinStore((s) => s.setSolarDateISO);
  const setSolarHourLocal = useTwinStore((s) => s.setSolarHourLocal);
  const simulationRunning = useTwinStore((s) => s.simulationRunning);
  const toggleSimulationRunning = useTwinStore((s) => s.toggleSimulationRunning);
  const layers = useTwinStore((s) => s.layers);
  const toggleLayer = useTwinStore((s) => s.toggleLayer);
  const qualityPreset = useTwinStore((s) => s.qualityPreset);
  const setQualityPreset = useTwinStore((s) => s.setQualityPreset);
  const importedAssets = useTwinStore((s) => s.importedAssets);
  const addImportedAsset = useTwinStore((s) => s.addImportedAsset);
  const removeImportedAsset = useTwinStore((s) => s.removeImportedAsset);
  const hudCollapsed = useTwinStore((s) => s.hudCollapsed);
  const setHudCollapsed = useTwinStore((s) => s.setHudCollapsed);

  const editingModeEnabled = useTwinStore((s) => s.editingModeEnabled);
  const setEditingModeEnabled = useTwinStore((s) => s.setEditingModeEnabled);
  const activeEditTool = useTwinStore((s) => s.activeEditTool);
  const setActiveEditTool = useTwinStore((s) => s.setActiveEditTool);
  const editableObjects = useTwinStore((s) => s.editableObjects);
  const selectedEditableId = useTwinStore((s) => s.selectedEditableId);
  const updateEditableObject = useTwinStore((s) => s.updateEditableObject);
  const removeEditableObject = useTwinStore((s) => s.removeEditableObject);
  const clearEditableObjects = useTwinStore((s) => s.clearEditableObjects);

  const selectedOverlay = useMemo(
    () => editableObjects.find((o) => o.id === selectedEditableId) ?? null,
    [editableObjects, selectedEditableId],
  );

  const solar = useMemo(
    () => computeSolarPosition(solarDateISO, anchor.lat, anchor.lon, solarHourLocal),
    [solarDateISO, anchor.lat, anchor.lon, solarHourLocal],
  );

  const coords = formatLatLon(liveCameraWgs84.lat, liveCameraWgs84.lon, 4);

  // Keyboard shortcut 'H' to toggle Zen / Cinema mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === 'h' &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLSelectElement)
      ) {
        setHudCollapsed(!hudCollapsed);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hudCollapsed, setHudCollapsed]);

  const handleSpawnSamplePavilion = async () => {
    setSpawningSample(true);
    try {
      const url = await generateSampleArchitecturalGlbUrl();
      addImportedAsset({
        id: `pavilion-${Date.now()}`,
        name: 'Transit Pavilion Proposal (GLB)',
        url,
        position: [18, 0.2, 28],
        rotationY: 0,
        scale: 1,
      });
    } finally {
      setSpawningSample(false);
    }
  };

  return (
    <div className="pointer-events-none fixed bottom-9 left-1/2 z-30 flex w-[min(980px,calc(100vw-1.5rem))] -translate-x-1/2 flex-col items-center">
      {/* Collapse / Expand Toggle */}
      <button
        type="button"
        onClick={() => setHudCollapsed(!hudCollapsed)}
        className="pointer-events-auto mb-1.5 flex items-center gap-1.5 rounded-md border border-white/10 bg-[#0b0f14]/92 px-3 py-1 text-[11px] font-medium text-slate-300 transition hover:text-white"
      >
        {hudCollapsed ? (
          <>
            <ChevronUp className="h-3.5 w-3.5" />
            <span>Show Controls</span>
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5" />
            <span>Hide Controls</span>
          </>
        )}
      </button>

      {/* Main Unified Dock */}
      {!hudCollapsed && (
        <div className="pointer-events-auto w-full rounded-xl border border-white/10 bg-[#0b0f14]/94 p-3 shadow-2xl">
          {/* Header Strip: Mode Switcher + Dock Tabs + Telemetry */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
            {/* 3-Mode Visualization Switch */}
            {activeView === 'city' && (
              <div
                role="group"
                aria-label="Geospatial visualization mode"
                className="flex items-center gap-0.5 rounded-lg border border-white/10 bg-white/[0.04] p-0.5"
              >
                {VIZ_MODE_TABS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setVisualizationMode(m.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition whitespace-nowrap ${
                      visualizationMode === m.id
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            )}

            {/* Segmented Tab Buttons */}
            <div className="flex items-center gap-1 overflow-x-auto">
              <button
                type="button"
                onClick={() => setActiveTab('camera')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap ${
                  activeTab === 'camera'
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Camera</span>
              </button>
              {activeView === 'city' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('edit')}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap ${
                    activeTab === 'edit' || editingModeEnabled
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit Overlay</span>
                  {editableObjects.length > 0 && (
                    <span className="rounded bg-white/10 px-1 text-[10px] tabular-nums">
                      {editableObjects.length}
                    </span>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTab('solar')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap ${
                  activeTab === 'solar'
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                <span>Daylight</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('layers')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap ${
                  activeTab === 'layers'
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Layers</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('assets')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap ${
                  activeTab === 'assets'
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Quality & GLB</span>
              </button>
            </div>

            {/* Unboxed Static Coordinate & Solar Readout */}
            <div className="hidden lg:flex items-center gap-2 text-[11px] text-slate-400 font-mono-tabular">
              <span>{coords.latStr}</span>
              <span aria-hidden="true">·</span>
              <span>{coords.lonStr}</span>
              <span aria-hidden="true">·</span>
              <span>Alt {Math.round(liveCameraWgs84.heightM)} m</span>
              <span aria-hidden="true">·</span>
              <span>Sun {solar.altitudeDeg.toFixed(1)}°</span>
            </div>
          </div>

          {/* Active Tab Content */}
          <div className="pt-2.5">
            {activeTab === 'camera' && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                {activeView === 'city' ? (
                  <>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {CAMERA_TABS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => requestCameraPreset(preset.id)}
                          className={`rounded-md px-3 py-1.5 text-xs font-medium transition whitespace-nowrap ${
                            cameraPreset === preset.id
                              ? 'bg-white text-slate-950'
                              : 'bg-white/6 text-slate-300 hover:bg-white/12'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={toggleSimulationRunning}
                      className="flex items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/10 whitespace-nowrap"
                    >
                      {simulationRunning ? (
                        <>
                          <Pause className="h-3.5 w-3.5 text-amber-400" />
                          <span>Pause Traffic</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5 text-sky-400" />
                          <span>Resume Traffic</span>
                        </>
                      )}
                    </button>
                  </>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {CITY_ANCHORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setAnchor(c)}
                        className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap ${
                          anchor.id === c.id
                            ? 'bg-white text-slate-950'
                            : 'bg-white/6 text-slate-300 hover:bg-white/12'
                        }`}
                      >
                        {c.name.split(' — ')[0]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'edit' && (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingModeEnabled(!editingModeEnabled)}
                      className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                        editingModeEnabled
                          ? 'bg-emerald-500 text-slate-950'
                          : 'border border-white/15 bg-white/8 text-slate-200 hover:bg-white/15'
                      }`}
                    >
                      <Building2 className="h-3.5 w-3.5" />
                      <span>{editingModeEnabled ? 'Placement Active (Click Ground)' : 'Enable Placement Mode'}</span>
                    </button>

                    {EDIT_TOOLS.map((tool) => (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => {
                          setActiveEditTool(tool.id);
                          setEditingModeEnabled(true);
                        }}
                        className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap ${
                          activeEditTool === tool.id
                            ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40'
                            : 'bg-white/6 text-slate-300 hover:bg-white/12'
                        }`}
                      >
                        {tool.label}
                      </button>
                    ))}
                  </div>

                  {editableObjects.length > 0 && (
                    <button
                      type="button"
                      onClick={clearEditableObjects}
                      className="flex items-center gap-1 rounded-md border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Clear Overlays ({editableObjects.length})</span>
                    </button>
                  )}
                </div>

                {selectedOverlay ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-xs">
                    <input
                      type="text"
                      aria-label="Selected overlay name"
                      value={selectedOverlay.name}
                      onChange={(e) =>
                        updateEditableObject(selectedOverlay.id, {name: e.target.value})
                      }
                      className="min-w-[160px] rounded border border-white/10 bg-[#121821] px-2 py-1 text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateEditableObject(selectedOverlay.id, {
                          rotationY: selectedOverlay.rotationY + Math.PI / 4,
                        })
                      }
                      className="flex items-center gap-1 rounded bg-white/8 px-2 py-1 text-slate-200 hover:bg-white/15"
                    >
                      <RotateCw className="h-3 w-3" />
                      <span>Rotate 45°</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateEditableObject(selectedOverlay.id, {
                          scale: selectedOverlay.scale >= 2 ? 0.6 : Number((selectedOverlay.scale + 0.2).toFixed(2)),
                        })
                      }
                      className="rounded bg-white/8 px-2 py-1 text-slate-200 hover:bg-white/15 tabular-nums"
                    >
                      Scale {selectedOverlay.scale.toFixed(1)}×
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateEditableObject(selectedOverlay.id, {
                          localPosition: [
                            selectedOverlay.localPosition[0],
                            selectedOverlay.localPosition[1] + 1,
                            selectedOverlay.localPosition[2],
                          ],
                        })
                      }
                      className="rounded bg-white/8 px-2 py-1 text-slate-200 hover:bg-white/15"
                    >
                      +1 m Y
                    </button>
                    <button
                      type="button"
                      onClick={() => removeEditableObject(selectedOverlay.id)}
                      className="ml-auto rounded bg-rose-500/15 px-2 py-1 text-rose-300 hover:bg-rose-500/25"
                    >
                      Delete
                    </button>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400">
                    Independent TERRA NOVA planning overlay stored locally. Click any terrain or 3D
                    Tiles surface while placement is active to add objects, or click an object to
                    edit.
                  </p>
                )}
              </div>
            )}

            {activeTab === 'solar' && (
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <span>Date</span>
                  <input
                    type="date"
                    value={solarDateISO}
                    onChange={(e) => setSolarDateISO(e.target.value)}
                    className="rounded-md border border-white/10 bg-[#121821] px-2.5 py-1 text-xs text-slate-100 font-mono-tabular focus:border-sky-400 focus:outline-none"
                  />
                </label>

                <div className="flex min-w-[220px] flex-1 items-center gap-3">
                  <span className="text-xs text-slate-300 whitespace-nowrap">Local Time</span>
                  <input
                    type="range"
                    min={5.5}
                    max={20.5}
                    step={0.25}
                    value={solarHourLocal}
                    onChange={(e) => setSolarHourLocal(Number(e.target.value))}
                    className="terra-slider w-full"
                  />
                  <span className="w-12 text-right text-xs font-semibold text-sky-300 font-mono-tabular">
                    {formatHour(solarHourLocal)}
                  </span>
                </div>

                <div className="text-[11px] text-slate-400 font-mono-tabular whitespace-nowrap">
                  Azimuth {solar.azimuthDeg.toFixed(1)}° · Elevation {solar.altitudeDeg.toFixed(1)}°
                </div>
              </div>
            )}

            {activeTab === 'layers' && (
              <div className="flex flex-wrap items-center gap-1.5">
                {LAYER_ITEMS.map((item) => {
                  const active = layers[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => toggleLayer(item.key)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition whitespace-nowrap ${
                        active
                          ? 'bg-sky-500/20 text-sky-200 border border-sky-400/30'
                          : 'bg-white/5 text-slate-400 border border-transparent hover:text-slate-200'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            )}

            {activeTab === 'assets' && (
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-xs text-slate-400">Render Preset:</span>
                  {(['performance', 'balanced', 'high'] as QualityPreset[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setQualityPreset(p)}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium capitalize transition whitespace-nowrap ${
                        qualityPreset === p
                          ? 'bg-white text-slate-950'
                          : 'bg-white/6 text-slate-300 hover:bg-white/12'
                      }`}
                    >
                      {p === 'high' ? 'High Quality' : p}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={spawningSample}
                    onClick={handleSpawnSamplePavilion}
                    className="flex items-center gap-1.5 rounded-md bg-sky-500/20 px-3 py-1.5 text-xs font-medium text-sky-200 transition hover:bg-sky-500/30 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{spawningSample ? 'Building GLB...' : 'Add Sample Pavilion GLB'}</span>
                  </button>

                  {importedAssets.map((asset) => (
                    <div
                      key={asset.id}
                      className="flex items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-200"
                    >
                      <span className="max-w-[140px] truncate">{asset.name}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${asset.name}`}
                        onClick={() => removeImportedAsset(asset.id)}
                        className="text-slate-400 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
