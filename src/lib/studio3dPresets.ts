import type {
  StudioMaterialConfig,
  StudioMaterialPreset,
  StudioUvConfig,
  TextureMapSlot,
} from '../types/voidhub';

export const DEFAULT_UV_CONFIG: StudioUvConfig = {
  scaleX: 1,
  scaleY: 1,
  offsetX: 0,
  offsetY: 0,
  rotationDeg: 0,
  wrapS: 'repeat',
  wrapT: 'repeat',
  filterMode: 'linear',
};

export function createDefaultMaterialConfig(
  overrides?: Partial<StudioMaterialConfig>
): StudioMaterialConfig {
  return {
    baseColor: overrides?.baseColor ?? '#8b5cf6',
    metalness: overrides?.metalness ?? 0.25,
    roughness: overrides?.roughness ?? 0.45,
    opacity: overrides?.opacity ?? 1,
    transparent: overrides?.transparent ?? false,
    alphaTest: overrides?.alphaTest ?? 0,
    emissiveColor: overrides?.emissiveColor ?? '#000000',
    emissiveIntensity: overrides?.emissiveIntensity ?? 0,
    doubleSided: overrides?.doubleSided ?? false,
    normalScale: overrides?.normalScale ?? 1,
    aoMapIntensity: overrides?.aoMapIntensity ?? 1,
    maps: { ...(overrides?.maps ?? {}) },
    uv: {
      ...DEFAULT_UV_CONFIG,
      ...(overrides?.uv ?? {}),
    },
    paintedTextureId: overrides?.paintedTextureId ?? null,
  };
}

export function cloneMaterialConfig(cfg: StudioMaterialConfig): StudioMaterialConfig {
  return {
    ...cfg,
    maps: { ...cfg.maps },
    uv: { ...cfg.uv },
  };
}

export const TEXTURE_MAP_SLOT_META: Array<{
  slot: TextureMapSlot;
  label: string;
  shortLabel: string;
  description: string;
  colorSpace: 'srgb' | 'linear';
}> = [
  {
    slot: 'map',
    label: 'Base Color / Albedo',
    shortLabel: 'Albedo',
    description: 'Surface diffuse color texture (sRGB)',
    colorSpace: 'srgb',
  },
  {
    slot: 'normalMap',
    label: 'Normal Map',
    shortLabel: 'Normal',
    description: 'Tangent-space surface micro-relief (Linear)',
    colorSpace: 'linear',
  },
  {
    slot: 'roughnessMap',
    label: 'Roughness Map',
    shortLabel: 'Roughness',
    description: 'Controls glossy vs matte response (Linear)',
    colorSpace: 'linear',
  },
  {
    slot: 'metalnessMap',
    label: 'Metallic Map',
    shortLabel: 'Metallic',
    description: 'Defines metallic vs dielectric regions (Linear)',
    colorSpace: 'linear',
  },
  {
    slot: 'aoMap',
    label: 'Ambient Occlusion',
    shortLabel: 'AO',
    description: 'Crevice shadowing using UV coordinates (Linear)',
    colorSpace: 'linear',
  },
  {
    slot: 'emissiveMap',
    label: 'Emissive Map',
    shortLabel: 'Emissive',
    description: 'Self-illuminating glow mask (sRGB)',
    colorSpace: 'srgb',
  },
];

