import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

// Deterministic hash PRNG for repeatable procedural surface detail
function hash2d(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function createCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable for procedural texture synthesis.');
  }
  return [canvas, ctx];
}

/**
 * Generates a tangent-space normal map from a grayscale height buffer [0..1].
 */
function heightBufferToNormalTexture(
  heights: Float32Array,
  size: number,
  strength: number,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size);
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    const yPrev = (y - 1 + size) % size;
    const yNext = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xPrev = (x - 1 + size) % size;
      const xNext = (x + 1) % size;

      const hL = heights[y * size + xPrev];
      const hR = heights[y * size + xNext];
      const hD = heights[yPrev * size + x];
      const hU = heights[yNext * size + x];

      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function finalizeColorTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function finalizeDataTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Weathered urban asphalt with mineral aggregate grain and tar-sealed expansion joints.
 */
export function createAsphaltTextures(
  size: number,
  anisotropy: number,
  repeat: [number, number] = [1, 1],
): PbrTextureSet {
  const [albedoCanvas, aCtx] = createCanvas(size);
  const [roughCanvas, rCtx] = createCanvas(size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fine = hash2d(x, y, 11);
      const med = hash2d(Math.floor(x / 2), Math.floor(y / 2), 23);
      const coarse = hash2d(Math.floor(x / 8), Math.floor(y / 8), 37);
      const val = fine * 0.48 + med * 0.32 + coarse * 0.2;

      // Subtle tire wear sheen along lane centers
      const u = x / size;
      const trackWear = Math.exp(-Math.pow((u - 0.3) * 7, 2)) + Math.exp(-Math.pow((u - 0.7) * 7, 2));
      const baseLum = 44 + val * 26 - trackWear * 5;
      const specFleck = fine > 0.96 ? 18 : 0;

      const idx = (y * size + x) * 4;
      aImg.data[idx] = Math.min(255, Math.round(baseLum + specFleck));
      aImg.data[idx + 1] = Math.min(255, Math.round(baseLum + 2 + specFleck));
      aImg.data[idx + 2] = Math.min(255, Math.round(baseLum + 5 + specFleck));
      aImg.data[idx + 3] = 255;

      const rough = Math.round(THREE.MathUtils.clamp(215 - trackWear * 28 - specFleck * 1.4 + (val - 0.5) * 32, 140, 245));
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      heights[y * size + x] = val;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    map: finalizeColorTexture(albedoCanvas, repeat[0], repeat[1], anisotropy),
    normalMap: heightBufferToNormalTexture(heights, size, 2.4, repeat[0], repeat[1], anisotropy),
    roughnessMap: finalizeDataTexture(roughCanvas, repeat[0], repeat[1], anisotropy),
  };
}

/**
 * Architectural precast stone / concrete sidewalk pavers with chamfered mortar joints.
 */
export function createSidewalkPaverTextures(
  size: number,
  anisotropy: number,
  repeat: [number, number] = [4, 4],
): PbrTextureSet {
  const [albedoCanvas, aCtx] = createCanvas(size);
  const [roughCanvas, rCtx] = createCanvas(size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  const tiles = 4;
  const tilePx = size / tiles;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const row = Math.floor(y / tilePx);
      const xOffset = row % 2 === 0 ? 0 : tilePx * 0.5;
      const sx = (x + xOffset) % size;
      const col = Math.floor(sx / tilePx);

      const lx = sx % tilePx;
      const ly = y % tilePx;
      const jointWidth = Math.max(1.5, size * 0.008);
      const isJoint = lx < jointWidth || ly < jointWidth;

      const tileTone = (hash2d(col, row, 51) - 0.5) * 14;
      const grain = (hash2d(x, y, 67) - 0.5) * 16;

      const base = isJoint ? 92 : 168 + tileTone + grain;
      const idx = (y * size + x) * 4;
      aImg.data[idx] = THREE.MathUtils.clamp(Math.round(base + 3), 0, 255);
      aImg.data[idx + 1] = THREE.MathUtils.clamp(Math.round(base + 1), 0, 255);
      aImg.data[idx + 2] = THREE.MathUtils.clamp(Math.round(base - 3), 0, 255);
      aImg.data[idx + 3] = 255;

      const rough = isJoint ? 245 : THREE.MathUtils.clamp(Math.round(205 + grain * 0.9), 165, 240);
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      heights[y * size + x] = isJoint ? 0.15 : 0.75 + grain * 0.006;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    map: finalizeColorTexture(albedoCanvas, repeat[0], repeat[1], anisotropy),
    normalMap: heightBufferToNormalTexture(heights, size, 3.0, repeat[0], repeat[1], anisotropy),
    roughnessMap: finalizeDataTexture(roughCanvas, repeat[0], repeat[1], anisotropy),
  };
}

/**
 * Architectural precast concrete / limestone cladding with panel joints.
 */
