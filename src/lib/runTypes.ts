export type RunScreenMode =
  | 'menu'
  | 'playing'
  | 'paused'
  | 'gameover';

export type RunGraphicsQuality = 'low' | 'medium' | 'high';

export type RunControlMode = 'swipe' | 'buttons' | 'both';

export type RunAnimRole = 'idle' | 'run' | 'jump' | 'slide';

export type RunPowerUpType = 'magnet' | 'shield' | 'boost' | 'multiplier';

export type RunObstacleKind =
  | 'fallen-tree'
  | 'rock'
  | 'magic-barrier'
  | 'crate'
  | 'creature'
  | 'crystal-hazard';

export type RunCollectibleKind = 'coin' | 'gem' | 'relic';

export interface RunSettings {
  graphicsQuality: RunGraphicsQuality;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  controlMode: RunControlMode;
  reduceMotion: boolean;
}

export interface RunCustomCharacterMeta {
  id: string;
  name: string;
  fileName: string;
  format: 'glb' | 'gltf';
  size: number;
  createdAt: string;
  externalAssetWarning?: string | null;
  largeFileWarning?: string | null;
  animationNames: string[];
  animMap: Partial<Record<RunAnimRole, string>>;
}

export interface RunMission {
  id: string;
  title: string;
  description: string;
  metric: 'distance' | 'coins' | 'gems' | 'jumps' | 'slides' | 'powerups' | 'score' | 'runs';
  target: number;
  progress: number;
  rewardCoins: number;
  rewardGems: number;
  claimed: boolean;
}

export interface RunCosmeticItem {
  id: string;
  name: string;
  description: string;
  slot: 'cloak' | 'crown' | 'aura' | 'blade' | 'trail';
  costCoins: number;
  costGems: number;
  accentHex: string;
}

export interface RunAchievementItem {
  id: string;
  title: string;
  description: string;
  metric: 'bestScore' | 'totalDistance' | 'totalCoins' | 'totalGems' | 'totalRelics' | 'runsPlayed' | 'customCharacters' | 'cosmeticsOwned';
  target: number;
  rewardCoins: number;
  rewardGems: number;
}

export interface RunProgress {
  bestScore: number;
  longestDistance: number;
  totalScore: number;
  totalDistance: number;
  coinsBalance: number;
  totalCoinsCollected: number;
  gemsBalance: number;
  totalGemsCollected: number;
  totalRelicsCollected: number;
  runsPlayed: number;
  totalJumps: number;
  totalSlides: number;
  totalPowerUps: number;
  unlockedCosmeticIds: string[];
  equippedCosmetics: Partial<Record<RunCosmeticItem['slot'], string>>;
  claimedAchievementIds: string[];
  missionsDate: string;
  missions: RunMission[];
  selectedCharacterId: string; // 'default-void-knight' or custom character id
  updatedAt: string;
}

export interface RunSummary {
  score: number;
  distance: number;
  coins: number;
  gems: number;
  relics: number;
  jumps: number;
  slides: number;
  powerUps: number;
  durationSec: number;
  maxSpeed: number;
  isNewBest: boolean;
  previousBest: number;
  hitReason: RunObstacleKind | null;
}

export interface RunHudSnapshot {
  score: number;
  distance: number;
  coins: number;
  gems: number;
  relics: number;
  speed: number;
  multiplier: number;
  hasShield: boolean;
  activePowerUps: Record<RunPowerUpType, number>; // remaining seconds
  biomeName: string;
  fpsEstimate?: number;
}

export interface RunLanePattern {
  /** Lane index -1 (left), 0 (center), +1 (right) */
  obstacles: Array<{
    lane: -1 | 0 | 1;
    kind: RunObstacleKind;
    zOffset?: number;
  }>;
  collectibles: Array<{
    lane: -1 | 0 | 1;
    kind: RunCollectibleKind;
    zOffset: number;
    yOffset: number;
  }>;
  powerUp?: {
    lane: -1 | 0 | 1;
    type: RunPowerUpType;
    zOffset: number;
  };
}

export const DEFAULT_CHARACTER_ID = 'default-void-knight';
