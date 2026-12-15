import {useEffect, useMemo, useRef, useState} from 'react';
import {type ThreeEvent} from '@react-three/fiber';
import * as THREE from 'three';
import {threeLocalToWgs84} from '@/src/geo/coordinates';
import {lonLatToTilePixel, lonLatToTileXY, tileBoundsWgs84} from '@/src/geo/slippyTiles';
import type {QualitySettings} from '@/src/engine/qualityConfig';
import {
  buildGoogleSatellite2DTileUrl,
  fetchGoogle2DViewportAttribution,
  getConfiguredGoogleMapsApiKey,
  getGoogleSatellite2DSessionToken,
  GOOGLE_MAPS_SOLUTION_ID,
} from '@/src/providers/googleMapsProvider';
import {
  fetchTerrariumElevationGrid,
  getEsriSatelliteTileUrl,
  OPEN_SATELLITE_ATTRIBUTION,
  sampleDemGridHeightM,
} from '@/src/providers/openGeospatialProvider';
import {useTwinStore, type CityAnchor} from '@/src/store/useTwinStore';
import {sampleLocalTerrainElevationM} from './LocalTerrainMesh';

interface RealTerrainAndSatelliteProps {
  anchor: CityAnchor;
  quality: QualitySettings;
}

function hashSeed(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) % 10000;
  }
  return (h / 10000) * Math.PI * 2;
}

interface MosaicResult {
  texture: THREE.CanvasTexture;
  zoom: number;
  minTileX: number;
  minTileY: number;
  tilesWide: number;
  tilesHigh: number;
  tileSize: number;
  provenanceLabel: string;
}

