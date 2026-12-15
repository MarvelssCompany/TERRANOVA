import {useEffect, useRef, useState} from 'react';
import {
  Building2,
  Database,
  Globe,
  Hand,
  MapPin,
  Search,
  Upload,
} from 'lucide-react';
import {searchOpenLocations} from '@/src/providers/openGeospatialProvider';
import type {GeocodeSearchResult} from '@/src/providers/geospatialDataTypes';
import {CITY_ANCHORS, useTwinStore, type QualityPreset} from '@/src/store/useTwinStore';

const QUALITY_OPTIONS: Array<{value: QualityPreset; label: string}> = [
  {value: 'performance', label: 'Performance'},
  {value: 'balanced', label: 'Balanced'},
  {value: 'high', label: 'High Quality'},
];

export function TopWorkspaceBar() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  const activeView = useTwinStore((s) => s.activeView);
  const setActiveView = useTwinStore((s) => s.setActiveView);
  const anchor = useTwinStore((s) => s.anchor);
  const setAnchor = useTwinStore((s) => s.setAnchor);
  const flyToLocation = useTwinStore((s) => s.flyToLocation);
  const qualityPreset = useTwinStore((s) => s.qualityPreset);
  const setQualityPreset = useTwinStore((s) => s.setQualityPreset);
  const addImportedAsset = useTwinStore((s) => s.addImportedAsset);
  const addCustomGeoJsonDataset = useTwinStore((s) => s.addCustomGeoJsonDataset);

  const handControlOpen = useTwinStore((s) => s.handControlOpen);
  const setHandControlOpen = useTwinStore((s) => s.setHandControlOpen);
  const handControlEnabled = useTwinStore((s) => s.handControlEnabled);

  const dataSourcesPanelOpen = useTwinStore((s) => s.dataSourcesPanelOpen);
  const setDataSourcesPanelOpen = useTwinStore((s) => s.setDataSourcesPanelOpen);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodeSearchResult[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);

  // Close search popover when clicking outside
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const runSearch = async (queryText: string) => {
    const q = queryText.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }

    setSearching(true);
    setSearchOpen(true);

    // Local instant anchor matches
    const lower = q.toLowerCase();
    const localMatches: GeocodeSearchResult[] = CITY_ANCHORS.filter(
      (c) => c.name.toLowerCase().includes(lower) || c.country.toLowerCase().includes(lower),
    ).map((c) => ({
      id: `local-${c.id}`,
      label: c.name,
      subtitle: `${c.country} · Built-in Anchor`,
      coord: {lat: c.lat, lon: c.lon, heightM: c.heightM},
      provenance: 'open-source',
      providerLabel: 'TERRA NOVA Preset',
    }));

    try {
      const remote = await searchOpenLocations(q);
      const combined = [...remote, ...localMatches.filter((l) => remote.length === 0)];
      setSearchResults(combined);
    } catch {
      setSearchResults(localMatches);
    } finally {
      setSearching(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(searchQuery);
  };

  const handleSelectResult = (item: GeocodeSearchResult) => {
    flyToLocation(item.coord, item.label, item.subtitle);
    setSearchOpen(false);
    setSearchQuery('');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.geojson') || lowerName.endsWith('.json')) {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (parsed && parsed.type === 'FeatureCollection' && Array.isArray(parsed.features)) {
          addCustomGeoJsonDataset({
            ...parsed,
            name: parsed.name || file.name.replace(/\.(geo)?json$/i, ''),
          });
          if (activeView !== 'city') {
            setActiveView('city');
          }
        }
      } catch (err) {
        console.error('Invalid GeoJSON file:', err);
      }
      e.target.value = '';
      return;
    }

    const url = URL.createObjectURL(file);
    const id = `glb-${Date.now()}`;
    addImportedAsset({
      id,
      name: file.name.replace(/\.(glb|gltf)$/i, ''),
      url,
      position: [18, 0.2, 28],
      rotationY: 0,
      scale: 1,
    });
    if (activeView !== 'city') {
      setActiveView('city');
    }
    e.target.value = '';
  };

  return (
    <header className="pointer-events-auto absolute top-0 right-0 left-0 z-30 flex items-center justify-between gap-3 border-b border-white/10 bg-[#0b0f14]/94 px-3 py-2 sm:px-5">
      {/* Zone 1: Brand Wordmark */}
      <span className="font-display text-sm font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0 sm:text-base">
        TERRA NOVA
      </span>

      {/* Zone 2: Mode Navigation, Location Search & Anchor */}
      <nav
        aria-label="Workspace navigation"
        className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3"
      >
        <div className="flex items-center rounded-lg bg-white/5 p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveView('city')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition whitespace-nowrap shrink-0 ${
              activeView === 'city'
                ? 'bg-sky-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">City Twin</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveView('earth')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition whitespace-nowrap shrink-0 ${
              activeView === 'earth'
                ? 'bg-sky-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Earth Explorer</span>
          </button>
        </div>

        {/* Real-world Location Search */}
        <div ref={searchWrapRef} className="relative min-w-[140px] max-w-[260px] flex-1">
          <form
            onSubmit={handleSearchSubmit}
            className="flex items-center gap-1.5 rounded-md border border-white/10 bg-[#121821] px-2.5 py-1 focus-within:border-sky-400"
          >
            <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <input
              type="text"
              aria-label="Search real location or lat, lon"
              value={searchQuery}
              onFocus={() => {
                if (searchResults.length > 0) setSearchOpen(true);
              }}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search place or lat, lon..."
              className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
          </form>

          {searchOpen && (
            <div className="absolute top-full left-0 z-50 mt-1.5 w-[min(320px,85vw)] rounded-lg border border-white/12 bg-[#0d1219] p-1.5 shadow-2xl">
              {searching ? (
                <div className="px-2.5 py-2 text-xs text-slate-400">Searching real locations...</div>
              ) : searchResults.length === 0 ? (
                <div className="px-2.5 py-2 text-xs text-slate-400">
                  No matches found. Try a city name or &quot;lat, lon&quot;.
                </div>
              ) : (
                <ul className="max-h-60 overflow-y-auto divide-y divide-white/5">
                  {searchResults.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectResult(item)}
                        className="flex w-full items-start gap-2 rounded px-2.5 py-1.5 text-left transition hover:bg-white/8"
                      >
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-slate-100">
                            {item.label}
                          </div>
                          <div className="truncate text-[10px] text-slate-400">
                            {item.subtitle} · {item.coord.lat.toFixed(4)}, {item.coord.lon.toFixed(4)}
                          </div>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Preset Anchor Selector */}
        <label className="hidden lg:flex items-center gap-1.5 text-xs text-slate-400 shrink-0">
          <select
            aria-label="Geographic anchor city"
            value={CITY_ANCHORS.some((c) => c.id === anchor.id) ? anchor.id : 'custom'}
            onChange={(e) => {
              const found = CITY_ANCHORS.find((c) => c.id === e.target.value);
              if (found) setAnchor(found);
            }}
            className="max-w-[205px] truncate rounded-md border border-white/10 bg-[#121821] px-2 py-1 text-xs font-medium text-slate-100 focus:border-sky-400 focus:outline-none"
          >
            {!CITY_ANCHORS.some((c) => c.id === anchor.id) && (
              <option value="custom">{anchor.name}</option>
            )}
            {CITY_ANCHORS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        {/* Quality Preset */}
        <label className="hidden xl:flex items-center gap-1.5 text-xs text-slate-400 shrink-0">
          <select
            aria-label="Rendering quality preset"
            value={qualityPreset}
            onChange={(e) => setQualityPreset(e.target.value as QualityPreset)}
            className="rounded-md border border-white/10 bg-[#121821] px-2 py-1 text-xs font-medium text-slate-100 focus:border-sky-400 focus:outline-none"
          >
            {QUALITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </nav>

      {/* Zone 3: Hand Control, Data Sources & File Import */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setHandControlOpen(!handControlOpen)}
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition whitespace-nowrap shrink-0 ${
            handControlEnabled || handControlOpen
              ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
              : 'border-white/15 bg-white/8 text-slate-100 hover:bg-white/15'
          }`}
        >
          <Hand className="h-3.5 w-3.5 text-sky-400" />
          <span>Hand Control</span>
        </button>

        <button
          type="button"
          onClick={() => setDataSourcesPanelOpen(!dataSourcesPanelOpen)}
          className={`hidden md:flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition whitespace-nowrap shrink-0 ${
            dataSourcesPanelOpen
              ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
              : 'border-white/15 bg-white/8 text-slate-100 hover:bg-white/15'
          }`}
        >
          <Database className="h-3.5 w-3.5 text-emerald-400" />
          <span>Data Sources</span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".glb,.gltf,.geojson,.json"
          onChange={handleFileUpload}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/8 px-2.5 py-1 text-xs font-medium text-slate-100 transition hover:bg-white/15 whitespace-nowrap shrink-0"
        >
          <Upload className="h-3.5 w-3.5 text-sky-400" />
          <span className="hidden sm:inline">Import GLB / GeoJSON</span>
        </button>
      </div>
    </header>
  );
}
