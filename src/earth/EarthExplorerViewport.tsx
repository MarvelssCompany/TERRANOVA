import {useEffect, useMemo, useRef, useState} from 'react';
import {Canvas, useFrame, useThree, type ThreeEvent} from '@react-three/fiber';
import {Html, OrbitControls, Stars} from '@react-three/drei';
import * as THREE from 'three';
import type {OrbitControls as OrbitControlsImpl} from 'three-stdlib';
import {getQualitySettings, isSoftwareWebGL} from '@/src/engine/qualityConfig';
import {formatLatLon, type Wgs84Coordinate} from '@/src/geo/coordinates';
import {CITY_ANCHORS, useTwinStore, type CityAnchor} from '@/src/store/useTwinStore';

const GLOBE_RADIUS = 10;

// Simplified authentic continental polygons (lon, lat) for crisp offline Earth geography
const CONTINENT_POLYGONS: Array<{name: string; coords: Array<[number, number]>}> = [
  {
    name: 'North America',
    coords: [
      [-168, 65], [-160, 71], [-135, 69], [-115, 70], [-95, 74], [-78, 72], [-62, 66],
      [-55, 52], [-65, 44], [-75, 36], [-81, 25], [-89, 29], [-97, 26], [-96, 19],
      [-87, 21], [-83, 10], [-78, 8], [-85, 11], [-94, 15], [-105, 20], [-112, 28],
      [-117, 32], [-124, 40], [-125, 49], [-136, 57], [-152, 60], [-164, 55], [-168, 65],
    ],
  },
  {
    name: 'South America',
    coords: [
      [-78, 9], [-71, 12], [-61, 10], [-50, 1], [-35, -6], [-38, -14], [-42, -23],
      [-52, -33], [-62, -41], [-68, -54], [-74, -52], [-73, -41], [-71, -30],
      [-70, -18], [-77, -12], [-81, -5], [-78, 3], [-78, 9],
    ],
  },
  {
    name: 'Europe',
    coords: [
      [-9, 37], [-9, 43], [-2, 43], [-4, 48], [2, 51], [8, 54], [6, 61], [16, 69],
      [28, 71], [42, 68], [58, 68], [60, 52], [44, 43], [36, 45], [29, 41], [23, 37],
      [16, 38], [12, 42], [9, 44], [3, 43], [-5, 36], [-9, 37],
    ],
  },
  {
    name: 'UK',
    coords: [[-6, 50], [-5, 58], [-2, 58], [1.7, 52.5], [1, 51], [-6, 50]],
  },
  {
    name: 'Africa',
    coords: [
      [-17, 15], [-13, 28], [-6, 36], [10, 37], [24, 32], [33, 31], [43, 12], [51, 12],
      [49, 4], [41, -2], [40, -11], [35, -24], [28, -33], [18, -35], [14, -22],
      [12, -12], [9, 4], [2, 6], [-8, 5], [-15, 11], [-17, 15],
    ],
  },
  {
    name: 'Asia',
    coords: [
      [28, 41], [36, 36], [35, 31], [44, 13], [59, 22], [56, 26], [62, 25], [70, 22],
      [77, 8], [86, 20], [92, 21], [98, 16], [103, 1], [105, 10], [109, 13], [108, 22],
      [121, 24], [122, 31], [120, 39], [126, 37], [129, 35], [131, 42], [141, 52],
      [158, 55], [174, 65], [160, 70], [120, 73], [90, 75], [60, 69], [58, 52],
      [48, 46], [38, 45], [28, 41],
    ],
  },
  {
    name: 'Japan',
    coords: [[130, 31], [136, 34], [141, 38], [145, 44], [140, 42], [135, 36], [130, 31]],
  },
  {
    name: 'Australia',
    coords: [
      [114, -22], [122, -17], [131, -12], [136, -12], [142, -11], [146, -18],
      [153, -27], [150, -37], [140, -38], [131, -32], [122, -34], [115, -34],
      [113, -26], [114, -22],
    ],
  },
  {
    name: 'Greenland',
    coords: [[-52, 60], [-42, 60], [-22, 70], [-18, 81], [-50, 82], [-70, 77], [-55, 68], [-52, 60]],
  },
];

function lonLatToSphere(lonDeg: number, latDeg: number, radius: number): THREE.Vector3 {
  const phi = THREE.MathUtils.degToRad(90 - latDeg);
  const theta = THREE.MathUtils.degToRad(lonDeg + 180);
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return new THREE.Vector3(x, y, z);
}

