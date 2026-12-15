import * as THREE from 'three';
import {
  createArchitecturalConcreteTextures,
  createAsphaltTextures,
  createCurtainWallTextures,
  createGrassTextures,
  createSidewalkPaverTextures,
  createSoilTextures,
  createWaterNormalTexture,
  type PbrTextureSet,
} from './proceduralTextures';
import type {QualitySettings} from './qualityConfig';

export interface UrbanMaterialLibrary {
  asphalt: THREE.MeshStandardMaterial;
  roadMarkingWhite: THREE.MeshStandardMaterial;
  roadMarkingYellow: THREE.MeshStandardMaterial;
  sidewalkPaver: THREE.MeshStandardMaterial;
  graniteCurb: THREE.MeshStandardMaterial;
  concreteWarm: THREE.MeshStandardMaterial;
  concreteCool: THREE.MeshStandardMaterial;
  limestone: THREE.MeshStandardMaterial;
  terracottaBrick: THREE.MeshStandardMaterial;
  glassBlueSteel: THREE.MeshPhysicalMaterial;
  glassBronze: THREE.MeshPhysicalMaterial;
  glassEmerald: THREE.MeshPhysicalMaterial;
  brushedAluminum: THREE.MeshStandardMaterial;
  darkSteel: THREE.MeshStandardMaterial;
  grass: THREE.MeshStandardMaterial;
  soil: THREE.MeshStandardMaterial;
  treeBark: THREE.MeshStandardMaterial;
  water: THREE.MeshPhysicalMaterial;
  waterNormalMap: THREE.CanvasTexture;
  groundBase: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function disposeTextureSet(set: PbrTextureSet & {metalnessMap?: THREE.Texture}) {
  set.map.dispose();
  set.normalMap.dispose();
  set.roughnessMap.dispose();
  set.metalnessMap?.dispose();
}

export function createUrbanMaterialLibrary(quality: QualitySettings): UrbanMaterialLibrary {
  const texSize = quality.textureSize;
  const aniso = quality.anisotropy;

  const asphaltTex = createAsphaltTextures(texSize, aniso, [1, 1]);
  const paverTex = createSidewalkPaverTextures(texSize, aniso, [3, 3]);
  const concreteWarmTex = createArchitecturalConcreteTextures(texSize, aniso, '#cbc3b7', [2, 4]);
  const concreteCoolTex = createArchitecturalConcreteTextures(texSize, aniso, '#b7bec4', [2, 4]);
  const limestoneTex = createArchitecturalConcreteTextures(texSize, aniso, '#d6ccb8', [3, 5]);
  const brickTex = createArchitecturalConcreteTextures(texSize, aniso, '#9e5c47', [4, 8]);
  const glassBlueTex = createCurtainWallTextures(texSize, aniso, '#284a60');
  const glassBronzeTex = createCurtainWallTextures(texSize, aniso, '#4c3f34');
  const glassEmeraldTex = createCurtainWallTextures(texSize, aniso, '#264d4b');
  const grassTex = createGrassTextures(texSize, aniso, [5, 5]);
  const soilTex = createSoilTextures(texSize, aniso, [2, 2]);
  const waterNormalMap = createWaterNormalTexture(Math.min(512, texSize), aniso);

  const asphalt = new THREE.MeshStandardMaterial({
    map: asphaltTex.map,
    normalMap: asphaltTex.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: asphaltTex.roughnessMap,
    roughness: 0.92,
    metalness: 0.03,
    envMapIntensity: 0.8,
  });

  const roadMarkingWhite = new THREE.MeshStandardMaterial({
    color: '#e5e7eb',
    roughness: 0.68,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const roadMarkingYellow = new THREE.MeshStandardMaterial({
    color: '#eab308',
    roughness: 0.65,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const sidewalkPaver = new THREE.MeshStandardMaterial({
    map: paverTex.map,
    normalMap: paverTex.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: paverTex.roughnessMap,
    roughness: 0.88,
    metalness: 0.02,
  });

  const graniteCurb = new THREE.MeshStandardMaterial({
    color: '#9ca3af',
    roughness: 0.82,
    metalness: 0.04,
  });

  const concreteWarm = new THREE.MeshStandardMaterial({
    map: concreteWarmTex.map,
    normalMap: concreteWarmTex.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: concreteWarmTex.roughnessMap,
    roughness: 0.85,
    metalness: 0.03,
  });

  const concreteCool = new THREE.MeshStandardMaterial({
    map: concreteCoolTex.map,
    normalMap: concreteCoolTex.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: concreteCoolTex.roughnessMap,
    roughness: 0.82,
    metalness: 0.05,
  });

  const limestone = new THREE.MeshStandardMaterial({
    map: limestoneTex.map,
    normalMap: limestoneTex.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: limestoneTex.roughnessMap,
    roughness: 0.86,
    metalness: 0.02,
  });

  const terracottaBrick = new THREE.MeshStandardMaterial({
    map: brickTex.map,
    normalMap: brickTex.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: brickTex.roughnessMap,
    roughness: 0.9,
    metalness: 0.02,
  });

  const glassBlueSteel = new THREE.MeshPhysicalMaterial({
    map: glassBlueTex.map,
    normalMap: glassBlueTex.normalMap,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughnessMap: glassBlueTex.roughnessMap,
    metalnessMap: glassBlueTex.metalnessMap,
    roughness: 0.16,
    metalness: 0.25,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.45,
  });

  const glassBronze = new THREE.MeshPhysicalMaterial({
    map: glassBronzeTex.map,
    normalMap: glassBronzeTex.normalMap,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughnessMap: glassBronzeTex.roughnessMap,
    metalnessMap: glassBronzeTex.metalnessMap,
    roughness: 0.18,
    metalness: 0.28,
    clearcoat: 0.85,
    clearcoatRoughness: 0.09,
    envMapIntensity: 1.4,
  });

  const glassEmerald = new THREE.MeshPhysicalMaterial({
    map: glassEmeraldTex.map,
    normalMap: glassEmeraldTex.normalMap,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughnessMap: glassEmeraldTex.roughnessMap,
    metalnessMap: glassEmeraldTex.metalnessMap,
    roughness: 0.17,
    metalness: 0.22,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.4,
  });

  const brushedAluminum = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.32,
    metalness: 0.88,
    envMapIntensity: 1.25,
  });

  const darkSteel = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.42,
    metalness: 0.82,
    envMapIntensity: 1.15,
  });

  const grass = new THREE.MeshStandardMaterial({
    map: grassTex.map,
    normalMap: grassTex.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: grassTex.roughnessMap,
    roughness: 0.94,
    metalness: 0.0,
  });

  const soil = new THREE.MeshStandardMaterial({
    map: soilTex.map,
    normalMap: soilTex.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: soilTex.roughnessMap,
    roughness: 0.96,
    metalness: 0.0,
  });

  const treeBark = new THREE.MeshStandardMaterial({
    color: '#5a4636',
    roughness: 0.93,
    metalness: 0.0,
  });

  const water = new THREE.MeshPhysicalMaterial({
    color: '#1b495c',
    roughness: 0.08,
    metalness: 0.1,
    normalMap: waterNormalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    reflectivity: 0.95,
    envMapIntensity: 1.6,
    transparent: true,
    opacity: 0.92,
  });

  const groundBase = new THREE.MeshStandardMaterial({
    color: '#3f4640',
    roughness: 0.96,
    metalness: 0.0,
  });

  const allMaterials: THREE.Material[] = [
    asphalt,
    roadMarkingWhite,
    roadMarkingYellow,
    sidewalkPaver,
    graniteCurb,
    concreteWarm,
    concreteCool,
    limestone,
    terracottaBrick,
    glassBlueSteel,
    glassBronze,
    glassEmerald,
    brushedAluminum,
    darkSteel,
    grass,
    soil,
    treeBark,
    water,
    groundBase,
  ];

  const dispose = () => {
    disposeTextureSet(asphaltTex);
    disposeTextureSet(paverTex);
    disposeTextureSet(concreteWarmTex);
    disposeTextureSet(concreteCoolTex);
    disposeTextureSet(limestoneTex);
    disposeTextureSet(brickTex);
    disposeTextureSet(glassBlueTex);
    disposeTextureSet(glassBronzeTex);
    disposeTextureSet(glassEmeraldTex);
    disposeTextureSet(grassTex);
    disposeTextureSet(soilTex);
    waterNormalMap.dispose();
    allMaterials.forEach((m) => m.dispose());
  };

  return {
    asphalt,
    roadMarkingWhite,
    roadMarkingYellow,
    sidewalkPaver,
    graniteCurb,
    concreteWarm,
    concreteCool,
    limestone,
    terracottaBrick,
    glassBlueSteel,
    glassBronze,
    glassEmerald,
    brushedAluminum,
    darkSteel,
    grass,
    soil,
    treeBark,
    water,
    waterNormalMap,
    groundBase,
    dispose,
  };
}
