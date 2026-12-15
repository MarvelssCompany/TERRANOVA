import {Component, useEffect, useState, type ErrorInfo, type ReactNode} from 'react';
import {AttributionOverlay} from './components/AttributionOverlay';
import {BottomControlDock} from './components/BottomControlDock';
import {DataSourcesPanel} from './components/DataSourcesPanel';
import {FeatureInspector} from './components/FeatureInspector';
import {HandControlPanel} from './components/HandControlPanel';
import {TopWorkspaceBar} from './components/TopWorkspaceBar';
import {EarthExplorerViewport} from './earth/EarthExplorerViewport';
import {CitySimulationViewport} from './scene/CitySimulationViewport';
import {useTwinStore} from './store/useTwinStore';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class ViewportErrorBoundary extends Component<{children: ReactNode}, ErrorBoundaryState> {
  override state: ErrorBoundaryState = {hasError: false, message: ''};

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {hasError: true, message: error.message};
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('TERRA NOVA viewport error:', error, info);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-[#0b0f14] p-6 text-center">
          <div className="max-w-md rounded-xl border border-white/10 bg-[#121821] p-6">
            <h2 className="font-display text-lg font-semibold text-slate-100">
              Viewport Initialization Error
            </h2>
            <p className="mt-2 text-xs text-slate-400">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({hasError: false, message: ''})}
              className="mt-4 rounded-md bg-sky-500 px-4 py-1.5 text-xs font-semibold text-slate-950"
            >
              Retry Viewport
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const activeView = useTwinStore((s) => s.activeView);
  const visualizationMode = useTwinStore((s) => s.visualizationMode);
  const setVisualizationMode = useTwinStore((s) => s.setVisualizationMode);
  const googleAttribution = useTwinStore((s) => s.googleAttribution);
  const tiles3DCoverage = useTwinStore((s) => s.tiles3DCoverage);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const showTileDiagnosticBanner =
    activeView === 'city' &&
    visualizationMode !== 'open-data' &&
    (googleAttribution.status === 'error' ||
      (visualizationMode === 'photorealistic-3d' && tiles3DCoverage === 'coarse-terrain'));

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0b0f14] text-slate-100">
      <TopWorkspaceBar />

      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-11 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {showTileDiagnosticBanner && (
        <div className="pointer-events-auto fixed top-13 left-1/2 z-30 flex w-[min(780px,calc(100vw-2rem))] -translate-x-1/2 flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/35 bg-[#161b22]/95 px-3.5 py-2 text-xs text-amber-100 shadow-xl">
          <span className="min-w-0 flex-1 leading-snug">
            {googleAttribution.status === 'error'
              ? googleAttribution.errorMessage
              : 'Only coarse 3D terrain mesh is available for this location in Google Photorealistic 3D Tiles.'}
          </span>
          <button
            type="button"
            onClick={() => setVisualizationMode('open-data')}
            className="shrink-0 rounded-md bg-sky-500 px-3 py-1 text-[11px] font-semibold text-slate-950 transition hover:bg-sky-400"
          >
            Switch to Open Data / Offline
          </button>
        </div>
      )}

      <div className="h-full w-full pt-11">
        <ViewportErrorBoundary key={activeView}>
          {activeView === 'city' ? <CitySimulationViewport /> : <EarthExplorerViewport />}
        </ViewportErrorBoundary>
      </div>

      <HandControlPanel />
      <DataSourcesPanel />
      {activeView === 'city' && <FeatureInspector />}
      <BottomControlDock />
      <AttributionOverlay />
    </main>
  );
}