function spherePointToWgs84(pt: THREE.Vector3): Wgs84Coordinate {
  const n = pt.clone().normalize();
  const lat = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(n.y, -1, 1)));
  const theta = Math.atan2(n.z, -n.x);
  let lon = THREE.MathUtils.radToDeg(theta) - 180;
  if (lon < -180) lon += 360;
  if (lon > 180) lon -= 360;
  return {lat, lon, heightM: 0};
}

function createProceduralEarthTextures(width = 1024, height = 512) {
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const aCtx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext('2d')!;

  // Deep ocean bathymetric gradient
  const oceanGrad = aCtx.createLinearGradient(0, 0, 0, height);
  oceanGrad.addColorStop(0, '#0f273c');
  oceanGrad.addColorStop(0.5, '#123654');
  oceanGrad.addColorStop(1, '#0f273c');
  aCtx.fillStyle = oceanGrad;
  aCtx.fillRect(0, 0, width, height);

  // Ocean is smooth & specular (low roughness), land is matte (high roughness)
  rCtx.fillStyle = '#3b3b3b';
  rCtx.fillRect(0, 0, width, height);

  // Faint coordinate graticule on globe texture
  aCtx.strokeStyle = 'rgba(148, 197, 235, 0.14)';
  aCtx.lineWidth = 1;
  for (let lon = -180; lon <= 180; lon += 15) {
    const x = ((lon + 180) / 360) * width;
    aCtx.beginPath();
    aCtx.moveTo(x, 0);
    aCtx.lineTo(x, height);
    aCtx.stroke();
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const y = ((90 - lat) / 180) * height;
    aCtx.beginPath();
    aCtx.moveTo(0, y);
    aCtx.lineTo(width, y);
    aCtx.stroke();
  }

  // Draw landmasses with natural biome shading
  for (const poly of CONTINENT_POLYGONS) {
    aCtx.beginPath();
    rCtx.beginPath();
    poly.coords.forEach(([lon, lat], idx) => {
      const x = ((lon + 180) / 360) * width;
      const y = ((90 - lat) / 180) * height;
      if (idx === 0) {
        aCtx.moveTo(x, y);
        rCtx.moveTo(x, y);
      } else {
        aCtx.lineTo(x, y);
        rCtx.lineTo(x, y);
      }
    });
    aCtx.closePath();
    rCtx.closePath();

    // Shallow continental shelf halo
    aCtx.strokeStyle = 'rgba(42, 112, 138, 0.55)';
    aCtx.lineWidth = 6;
    aCtx.stroke();

    aCtx.fillStyle = poly.name === 'Greenland' ? '#cbd5e1' : '#3d5842';
    aCtx.fill();

    aCtx.strokeStyle = '#5f7359';
    aCtx.lineWidth = 1.2;
    aCtx.stroke();

    rCtx.fillStyle = '#e0e0e0';
    rCtx.fill();
  }

  // Polar ice caps
  aCtx.fillStyle = '#dbe4ee';
  aCtx.fillRect(0, height * 0.92, width, height * 0.08);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, height * 0.92, width, height * 0.08);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.needsUpdate = true;

  return {map, roughnessMap};
}

const _desiredCamPos = new THREE.Vector3();

