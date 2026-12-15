import {useEffect, useMemo} from 'react';
import {useThree} from '@react-three/fiber';
import {ContactShadows, Sky} from '@react-three/drei';
import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {computeSolarPosition} from '@/src/geo/coordinates';
import type {QualitySettings} from '@/src/engine/qualityConfig';
import {useTwinStore} from '@/src/store/useTwinStore';

interface LightingAndAtmosphereProps {
  quality: QualitySettings;
}

export function LightingAndAtmosphere({quality}: LightingAndAtmosphereProps) {
  const {gl, scene} = useThree();
  const anchor = useTwinStore((s) => s.anchor);
  const solarDateISO = useTwinStore((s) => s.solarDateISO);
  const solarHourLocal = useTwinStore((s) => s.solarHourLocal);

  const solar = useMemo(
    () => computeSolarPosition(solarDateISO, anchor.lat, anchor.lon, solarHourLocal),
    [solarDateISO, anchor.lat, anchor.lon, solarHourLocal],
  );

  // Studio/Daylight PMREM environment map for crisp architectural glass & metal reflections
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const renderTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = renderTarget.texture;
    scene.environmentIntensity = solar.isDaylight ? 0.65 : 0.25;

    return () => {
      scene.environment = null;
      renderTarget.dispose();
      roomEnv.dispose();
      pmrem.dispose();
    };
  }, [gl, scene, solar.isDaylight]);

  // Horizon-matched atmospheric fog
  useEffect(() => {
    scene.background = solar.fogColor;
    scene.fog = new THREE.FogExp2(solar.fogColor.getHex(), 0.00125);
    return () => {
      scene.fog = null;
    };
  }, [scene, solar.fogColor]);

  const sunDistance = 320;
  const sunPos: [number, number, number] = [
    solar.directionThree.x * sunDistance,
    Math.max(12, solar.directionThree.y * sunDistance),
    solar.directionThree.z * sunDistance,
  ];

  const frustum = quality.shadowFrustumHalfSize;

  return (
    <group name="lighting-and-atmosphere">
      {/* Physically based Rayleigh/Mie Atmospheric Sky */}
      <Sky
        distance={4500}
        sunPosition={[
          solar.directionThree.x * 100,
          solar.directionThree.y * 100,
          solar.directionThree.z * 100,
        ]}
        turbidity={solar.altitudeDeg < 15 ? 8.5 : 4.2}
        rayleigh={solar.altitudeDeg < 15 ? 2.6 : 1.35}
        mieCoefficient={0.0045}
        mieDirectionalG={0.82}
      />

      {/* Cool Sky / Warm Ground Bounce Fill */}
      <hemisphereLight
        args={[solar.ambientSkyColor, solar.ambientGroundColor, solar.ambientIntensity]}
      />

      {/* Primary Solar Directional Light with Tight Shadow Frustum */}
      <directionalLight
        position={sunPos}
        color={solar.sunColor}
        intensity={solar.sunIntensity}
        castShadow={quality.shadowsEnabled}
        shadow-mapSize-width={quality.shadowMapSize}
        shadow-mapSize-height={quality.shadowMapSize}
        shadow-camera-near={20}
        shadow-camera-far={720}
        shadow-camera-left={-frustum}
        shadow-camera-right={frustum}
        shadow-camera-top={frustum}
        shadow-camera-bottom={-frustum}
        shadow-bias={-0.00035}
        shadow-normalBias={0.04}
      />

      {/* Soft Opposite Rim Fill to preserve architectural facade definition in shadow */}
      <directionalLight
        position={[-sunPos[0] * 0.55, 110, -sunPos[2] * 0.55]}
        color="#9db8d6"
        intensity={solar.isDaylight ? 0.32 : 0.14}
      />

      {/* High-quality Preset Ambient Contact Shadow Grounding */}
      {quality.enableAoPass && (
        <ContactShadows
          position={[0, 0.18, 0]}
          opacity={0.32}
          scale={380}
          blur={1.8}
          far={45}
          resolution={512}
          frames={1}
        />
      )}
    </group>
  );
}
