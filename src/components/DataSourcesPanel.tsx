import {Database, Globe, KeyRound, Layers, X} from 'lucide-react';
import type {VisualizationMode} from '@/src/providers/geospatialDataTypes';
import {hasConfiguredGoogleMapsApiKey} from '@/src/providers/googleMapsProvider';
import {useTwinStore} from '@/src/store/useTwinStore';

const MODE_LABELS: Record<VisualizationMode, string> = {
  'photorealistic-3d': 'Photorealistic 3D',
  'satellite-2d': 'Satellite 2D',
  'open-data': 'Open Data / Offline',
};

export function DataSourcesPanel() {
  const open = useTwinStore((s) => s.dataSourcesPanelOpen);
  const setOpen = useTwinStore((s) => s.setDataSourcesPanelOpen);
  const visualizationMode = useTwinStore((s) => s.visualizationMode);
  const setVisualizationMode = useTwinStore((s) => s.setVisualizationMode);
  const imageryProvider = useTwinStore((s) => s.imageryProvider);
  const setImageryProvider = useTwinStore((s) => s.setImageryProvider);
  const elevationProvider = useTwinStore((s) => s.elevationProvider);
  const setElevationProvider = useTwinStore((s) => s.setElevationProvider);
  const google2DSatelliteEnabled = useTwinStore((s) => s.google2DSatelliteEnabled);
  const setGoogle2DSatelliteEnabled = useTwinStore((s) => s.setGoogle2DSatelliteEnabled);
  const google3DTilesEnabled = useTwinStore((s) => s.google3DTilesEnabled);
  const setGoogle3DTilesEnabled = useTwinStore((s) => s.setGoogle3DTilesEnabled);
  const showIllustrativeFallback = useTwinStore((s) => s.showIllustrativeFallback);
  const setShowIllustrativeFallback = useTwinStore((s) => s.setShowIllustrativeFallback);
  const osmStatus = useTwinStore((s) => s.osmStatus);
  const osmDataset = useTwinStore((s) => s.osmDataset);
  const osmError = useTwinStore((s) => s.osmError);
  const demStatus = useTwinStore((s) => s.demStatus);
  const demGrid = useTwinStore((s) => s.demGrid);
  const googleAttribution = useTwinStore((s) => s.googleAttribution);
  const tiles3DCoverage = useTwinStore((s) => s.tiles3DCoverage);
  const tiles3DMetrics = useTwinStore((s) => s.tiles3DMetrics);

  if (!open) return null;

  const hasGoogleKey = hasConfiguredGoogleMapsApiKey();

  const coverageBadge =
    tiles3DCoverage === 'high-detail-3d'
      ? {text: 'High Detail 3D', cls: 'bg-emerald-500/15 text-emerald-300'}
      : tiles3DCoverage === 'coarse-terrain'
        ? {text: 'Coarse Terrain Only', cls: 'bg-amber-500/15 text-amber-300'}
        : tiles3DCoverage === 'checking'
          ? {text: 'Checking Coverage...', cls: 'bg-sky-500/15 text-sky-300'}
          : tiles3DCoverage === 'unavailable'
            ? {text: 'Unavailable / Access Denied', cls: 'bg-rose-500/15 text-rose-300'}
            : {text: 'Standby', cls: 'bg-slate-700/60 text-slate-400'};

  return (
    <section
      aria-label="Geospatial Data Sources"
      className="pointer-events-auto fixed top-14 right-4 z-30 max-h-[calc(100vh-8rem)] w-[min(380px,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-white/12 bg-[#0b0f14]/96 p-4 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-sky-400" />
          <h2 className="font-display text-xs font-semibold tracking-wide text-slate-100 uppercase">
            Geospatial Data Sources
          </h2>
        </div>
        <button
          type="button"
          aria-label="Close Data Sources panel"
          onClick={() => setOpen(false)}
          className="rounded p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Mode Selector */}
      <div className="mt-3">
        <div className="mb-1.5 text-[11px] font-semibold text-slate-300">
          Primary Visualization Mode
        </div>
        <div className="grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-white/[0.03] p-1">
          {(['photorealistic-3d', 'satellite-2d', 'open-data'] as VisualizationMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setVisualizationMode(m)}
              className={`rounded px-2 py-1 text-[10px] font-medium transition ${
                visualizationMode === m
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:bg-white/8'
              }`}
            >
              {MODE_LABELS[m]}
            </button>
          ))}
        </div>
      </div>

      {/* 1. Google Maps Platform (Primary Photorealistic 3D / 2D Satellite) */}
      <div className="mt-3 space-y-2 border-t border-white/10 pt-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Globe className="h-3.5 w-3.5 text-sky-400" />
            <span className="text-[11px] font-semibold text-sky-300">
              Google Maps Platform (Map Tiles)
            </span>
          </div>
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
              hasGoogleKey
                ? 'bg-sky-500/20 text-sky-300'
                : 'bg-slate-700/60 text-slate-400'
            }`}
          >
            {hasGoogleKey ? 'Key Configured' : 'No Key'}
          </span>
        </div>

        <div className="rounded-lg border border-white/10 bg-white/[0.03] p-2.5 text-[11px] space-y-2">
          <label className="flex items-center justify-between gap-2">
            <span className="text-slate-200">Photorealistic 3D Tiles (OGC)</span>
            <input
              type="checkbox"
              disabled={!hasGoogleKey}
              checked={google3DTilesEnabled}
              onChange={(e) => setGoogle3DTilesEnabled(e.target.checked)}
              className="accent-sky-400"
            />
          </label>

          <label className="flex items-center justify-between gap-2">
            <span className="text-slate-200">Google Satellite 2D Tiles</span>
            <input
              type="checkbox"
              disabled={!hasGoogleKey}
              checked={google2DSatelliteEnabled}
              onChange={(e) => setGoogle2DSatelliteEnabled(e.target.checked)}
              className="accent-sky-400"
            />
          </label>

          {google3DTilesEnabled && (
            <div className="space-y-1 border-t border-white/5 pt-2 text-[10px]">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">3D Tile Coverage</span>
                <span className={`rounded px-1.5 py-0.5 font-medium ${coverageBadge.cls}`}>
                  {coverageBadge.text}
                </span>
              </div>
              {tiles3DMetrics.visibleTiles > 0 && (
                <div className="flex items-center justify-between text-slate-400 font-mono-tabular">
                  <span>{tiles3DMetrics.visibleTiles} visible tiles</span>
                  <span>
                    {tiles3DMetrics.finestErrorM !== null
                      ? `LOD ${tiles3DMetrics.finestErrorM} m · `
                      : ''}
                    {tiles3DMetrics.gpuBytesMB} MB GPU
                  </span>
                </div>
              )}
            </div>
          )}

          {!hasGoogleKey ? (
            <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-400">
              <KeyRound className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
              <span>
                Set <code className="text-slate-200">VITE_GOOGLE_MAPS_API_KEY</code> in
                environment secrets with Map Tiles API enabled and active billing. Open Data mode
                works without any key.
              </span>
            </p>
          ) : (
            googleAttribution.status === 'error' &&
            googleAttribution.errorMessage && (
              <div className="space-y-1.5 rounded border border-rose-500/30 bg-rose-500/10 p-2 text-[10px] text-rose-200">
                <p>{googleAttribution.errorMessage}</p>
                <button
                  type="button"
                  onClick={() => setVisualizationMode('open-data')}
                  className="rounded bg-white/15 px-2 py-1 font-medium text-white hover:bg-white/25"
                >
                  Switch to Open Data / Offline
                </button>
              </div>
            )
          )}
        </div>
      </div>

      {/* 2. Open Geographic Providers (Zero API Key) */}
      <div className="mt-3 space-y-2 border-t border-white/10 pt-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-emerald-300">
            Open Geographic Providers (No Key Required)
          </span>
          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
            Fallback / Open
          </span>
        </div>

        <div className="rounded-lg border border-white/10 bg-white/[0.03] p-2.5 text-[11px] space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-slate-300">2D Surface Imagery</span>
            <select
              aria-label="Satellite imagery source"
              value={imageryProvider}
              onChange={(e) => {
                const val = e.target.value as typeof imageryProvider;
                if (val === 'google-2d' && !hasGoogleKey) return;
                setImageryProvider(val);
              }}
              className="rounded border border-white/10 bg-[#121821] px-2 py-0.5 text-[11px] text-slate-100"
            >
              <option value="open-satellite">Open Satellite (Esri)</option>
              <option value="google-2d" disabled={!hasGoogleKey}>
                Google Satellite 2D {hasGoogleKey ? '' : '(Key Required)'}
              </option>
              <option value="procedural">Procedural Offline</option>
            </select>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-slate-300">Terrain Elevation</span>
            <select
              aria-label="Terrain elevation source"
              value={elevationProvider}
              onChange={(e) => setElevationProvider(e.target.value as typeof elevationProvider)}
              className="rounded border border-white/10 bg-[#121821] px-2 py-0.5 text-[11px] text-slate-100"
            >
              <option value="open-terrarium">AWS Terrarium DEM</option>
              <option value="procedural">Procedural Fallback</option>
            </select>
          </div>

          <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-white/5">
            <span>OSM Vector Features</span>
            <span>
              {visualizationMode !== 'open-data'
                ? 'Disabled in Google mode'
                : osmStatus === 'ready' && osmDataset
                  ? `${osmDataset.buildings.length} bldgs · ${osmDataset.roads.length} roads`
                  : osmStatus === 'loading'
                    ? 'Fetching OSM...'
                    : 'Offline fallback active'}
            </span>
          </div>
          {osmError && visualizationMode === 'open-data' && (
            <div className="text-[10px] text-amber-300">
              OSM note: {osmError} — displaying local fallback where needed.
            </div>
          )}
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>Terrain Datum</span>
            <span>
              {demStatus === 'ready' && demGrid
                ? `Terrarium (${demGrid.originElevationM} m ASL)`
                : 'Local Procedural DEM'}
            </span>
          </div>
        </div>
      </div>

      {/* 3. Procedural Illustrative Fallback Toggle */}
      <div className="mt-3 border-t border-white/10 pt-3">
        <label className="flex items-center justify-between gap-2 text-[11px]">
          <span className="flex items-center gap-1.5 text-slate-300">
            <Layers className="h-3.5 w-3.5 text-amber-400" />
            <span>Show Procedural Sample District</span>
          </span>
          <input
            type="checkbox"
            checked={showIllustrativeFallback}
            disabled={visualizationMode !== 'open-data'}
            onChange={(e) => setShowIllustrativeFallback(e.target.checked)}
            className="accent-amber-400"
          />
        </label>
        <p className="mt-1 text-[10px] text-slate-500">
          Available in Open Data mode only. Photorealistic 3D mode never substitutes synthetic
          buildings for Google 3D Tiles.
        </p>
      </div>
    </section>
  );
}
