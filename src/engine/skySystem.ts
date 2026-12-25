import * as THREE from 'three';
import type { LightingSettings, SkyPreset } from './types.ts';

export interface ResolvedLighting {
  skyPreset: SkyPreset;
  mode: 'basic' | 'realistic';
  skyTopColor: string;
  skyHorizonColor: string;
  skyBottomColor: string;
  cloudDensity: number;
  starIntensity: number;
  sunDiscSize: number;
  clockTime: number;
  sunAzimuth: number;
  brightness: number;
  sunColor: string;
  ambientColor: string;
  ambientIntensity: number;
  groundBounceColor: string;
  rimColor: string;
  rimIntensity: number;
  rimEnabled: boolean;
  envIntensity: number;
  exposure: number;
  fogEnabled: boolean;
  fogMode: 'none' | 'exp2' | 'linear';
  fogNear: number;
  fogFar: number;
  fogColor: string;
  fogDensity: number;
  volumetricFog: boolean;
  volumetricDensity: number;
  volumetricColor: string;
  godRaysEnabled: boolean;
  godRaysIntensity: number;
  godRaysThreshold: number;
  godRaysDustMotes: boolean;
  lightColorTint: string;
  ambientTint: string;
  shadowEnabled: boolean;
  shadowSoftness: number;
  shadowMapResolution: number;
  shadowBias: number;
  shadowNormalBias: number;
  shadowDistance: number;
  toneMappingMode: 'aces' | 'agx' | 'reinhard' | 'cineon' | 'linear';
  contrast: number;
  saturation: number;
  warmth: number;
  specularBoost: number;
  skyReflections: boolean;
}

export interface SkyPresetDefinition
  extends Omit<
    ResolvedLighting,
    | 'mode'
    | 'shadowEnabled'
    | 'shadowSoftness'
    | 'shadowMapResolution'
    | 'shadowBias'
    | 'shadowNormalBias'
    | 'shadowDistance'
    | 'toneMappingMode'
    | 'fogMode'
    | 'fogNear'
    | 'fogFar'
    | 'volumetricFog'
    | 'volumetricDensity'
    | 'volumetricColor'
    | 'godRaysEnabled'
    | 'godRaysIntensity'
    | 'godRaysThreshold'
    | 'godRaysDustMotes'
    | 'lightColorTint'
    | 'ambientTint'
    | 'rimEnabled'
    | 'contrast'
    | 'saturation'
    | 'warmth'
    | 'specularBoost'
    | 'skyReflections'
  > {
  id: Exclude<SkyPreset, 'custom'>;
  label: string;
}