export const BUILTIN_MATERIAL_PRESETS: StudioMaterialPreset[] = [
  {
    id: 'preset_plastic',
    name: 'Plastic',
    category: 'builtin',
    description: 'Clean molded ABS satin finish with soft specular highlight.',
    swatchColor: '#7c3aed',
    config: {
      baseColor: '#7c3aed',
      metalness: 0.0,
      roughness: 0.36,
      opacity: 1,
      transparent: false,
      alphaTest: 0,
      emissiveColor: '#000000',
      emissiveIntensity: 0,
      doubleSided: false,
      normalScale: 1,
      aoMapIntensity: 1,
    },
  },
  {
    id: 'preset_metal',
    name: 'Metal',
    category: 'builtin',
    description: 'Brushed dark titanium alloy with directional satin sheen.',
    swatchColor: '#64748b',
    config: {
      baseColor: '#7c8799',
      metalness: 0.92,
      roughness: 0.32,
      opacity: 1,
      transparent: false,
      alphaTest: 0,
      emissiveColor: '#000000',
      emissiveIntensity: 0,
      doubleSided: false,
      normalScale: 1,
      aoMapIntensity: 1,
    },
  },
  {
    id: 'preset_chrome',
    name: 'Chrome',
    category: 'builtin',
    description: 'Mirror-polished metallic reflector with near-zero roughness.',
    swatchColor: '#e2e8f0',
    config: {
      baseColor: '#eef2f7',
      metalness: 1.0,
      roughness: 0.04,
      opacity: 1,
      transparent: false,
      alphaTest: 0,
      emissiveColor: '#000000',
      emissiveIntensity: 0,
      doubleSided: false,
      normalScale: 1,
      aoMapIntensity: 1,
    },
  },
  {
    id: 'preset_glass',
    name: 'Glass',
    category: 'builtin',
    description: 'Translucent amethyst studio glass with crisp reflections.',
    swatchColor: '#a78bfa',
    config: {
      baseColor: '#d8ccff',
      metalness: 0.08,
      roughness: 0.06,
      opacity: 0.36,
      transparent: true,
      alphaTest: 0,
      emissiveColor: '#1e1036',
      emissiveIntensity: 0.12,
      doubleSided: true,
      normalScale: 1,
      aoMapIntensity: 1,
    },
  },
  {
    id: 'preset_rubber',
    name: 'Rubber',
    category: 'builtin',
    description: 'High-grip matte vulcanized elastomer with broad diffuse rolloff.',
    swatchColor: '#1f2937',
    config: {
      baseColor: '#1e1d26',
      metalness: 0.0,
      roughness: 0.9,
      opacity: 1,
      transparent: false,
      alphaTest: 0,
      emissiveColor: '#000000',
      emissiveIntensity: 0,
      doubleSided: false,
      normalScale: 1,
      aoMapIntensity: 1,
    },
  },
  {
    id: 'preset_wood',
    name: 'Wood',
    category: 'builtin',
    description: 'Warm satin walnut timber tone calibrated for grain maps.',
    swatchColor: '#8b5a3c',
    config: {
      baseColor: '#8d5b3e',
      metalness: 0.0,
      roughness: 0.72,
      opacity: 1,
      transparent: false,
      alphaTest: 0,
      emissiveColor: '#000000',
      emissiveIntensity: 0,
      doubleSided: false,
      normalScale: 1.15,
      aoMapIntensity: 1,
    },
  },
  {
    id: 'preset_concrete',
    name: 'Concrete',
    category: 'builtin',
    description: 'Architectural raw concrete with high roughness & subtle AO weight.',
    swatchColor: '#71717a',
    config: {
      baseColor: '#7c7f87',
      metalness: 0.0,
      roughness: 0.95,
      opacity: 1,
      transparent: false,
      alphaTest: 0,
      emissiveColor: '#000000',
      emissiveIntensity: 0,
      doubleSided: false,
      normalScale: 1.25,
      aoMapIntensity: 1.2,
    },
  },
  {
    id: 'preset_neon',
    name: 'Neon',
    category: 'builtin',
    description: 'VOIDHUB electric violet emitter with luminous emissive core.',
    swatchColor: '#c026d3',
    config: {
      baseColor: '#a855f7',
      metalness: 0.1,
      roughness: 0.22,
      opacity: 1,
      transparent: false,
      alphaTest: 0,
      emissiveColor: '#a855f7',
      emissiveIntensity: 2.2,
      doubleSided: false,
      normalScale: 1,
      aoMapIntensity: 0.5,
    },
  },
];

export function applyPresetToMaterialConfig(
  current: StudioMaterialConfig,
  preset: StudioMaterialPreset
): StudioMaterialConfig {
  return {
    ...cloneMaterialConfig(current),
    ...preset.config,
  };
}