export function createArchitecturalConcreteTextures(
  size: number,
  anisotropy: number,
  tintHex = '#c9c4ba',
  repeat: [number, number] = [2, 4],
): PbrTextureSet {
  const [albedoCanvas, aCtx] = createCanvas(size);
  const [roughCanvas, rCtx] = createCanvas(size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  const tint = new THREE.Color(tintHex);
  const rBase = tint.r * 255;
  const gBase = tint.g * 255;
  const bBase = tint.b * 255;

  const panelsX = 2;
  const panelsY = 4;
  const pw = size / panelsX;
  const ph = size / panelsY;
  const joint = Math.max(1.5, size * 0.007);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = Math.floor(x / pw);
      const py = Math.floor(y / ph);
      const lx = x % pw;
      const ly = y % ph;
      const isSeam = lx < joint || ly < joint;

      const panelVar = (hash2d(px, py, 91) - 0.5) * 12;
      const micro = (hash2d(x, y, 103) - 0.5) * 14;
      const streak = (hash2d(Math.floor(x / 3), Math.floor(y / 14), 119) - 0.5) * 10;
      const delta = isSeam ? -48 : panelVar + micro + streak;

      const idx = (y * size + x) * 4;
      aImg.data[idx] = THREE.MathUtils.clamp(Math.round(rBase + delta), 0, 255);
      aImg.data[idx + 1] = THREE.MathUtils.clamp(Math.round(gBase + delta), 0, 255);
      aImg.data[idx + 2] = THREE.MathUtils.clamp(Math.round(bBase + delta), 0, 255);
      aImg.data[idx + 3] = 255;

      const rough = isSeam ? 245 : THREE.MathUtils.clamp(Math.round(198 + micro * 1.1), 150, 240);
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      heights[y * size + x] = isSeam ? 0.2 : 0.72 + micro * 0.005;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    map: finalizeColorTexture(albedoCanvas, repeat[0], repeat[1], anisotropy),
    normalMap: heightBufferToNormalTexture(heights, size, 2.8, repeat[0], repeat[1], anisotropy),
    roughnessMap: finalizeDataTexture(roughCanvas, repeat[0], repeat[1], anisotropy),
  };
}

/**
 * Architectural curtain-wall facade with spandrel bands, anodized mullions, and interior depth variation.
 */
