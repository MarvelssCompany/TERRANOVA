import {RotateCw, Trash2, X} from 'lucide-react';
import {formatLatLon} from '@/src/geo/coordinates';
import {useTwinStore} from '@/src/store/useTwinStore';

export function FeatureInspector() {
  const inspectedFeature = useTwinStore((s) => s.inspectedFeature);
  const setInspectedFeature = useTwinStore((s) => s.setInspectedFeature);
  const importedAssets = useTwinStore((s) => s.importedAssets);
  const updateImportedAssetTransform = useTwinStore((s) => s.updateImportedAssetTransform);
  const removeImportedAsset = useTwinStore((s) => s.removeImportedAsset);
  const editableObjects = useTwinStore((s) => s.editableObjects);
  const updateEditableObject = useTwinStore((s) => s.updateEditableObject);
  const removeEditableObject = useTwinStore((s) => s.removeEditableObject);

  if (!inspectedFeature) return null;

  const formatted = formatLatLon(inspectedFeature.wgs84.lat, inspectedFeature.wgs84.lon, 5);
  const importedMatch =
    inspectedFeature.category === 'imported'
      ? importedAssets.find((a) => a.id === inspectedFeature.id)
      : undefined;
  const overlayMatch =
    inspectedFeature.category === 'user-overlay'
      ? editableObjects.find((o) => o.id === inspectedFeature.id)
      : undefined;

  const provenanceLabel =
    inspectedFeature.provenance === 'real-provider'
      ? {text: 'Real Provider Data', cls: 'bg-sky-500/20 text-sky-300 border-sky-400/30'}
      : inspectedFeature.provenance === 'open-source'
        ? {text: 'Open-Source Geographic Data', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'}
        : inspectedFeature.provenance === 'user-imported'
          ? {text: 'User Overlay / Imported Data', cls: 'bg-violet-500/15 text-violet-200 border-violet-400/30'}
          : {text: 'Procedural Illustrative Fallback', cls: 'bg-amber-500/15 text-amber-300 border-amber-400/30'};

  return (
    <aside className="pointer-events-auto absolute top-14 right-4 z-20 w-[min(320px,calc(100vw-2rem))] rounded-xl border border-white/10 bg-[#0b0f14]/94 p-4 shadow-2xl">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${provenanceLabel.cls}`}>
              {provenanceLabel.text}
            </span>
          </div>
          <h2 className="mt-1.5 truncate font-display text-sm font-semibold text-slate-100">
            {inspectedFeature.title}
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">{inspectedFeature.subtitle}</p>
        </div>
        <button
          type="button"
          aria-label="Close inspector"
          onClick={() => setInspectedFeature(null)}
          className="rounded p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 border-t border-white/10 pt-2.5 text-[11px] text-slate-400 font-mono-tabular">
        <div>
          WGS84: {formatted.latStr} · {formatted.lonStr}
        </div>
        <div className="mt-0.5">
          ENU (m): E {inspectedFeature.localPosition[0].toFixed(1)} · N{' '}
          {(-inspectedFeature.localPosition[2]).toFixed(1)}
        </div>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
        {inspectedFeature.metrics.map((m) => (
          <div key={m.label}>
            <dt className="text-[11px] text-slate-400">{m.label}</dt>
            <dd className="text-xs font-semibold text-slate-100 tabular-nums">{m.value}</dd>
          </div>
        ))}
      </dl>

      {importedMatch && (
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-3">
          <button
            type="button"
            onClick={() =>
              updateImportedAssetTransform(importedMatch.id, {
                rotationY: importedMatch.rotationY + Math.PI / 4,
              })
            }
            className="flex items-center gap-1.5 rounded-md bg-white/8 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/15"
          >
            <RotateCw className="h-3.5 w-3.5" />
            <span>Rotate 45°</span>
          </button>

          <button
            type="button"
            onClick={() =>
              updateImportedAssetTransform(importedMatch.id, {
                scale: importedMatch.scale >= 1.5 ? 0.75 : importedMatch.scale + 0.25,
              })
            }
            className="rounded-md bg-white/8 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/15 tabular-nums"
          >
            Scale {importedMatch.scale.toFixed(2)}×
          </button>

          <button
            type="button"
            onClick={() => removeImportedAsset(importedMatch.id)}
            className="rounded-md bg-rose-500/15 p-1.5 text-rose-300 transition hover:bg-rose-500/25"
            aria-label="Remove imported asset"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {overlayMatch && (
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-3">
          <button
            type="button"
            onClick={() =>
              updateEditableObject(overlayMatch.id, {
                rotationY: overlayMatch.rotationY + Math.PI / 4,
              })
            }
            className="flex items-center gap-1.5 rounded-md bg-white/8 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/15"
          >
            <RotateCw className="h-3.5 w-3.5" />
            <span>Rotate 45°</span>
          </button>

          <button
            type="button"
            onClick={() =>
              updateEditableObject(overlayMatch.id, {
                scale:
                  overlayMatch.scale >= 2.0
                    ? 0.6
                    : Number((overlayMatch.scale + 0.2).toFixed(2)),
              })
            }
            className="rounded-md bg-white/8 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/15 tabular-nums"
          >
            Scale {overlayMatch.scale.toFixed(1)}×
          </button>

          <button
            type="button"
            onClick={() => removeEditableObject(overlayMatch.id)}
            className="rounded-md bg-rose-500/15 p-1.5 text-rose-300 transition hover:bg-rose-500/25"
            aria-label="Remove user overlay"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </aside>
  );
}
