import {useEffect, useMemo, useRef, useState} from 'react';
import {Canvas} from '@react-three/fiber';
import * as THREE from 'three';
import {createUrbanMaterialLibrary} from '@/src/engine/pbrMaterials';
import {getQualitySettings} from '@/src/engine/qualityConfig';
import {useTwinStore} from '@/src/store/useTwinStore';
import {sharedHandControlRef} from '@/src/vision/handControlRef';
import {ArchitecturalBuildings} from './ArchitecturalBuildings';
import {CameraRig} from './CameraRig';
import {EditableOverlayLayer} from './EditableOverlayLayer';
import {GeoJsonBuildingsLayer} from './GeoJsonBuildingsLayer';
import {GooglePhotorealistic3DTilesLayer} from './GooglePhotorealistic3DTilesLayer';
import {ImportedGltfLayer} from './ImportedGltfLayer';
import {LightingAndAtmosphere} from './LightingAndAtmosphere';
import {OsmUrbanLayer} from './OsmUrbanLayer';
import {ParksAndVegetation} from './ParksAndVegetation';
import {RealTerrainAndSatellite} from './RealTerrainAndSatellite';
import {TrafficAndPedestrians} from './TrafficAndPedestrians';
import {generateUrbanDistrictLayout} from './urbanDistrictData';
import {UrbanRoadsAndWater} from './UrbanRoadsAndWater';

function UrbanSceneContent() {
  const anchor = useTwinStore((s) => s.anchor);
  const visualizationMode = useTwinStore((s) => s.visualizationMode);
  const qualityPreset = useTwinStore((s) => s.qualityPreset);
  const layers = useTwinStore((s) => s.layers);
  const showIllustrativeFallback = useTwinStore((s) => s.showIllustrativeFallback);
  const google3DTilesEnabled = useTwinStore((s) => s.google3DTilesEnabled);
  const tiles3DCoverage = useTwinStore((s) => s.tiles3DCoverage);

  const quality = useMemo(() => getQualitySettings(qualityPreset), [qualityPreset]);
  const materials = useMemo(() => createUrbanMaterialLibrary(quality), [quality]);

  useEffect(() => {
    return () => {
      materials.dispose();
    };
  }, [materials]);

  const district = useMemo(() => generateUrbanDistrictLayout(anchor), [anchor]);

  const isOpenDataMode = visualizationMode === 'open-data';
  const renderIllustrativeDistrict =
    isOpenDataMode && !google3DTilesEnabled && showIllustrativeFallback;

  return (
    <>
      <LightingAndAtmosphere quality={quality} />
      <CameraRig />

      {/* Real-world DEM Terrain + 2D Satellite Mosaic (active in Satellite 2D and Open Data modes) */}
      {layers.terrain && !google3DTilesEnabled && (
        <RealTerrainAndSatellite anchor={anchor} quality={quality} />
      )}

      {/* Primary Google Photorealistic 3D Tiles (single-renderer 3d-tiles-renderer) */}
      {google3DTilesEnabled && <GooglePhotorealistic3DTilesLayer />}

      {/* Subtle horizon reference datum only when Photorealistic 3D fails/unavailable */}
      {google3DTilesEnabled && tiles3DCoverage === 'unavailable' && (
        <gridHelper args={[1600, 32, '#1e293b', '#0f172a']} position={[0, 0, 0]} />
      )}

      {/* Real-world OpenStreetMap Buildings, Roads, Waterways, Coastline & Parks (Open Data mode only) */}
      {isOpenDataMode && (
        <OsmUrbanLayer
          materials={materials}
          quality={quality}
          showBuildings={layers.osmBuildings}
          showRoadsWaterParks={layers.osmRoadsWaterParks}
        />
      )}

      {/* Procedural Illustrative Fallback District (shown only in Open Data mode when offline/no OSM) */}
      {renderIllustrativeDistrict && (
        <>
          <UrbanRoadsAndWater
            roads={district.roads}
            lamps={district.lamps}
            waterfrontZ={district.waterfrontZ}
            materials={materials}
            quality={quality}
            showRoads={layers.roads || showIllustrativeFallback}
            showWater={layers.water || showIllustrativeFallback}
          />

          {(layers.buildings || showIllustrativeFallback) && (
            <ArchitecturalBuildings buildings={district.buildings} materials={materials} />
          )}

          <ParksAndVegetation
            parks={district.parks}
            trees={district.trees}
            benches={district.benches}
            materials={materials}
            quality={quality}
            showParks={layers.parks || showIllustrativeFallback}
          />

          <TrafficAndPedestrians
            trafficRoutes={district.trafficRoutes}
            pedestrianLoops={district.pedestrianLoops}
            quality={quality}
            showVehicles={layers.vehicles}
            showPedestrians={layers.pedestrians}
          />
        </>
      )}

      {/* GeoJSON Layer (User-Imported GeoJSON always + Sample GeoJSON in Open Data fallback) */}
      {layers.geojson && !google3DTilesEnabled && (
        <GeoJsonBuildingsLayer materials={materials} />
      )}

      {/* User-Imported GLB/GLTF Assets (always visible) & Built-in Sample GLB (fallback mode) */}
      <ImportedGltfLayer />

      {/* TERRA NOVA Independent Overlay Objects (stored & rendered separately from base map data) */}
      <EditableOverlayLayer />

      {layers.coordinateGrid && (
        <gridHelper args={[440, 22, '#38bdf8', '#334155']} position={[0, 0.25, 0]} />
      )}
    </>
  );
}

