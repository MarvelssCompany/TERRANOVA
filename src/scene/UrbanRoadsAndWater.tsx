import {useEffect, useMemo, useRef} from 'react';
import {useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import type {UrbanMaterialLibrary} from '@/src/engine/pbrMaterials';
import type {QualitySettings} from '@/src/engine/qualityConfig';
import {useTwinStore} from '@/src/store/useTwinStore';
import type {RoadSegmentSpec, StreetLampPlacement} from './urbanDistrictData';

interface UrbanRoadsAndWaterProps {
  roads: RoadSegmentSpec[];
  lamps: StreetLampPlacement[];
  waterfrontZ: number;
  materials: UrbanMaterialLibrary;
  quality: QualitySettings;
  showRoads: boolean;
  showWater: boolean;
}

const BLOCK_CENTERS = [-111, -37, 37, 111];
const AVENUE_CENTERS = [-148, -74, 0, 74, 148];

export function UrbanRoadsAndWater({
  roads,
  lamps,
  waterfrontZ,
  materials,
  quality,
  showRoads,
  showWater,
}: UrbanRoadsAndWaterProps) {
  const simulationRunning = useTwinStore((s) => s.simulationRunning);
  const lampPoleRef = useRef<THREE.InstancedMesh>(null);
  const lampArmRef = useRef<THREE.InstancedMesh>(null);
  const lampHeadRef = useRef<THREE.InstancedMesh>(null);

  // Instanced composite streetlamps (pole + arm + luminaire head)
  useEffect(() => {
    if (!showRoads || !lampPoleRef.current || !lampArmRef.current || !lampHeadRef.current) {
      return;
    }
    const dummy = new THREE.Object3D();

    lamps.forEach((lamp, idx) => {
      // Pole
      dummy.position.set(lamp.x, 3.1, lamp.z);
      dummy.rotation.set(0, lamp.rotationY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lampPoleRef.current!.setMatrixAt(idx, dummy.matrix);

      // Horizontal overhang arm
      const armOffsetX = Math.sin(lamp.rotationY) * 0.75;
      const armOffsetZ = Math.cos(lamp.rotationY) * 0.75;
      dummy.position.set(lamp.x + armOffsetX, 5.95, lamp.z + armOffsetZ);
      dummy.rotation.set(0, lamp.rotationY, 0);
      dummy.updateMatrix();
      lampArmRef.current!.setMatrixAt(idx, dummy.matrix);

      // Luminaire head
      const headOffsetX = Math.sin(lamp.rotationY) * 1.35;
      const headOffsetZ = Math.cos(lamp.rotationY) * 1.35;
      dummy.position.set(lamp.x + headOffsetX, 5.88, lamp.z + headOffsetZ);
      dummy.rotation.set(0, lamp.rotationY, 0);
      dummy.updateMatrix();
      lampHeadRef.current!.setMatrixAt(idx, dummy.matrix);
    });

    lampPoleRef.current.instanceMatrix.needsUpdate = true;
    lampArmRef.current.instanceMatrix.needsUpdate = true;
    lampHeadRef.current.instanceMatrix.needsUpdate = true;
    lampPoleRef.current.computeBoundingSphere();
    lampArmRef.current.computeBoundingSphere();
    lampHeadRef.current.computeBoundingSphere();
  }, [lamps, showRoads]);

  // Subtle animated water ripples
  useFrame((_, delta) => {
    if (!showWater || !simulationRunning || !quality.enableWaterAnimation) return;
    materials.waterNormalMap.offset.x = (materials.waterNormalMap.offset.x + delta * 0.018) % 1;
    materials.waterNormalMap.offset.y = (materials.waterNormalMap.offset.y + delta * 0.011) % 1;
  });

  // Dashed lane markings along avenues
  const dashPositions = useMemo(() => {
    const dashes: Array<{x: number; z: number; rotY: number}> = [];
    for (const c of AVENUE_CENTERS) {
      for (let d = -205; d <= 205; d += 12) {
        // Skip intersections
        if (AVENUE_CENTERS.some((ic) => Math.abs(d - ic) < 10)) continue;
        dashes.push({x: d, z: c, rotY: 0});
      }
      for (let d = -200; d <= 152; d += 12) {
        if (AVENUE_CENTERS.some((ic) => Math.abs(d - ic) < 10)) continue;
        dashes.push({x: c, z: d, rotY: Math.PI / 2});
      }
    }
    return dashes;
  }, []);

  // Crosswalk stripes around primary intersections
  const crosswalkStripes = useMemo(() => {
    const stripes: Array<{x: number; z: number; rotY: number}> = [];
    for (const ix of AVENUE_CENTERS) {
      for (const iz of AVENUE_CENTERS) {
        if (iz > 150) continue;
        for (let s = -4.5; s <= 4.5; s += 1.5) {
          stripes.push({x: ix + s, z: iz - 9.4, rotY: 0});
          stripes.push({x: ix + s, z: iz + 9.4, rotY: 0});
          stripes.push({x: ix - 9.4, z: iz + s, rotY: Math.PI / 2});
          stripes.push({x: ix + 9.4, z: iz + s, rotY: Math.PI / 2});
        }
      }
    }
    return stripes;
  }, []);

  return (
    <group name="urban-infrastructure">
      {/* Sub-grade Roadbed Base */}
      <mesh
        position={[0, 0.0, -24]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        material={materials.asphalt}
      >
        <planeGeometry args={[460, 390]} />
      </mesh>

      {showRoads && (
        <group name="roads-and-sidewalks">
          {/* Individual Asphalt Road Corridors */}
          {roads.map((road) => {
            const w = road.orientation === 'east-west' ? road.length : road.width;
            const d = road.orientation === 'east-west' ? road.width : road.length;
            return (
              <mesh
                key={road.id}
                position={[road.x, 0.02, road.z]}
                rotation={[-Math.PI / 2, 0, 0]}
                receiveShadow
                material={materials.asphalt}
              >
                <planeGeometry args={[w, d]} />
              </mesh>
            );
          })}

          {/* Raised Block Sidewalk Platforms with Granite Curbs */}
          {BLOCK_CENTERS.map((cx, xi) =>
            BLOCK_CENTERS.map((cz, zi) => (
              <group key={`block-${xi}-${zi}`} position={[cx, 0, cz]}>
                {/* Curb perimeter */}
                <mesh position={[0, 0.075, 0]} receiveShadow castShadow material={materials.graniteCurb}>
                  <boxGeometry args={[57.6, 0.15, 57.6]} />
                </mesh>
                {/* Precast sidewalk stone surface */}
                <mesh position={[0, 0.155, 0]} receiveShadow material={materials.sidewalkPaver}>
                  <boxGeometry args={[56.8, 0.02, 56.8]} />
                </mesh>
              </group>
            )),
          )}

          {/* Road Centerline Yellow Markings */}
          {AVENUE_CENTERS.map((c, idx) => (
            <group key={`centerlines-${idx}`}>
              <mesh
                position={[0, 0.032, c - 0.16]}
                rotation={[-Math.PI / 2, 0, 0]}
                material={materials.roadMarkingYellow}
              >
                <planeGeometry args={[420, 0.14]} />
              </mesh>
              <mesh
                position={[0, 0.032, c + 0.16]}
                rotation={[-Math.PI / 2, 0, 0]}
                material={materials.roadMarkingYellow}
              >
                <planeGeometry args={[420, 0.14]} />
              </mesh>
            </group>
          ))}

          {/* Dashed Lane Divider Stripes */}
          {dashPositions.map((d, idx) => (
            <mesh
              key={`dash-${idx}`}
              position={[d.x, 0.032, d.z]}
              rotation={[-Math.PI / 2, 0, d.rotY]}
              material={materials.roadMarkingWhite}
            >
              <planeGeometry args={[3.6, 0.15]} />
            </mesh>
          ))}

          {/* Crosswalk Stripes */}
          {crosswalkStripes.map((s, idx) => (
            <mesh
              key={`xwalk-${idx}`}
              position={[s.x, 0.033, s.z]}
              rotation={[-Math.PI / 2, 0, s.rotY]}
              material={materials.roadMarkingWhite}
            >
              <planeGeometry args={[0.55, 2.8]} />
            </mesh>
          ))}

          {/* Instanced Composite Streetlamps */}
          <instancedMesh
            ref={lampPoleRef}
            args={[undefined, undefined, lamps.length]}
            castShadow
            material={materials.darkSteel}
          >
            <cylinderGeometry args={[0.09, 0.14, 6.0, 10]} />
          </instancedMesh>
          <instancedMesh
            ref={lampArmRef}
            args={[undefined, undefined, lamps.length]}
            material={materials.darkSteel}
          >
            <boxGeometry args={[0.1, 0.1, 1.5]} />
          </instancedMesh>
          <instancedMesh
            ref={lampHeadRef}
            args={[undefined, undefined, lamps.length]}
            material={materials.brushedAluminum}
          >
            <boxGeometry args={[0.28, 0.12, 0.55]} />
          </instancedMesh>
        </group>
      )}

      {/* Waterfront Promenade Seawall & Harbor Basin */}
      <group name="waterfront-promenade">
        {/* Elevated Waterfront Esplanade Deck */}
        <mesh
          position={[0, 0.1, waterfrontZ - 4]}
          receiveShadow
          castShadow
          material={materials.sidewalkPaver}
        >
          <boxGeometry args={[460, 0.25, 16]} />
        </mesh>
        {/* Stepped Granite Seawall */}
        <mesh
          position={[0, -0.65, waterfrontZ + 4.3]}
          receiveShadow
          castShadow
          material={materials.graniteCurb}
        >
          <boxGeometry args={[460, 1.8, 1.4]} />
        </mesh>
        {/* Waterfront Safety Balustrade Rail */}
        <mesh
          position={[0, 1.02, waterfrontZ + 3.85]}
          castShadow
          material={materials.brushedAluminum}
        >
          <boxGeometry args={[440, 0.08, 0.08]} />
        </mesh>
      </group>

      {showWater && (
        <group name="water-basin">
          {/* Harbor / Canal Water Surface */}
          <mesh
            position={[0, -0.42, waterfrontZ + 480]}
            rotation={[-Math.PI / 2, 0, 0]}
            receiveShadow
            material={materials.water}
          >
            <planeGeometry args={[2400, 955]} />
          </mesh>
          {/* Pier Timber/Concrete Finger Jetty */}
          <mesh
            position={[38, 0.05, waterfrontZ + 32]}
            receiveShadow
            castShadow
            material={materials.concreteWarm}
          >
            <boxGeometry args={[14, 0.45, 58]} />
          </mesh>
          <mesh
            position={[-72, 0.05, waterfrontZ + 26]}
            receiveShadow
            castShadow
            material={materials.concreteWarm}
          >
            <boxGeometry args={[12, 0.45, 46]} />
          </mesh>
        </group>
      )}
    </group>
  );
}
