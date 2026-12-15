import {useEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import type {UrbanMaterialLibrary} from '@/src/engine/pbrMaterials';
import type {QualitySettings} from '@/src/engine/qualityConfig';
import {useTwinStore} from '@/src/store/useTwinStore';
import type {BenchPlacement, ParkZoneSpec, TreePlacement} from './urbanDistrictData';

interface ParksAndVegetationProps {
  parks: ParkZoneSpec[];
  trees: TreePlacement[];
  benches: BenchPlacement[];
  materials: UrbanMaterialLibrary;
  quality: QualitySettings;
  showParks: boolean;
}

export function ParksAndVegetation({
  parks,
  trees,
  benches,
  materials,
  quality,
  showParks,
}: ParksAndVegetationProps) {
  const setInspectedFeature = useTwinStore((s) => s.setInspectedFeature);

  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const branchRef = useRef<THREE.InstancedMesh>(null);
  const canopyPrimaryRef = useRef<THREE.InstancedMesh>(null);
  const canopySecondaryRef = useRef<THREE.InstancedMesh>(null);
  const canopyCrownRef = useRef<THREE.InstancedMesh>(null);

  const benchSeatRef = useRef<THREE.InstancedMesh>(null);
  const benchFrameRef = useRef<THREE.InstancedMesh>(null);

  const foliageMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.88,
        metalness: 0.0,
      }),
    [],
  );

  const woodMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#8c6239',
        roughness: 0.78,
        metalness: 0.04,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      foliageMaterial.dispose();
      woodMaterial.dispose();
    };
  }, [foliageMaterial, woodMaterial]);

  // Segment count adjusts cleanly with Quality Preset LOD
  const canopySegments =
    quality.treeDetailLevel === 'high' ? 12 : quality.treeDetailLevel === 'medium' ? 9 : 7;

  // Populate multi-part instanced trees (trunk + boughs + 3 layered organic foliage clusters)
  useEffect(() => {
    if (
      !showParks ||
      !trunkRef.current ||
      !branchRef.current ||
      !canopyPrimaryRef.current ||
      !canopySecondaryRef.current ||
      !canopyCrownRef.current
    ) {
      return;
    }

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    trees.forEach((tree, i) => {
      const s = tree.scale;
      color.set(tree.tintHex);

      // 1. Tapered Trunk grounded at tree.y
      dummy.position.set(tree.x, tree.y + 1.55 * s, tree.z);
      dummy.rotation.set(0, tree.rotationY, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      trunkRef.current!.setMatrixAt(i, dummy.matrix);

      // 2. Primary diverging limb
      dummy.position.set(
        tree.x + Math.cos(tree.rotationY) * 0.42 * s,
        tree.y + 3.2 * s,
        tree.z + Math.sin(tree.rotationY) * 0.42 * s,
      );
      dummy.rotation.set(0.45, tree.rotationY, 0.35);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      branchRef.current!.setMatrixAt(i, dummy.matrix);

      // 3. Lower Main Foliage Cluster
      dummy.position.set(
        tree.x + Math.cos(tree.rotationY) * 0.35 * s,
        tree.y + 4.4 * s,
        tree.z + Math.sin(tree.rotationY) * 0.35 * s,
      );
      dummy.rotation.set(0.15, tree.rotationY, 0.1);
      dummy.scale.set(1.15 * s, 0.92 * s, 1.05 * s);
      dummy.updateMatrix();
      canopyPrimaryRef.current!.setMatrixAt(i, dummy.matrix);
      canopyPrimaryRef.current!.setColorAt(i, color);

      // 4. Offset Secondary Foliage Cluster (asymmetric natural silhouette)
      dummy.position.set(
        tree.x - Math.cos(tree.rotationY + 1.4) * 0.85 * s,
        tree.y + 4.8 * s,
        tree.z - Math.sin(tree.rotationY + 1.4) * 0.85 * s,
      );
      dummy.rotation.set(-0.2, tree.rotationY + 1.1, 0.2);
      dummy.scale.set(0.88 * s, 0.82 * s, 0.92 * s);
      dummy.updateMatrix();
      canopySecondaryRef.current!.setMatrixAt(i, dummy.matrix);
      canopySecondaryRef.current!.setColorAt(i, color.clone().offsetHSL(0.015, 0.02, 0.03));

      // 5. Upper Crown Cluster
      dummy.position.set(
        tree.x + Math.sin(tree.rotationY) * 0.25 * s,
        tree.y + 5.75 * s,
        tree.z + Math.cos(tree.rotationY) * 0.25 * s,
      );
      dummy.rotation.set(0.1, tree.rotationY + 2.2, -0.15);
      dummy.scale.set(0.82 * s, 0.78 * s, 0.82 * s);
      dummy.updateMatrix();
      canopyCrownRef.current!.setMatrixAt(i, dummy.matrix);
      canopyCrownRef.current!.setColorAt(i, color.clone().offsetHSL(-0.01, 0.03, 0.05));
    });

    [trunkRef, branchRef, canopyPrimaryRef, canopySecondaryRef, canopyCrownRef].forEach((ref) => {
      if (!ref.current) return;
      ref.current.instanceMatrix.needsUpdate = true;
      if (ref.current.instanceColor) {
        ref.current.instanceColor.needsUpdate = true;
      }
      ref.current.computeBoundingSphere();
    });
  }, [trees, showParks, canopySegments]);

  // Populate instanced park benches
  useEffect(() => {
    if (!showParks || !benchSeatRef.current || !benchFrameRef.current) return;
    const dummy = new THREE.Object3D();

    benches.forEach((b, i) => {
      dummy.position.set(b.x, 0.52, b.z);
      dummy.rotation.set(0, b.rotationY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      benchSeatRef.current!.setMatrixAt(i, dummy.matrix);

      dummy.position.set(b.x, 0.26, b.z);
      dummy.updateMatrix();
      benchFrameRef.current!.setMatrixAt(i, dummy.matrix);
    });

    benchSeatRef.current.instanceMatrix.needsUpdate = true;
    benchFrameRef.current.instanceMatrix.needsUpdate = true;
    benchSeatRef.current.computeBoundingSphere();
    benchFrameRef.current.computeBoundingSphere();
  }, [benches, showParks]);

  if (!showParks) return null;

  return (
    <group name="parks-and-vegetation">
      {parks.map((park) => (
        <group
          key={park.id}
          position={[park.x, 0.16, park.z]}
          onClick={(e) => {
            e.stopPropagation();
            setInspectedFeature({
              id: park.id,
              category: 'park',
              provenance: 'procedural-fallback',
              title: park.name,
              subtitle: 'Illustrative urban green infrastructure & public plaza',
              localPosition: [park.x, 2, park.z],
              wgs84: park.wgs84,
              metrics: [
                {label: 'Area', value: `${park.width * park.depth} m²`},
                {label: 'Dimensions', value: `${park.width} × ${park.depth} m`},
                {label: 'Canopy Type', value: 'Mixed Broadleaf'},
              ],
            });
          }}
        >
          {/* Landscaped Turf Lawn */}
          <mesh position={[0, 0.04, 0]} receiveShadow material={materials.grass}>
            <boxGeometry args={[park.width, 0.08, park.depth]} />
          </mesh>
          {/* Cross Gravel / Stone Walkways */}
          <mesh position={[0, 0.09, 0]} receiveShadow material={materials.sidewalkPaver}>
            <boxGeometry args={[5.2, 0.03, park.depth]} />
          </mesh>
          <mesh position={[0, 0.09, 0]} receiveShadow material={materials.sidewalkPaver}>
            <boxGeometry args={[park.width, 0.03, 5.2]} />
          </mesh>
          {/* Central Soil Planter Bed & Granite Coping */}
          <mesh position={[0, 0.14, 0]} receiveShadow castShadow material={materials.graniteCurb}>
            <cylinderGeometry args={[5.8, 6.0, 0.24, 24]} />
          </mesh>
          <mesh position={[0, 0.22, 0]} receiveShadow material={materials.soil}>
            <cylinderGeometry args={[5.2, 5.2, 0.12, 24]} />
          </mesh>
          {/* Central Civic Water Basin Fountain */}
          <mesh position={[0, 0.34, 0]} receiveShadow castShadow material={materials.water}>
            <cylinderGeometry args={[3.4, 3.4, 0.18, 24]} />
          </mesh>
        </group>
      ))}

      {/* Instanced Multi-Part Natural Trees */}
      <instancedMesh
        ref={trunkRef}
        args={[undefined, undefined, trees.length]}
        castShadow
        receiveShadow
        material={materials.treeBark}
      >
        <cylinderGeometry args={[0.14, 0.26, 3.3, 7]} />
      </instancedMesh>

      <instancedMesh
        ref={branchRef}
        args={[undefined, undefined, trees.length]}
        castShadow
        material={materials.treeBark}
      >
        <cylinderGeometry args={[0.06, 0.11, 1.8, 5]} />
      </instancedMesh>

      <instancedMesh
        key={`canopy-1-${canopySegments}`}
        ref={canopyPrimaryRef}
        args={[undefined, undefined, trees.length]}
        castShadow
        receiveShadow
        material={foliageMaterial}
      >
        <dodecahedronGeometry args={[1.65, canopySegments >= 11 ? 1 : 0]} />
      </instancedMesh>

      <instancedMesh
        key={`canopy-2-${canopySegments}`}
        ref={canopySecondaryRef}
        args={[undefined, undefined, trees.length]}
        castShadow
        receiveShadow
        material={foliageMaterial}
      >
        <dodecahedronGeometry args={[1.35, canopySegments >= 11 ? 1 : 0]} />
      </instancedMesh>

      <instancedMesh
        key={`canopy-3-${canopySegments}`}
        ref={canopyCrownRef}
        args={[undefined, undefined, trees.length]}
        castShadow
        receiveShadow
        material={foliageMaterial}
      >
        <dodecahedronGeometry args={[1.18, canopySegments >= 11 ? 1 : 0]} />
      </instancedMesh>

      {/* Instanced Composite Park Benches */}
      <instancedMesh
        ref={benchSeatRef}
        args={[undefined, undefined, benches.length]}
        castShadow
        receiveShadow
        material={woodMaterial}
      >
        <boxGeometry args={[1.9, 0.1, 0.56]} />
      </instancedMesh>
      <instancedMesh
        ref={benchFrameRef}
        args={[undefined, undefined, benches.length]}
        castShadow
        material={materials.darkSteel}
      >
        <boxGeometry args={[1.75, 0.42, 0.48]} />
      </instancedMesh>
    </group>
  );
}
