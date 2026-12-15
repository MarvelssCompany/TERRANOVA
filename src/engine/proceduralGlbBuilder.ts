import * as THREE from 'three';
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js';

/**
 * Builds a realistic multi-part architectural transit pavilion in memory and
 * exports it as a binary GLB Blob URL so planners can test GLTF/GLB site imports
 * without relying on fragile external URLs.
 */
export async function generateSampleArchitecturalGlbUrl(): Promise<string> {
  const group = new THREE.Group();
  group.name = 'TerraNovaTransitPavilion';

  const concreteMat = new THREE.MeshStandardMaterial({
    color: '#c7c1b6',
    roughness: 0.85,
    metalness: 0.04,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#2c5368',
    roughness: 0.14,
    metalness: 0.25,
    clearcoat: 0.85,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.38,
    metalness: 0.82,
  });
  const timberMat = new THREE.MeshStandardMaterial({
    color: '#8b5e3c',
    roughness: 0.78,
    metalness: 0.02,
  });

  // Base plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(22, 0.5, 16), concreteMat);
  plinth.position.y = 0.25;
  group.add(plinth);

  // Structural steel columns (6 perimeter columns)
  const colPositions: Array<[number, number]> = [
    [-9.2, -6.2],
    [0, -6.2],
    [9.2, -6.2],
    [-9.2, 6.2],
    [0, 6.2],
    [9.2, 6.2],
  ];
  for (const [cx, cz] of colPositions) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 6.4, 12), steelMat);
    col.position.set(cx, 3.45, cz);
    group.add(col);
  }

  // Glazed concourse enclosure
  const hall = new THREE.Mesh(new THREE.BoxGeometry(17.2, 5.6, 11.4), glassMat);
  hall.position.y = 3.3;
  group.add(hall);

  // Timber soffit under cantilevered roof
  const soffit = new THREE.Mesh(new THREE.BoxGeometry(24, 0.35, 18), timberMat);
  soffit.position.y = 6.65;
  group.add(soffit);

  // Cantilevered brushed-steel roof canopy
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(25.2, 0.45, 19.2), steelMat);
  canopy.position.y = 7.05;
  group.add(canopy);

  // Skylight monitor ridge
  const skylight = new THREE.Mesh(new THREE.BoxGeometry(12, 1.1, 4.5), glassMat);
  skylight.position.y = 7.75;
  group.add(skylight);

  const exporter = new GLTFExporter();
  const glbBuffer = await exporter.parseAsync(group, {binary: true});

  // Clean up temporary GPU resources
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
    }
  });
  concreteMat.dispose();
  glassMat.dispose();
  steelMat.dispose();
  timberMat.dispose();

  const blob = new Blob([glbBuffer as ArrayBuffer], {type: 'model/gltf-binary'});
  return URL.createObjectURL(blob);
}