export const SKY_PRESETS: readonly SkyPresetDefinition[] = [
  {
    id: 'day',
    label: 'กลางวันใส',
    skyPreset: 'day',
    skyTopColor: '#2563eb',
    skyHorizonColor: '#bae6fd',
    skyBottomColor: '#64748b',
    cloudDensity: 0.48,
    starIntensity: 0,
    sunDiscSize: 1.0,
    clockTime: 13.5,
    sunAzimuth: 42,
    brightness: 2.2,
    sunColor: '#fff8ec',
    ambientColor: '#bfdbfe',
    ambientIntensity: 0.9,
    groundBounceColor: '#475569',
    rimColor: '#93c5fd',
    rimIntensity: 0.6,
    envIntensity: 0.85,
    exposure: 1.06,
    fogEnabled: true,
    fogColor: '#a8d1f0',
    fogDensity: 0.0045,
  },
  {
    id: 'sunset',
    label: 'เย็นแสงทอง',
    skyPreset: 'sunset',
    skyTopColor: '#312e81',
    skyHorizonColor: '#fb923c',
    skyBottomColor: '#451a2b',
    cloudDensity: 0.55,
    starIntensity: 0.25,
    sunDiscSize: 1.35,
    clockTime: 17.6,
    sunAzimuth: 72,
    brightness: 2.15,
    sunColor: '#ffb36b',
    ambientColor: '#fde68a',
    ambientIntensity: 0.72,
    groundBounceColor: '#5b3342',
    rimColor: '#c084fc',
    rimIntensity: 0.75,
    envIntensity: 0.75,
    exposure: 1.08,
    fogEnabled: true,
    fogColor: '#8d5152',
    fogDensity: 0.007,
  },
  {
    id: 'night',
    label: 'กลางคืน',
    skyPreset: 'night',
    skyTopColor: '#020617',
    skyHorizonColor: '#0f172a',
    skyBottomColor: '#090d16',
    cloudDensity: 0.18,
    starIntensity: 0.95,
    sunDiscSize: 0.9,
    clockTime: 22.5,
    sunAzimuth: 120,
    brightness: 0.95,
    sunColor: '#cbd5e1',
    ambientColor: '#3b82f6',
    ambientIntensity: 0.48,
    groundBounceColor: '#0f172a',
    rimColor: '#38bdf8',
    rimIntensity: 0.85,
    envIntensity: 0.45,
    exposure: 1.02,
    fogEnabled: true,
    fogColor: '#0b1220',
    fogDensity: 0.009,
  },
  {
    id: 'aurora',
    label: 'แสงเหนือ',
    skyPreset: 'aurora',
    skyTopColor: '#064e3b',
    skyHorizonColor: '#0f172a',
    skyBottomColor: '#042f2e',
    cloudDensity: 0.35,
    starIntensity: 0.8,
    sunDiscSize: 0.75,
    clockTime: 21.2,
    sunAzimuth: 200,
    brightness: 1.15,
    sunColor: '#6ee7b7',
    ambientColor: '#34d399',
    ambientIntensity: 0.62,
    groundBounceColor: '#064e3b',
    rimColor: '#818cf8',
    rimIntensity: 0.95,
    envIntensity: 0.6,
    exposure: 1.08,
    fogEnabled: true,
    fogColor: '#0b2530',
    fogDensity: 0.008,
  },
  {
    id: 'cyber',
    label: 'ไซเบอร์',
    skyPreset: 'cyber',
    skyTopColor: '#1e1b4b',
    skyHorizonColor: '#c026d3',
    skyBottomColor: '#09071a',
    cloudDensity: 0.25,
    starIntensity: 0.5,
    sunDiscSize: 1.15,
    clockTime: 19.3,
    sunAzimuth: 145,
    brightness: 1.5,
    sunColor: '#f472b6',
    ambientColor: '#818cf8',
    ambientIntensity: 0.68,
    groundBounceColor: '#311042',
    rimColor: '#22d3ee',
    rimIntensity: 1.1,
    envIntensity: 0.8,
    exposure: 1.1,
    fogEnabled: true,
    fogColor: '#3b1557',
    fogDensity: 0.0085,
  },
  {
    id: 'space',
    label: 'อวกาศ',
    skyPreset: 'space',
    skyTopColor: '#000005',
    skyHorizonColor: '#09091a',
    skyBottomColor: '#020208',
    cloudDensity: 0,
    starIntensity: 1.0,
    sunDiscSize: 0.65,
    clockTime: 15.0,
    sunAzimuth: 60,
    brightness: 1.85,
    sunColor: '#f8fafc',
    ambientColor: '#6366f1',
    ambientIntensity: 0.38,
    groundBounceColor: '#0f172a',
    rimColor: '#a855f7',
    rimIntensity: 0.85,
    envIntensity: 0.35,
    exposure: 1.04,
    fogEnabled: false,
    fogColor: '#050510',
    fogDensity: 0.002,
  },
];

