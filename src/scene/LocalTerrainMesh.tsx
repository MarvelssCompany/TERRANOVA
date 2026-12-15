import {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import type {QualitySettings} from '@/src/engine/qualityConfig';
import type {CityAnchor} from '@/src/store/useTwinStore';

interface LocalTerrainMeshProps {
  anchor: CityAnchor;
  quality: QualitySettings;
}

/**
 * Deterministic multi-octave elevation field (meters) around the urban pad.
 * Keeps the central city grid graded near 0m and slopes smoothly into coastal
 * ridges/hills beyond the waterfront and arterial perimeter.
 */
export function sampleLocalTerrainElevationM(
  x: number,
  z: number,
  seedPhase: number,
  coastalWaterfront: boolean,
): number {
  // Harbor / bay basin south of the seawall (z > 164)
  if (coastalWaterfront && z > 165) {
    const t = THREE.MathUtils.clamp((z - 165) / 35, 0, 1);
    return -1.4 - t * 3.8;
  }

  // Distance outside the graded downtown core pad (|x| <= 215, -210 <= z <= 165)
  const dx = Math.max(0, Math.abs(x) - 215);
  const dzNorth = Math.max(0, -210 - z);
  const padDist = Math.hypot(dx, dzNorth);

  if (padDist <= 0.1) {
    return -0.06;
  }

  const blend = THREE.MathUtils.smoothstep(padDist, 0, 260);
  const ridge1 = Math.sin(x * 0.0052 + seedPhase) * Math.cos(z * 0.0047 - seedPhase * 0.6);
  const ridge2 = Math.sin((x + z) * 0.011 + seedPhase * 1.4) * 0.45;
  const ridge3 = Math.cos((x - z) * 0.023 - seedPhase) * 0.18;

  const rawHeight = Math.max(0, (ridge1 * 0.5 + 0.55 + ridge2 * 0.35 + ridge3 * 0.25) * 68);
  return blend * rawHeight - 0.06;
}

function hashSeed(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) % 10000;
  }
  return (h / 10000) * Math.PI * 2;
}

export function LocalTerrainMesh({anchor, quality}: LocalTerrainMeshProps) {
  const segments =
    quality.preset === 'high' ? 128 : quality.preset === 'balanced' ? 96 : 64;

  const {geometry, material} = useMemo(() => {
    const size = 2200;
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);

    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(posAttr.count * 3);
    const seedPhase = hashSeed(anchor.id);

    const lowGrass = new THREE.Color('#42523d');
    const midSlope = new THREE.Color('#5a634b');
    const ridgeRock = new THREE.Color('#6f706b');
    const seabed = new THREE.Color('#233842');
    const tmp = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i) - 180; // Center terrain coverage behind waterfront
      posAttr.setZ(i, vz);

      const elev = sampleLocalTerrainElevationM(vx, vz, seedPhase, anchor.coastalWaterfront);
      posAttr.setY(i, elev);

      if (elev < -0.5) {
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
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
    });

    return {geometry: geo, material: mat};
  }, [anchor.id, anchor.coastalWaterfront, segments]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  return (
    <mesh
      name="local-dem-terrain"
      geometry={geometry}
      material={material}
      receiveShadow
    />
  );
}