function EarthGlobeScene({
  selectedPin,
  onPickGlobe,
  onSelectCity,
  flyTarget,
  flyNonce,
}: {
  selectedPin: {coord: Wgs84Coordinate; label: string};
  onPickGlobe: (coord: Wgs84Coordinate) => void;
  onSelectCity: (city: CityAnchor) => void;
  flyTarget: Wgs84Coordinate;
  flyNonce: number;
}) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const {camera} = useThree();
  const transitioning = useRef(false);
  const softwareGl = isSoftwareWebGL();

  const textures = useMemo(() => createProceduralEarthTextures(1024, 512), []);

  useEffect(() => {
    return () => {
      textures.map.dispose();
      textures.roughnessMap.dispose();
    };
  }, [textures]);

  useEffect(() => {
    const dir = lonLatToSphere(flyTarget.lon, flyTarget.lat, 1).normalize();
    _desiredCamPos.copy(dir.multiplyScalar(22));
    transitioning.current = true;
  }, [flyTarget.lat, flyTarget.lon, flyNonce]);

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    const stop = () => {
      transitioning.current = false;
    };
    controls.addEventListener('start', stop);
    return () => controls.removeEventListener('start', stop);
  }, []);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    if (transitioning.current) {
      const dt = Math.min(delta, 0.05);
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _desiredCamPos.x, 4.5, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _desiredCamPos.y, 4.5, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _desiredCamPos.z, 4.5, dt);
      if (camera.position.distanceTo(_desiredCamPos) < 0.08) {
        transitioning.current = false;
      }
    }
    controls.update();
  });

  const pinPos = useMemo(
    () => lonLatToSphere(selectedPin.coord.lon, selectedPin.coord.lat, GLOBE_RADIUS + 0.14),
    [selectedPin.coord.lat, selectedPin.coord.lon],
  );

  const handleGlobeClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const wgs = spherePointToWgs84(e.point);
    onPickGlobe(wgs);
  };

  return (
    <>
      <color attach="background" args={['#05080d']} />
      <ambientLight intensity={0.45} color="#9db8d6" />
      <directionalLight position={[28, 16, 22]} intensity={2.4} color="#fff7eb" />
      <directionalLight position={[-20, -10, -18]} intensity={0.45} color="#3b82f6" />

      <Stars radius={90} depth={30} count={1600} factor={2.5} saturation={0.1} fade />

      <group name="wgs84-earth-globe">
        {/* Main WGS84 Globe */}
        <mesh onClick={handleGlobeClick}>
          <sphereGeometry args={[GLOBE_RADIUS, 64, 48]} />
          <meshStandardMaterial
            map={textures.map}
            roughnessMap={textures.roughnessMap}
            roughness={0.85}
            metalness={0.08}
          />
        </mesh>

        {/* Subtle Atmospheric Rim Halo */}
        <mesh scale={1.028}>
          <sphereGeometry args={[GLOBE_RADIUS, 48, 32]} />
          <meshBasicMaterial
            color="#38bdf8"
            transparent
            opacity={0.09}
            side={THREE.BackSide}
          />
        </mesh>

        {/* Preset City Anchor Beacons */}
        {CITY_ANCHORS.map((city) => {
          const pos = lonLatToSphere(city.lon, city.lat, GLOBE_RADIUS + 0.12);
          return (
            <group key={city.id} position={pos}>
              <mesh
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectCity(city);
                }}
              >
                <sphereGeometry args={[0.16, 14, 14]} />
                <meshStandardMaterial
                  color="#38bdf8"
                  emissive="#0284c7"
                  emissiveIntensity={0.9}
                />
              </mesh>
              <Html
                distanceFactor={18}
                position={[0, 0.34, 0]}
                style={{pointerEvents: 'none'}}
              >
                <div className="rounded bg-[#0b0f14]/88 px-1.5 py-0.5 text-[10px] font-medium text-slate-100 whitespace-nowrap border border-white/10">
                  {city.name.split(' — ')[0]}
                </div>
              </Html>
            </group>
          );
        })}

        {/* Active Selected Anchor Pin */}
        <mesh position={pinPos}>
          <sphereGeometry args={[0.21, 16, 16]} />
          <meshStandardMaterial
            color="#f59e0b"
            emissive="#d97706"
            emissiveIntensity={1.1}
          />
        </mesh>
      </group>

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enablePan={false}
        enableDamping={!softwareGl}
        dampingFactor={0.07}
        minDistance={12.5}
        maxDistance={42}
        rotateSpeed={0.55}
        zoomSpeed={0.85}
      />
    </>
  );
}