function HandSelectionReticle() {
  const handControlEnabled = useTwinStore((s) => s.handControlEnabled);
  const handTrackingStatus = useTwinStore((s) => s.handTrackingStatus);
  const reticleRef = useRef<HTMLDivElement>(null);

  const visible = handControlEnabled && handTrackingStatus === 'selection-mode';

  useEffect(() => {
    if (!visible) return;
    let raf = 0;
    const sync = () => {
      const el = reticleRef.current;
      if (el) {
        const xPct = sharedHandControlRef.current.cursorX01 * 100;
        const yPct = sharedHandControlRef.current.cursorY01 * 100;
        el.style.left = `${xPct}%`;
        el.style.top = `${yPct}%`;
      }
      raf = requestAnimationFrame(sync);
    };
    raf = requestAnimationFrame(sync);
    return () => cancelAnimationFrame(raf);
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      ref={reticleRef}
      aria-hidden="true"
      className="pointer-events-none fixed z-40 -translate-x-1/2 -translate-y-1/2"
      style={{left: '50%', top: '50%'}}
    >
      <div className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-emerald-400 bg-emerald-400/15 shadow-lg">
        <div className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
      </div>
    </div>
  );
}

export function CitySimulationViewport() {
  const qualityPreset = useTwinStore((s) => s.qualityPreset);
  const setInspectedFeature = useTwinStore((s) => s.setInspectedFeature);
  const setSelectedEditableId = useTwinStore((s) => s.setSelectedEditableId);
  const quality = useMemo(() => getQualitySettings(qualityPreset), [qualityPreset]);
  const [contextLost, setContextLost] = useState(false);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0b0f14]">
      {contextLost && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0b0f14]/90 p-6 text-center">
          <div className="max-w-md rounded-xl border border-slate-700 bg-slate-900/95 p-6">
            <h2 className="font-display text-lg font-semibold text-slate-100">
              WebGL Context Interrupted
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Graphics context paused by the browser. Attempting automatic recovery or switch to
              Performance preset.
            </p>
          </div>
        </div>
      )}

      <HandSelectionReticle />

      <Canvas
        key={`${quality.preset}-${quality.antialias}`}
        shadows={quality.shadowsEnabled}
        dpr={quality.dpr}
        camera={{fov: 45, near: 0.5, far: 24000, position: [155, 112, 185]}}
        gl={{
          antialias: quality.antialias,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.04,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        onPointerMissed={() => {
          setInspectedFeature(null);
          setSelectedEditableId(null);
        }}
        onCreated={({gl}) => {
          gl.shadowMap.type = THREE.PCFSoftShadowMap;
          const canvasEl = gl.domElement;
          canvasEl.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            setContextLost(true);
          });
          canvasEl.addEventListener('webglcontextrestored', () => {
            setContextLost(false);
          });
        }}
      >
        <UrbanSceneContent />
      </Canvas>
    </div>
  );
}
