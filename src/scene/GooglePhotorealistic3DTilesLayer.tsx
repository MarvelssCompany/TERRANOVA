import {useEffect, useRef, useState} from 'react';
import {type ThreeEvent, useFrame, useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {TilesRenderer} from '3d-tiles-renderer';
import {GoogleCloudAuthPlugin} from '3d-tiles-renderer/core/plugins';
import {
  GLTFExtensionsPlugin,
  TilesFadePlugin,
  UnloadTilesPlugin,
} from '3d-tiles-renderer/plugins';
import {DRACOLoader} from 'three/examples/jsm/loaders/DRACOLoader.js';
import {threeLocalToWgs84} from '@/src/geo/coordinates';
import {buildEcefToThreeLocalMatrix} from '@/src/geo/slippyTiles';
import {
  formatGoogleTileAttributions,
  formatGoogleTileError,
  getConfiguredGoogleMapsApiKey,
  getGooglePhotorealistic3DRootUrl,
  GOOGLE_MAPS_SOLUTION_ID,
  triggerGoogleQuotaExceededIfMatched,
} from '@/src/providers/googleMapsProvider';
import {useTwinStore, type QualityPreset} from '@/src/store/useTwinStore';

type FetchDataFn = (url: string, options?: RequestInit) => Promise<Response>;

interface TileLike {
  geometricError?: number;
  engineData?: {
    metadata?: {
      asset?: {
        copyright?: string;
      };
    };
  };
}

function getErrorTargetForPreset(preset: QualityPreset): number {
  switch (preset) {
    case 'performance':
      return 16;
    case 'high':
      return 6;
    case 'balanced':
    default:
      return 10;
  }
}

function createGoogleAuthPluginWithSolutionId(
  apiToken: string,
  onHttpDiagnostic: (status: number, body: string) => void,
): GoogleCloudAuthPlugin {
  const plugin = new GoogleCloudAuthPlugin({
    apiToken,
    autoRefreshToken: true,
    useRecommendedSettings: false,
  });
  const typed = plugin as unknown as {fetchData: FetchDataFn};
  const baseFetch = typed.fetchData.bind(plugin);
  let diagnosticCaptured = false;

  typed.fetchData = async (url: string, options?: RequestInit) => {
    const mergedOptions: RequestInit = {
      ...options,
      headers: {
        ...(options?.headers ?? {}),
        'X-Goog-Maps-Solution-ID': GOOGLE_MAPS_SOLUTION_ID,
      },
    };

    try {
      const result = await baseFetch(url, mergedOptions);
      if (result instanceof Response && !result.ok) {
        const bodyText = await result.clone().text().catch(() => result.statusText);
        triggerGoogleQuotaExceededIfMatched(result.status, bodyText);
        onHttpDiagnostic(result.status, bodyText);
      }
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const statusMatch = msg.match(/error code (\d{3})/);
      const status = statusMatch ? Number(statusMatch[1]) : 0;

      if ((status === 403 || status === 429) && !diagnosticCaptured) {
        diagnosticCaptured = true;
        try {
          const probeUrl = new URL(url);
          probeUrl.searchParams.set('key', apiToken);
          const probeRes = await fetch(probeUrl.toString(), {
            headers: {'X-Goog-Maps-Solution-ID': GOOGLE_MAPS_SOLUTION_ID},
          });
          const bodyText = await probeRes.text().catch(() => '');
          triggerGoogleQuotaExceededIfMatched(probeRes.status, bodyText);
          const formatted = formatGoogleTileError(probeRes.status, bodyText);
          onHttpDiagnostic(probeRes.status, formatted);
          throw new Error(formatted);
        } catch (innerErr) {
          if (innerErr instanceof Error && innerErr.message.includes('Map Tiles API')) {
            throw innerErr;
          }
        }
      }

      if (status === 429) {
        triggerGoogleQuotaExceededIfMatched(429, msg);
      }
      throw err;
    }
  };

  return plugin;
}

export function GooglePhotorealistic3DTilesLayer() {
  const anchor = useTwinStore((s) => s.anchor);
  const qualityPreset = useTwinStore((s) => s.qualityPreset);
  const google3DTilesEnabled = useTwinStore((s) => s.google3DTilesEnabled);
  const editingModeEnabled = useTwinStore((s) => s.editingModeEnabled);
  const activeEditTool = useTwinStore((s) => s.activeEditTool);
  const addEditableObject = useTwinStore((s) => s.addEditableObject);
  const setInspectedFeature = useTwinStore((s) => s.setInspectedFeature);
  const setGoogleAttribution = useTwinStore((s) => s.setGoogleAttribution);
  const setTiles3DCoverage = useTwinStore((s) => s.setTiles3DCoverage);
  const setTiles3DMetrics = useTwinStore((s) => s.setTiles3DMetrics);
  const {camera, gl} = useThree();

  const [tilesGroup, setTilesGroup] = useState<THREE.Group | null>(null);
  const tilesRef = useRef<TilesRenderer | null>(null);
  const unloadRef = useRef<UnloadTilesPlugin | null>(null);
  const lastMetricsPushRef = useRef(0);
  const lastCoverageRef = useRef<string>('checking');

  useEffect(() => {
    const apiKey = getConfiguredGoogleMapsApiKey();
    if (!google3DTilesEnabled) {
      return;
    }
    if (!apiKey) {
      setTiles3DCoverage('unavailable');
      setGoogleAttribution({
        active: false,
        copyrightLine: '',
        status: 'error',
        errorMessage:
          'Google Maps API key not configured. Add VITE_GOOGLE_MAPS_API_KEY or switch to Open Data / Offline.',
      });
      return;
    }

    lastCoverageRef.current = 'checking';
    setTiles3DCoverage('checking');
    setTiles3DMetrics({visibleTiles: 0, finestErrorM: null, gpuBytesMB: 0});
    setGoogleAttribution({
      active: false,
      copyrightLine: 'Connecting to Google Photorealistic 3D Tiles...',
      status: 'loading',
    });

    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath('/vendor/draco/');

    const tiles = new TilesRenderer(getGooglePhotorealistic3DRootUrl());
    tiles.errorTarget = getErrorTargetForPreset(qualityPreset);
    tiles.lruCache.minSize = 80;
    tiles.lruCache.maxSize =
      qualityPreset === 'performance' ? 240 : qualityPreset === 'balanced' ? 420 : 650;
    tiles.lruCache.maxBytesSize =
      (qualityPreset === 'performance' ? 180 : qualityPreset === 'balanced' ? 320 : 512) *
      1024 *
      1024;

    let lastHttpErrorMessage = '';
    const authPlugin = createGoogleAuthPluginWithSolutionId(apiKey, (status, message) => {
      if (status === 403 || status === 429) {
        lastHttpErrorMessage = message;
      }
    });

    const gltfPlugin = new GLTFExtensionsPlugin({
      dracoLoader,
      ktxLoader: null,
      autoDispose: false, // Prevents null ktxLoader.dispose() crash in 3d-tiles-renderer 0.5.4
    });

    const fadePlugin = new TilesFadePlugin({
      fadeDuration: 220,
      maximumFadeOutTiles: 40,
    });

    const unloadPlugin = new UnloadTilesPlugin({
      delay: 1200,
      bytesTarget: 160 * 1024 * 1024,
    });

    tiles.registerPlugin(authPlugin);
    tiles.registerPlugin(gltfPlugin);
    tiles.registerPlugin(fadePlugin);
    tiles.registerPlugin(unloadPlugin);

    // Align ECEF OGC 3D Tiles accurately into Local ENU Three.js frame
    tiles.group.matrixAutoUpdate = false;
    tiles.group.matrix.copy(buildEcefToThreeLocalMatrix(anchor));
    tiles.group.matrixWorldNeedsUpdate = true;

    tiles.setCamera(camera);
    tilesRef.current = tiles;
    unloadRef.current = unloadPlugin;
    setTilesGroup(tiles.group);

    const visibleTilesMeta = new Map<TileLike, {copyright: string; geometricError: number}>();
    let lastAttributionText = '';

    const syncAttributionsAndCoverage = () => {
      const copyrights: string[] = [];
      let finestError = Infinity;

      for (const entry of visibleTilesMeta.values()) {
        if (entry.copyright) copyrights.push(entry.copyright);
        if (Number.isFinite(entry.geometricError) && entry.geometricError > 0) {
          finestError = Math.min(finestError, entry.geometricError);
        }
      }

      const next = formatGoogleTileAttributions(copyrights);
      if (next !== lastAttributionText || visibleTilesMeta.size > 0) {
        lastAttributionText = next;
        setGoogleAttribution({
          active: true,
          copyrightLine: next || 'Google Photorealistic 3D Tiles',
          status: 'active',
        });
      }

      if (visibleTilesMeta.size > 0) {
        const nextCoverage = finestError <= 12 ? 'high-detail-3d' : 'coarse-terrain';
        if (lastCoverageRef.current !== nextCoverage) {
          lastCoverageRef.current = nextCoverage;
          setTiles3DCoverage(nextCoverage);
        }
      }
    };

    const onVisibilityChange = (evt: {tile: TileLike; visible: boolean}) => {
      const cp = evt.tile?.engineData?.metadata?.asset?.copyright ?? '';
      const err =
        typeof evt.tile?.geometricError === 'number' ? evt.tile.geometricError : Infinity;
      if (evt.visible) {
        visibleTilesMeta.set(evt.tile, {copyright: cp, geometricError: err});
      } else {
        visibleTilesMeta.delete(evt.tile);
      }
      syncAttributionsAndCoverage();
    };

    const onLoadError = (evt: {error?: Error; url?: string}) => {
      const rawMessage = lastHttpErrorMessage || evt.error?.message || '';
      const displayMsg =
        rawMessage ||
        'Failed to load Google Photorealistic 3D Tiles (verify API key, Map Tiles API enablement, and active billing).';
      console.error('Google Photorealistic 3D Tiles load error:', displayMsg);
      lastCoverageRef.current = 'unavailable';
      setTiles3DCoverage('unavailable');
      setGoogleAttribution({
        active: false,
        copyrightLine: '',
        status: 'error',
        errorMessage: displayMsg,
      });
    };

    tiles.addEventListener('tile-visibility-change', onVisibilityChange as never);
    tiles.addEventListener('load-error', onLoadError as never);

    return () => {
      tiles.removeEventListener('tile-visibility-change', onVisibilityChange as never);
      tiles.removeEventListener('load-error', onLoadError as never);
      setTilesGroup(null);
      tiles.dispose();
      dracoLoader.dispose();
      tilesRef.current = null;
      unloadRef.current = null;
      setTiles3DMetrics({visibleTiles: 0, finestErrorM: null, gpuBytesMB: 0});
      setGoogleAttribution({
        active: false,
        copyrightLine: '',
        status: 'disabled',
      });
    };
  }, [
    anchor,
    camera,
    google3DTilesEnabled,
    qualityPreset,
    setGoogleAttribution,
    setTiles3DCoverage,
    setTiles3DMetrics,
  ]);

  useFrame((state) => {
    const tiles = tilesRef.current;
    if (!tiles) return;
    camera.updateMatrixWorld();
    tiles.setResolutionFromRenderer(camera, gl);
    tiles.update();

    if (state.clock.elapsedTime - lastMetricsPushRef.current > 0.6) {
      lastMetricsPushRef.current = state.clock.elapsedTime;
      let finest = Infinity;
      tiles.visibleTiles.forEach((tile) => {
        const g = (tile as TileLike).geometricError;
        if (typeof g === 'number' && g > 0) {
          finest = Math.min(finest, g);
        }
      });
      const unloadWithBytes = unloadRef.current as (UnloadTilesPlugin & {
        estimatedGpuBytes?: number;
      }) | null;
      const gpuBytes = unloadWithBytes?.estimatedGpuBytes ?? 0;
      setTiles3DMetrics({
        visibleTiles: tiles.visibleTiles.size,
        finestErrorM: Number.isFinite(finest) ? Number(finest.toFixed(1)) : null,
        gpuBytesMB: Number((gpuBytes / (1024 * 1024)).toFixed(1)),
      });
    }
  });

  const handleTilesClick = (e: ThreeEvent<MouseEvent>) => {
    if (!e.point) return;
    e.stopPropagation();

    const wgs84 = threeLocalToWgs84({x: e.point.x, y: e.point.y, z: e.point.z}, anchor);

    if (editingModeEnabled) {
      const id = `overlay-${Date.now()}-${Math.round(Math.random() * 1000)}`;
      const labelByTool: Record<string, string> = {
        building: 'Planned Building',
        tree: 'Urban Tree',
        road: 'Access Segment',
        park: 'Pocket Park',
        infrastructure: 'Civic Infrastructure',
        sensor: 'Environmental Sensor',
      };
      addEditableObject({
        id,
        category: activeEditTool,
        name: `${labelByTool[activeEditTool] ?? 'Overlay'} #${
          useTwinStore.getState().editableObjects.length + 1
        }`,
        localPosition: [e.point.x, e.point.y, e.point.z],
        wgs84,
        rotationY: 0,
        scale: 1,
        createdAtISO: new Date().toISOString(),
      });
      return;
    }

    const metrics = useTwinStore.getState().tiles3DMetrics;
    setInspectedFeature({
      id: `tiles3d-${e.point.x.toFixed(1)}-${e.point.z.toFixed(1)}`,
      category: 'tiles3d',
      provenance: 'real-provider',
      title: 'Photorealistic 3D Tiles Surface',
      subtitle: 'Google Map Tiles API · OGC 3D Tiles (Read-only Inspection)',
      localPosition: [e.point.x, e.point.y, e.point.z],
      wgs84,
      metrics: [
        {label: 'WGS84 Alt', value: `${wgs84.heightM.toFixed(1)} m`},
        {label: 'Visible Tiles', value: `${metrics.visibleTiles}`},
        {
          label: 'Finest Error',
          value: metrics.finestErrorM !== null ? `${metrics.finestErrorM} m` : 'Pending',
        },
        {label: 'Tile GPU Mem', value: `${metrics.gpuBytesMB} MB`},
      ],
    });
  };

  if (!tilesGroup) return null;

  return (
    <primitive
      object={tilesGroup}
      onClick={handleTilesClick}
      onPointerOver={(e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        document.body.style.cursor = editingModeEnabled ? 'crosshair' : 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    />
  );
}