export function resolveLightingFromSettings(l: LightingSettings): ResolvedLighting {
  const legacyPresetId: Exclude<SkyPreset, 'custom'> =
    l.skyPreset && l.skyPreset !== 'custom'
      ? l.skyPreset
      : l.preset === 'golden'
      ? 'sunset'
      : l.preset === 'studio_night'
      ? 'night'
      : 'day';
  const base = SKY_PRESETS.find((p) => p.id === legacyPresetId) ?? SKY_PRESETS[0];

  const mode: 'basic' | 'realistic' = l.mode === 'realistic' ? 'realistic' : 'basic';
  const isReal = mode === 'realistic';
  const sunCol = new THREE.Color(l.sunColor ?? base.sunColor);
  const rimCol = new THREE.Color(l.rimColor ?? base.rimColor);
  const ambCol = new THREE.Color(l.ambientColor ?? base.ambientColor);
  const bounceCol = new THREE.Color(l.groundBounceColor ?? base.groundBounceColor);
  const lightTintHex = l.lightColorTint && /^#[0-9a-fA-F]{6}$/.test(l.lightColorTint) ? l.lightColorTint : '#ffffff';
  const ambientTintHex = l.ambientTint && /^#[0-9a-fA-F]{6}$/.test(l.ambientTint) ? l.ambientTint : '#ffffff';
  if (lightTintHex.toLowerCase() !== '#ffffff') {
    const tint = new THREE.Color(lightTintHex);
    sunCol.multiply(tint);
    rimCol.multiply(tint);
  }
  if (ambientTintHex.toLowerCase() !== '#ffffff') {
    const aTint = new THREE.Color(ambientTintHex);
    ambCol.multiply(aTint);
    bounceCol.multiply(aTint);
  }

  return {
    skyPreset: l.skyPreset ?? base.id,
    mode,
    skyTopColor: l.skyTopColor ?? base.skyTopColor,
    skyHorizonColor: l.skyHorizonColor ?? base.skyHorizonColor,
    skyBottomColor: l.skyBottomColor ?? base.skyBottomColor,
    cloudDensity: l.cloudDensity ?? base.cloudDensity,
    starIntensity: l.starIntensity ?? base.starIntensity,
    sunDiscSize: l.sunDiscSize ?? base.sunDiscSize,
    clockTime: l.clockTime ?? base.clockTime,
    sunAzimuth: l.sunAzimuth ?? base.sunAzimuth,
    brightness: l.brightness ?? (isReal ? base.brightness * 1.15 : base.brightness),
    sunColor: `#${sunCol.getHexString()}`,
    ambientColor: `#${ambCol.getHexString()}`,
    ambientIntensity: l.ambientIntensity ?? (isReal ? base.ambientIntensity * 0.92 : base.ambientIntensity),
    groundBounceColor: `#${bounceCol.getHexString()}`,
    rimColor: `#${rimCol.getHexString()}`,
    rimIntensity: l.rimIntensity ?? (isReal ? base.rimIntensity * 1.25 : base.rimIntensity),
    rimEnabled: l.rimEnabled !== false,
    envIntensity: l.envIntensity ?? (isReal ? Math.max(base.envIntensity, 1.15) : base.envIntensity),
    exposure: l.exposure ?? (isReal ? base.exposure * 1.04 : base.exposure),
    fogEnabled: l.fogEnabled ?? (l.fogDensity > 0),
    fogMode: l.fogMode ?? (l.fogEnabled === false ? 'none' : 'exp2'),
    fogNear: l.fogNear ?? 35,
    fogFar: l.fogFar ?? 220,
    fogColor: l.fogColor ?? base.fogColor,
    fogDensity: l.fogDensity ?? base.fogDensity,
    volumetricFog: l.volumetricFog ?? isReal,
    volumetricDensity: l.volumetricDensity ?? (isReal ? 0.35 : 0),
    volumetricColor: l.volumetricColor ?? l.fogColor ?? base.skyHorizonColor,
    godRaysEnabled: l.godRaysEnabled ?? true,
    godRaysIntensity: l.godRaysIntensity ?? (isReal ? 0.55 : 0.38),
    godRaysThreshold: l.godRaysThreshold ?? 2.0,
    godRaysDustMotes: l.godRaysDustMotes ?? true,
    lightColorTint: lightTintHex,
    ambientTint: ambientTintHex,
    shadowEnabled: l.shadowEnabled !== false,
    shadowSoftness: l.shadowSoftness ?? (isReal ? 1.15 : 1.25),
    shadowMapResolution: l.shadowMapResolution ?? (isReal ? 2048 : 1024),
    shadowBias: l.shadowBias ?? -0.00045,
    shadowNormalBias: l.shadowNormalBias ?? 0.028,
    shadowDistance: l.shadowDistance ?? (isReal ? 14 : 13),
    toneMappingMode: l.toneMappingMode ?? 'aces',
    contrast: l.contrast ?? (isReal ? 1.06 : 1.0),
    saturation: l.saturation ?? (isReal ? 1.08 : 1.0),
    warmth: l.warmth ?? 0,
    specularBoost: l.specularBoost ?? (isReal ? 1.2 : 1.0),
    skyReflections: l.skyReflections ?? isReal,
  };
}

/**
 * Converts Roblox-style ClockTime (0..24) + Azimuth (deg) to a normalized sun/moon direction vector.
 */