export function createCurtainWallTextures(
  size: number,
  anisotropy: number,
  glassTintHex = '#2a4a5e',
): PbrTextureSet & {metalnessMap: THREE.CanvasTexture} {
  const [albedoCanvas, aCtx] = createCanvas(size);
  const [roughCanvas, rCtx] = createCanvas(size);
  const [metalCanvas, mCtx] = createCanvas(size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const mImg = mCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  const glassColor = new THREE.Color(glassTintHex);
  const cols = 4;
  const rows = 2;
  const cw = size / cols;
  const ch = size / rows;
  const mullion = Math.max(2, Math.round(size * 0.015));
  const spandrelH = Math.round(ch * 0.24);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const col = Math.floor(x / cw);
      const row = Math.floor(y / ch);
      const lx = x % cw;
      const ly = y % ch;

      const isVerticalMullion = lx < mullion || lx > cw - mullion * 0.5;
      const isHorizontalMullion = ly < mullion || Math.abs(ly - spandrelH) < mullion * 0.8;
      const isMullion = isVerticalMullion || isHorizontalMullion;
      const isSpandrel = !isMullion && ly < spandrelH;

      const paneSeed = hash2d(col, row, 211);
      const blindPattern = !isMullion && !isSpandrel && paneSeed > 0.65 && ly > ch * 0.68;

      const idx = (y * size + x) * 4;

      if (isMullion) {
        // Anodized dark aluminum frame
        aImg.data[idx] = 52;
        aImg.data[idx + 1] = 58;
        aImg.data[idx + 2] = 66;
        rImg.data[idx] = 95;
        rImg.data[idx + 1] = 95;
        rImg.data[idx + 2] = 95;
        mImg.data[idx] = 225;
        mImg.data[idx + 1] = 225;
        mImg.data[idx + 2] = 225;
        heights[y * size + x] = 0.92;
      } else if (isSpandrel) {
        // Insulated opaque spandrel glass panel
        aImg.data[idx] = Math.round(glassColor.r * 130);
        aImg.data[idx + 1] = Math.round(glassColor.g * 135);
        aImg.data[idx + 2] = Math.round(glassColor.b * 145);
        rImg.data[idx] = 58;
        rImg.data[idx + 1] = 58;
        rImg.data[idx + 2] = 58;
        mImg.data[idx] = 45;
        mImg.data[idx + 1] = 45;
        mImg.data[idx + 2] = 45;
        heights[y * size + x] = 0.52;
      } else {
        // Vision glass with subtle interior floor/blind shading
        const interiorShade = blindPattern ? 1.24 : 0.85 + paneSeed * 0.25;
        aImg.data[idx] = THREE.MathUtils.clamp(Math.round(glassColor.r * 255 * interiorShade), 0, 255);
        aImg.data[idx + 1] = THREE.MathUtils.clamp(Math.round(glassColor.g * 255 * interiorShade), 0, 255);
        aImg.data[idx + 2] = THREE.MathUtils.clamp(Math.round(glassColor.b * 255 * interiorShade), 0, 255);
        rImg.data[idx] = 22;
        rImg.data[idx + 1] = 22;
        rImg.data[idx + 2] = 22;
        mImg.data[idx] = 38;
        mImg.data[idx + 1] = 38;
        mImg.data[idx + 2] = 38;
        heights[y * size + x] = 0.45;
      }

      aImg.data[idx + 3] = 255;
      rImg.data[idx + 3] = 255;
      mImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  mCtx.putImageData(mImg, 0, 0);

  return {
    map: finalizeColorTexture(albedoCanvas, 1, 1, anisotropy),
    normalMap: heightBufferToNormalTexture(heights, size, 3.2, 1, 1, anisotropy),
    roughnessMap: finalizeDataTexture(roughCanvas, 1, 1, anisotropy),
    metalnessMap: finalizeDataTexture(metalCanvas, 1, 1, anisotropy),
  };
}

/**
 * Natural park grass & clover groundcover with mowing strips and organic micro-texture.
 */
export function createGrassTextures(
  size: number,
  anisotropy: number,
  repeat: [number, number] = [6, 6],
): PbrTextureSet {
  const [albedoCanvas, aCtx] = createCanvas(size);
  const [roughCanvas, rCtx] = createCanvas(size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const mowStripe = Math.sin((y / size) * Math.PI * 6) * 4;
    for (let x = 0; x < size; x++) {
      const fine = hash2d(x, y, 307);
      const clump = hash2d(Math.floor(x / 6), Math.floor(y / 6), 317);
      const dryPatch = clump > 0.82 ? 12 : 0;

      const r = 64 + fine * 18 + dryPatch + mowStripe * 0.4;
      const g = 98 + fine * 26 + clump * 14 + mowStripe;
      const b = 52 + fine * 12 + dryPatch * 0.3;

      const idx = (y * size + x) * 4;
      aImg.data[idx] = THREE.MathUtils.clamp(Math.round(r), 0, 255);
      aImg.data[idx + 1] = THREE.MathUtils.clamp(Math.round(g), 0, 255);
      aImg.data[idx + 2] = THREE.MathUtils.clamp(Math.round(b), 0, 255);
      aImg.data[idx + 3] = 255;

      const rough = THREE.MathUtils.clamp(Math.round(220 + (fine - 0.5) * 30), 185, 250);
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      heights[y * size + x] = fine * 0.65 + clump * 0.35;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    map: finalizeColorTexture(albedoCanvas, repeat[0], repeat[1], anisotropy),
    normalMap: heightBufferToNormalTexture(heights, size, 2.2, repeat[0], repeat[1], anisotropy),
    roughnessMap: finalizeDataTexture(roughCanvas, repeat[0], repeat[1], anisotropy),
  };
}

/**
 * Rich organic soil / planter bed texture for tree pits and landscaped borders.
 */
export function createSoilTextures(
  size: number,
  anisotropy: number,
  repeat: [number, number] = [3, 3],
): PbrTextureSet {
  const [albedoCanvas, aCtx] = createCanvas(size);
  const [roughCanvas, rCtx] = createCanvas(size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fine = hash2d(x, y, 401);
      const clod = hash2d(Math.floor(x / 4), Math.floor(y / 4), 419);
      const n = fine * 0.55 + clod * 0.45;

      const idx = (y * size + x) * 4;
      aImg.data[idx] = THREE.MathUtils.clamp(Math.round(74 + n * 38), 0, 255);
      aImg.data[idx + 1] = THREE.MathUtils.clamp(Math.round(58 + n * 28), 0, 255);
      aImg.data[idx + 2] = THREE.MathUtils.clamp(Math.round(44 + n * 20), 0, 255);
      aImg.data[idx + 3] = 255;

      const rough = Math.round(230 + (n - 0.5) * 20);
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      heights[y * size + x] = n;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    map: finalizeColorTexture(albedoCanvas, repeat[0], repeat[1], anisotropy),
    normalMap: heightBufferToNormalTexture(heights, size, 3.6, repeat[0], repeat[1], anisotropy),
    roughnessMap: finalizeDataTexture(roughCanvas, repeat[0], repeat[1], anisotropy),
  };
}

/**
 * Tileable multi-octave water ripple normal map for harbor/canal/fountain water surfaces.
 */
export function createWaterNormalTexture(size: number, anisotropy: number): THREE.CanvasTexture {
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const w1 = Math.sin(u * 2 + Math.cos(v * 3) * 0.7) * 0.45;
      const w2 = Math.cos(v * 4 - Math.sin(u * 3) * 0.8) * 0.3;
      const w3 = Math.sin((u + v) * 7) * 0.15;
      const w4 = Math.cos((u * 2 - v * 5) * 2) * 0.1;
      heights[y * size + x] = 0.5 + (w1 + w2 + w3 + w4) * 0.45;
    }
  }
  return heightBufferToNormalTexture(heights, size, 2.2, 8, 8, anisotropy);
}
