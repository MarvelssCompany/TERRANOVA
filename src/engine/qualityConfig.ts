import type {QualityPreset} from '@/src/store/useTwinStore';

export interface QualitySettings {
  preset: QualityPreset;
  label: string;
  dpr: number | [number, number];
  antialias: boolean;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  shadowFrustumHalfSize: number;
  textureSize: number;
  anisotropy: number;
  enableAoPass: boolean;
  enableWaterAnimation: boolean;
  vehicleCount: number;
  pedestrianCount: number;
  treeDetailLevel: 'low' | 'medium' | 'high';
  envMapResolution: number;
}

let cachedSoftwareGl: boolean | null = null;

/**
 * Detects software WebGL rasterizers (SwiftShader, llvmpipe, WARP)
 * from the GPU renderer string so rendering cost adapts gracefully.
 */
export function isSoftwareWebGL(): boolean {
  if (cachedSoftwareGl !== null) {
    return cachedSoftwareGl;
  }
  if (typeof document === 'undefined') {
    cachedSoftwareGl = false;
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
      : String(gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = false;
    return false;
  }
}

export function getQualitySettings(preset: QualityPreset): QualitySettings {
  const software = isSoftwareWebGL();

  switch (preset) {
    case 'performance':
      return {
        preset,
        label: 'Performance',
        dpr: 1,
        antialias: !software,
        shadowsEnabled: !software,
        shadowMapSize: 1024,
        shadowFrustumHalfSize: 150,
        textureSize: 256,
        anisotropy: 2,
        enableAoPass: false,
        enableWaterAnimation: true,
        vehicleCount: 16,
        pedestrianCount: 24,
        treeDetailLevel: 'low',
        envMapResolution: 64,
      };
    case 'high':
      return {
        preset,
        label: 'High Quality',
        dpr: software ? 1 : [1, 2],
        antialias: !software,
        shadowsEnabled: !software,
        shadowMapSize: software ? 1024 : 4096,
        shadowFrustumHalfSize: 220,
        textureSize: 1024,
        anisotropy: 16,
        enableAoPass: !software,
        enableWaterAnimation: true,
        vehicleCount: 34,
        pedestrianCount: 56,
        treeDetailLevel: 'high',
        envMapResolution: 256,
      };
    case 'balanced':
    default:
      return {
        preset: 'balanced',
        label: 'Balanced',
        dpr: software ? 1 : [1, 1.5],
        antialias: !software,
        shadowsEnabled: !software,
        shadowMapSize: software ? 1024 : 2048,
        shadowFrustumHalfSize: 185,
        textureSize: 512,
        anisotropy: 8,
        enableAoPass: false,
        enableWaterAnimation: true,
        vehicleCount: 24,
        pedestrianCount: 40,
        treeDetailLevel: 'medium',
        envMapResolution: 128,
      };
  }
}
