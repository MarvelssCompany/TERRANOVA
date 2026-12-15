import {useTwinStore} from '@/src/store/useTwinStore';

export function AttributionOverlay() {
  const activeView = useTwinStore((s) => s.activeView);
  const visualizationMode = useTwinStore((s) => s.visualizationMode);
  const google2DSatelliteEnabled = useTwinStore((s) => s.google2DSatelliteEnabled);
  const google3DTilesEnabled = useTwinStore((s) => s.google3DTilesEnabled);
  const googleAttribution = useTwinStore((s) => s.googleAttribution);
  const tiles3DCoverage = useTwinStore((s) => s.tiles3DCoverage);
  const satelliteAttribution = useTwinStore((s) => s.satelliteAttribution);
  const satelliteStatus = useTwinStore((s) => s.satelliteStatus);
  const osmStatus = useTwinStore((s) => s.osmStatus);
  const demStatus = useTwinStore((s) => s.demStatus);
  const showIllustrativeFallback = useTwinStore((s) => s.showIllustrativeFallback);
  const customGeoJsonDatasets = useTwinStore((s) => s.customGeoJsonDatasets);
  const importedAssets = useTwinStore((s) => s.importedAssets);
  const editableObjects = useTwinStore((s) => s.editableObjects);

  if (activeView !== 'city') return null;

  const googleActive =
    (google2DSatelliteEnabled || google3DTilesEnabled) && googleAttribution.active;
  const googleErrored =
    visualizationMode !== 'open-data' && googleAttribution.status === 'error';

  const hasUserOverlays =
    customGeoJsonDatasets.length > 0 ||
    importedAssets.some((a) => !a.isBuiltInSample) ||
    editableObjects.length > 0;

  const primaryBadge = googleActive
    ? {text: 'Google Map Tiles', cls: 'bg-sky-500/20 text-sky-300 border-sky-400/30'}
    : googleErrored
      ? {
          text: 'Google Map Tiles Unavailable',
          cls: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
        }
      : visualizationMode === 'photorealistic-3d'
        ? {text: 'Connecting Google 3D Tiles...', cls: 'bg-sky-500/15 text-sky-300 border-sky-400/30'}
        : osmStatus === 'ready' || satelliteStatus === 'ready' || demStatus === 'ready'
          ? {
              text: 'Open-Source Geographic Data',
              cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
            }
          : {
              text: 'Procedural Illustrative Fallback',
              cls: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
            };

  return (
    <div
      role="region"
      aria-label="Map data attribution and provenance"
      className="pointer-events-auto fixed bottom-1.5 left-3 z-20 flex max-w-[calc(100vw-1.5rem)] flex-wrap items-center gap-x-2.5 gap-y-1 rounded-md border border-white/10 bg-[#0b0f14]/90 px-2.5 py-1 text-[10px] text-slate-300"
    >
      <span className={`rounded border px-1.5 py-0.2 font-medium ${primaryBadge.cls}`}>
        {primaryBadge.text}
      </span>

      {google3DTilesEnabled && tiles3DCoverage === 'high-detail-3d' && (
        <span className="rounded border border-emerald-400/30 bg-emerald-500/15 px-1.5 py-0.2 font-medium text-emerald-300">
          High-Detail 3D
        </span>
      )}

      {google3DTilesEnabled && tiles3DCoverage === 'coarse-terrain' && (
        <span className="rounded border border-amber-400/30 bg-amber-500/15 px-1.5 py-0.2 font-medium text-amber-300">
          Coarse 3D Coverage
        </span>
      )}

      {hasUserOverlays && (
        <span className="rounded border border-violet-400/30 bg-violet-500/15 px-1.5 py-0.2 font-medium text-violet-200">
          + User Overlay Data
        </span>
      )}

      {showIllustrativeFallback &&
        visualizationMode === 'open-data' &&
        (osmStatus === 'ready' || googleActive) && (
          <span className="rounded border border-amber-400/30 bg-amber-500/15 px-1.5 py-0.2 font-medium text-amber-200">
            + Illustrative Overlay
          </span>
        )}

      {googleActive ? (
        <div className="flex items-center gap-2">
          {/* Required visible Google brand logo attribution for Map Tiles API */}
          <span
            aria-label="Google"
            className="font-display text-[11px] font-bold tracking-tight text-white"
          >
            Google
          </span>
          <span className="text-slate-300">{googleAttribution.copyrightLine}</span>
        </div>
      ) : googleErrored ? (
        <span className="text-rose-200">
          Map Tiles API blocked (403 / billing required) — switch to Open Data mode
        </span>
      ) : (
        <span className="text-slate-400">
          {[
            visualizationMode === 'open-data' && osmStatus === 'ready'
              ? '© OpenStreetMap contributors'
              : null,
            satelliteAttribution,
            demStatus === 'ready' ? 'Elevation: Mapzen/AWS Terrarium' : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      )}
    </div>
  );
}