export function EarthExplorerViewport() {
  const anchor = useTwinStore((s) => s.anchor);
  const qualityPreset = useTwinStore((s) => s.qualityPreset);
  const setAnchor = useTwinStore((s) => s.setAnchor);
  const flyToLocationFromEarth = useTwinStore((s) => s.flyToLocationFromEarth);

  const quality = useMemo(() => getQualitySettings(qualityPreset), [qualityPreset]);

  const [selectedPin, setSelectedPin] = useState<{coord: Wgs84Coordinate; label: string}>({
    coord: {lat: anchor.lat, lon: anchor.lon, heightM: anchor.heightM},
    label: anchor.name,
  });
  const [flyTarget, setFlyTarget] = useState<Wgs84Coordinate>({
    lat: anchor.lat,
    lon: anchor.lon,
    heightM: anchor.heightM,
  });
  const [flyNonce, setFlyNonce] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [searchMessage, setSearchMessage] = useState<string | null>(null);

  const [searching, setSearching] = useState(false);

  useEffect(() => {
    setSelectedPin({
      coord: {lat: anchor.lat, lon: anchor.lon, heightM: anchor.heightM},
      label: anchor.name,
    });
    setFlyTarget({lat: anchor.lat, lon: anchor.lon, heightM: anchor.heightM});
    setFlyNonce((n) => n + 1);
  }, [anchor]);

  const handleLocationSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;

    // 1. Direct "lat, lon" coordinate jump
    const coordMatch = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (coordMatch) {
      const lat = Number(coordMatch[1]);
      const lon = Number(coordMatch[2]);
      if (lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
        const coord = {lat, lon, heightM: 6};
        setSelectedPin({coord, label: `Site (${lat.toFixed(4)}, ${lon.toFixed(4)})`});
        setFlyTarget(coord);
        setFlyNonce((n) => n + 1);
        setSearchMessage(null);
        return;
      }
    }

    // 2. Match against built-in anchors first
    const lower = q.toLowerCase();
    const city = CITY_ANCHORS.find(
      (c) => c.name.toLowerCase().includes(lower) || c.country.toLowerCase().includes(lower),
    );
    if (city) {
      setAnchor(city);
      setSearchMessage(null);
      return;
    }

    // 3. Real OpenStreetMap/Photon/Open-Meteo geocoding
    setSearching(true);
    setSearchMessage(null);
    try {
      const {searchOpenLocations} = await import('@/src/providers/openGeospatialProvider');
      const results = await searchOpenLocations(q);
      if (results.length > 0) {
        const top = results[0];
        setSelectedPin({coord: top.coord, label: `${top.label} (${top.subtitle})`});
        setFlyTarget(top.coord);
        setFlyNonce((n) => n + 1);
        setSearchMessage(null);
      } else {
        setSearchMessage('No matching location found. Try a city name or "lat, lon".');
      }
    } catch {
      setSearchMessage('Offline: enter "lat, lon" or select a preset city anchor.');
    } finally {
      setSearching(false);
    }
  };

  const pinFormatted = formatLatLon(selectedPin.coord.lat, selectedPin.coord.lon, 5);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#05080d]">
      <Canvas
        dpr={quality.dpr}
        camera={{fov: 42, near: 0.1, far: 250, position: [0, 6, 24]}}
        gl={{
          antialias: quality.antialias,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
      >
        <EarthGlobeScene
          selectedPin={selectedPin}
          flyTarget={flyTarget}
          flyNonce={flyNonce}
          onPickGlobe={(coord) => {
            setSelectedPin({
              coord,
              label: `Geographic Anchor (${coord.lat.toFixed(3)}, ${coord.lon.toFixed(3)})`,
            });
            setSearchMessage(null);
          }}
          onSelectCity={(city) => {
            setAnchor(city);
            setSearchMessage(null);
          }}
        />
      </Canvas>

      {/* Left Compact Coordinate Navigation Card */}
      <div className="pointer-events-auto absolute top-16 left-4 z-20 flex w-[min(340px,calc(100vw-2rem))] flex-col gap-2">
        <form
          onSubmit={handleLocationSearch}
          className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#0d1219]/92 px-3 py-2 shadow-lg"
        >
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Jump to city or lat, lon..."
            className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={searching}
            className="shrink-0 rounded bg-sky-500/20 px-2.5 py-1 text-xs font-medium text-sky-300 transition hover:bg-sky-500/30 disabled:opacity-50 whitespace-nowrap"
          >
            {searching ? '...' : 'Locate'}
          </button>
        </form>

        {searchMessage && (
          <div className="rounded-lg border border-amber-500/30 bg-[#0d1219]/94 px-3 py-1.5 text-xs text-amber-300">
            {searchMessage}
          </div>
        )}

        <div className="rounded-lg border border-white/10 bg-[#0d1219]/92 p-3 shadow-lg">
          <div className="text-[11px] font-medium text-amber-400">WGS84 Globe Anchor</div>
          <div className="truncate text-xs font-semibold text-slate-100">{selectedPin.label}</div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-400 font-mono-tabular">
            <span>{pinFormatted.latStr}</span>
            <span aria-hidden="true">·</span>
            <span>{pinFormatted.lonStr}</span>
          </div>
          <button
            type="button"
            onClick={() => flyToLocationFromEarth(selectedPin.coord, selectedPin.label)}
            className="mt-2.5 w-full rounded-md bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 whitespace-nowrap"
          >
            Open City Simulation at Anchor
          </button>
        </div>
      </div>
    </div>
  );
}
