import type { ThemeId } from '../types/voidhub';

export type DashboardGraphicsQuality = 'low' | 'medium' | 'high';

export interface Dashboard3DSettings {
  animationsEnabled: boolean;
  motionIntensity: number; // 0.2 .. 1.5
  graphicsQuality: DashboardGraphicsQuality;
  lightingIntensity: number; // 0.3 .. 1.6
  reducedMotion: boolean;
  parallaxEnabled: boolean;
}

const STORAGE_KEY = 'voidhub_dashboard_3d_settings_v1';

export function getDefaultDashboard3DSettings(): Dashboard3DSettings {
  const prefersReduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const isLowEndHint =
    typeof navigator !== 'undefined' &&
    typeof navigator.hardwareConcurrency === 'number' &&
    navigator.hardwareConcurrency <= 4;

  return {
    animationsEnabled: !prefersReduced,
    motionIntensity: prefersReduced ? 0.35 : isLowEndHint ? 0.75 : 1.0,
    graphicsQuality: isLowEndHint ? 'low' : 'medium',
    lightingIntensity: 1.0,
    reducedMotion: prefersReduced,
    parallaxEnabled: !prefersReduced,
  };
}

export function loadDashboard3DSettings(): Dashboard3DSettings {
  const defaults = getDefaultDashboard3DSettings();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Dashboard3DSettings>;
    const quality: DashboardGraphicsQuality =
      parsed.graphicsQuality === 'low' ||
      parsed.graphicsQuality === 'medium' ||
      parsed.graphicsQuality === 'high'
        ? parsed.graphicsQuality
        : defaults.graphicsQuality;

    return {
      animationsEnabled:
        typeof parsed.animationsEnabled === 'boolean'
          ? parsed.animationsEnabled
          : defaults.animationsEnabled,
      motionIntensity:
        typeof parsed.motionIntensity === 'number'
          ? Math.max(0.2, Math.min(1.5, parsed.motionIntensity))
          : defaults.motionIntensity,
      graphicsQuality: quality,
      lightingIntensity:
        typeof parsed.lightingIntensity === 'number'
          ? Math.max(0.3, Math.min(1.6, parsed.lightingIntensity))
          : defaults.lightingIntensity,
      reducedMotion:
        typeof parsed.reducedMotion === 'boolean'
          ? parsed.reducedMotion
          : defaults.reducedMotion,
      parallaxEnabled:
        typeof parsed.parallaxEnabled === 'boolean'
          ? parsed.parallaxEnabled
          : defaults.parallaxEnabled,
    };
  } catch {
    return defaults;
  }
}

export function saveDashboard3DSettings(settings: Dashboard3DSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export interface ThemePalette3D {
  bg: number;
  primary: number;
  secondary: number;
  highlight: number;
  particle: number;
  ambient: number;
  isLight: boolean;
}

export function getThemePalette3D(theme: ThemeId): ThemePalette3D {
  switch (theme) {
    case 'midnight-amethyst':
      return {
        bg: 0x050510,
        primary: 0x7c3aed,
        secondary: 0x6366f1,
        highlight: 0xc4b5fd,
        particle: 0xa5b4fc,
        ambient: 0x2e2a66,
        isLight: false,
      };
    case 'eclipse-noir':
      return {
        bg: 0x060608,
        primary: 0xa855f7,
        secondary: 0x581c87,
        highlight: 0xe9d5ff,
        particle: 0xd8b4fe,
        ambient: 0x272030,
        isLight: false,
      };
    case 'amethyst-mist':
      return {
        bg: 0xf6f4fb,
        primary: 0x7c3aed,
        secondary: 0xa78bfa,
        highlight: 0x6d28d9,
        particle: 0x8b5cf6,
        ambient: 0xddd6fe,
        isLight: true,
      };
    case 'obsidian-violet':
    default:
      return {
        bg: 0x07050c,
        primary: 0x8b5cf6,
        secondary: 0x4c1d95,
        highlight: 0xd8b4fe,
        particle: 0xc4b5fd,
        ambient: 0x2d1f4e,
        isLight: false,
      };
  }
}

export const DASHBOARD_THEMES: Array<{
  id: ThemeId;
  label: string;
  swatch: string;
}> = [
  { id: 'obsidian-violet', label: 'Obsidian Violet', swatch: '#8b5cf6' },
  { id: 'midnight-amethyst', label: 'Midnight Amethyst', swatch: '#6366f1' },
  { id: 'eclipse-noir', label: 'Eclipse Noir', swatch: '#a855f7' },
  { id: 'amethyst-mist', label: 'Amethyst Mist', swatch: '#ddd6fe' },
];