export function computeSunDirection(
  clockTime: number,
  sunAzimuthDeg: number,
  out?: THREE.Vector3
): THREE.Vector3 {
  const t = ((clockTime % 24) + 24) % 24;
  // 6:00 = sunrise (0 deg), 12:00 = zenith (90 deg), 18:00 = sunset (180 deg)
  const elevAngle = ((t - 6) / 12) * Math.PI;
  const sinE = Math.sin(elevAngle);
  // Keep light gently above horizon at night as moonlight so the scene stays readable
  const y = sinE >= -0.05 ? Math.max(0.08, sinE) : Math.max(0.28, -sinE * 0.65);
  const horiz = Math.sqrt(Math.max(0.02, 1 - y * y));
  const az = ((sunAzimuthDeg ?? 42) * Math.PI) / 180;
  return (out ?? new THREE.Vector3()).set(Math.cos(az) * horiz, y, Math.sin(az) * horiz).normalize();
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uTopColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uBottomColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uCloudDensity;
  uniform float uStarIntensity;
  uniform float uSunDiscSize;
  varying vec3 vWorldDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.04;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = dir.y;

    // 3-stop smooth atmospheric gradient
    vec3 col;
    if (h >= 0.0) {
      col = mix(uHorizonColor, uTopColor, pow(clamp(h, 0.0, 1.0), 0.55));
    } else {
      col = mix(uHorizonColor, uBottomColor, pow(clamp(-h, 0.0, 1.0), 0.45));
    }

    // Crisp twinkling stars on upper hemisphere
    if (uStarIntensity > 0.01 && h > 0.02) {
      vec2 starUv = dir.xz / (h + 0.35) * 140.0;
      float s = hash(floor(starUv));
      if (s > 0.9945) {
        float brightness = smoothstep(0.9945, 0.9995, s) * smoothstep(0.02, 0.35, h);
        col += vec3(0.9, 0.95, 1.0) * brightness * uStarIntensity * 1.4;
      }
    }

    // Procedural layered clouds
    if (uCloudDensity > 0.01 && h > 0.01) {
      vec2 uv = dir.xz / (h + 0.22) * 1.45;
      float c = fbm(uv + vec2(1.7, -0.8));
      float mask = smoothstep(0.68 - uCloudDensity * 0.4, 0.92 - uCloudDensity * 0.25, c);
      float fade = smoothstep(0.01, 0.22, h);
      vec3 cloudCol = mix(uHorizonColor, vec3(1.0), 0.65);
      col = mix(col, cloudCol, mask * fade * min(0.88, uCloudDensity * 1.25));
    }

    // Sun / Moon disc & atmospheric halo aligned to real directional light
    if (uSunDiscSize > 0.01) {
      float cosAngle = max(dot(dir, normalize(uSunDir)), 0.0);
      float discRadius = mix(0.9992, 0.9955, clamp(uSunDiscSize * 0.5, 0.0, 1.0));
      float halo = pow(cosAngle, 18.0) * 0.28 * uSunDiscSize;
      float tightHalo = pow(cosAngle, 180.0) * 0.55;
      float disc = smoothstep(discRadius - 0.0012, discRadius + 0.0005, cosAngle);
      col += uSunColor * (halo + tightHalo);
      col = mix(col, uSunColor * 1.25 + vec3(0.25), disc);
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export interface SkyDomeHandle {
  mesh: THREE.Mesh;
  update: (resolved: ResolvedLighting, sunDir: THREE.Vector3) => void;
  setCustomTexture: (texture: THREE.Texture | null) => void;
  dispose: () => void;
}

export function createProceduralSkyDome(): SkyDomeHandle {
  const geo = new THREE.SphereGeometry(360, 32, 20);
  const shaderMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color('#2563eb') },
      uHorizonColor: { value: new THREE.Color('#bae6fd') },
      uBottomColor: { value: new THREE.Color('#64748b') },
      uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.5).normalize() },
      uSunColor: { value: new THREE.Color('#fff8ec') },
      uCloudDensity: { value: 0.45 },
      uStarIntensity: { value: 0.0 },
      uSunDiscSize: { value: 1.0 },
    },
  });

  const mesh: THREE.Mesh<THREE.SphereGeometry, THREE.Material> = new THREE.Mesh(geo, shaderMat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  let customMat: THREE.MeshBasicMaterial | null = null;
  let customTex: THREE.Texture | null = null;

  return {
    mesh,
    update(resolved, sunDir) {
      shaderMat.uniforms.uTopColor.value.set(resolved.skyTopColor);
      shaderMat.uniforms.uHorizonColor.value.set(resolved.skyHorizonColor);
      shaderMat.uniforms.uBottomColor.value.set(resolved.skyBottomColor);
      shaderMat.uniforms.uSunDir.value.copy(sunDir);
      shaderMat.uniforms.uSunColor.value.set(resolved.sunColor);
      shaderMat.uniforms.uCloudDensity.value = resolved.cloudDensity;
      shaderMat.uniforms.uStarIntensity.value = resolved.starIntensity;
      shaderMat.uniforms.uSunDiscSize.value = resolved.sunDiscSize;
    },
    setCustomTexture(texture) {
      if (customTex && customTex !== texture) {
        customTex.dispose();
        customTex = null;
      }
      if (!texture) {
        if (customMat) {
          customMat.dispose();
          customMat = null;
        }
        mesh.material = shaderMat;
        return;
      }
      customTex = texture;
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.needsUpdate = true;
      if (!customMat) {
        customMat = new THREE.MeshBasicMaterial({
          map: texture,
          side: THREE.BackSide,
          depthWrite: false,
          fog: false,
        });
      } else {
        customMat.map = texture;
        customMat.needsUpdate = true;
      }
      mesh.material = customMat;
    },
    dispose() {
      if (customTex) customTex.dispose();
      if (customMat) customMat.dispose();
      shaderMat.dispose();
      geo.dispose();
    },
  };
}
