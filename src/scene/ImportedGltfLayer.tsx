import {useEffect, useMemo, useState} from 'react';
import * as THREE from 'three';
import {DRACOLoader} from 'three/examples/jsm/loaders/DRACOLoader.js';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {generateSampleArchitecturalGlbUrl} from '@/src/engine/proceduralGlbBuilder';
import {threeLocalToWgs84} from '@/src/geo/coordinates';
import {sampleDemGridHeightM} from '@/src/providers/openGeospatialProvider';
import {
  useTwinStore,
  type ImportedGlbAsset,
  type InspectedFeature,
} from '@/src/store/useTwinStore';

function LoadedGlbInstance({asset}: {asset: ImportedGlbAsset}) {
  const anchor = useTwinStore((s) => s.anchor);
  const demGrid = useTwinStore((s) => s.demGrid);
  const setInspectedFeature = useTwinStore((s) => s.setInspectedFeature);
  const inspectedFeature = useTwinStore((s) => s.inspectedFeature);
  const [sceneObj, setSceneObj] = useState<THREE.Group | null>(null);
  const [dimensions, setDimensions] = useState<[number, number, number]>([0, 0, 0]);

  const groundY = useMemo(() => {
    if (!demGrid) return asset.position[1];
    return sampleDemGridHeightM(demGrid, asset.position[0], asset.position[2]) + 0.05;
  }, [demGrid, asset.position]);

  const inspectPayload = useMemo<InspectedFeature>(
    () => ({
      id: asset.id,
      category: 'imported',
      provenance: asset.isBuiltInSample ? 'procedural-fallback' : 'user-imported',
      title: asset.name,
      subtitle: asset.isBuiltInSample
        ? 'Built-in procedural sample GLB asset'
        : 'User-imported GLTF / GLB architectural asset',
      localPosition: [asset.position[0], groundY, asset.position[2]],
      wgs84: threeLocalToWgs84(
        {x: asset.position[0], y: groundY, z: asset.position[2]},
        anchor,
      ),
      metrics: [
        {label: 'Width (X)', value: `${(dimensions[0] * asset.scale).toFixed(1)} m`},
        {label: 'Height (Y)', value: `${(dimensions[1] * asset.scale).toFixed(1)} m`},
        {label: 'Depth (Z)', value: `${(dimensions[2] * asset.scale).toFixed(1)} m`},
        {label: 'Scale', value: `${asset.scale.toFixed(2)}×`},
      ],
    }),
    [asset, anchor, dimensions, groundY],
  );

  useEffect(() => {
    let active = true;
    const loader = new GLTFLoader();
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath('/vendor/draco/');
    loader.setDRACOLoader(dracoLoader);

    loader.load(
      asset.url,
      (gltf) => {
        if (!active) return;
        const root = gltf.scene;
        root.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });

        // Ground model at y = 0 in local space
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        root.position.set(-center.x, -box.min.y, -center.z);
        setDimensions([
          Number(size.x.toFixed(1)),
          Number(size.y.toFixed(1)),
          Number(size.z.toFixed(1)),
        ]);

        const wrapper = new THREE.Group();
        wrapper.add(root);
        setSceneObj(wrapper);
      },
      undefined,
      (err) => {
        console.error('Failed to load GLTF/GLB asset:', err);
      },
    );

    return () => {
      active = false;
      dracoLoader.dispose();
      setSceneObj((prev) => {
        if (prev) {
          prev.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              obj.geometry.dispose();
              if (Array.isArray(obj.material)) {
                obj.material.forEach((m) => m.dispose());
              } else {
                obj.material.dispose();
              }
            }
          });
        }
        return null;
      });
    };
  }, [asset.url]);

  // Keep userData.inspectFeature updated for Hand Control raycasting
  useEffect(() => {
    if (!sceneObj) return;
    sceneObj.traverse((obj) => {
      obj.userData.inspectFeature = inspectPayload;
    });
  }, [sceneObj, inspectPayload]);

  if (!sceneObj) return null;

  const isSelected = inspectedFeature?.id === asset.id;

  return (
    <group
      position={[asset.position[0], groundY, asset.position[2]]}
      rotation={[0, asset.rotationY, 0]}
      scale={asset.scale}
      userData={{inspectFeature: inspectPayload}}
      onClick={(e) => {
        e.stopPropagation();
        setInspectedFeature(inspectPayload);
      }}
    >
      <primitive object={sceneObj} />
      {isSelected && (
        <mesh position={[0, 0.25, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry
            args={[
              Math.max(dimensions[0], dimensions[2]) * 0.58,
              Math.max(dimensions[0], dimensions[2]) * 0.63,
              36,
            ]}
          />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.9} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

export function ImportedGltfLayer() {
  const importedAssets = useTwinStore((s) => s.importedAssets);
  const addImportedAsset = useTwinStore((s) => s.addImportedAsset);
  const showIllustrativeFallback = useTwinStore((s) => s.showIllustrativeFallback);

  useEffect(() => {
    const alreadySeeded = useTwinStore
      .getState()
      .importedAssets.some((a) => a.isBuiltInSample);
    if (alreadySeeded) return;

    let cancelled = false;
    generateSampleArchitecturalGlbUrl().then((url) => {
      if (cancelled) {
        URL.revokeObjectURL(url);
        return;
      }
      const stillEmpty = !useTwinStore
        .getState()
        .importedAssets.some((a) => a.isBuiltInSample);
      if (stillEmpty) {
        addImportedAsset({
          id: 'sample-waterfront-pavilion-glb',
          name: 'Waterfront Transit Pavilion (Sample GLB)',
          url,
          position: [37, 0.17, 111],
          rotationY: 0,
          scale: 1,
          isBuiltInSample: true,
        });
      } else {
        URL.revokeObjectURL(url);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [addImportedAsset]);

  // Show user-imported GLBs always; show built-in procedural sample GLB when fallback mode is active
  const visibleAssets = importedAssets.filter(
    (asset) => !asset.isBuiltInSample || showIllustrativeFallback,
  );

  return (
    <group name="imported-gltf-assets">
      {visibleAssets.map((asset) => (
        <LoadedGlbInstance key={asset.id} asset={asset} />
      ))}
    </group>
  );
}