function loadImageWithHeaders(url: string, headers?: Record<string, string>): Promise<HTMLImageElement> {
  if (!headers) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Tile failed: ${url}`));
      img.src = url;
    });
  }

  return fetch(url, {headers})
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.blob();
    })
    .then(
      (blob) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const objUrl = URL.createObjectURL(blob);
          const img = new Image();
          img.onload = () => {
            URL.revokeObjectURL(objUrl);
            resolve(img);
          };
          img.onerror = () => {
            URL.revokeObjectURL(objUrl);
            reject(new Error('Image decode failed'));
          };
          img.src = objUrl;
        }),
    );
}

export function RealTerrainAndSatellite({anchor, quality}: RealTerrainAndSatelliteProps) {
  const imageryProvider = useTwinStore((s) => s.imageryProvider);
  const elevationProvider = useTwinStore((s) => s.elevationProvider);
  const google2DSatelliteEnabled = useTwinStore((s) => s.google2DSatelliteEnabled);
  const google3DTilesEnabled = useTwinStore((s) => s.google3DTilesEnabled);
  const editingModeEnabled = useTwinStore((s) => s.editingModeEnabled);
  const activeEditTool = useTwinStore((s) => s.activeEditTool);
  const addEditableObject = useTwinStore((s) => s.addEditableObject);
  const demGrid = useTwinStore((s) => s.demGrid);
  const setDemState = useTwinStore((s) => s.setDemState);
  const setSatelliteState = useTwinStore((s) => s.setSatelliteState);
  const setGoogleAttribution = useTwinStore((s) => s.setGoogleAttribution);

  const [mosaic, setMosaic] = useState<MosaicResult | null>(null);
  const activeTextureRef = useRef<THREE.CanvasTexture | null>(null);

  const halfExtentM = 1100;
  const segments = quality.preset === 'high' ? 128 : quality.preset === 'balanced' ? 96 : 64;

  // 1. Fetch real AWS/Mapzen Terrarium DEM elevation grid (or fall back to procedural DEM)
  useEffect(() => {
    if (elevationProvider === 'procedural') {
      setDemState({grid: null, status: 'offline-fallback'});
      return;
    }

    let cancelled = false;
    setDemState({grid: null, status: 'loading'});

    fetchTerrariumElevationGrid(anchor, halfExtentM, 97)
      .then((grid) => {
        if (cancelled) return;
        setDemState({grid, status: 'ready'});
      })
      .catch(() => {
        if (cancelled) return;
        setDemState({grid: null, status: 'offline-fallback'});
      });

    return () => {
      cancelled = true;
    };
  }, [anchor, elevationProvider, setDemState]);

  // 2. Fetch real 2D Satellite mosaic tiles (Google Map Tiles 2D if configured+enabled, else Esri World Imagery)
  useEffect(() => {
    if (imageryProvider === 'procedural') {
      setMosaic(null);
      setSatelliteState({
        status: 'offline-fallback',
        attribution: 'Procedural Terrain Shading (Offline Mode)',
      });
      return;
    }

    let cancelled = false;
    const zoom = 15;
    const centerTile = lonLatToTileXY(anchor.lon, anchor.lat, zoom);
    const radiusTiles = 2; // 5x5 mosaic (~3 km coverage around anchor)
    const tilesWide = radiusTiles * 2 + 1;
    const tilesHigh = radiusTiles * 2 + 1;
    const minTileX = centerTile.x - radiusTiles;
    const minTileY = centerTile.y - radiusTiles;
    const tileSize = 256;

    setSatelliteState({
      status: 'loading',
      attribution:
        google2DSatelliteEnabled && getConfiguredGoogleMapsApiKey()
          ? 'Google Satellite 2D Tiles (Loading session...)'
          : OPEN_SATELLITE_ATTRIBUTION,
    });

    const loadMosaic = async () => {
      let useGoogle = false;
      let googleSession = '';
      const googleKey = getConfiguredGoogleMapsApiKey();

      if (google2DSatelliteEnabled && googleKey) {
        try {
          googleSession = await getGoogleSatellite2DSessionToken(googleKey);
          useGoogle = true;
        } catch (err) {
          console.warn('Google 2D Satellite unavailable, falling back to open satellite:', err);
          if (!cancelled) {
            setGoogleAttribution({
              active: false,
              copyrightLine: '',
              status: 'error',
              errorMessage: (err as Error).message,
            });
          }
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = tilesWide * tileSize;
      canvas.height = tilesHigh * tileSize;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#18242c';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      let loadedCount = 0;
      const tasks: Promise<void>[] = [];

      for (let dy = 0; dy < tilesHigh; dy++) {
        for (let dx = 0; dx < tilesWide; dx++) {
          const tx = minTileX + dx;
          const ty = minTileY + dy;
          const url = useGoogle
            ? buildGoogleSatellite2DTileUrl(zoom, tx, ty, googleSession, googleKey)
            : getEsriSatelliteTileUrl(zoom, tx, ty);
          const headers = useGoogle
            ? {'X-Goog-Maps-Solution-ID': GOOGLE_MAPS_SOLUTION_ID}
            : undefined;

          tasks.push(
            loadImageWithHeaders(url, headers)
              .then((img) => {
                if (cancelled) return;
                ctx.drawImage(img, dx * tileSize, dy * tileSize, tileSize, tileSize);
                loadedCount++;
              })
              .catch(() => {
                // Leave tile blank if individual tile fails
              }),
          );
        }
      }

      await Promise.all(tasks);
      if (cancelled) return;

      if (loadedCount === 0) {
        setMosaic(null);
        setSatelliteState({
          status: 'offline-fallback',
          attribution: 'Procedural Terrain Shading (Satellite Tiles Unavailable Offline)',
        });
        return;
      }

      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = quality.anisotropy;
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.needsUpdate = true;

      setMosaic({
        texture,
        zoom,
        minTileX,
        minTileY,
        tilesWide,
        tilesHigh,
        tileSize,
        provenanceLabel: useGoogle ? 'Google Satellite 2D' : 'Open Satellite (Esri)',
      });

      setSatelliteState({
        status: 'ready',
        attribution: useGoogle ? 'Google Map Tiles API (Satellite 2D)' : OPEN_SATELLITE_ATTRIBUTION,
      });

      if (useGoogle) {
        const nwBounds = tileBoundsWgs84(zoom, minTileX, minTileY);
        const seBounds = tileBoundsWgs84(zoom, minTileX + tilesWide - 1, minTileY + tilesHigh - 1);
        const viewportCopyright = await fetchGoogle2DViewportAttribution(
          googleSession,
          {
            north: nwBounds.north,
            south: seBounds.south,
            west: nwBounds.west,
            east: seBounds.east,
          },
          zoom,
          googleKey,
        );
        if (!cancelled) {
          setGoogleAttribution({
            active: true,
            copyrightLine: viewportCopyright,
            status: 'active',
          });
        }
      }
    };

    void loadMosaic();

    return () => {
      cancelled = true;
    };
  }, [
    anchor.lat,
    anchor.lon,
    imageryProvider,
    google2DSatelliteEnabled,
    quality.anisotropy,
    setSatelliteState,
    setGoogleAttribution,
  ]);

  // Dispose each CanvasTexture only after the next mosaic or unmount commits
  useEffect(() => {
    const tex = mosaic?.texture ?? null;
    activeTextureRef.current = tex;
    return () => {
      tex?.dispose();
    };
  }, [mosaic]);

  // 3. Build Terrain Geometry with exact Web Mercator UVs matching the satellite mosaic
  const {geometry, material} = useMemo(() => {
    const size = halfExtentM * 2;
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);

    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
    const colors = new Float32Array(posAttr.count * 3);
    const seedPhase = hashSeed(anchor.id);

    const lowGrass = new THREE.Color('#3f513b');
    const midSlope = new THREE.Color('#5a634b');
    const ridgeRock = new THREE.Color('#6f706b');
    const seabed = new THREE.Color('#233842');
    const white = new THREE.Color('#ffffff');
    const tmp = new THREE.Color();

    const totalMosaicPxW = mosaic ? mosaic.tilesWide * mosaic.tileSize : 1;
    const totalMosaicPxH = mosaic ? mosaic.tilesHigh * mosaic.tileSize : 1;

    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);

      const elev = demGrid
        ? sampleDemGridHeightM(demGrid, vx, vz)
        : sampleLocalTerrainElevationM(vx, vz, seedPhase, anchor.coastalWaterfront);
      posAttr.setY(i, elev);

      if (mosaic) {
        // Compute exact Web Mercator UV for this ENU vertex
        const wgs = threeLocalToWgs84({x: vx, y: 0, z: vz}, anchor);
        const {px, py} = lonLatToTilePixel(
          wgs.lon,
          wgs.lat,
          mosaic.zoom,
          mosaic.minTileX,
          mosaic.minTileY,
          mosaic.tileSize,
        );
        const u = THREE.MathUtils.clamp(px / totalMosaicPxW, 0, 1);
        const v = THREE.MathUtils.clamp(1 - py / totalMosaicPxH, 0, 1);
        uvAttr.setXY(i, u, v);
        tmp.copy(white);
      } else if (elev < -0.5) {
        tmp.copy(seabed);
      } else if (elev < 18) {
        tmp.lerpColors(lowGrass, midSlope, THREE.MathUtils.clamp(elev / 18, 0, 1));
      } else {
        tmp.lerpColors(midSlope, ridgeRock, THREE.MathUtils.clamp((elev - 18) / 48, 0, 1));
      }

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    uvAttr.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    const mat = new THREE.MeshStandardMaterial({
      map: mosaic?.texture ?? null,
      vertexColors: !mosaic,
      roughness: mosaic ? 0.9 : 0.94,
      metalness: 0.02,
      envMapIntensity: 0.55,
    });

    return {geometry: geo, material: mat};
  }, [anchor, demGrid, mosaic, segments]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  // Avoid visual collision with Google Photorealistic 3D Tiles mesh when 3D Tiles are active
  if (google3DTilesEnabled) {
    return null;
  }

  const handleTerrainClick = (e: ThreeEvent<MouseEvent>) => {
    if (!editingModeEnabled || !e.point) return;
    e.stopPropagation();

    const wgs84 = threeLocalToWgs84({x: e.point.x, y: e.point.y, z: e.point.z}, anchor);
    const labelByTool: Record<string, string> = {
      building: 'Planned Building',
      tree: 'Urban Tree',
      road: 'Access Segment',
      park: 'Pocket Park',
      infrastructure: 'Civic Infrastructure',
      sensor: 'Environmental Sensor',
    };
    addEditableObject({
      id: `overlay-${Date.now()}-${Math.round(Math.random() * 1000)}`,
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
  };

  return (
    <mesh
      name="geospatial-dem-terrain"
      geometry={geometry}
      material={material}
      receiveShadow
      onClick={handleTerrainClick}
      onPointerOver={(e) => {
        if (editingModeEnabled) {
          e.stopPropagation();
          document.body.style.cursor = 'crosshair';
        }
      }}
      onPointerOut={() => {
        if (editingModeEnabled) {
          document.body.style.cursor = 'auto';
        }
      }}
    />
  );
}
