import { supabase } from './supabaseClient';
import {
  DEFAULT_CHARACTER_ID,
  type RunAchievementItem,
  type RunCosmeticItem,
  type RunMission,
  type RunProgress,
  type RunSummary,
} from './runTypes';
import { loadRunProgressRaw, saveRunProgressRaw } from './runStorage';

export const RUN_COSMETICS_CATALOG: RunCosmeticItem[] = [
  {
    id: 'cloak-amethyst',
    name: 'Amethyst Mantle',
    description: 'Royal violet woven cloak trailing softly in the forest wind.',
    slot: 'cloak',
    costCoins: 0,
    costGems: 0,
    accentHex: '#8b5cf6',
  },
  {
    id: 'cloak-obsidian',
    name: 'Obsidian Eclipse',
    description: 'Charcoal silk cloak trimmed with glowing indigo rune edges.',
    slot: 'cloak',
    costCoins: 180,
    costGems: 0,
    accentHex: '#4f46e5',
  },
  {
    id: 'cloak-crimson',
    name: 'Ember Sovereign',
    description: 'Ancient crimson royal cape gilded with molten gold accents.',
    slot: 'cloak',
    costCoins: 350,
    costGems: 3,
    accentHex: '#f43f5e',
  },
  {
    id: 'crown-amethyst',
    name: 'Void Crest Crown',
    description: 'Floating amethyst shard crown orbiting above the helm.',
    slot: 'crown',
    costCoins: 240,
    costGems: 2,
    accentHex: '#c084fc',
  },
  {
    id: 'crown-starlight',
    name: 'Astral Halo',
    description: 'Luminous golden circlet forged from kingdom star-glass.',
    slot: 'crown',
    costCoins: 420,
    costGems: 5,
    accentHex: '#facc15',
  },
  {
    id: 'blade-rune',
    name: 'Arcane Edge',
    description: 'Glowing violet rune blade carried across the knight’s back.',
    slot: 'blade',
    costCoins: 260,
    costGems: 2,
    accentHex: '#a855f7',
  },
  {
    id: 'blade-frost',
    name: 'Glacier Fang',
    description: 'Crystalline cyan broadsword pulsing with winter magic.',
    slot: 'blade',
    costCoins: 480,
    costGems: 6,
    accentHex: '#38bdf8',
  },
  {
    id: 'aura-mana',
    name: 'Mana Ring Aura',
    description: 'Subtle enchanted violet ring orbiting the runner’s stride.',
    slot: 'aura',
    costCoins: 320,
    costGems: 4,
    accentHex: '#7c3aed',
  },
  {
    id: 'aura-golden',
    name: 'Solar Ward Aura',
    description: 'Warm golden sanctuary ring illuminating the kingdom path.',
    slot: 'aura',
    costCoins: 600,
    costGems: 8,
    accentHex: '#fbbf24',
  },
  {
    id: 'trail-astral',
    name: 'Astral Spark Trail',
    description: 'Twin streams of shimmering violet mana sparks on every sprint.',
    slot: 'trail',
    costCoins: 220,
    costGems: 2,
    accentHex: '#d8b4fe',
  },
  {
    id: 'trail-emerald',
    name: 'Sylvan Firefly Trail',
    description: 'Bright emerald forest fireflies fluttering behind each leap.',
    slot: 'trail',
    costCoins: 380,
    costGems: 4,
    accentHex: '#34d399',
  },
];

export const RUN_ACHIEVEMENTS: RunAchievementItem[] = [
  {
    id: 'first-steps',
    title: 'Kingdom Runner',
    description: 'Complete your first run through the Fantasy Kingdom.',
    metric: 'runsPlayed',
    target: 1,
    rewardCoins: 60,
    rewardGems: 1,
  },
  {
    id: 'distance-1000',
    title: 'Pathfinder',
    description: 'Travel 1,000 meters across all runs.',
    metric: 'totalDistance',
    target: 1000,
    rewardCoins: 120,
    rewardGems: 2,
  },
  {
    id: 'distance-5000',
    title: 'Realm Voyager',
    description: 'Travel 5,000 meters across all runs.',
    metric: 'totalDistance',
    target: 5000,
    rewardCoins: 300,
    rewardGems: 5,
  },
  {
    id: 'score-2500',
    title: 'Arcane Sprinter',
    description: 'Reach a single-run score of 2,500.',
    metric: 'bestScore',
    target: 2500,
    rewardCoins: 180,
    rewardGems: 3,
  },
  {
    id: 'score-8000',
    title: 'Legend of Void',
    description: 'Reach a single-run score of 8,000.',
    metric: 'bestScore',
    target: 8000,
    rewardCoins: 450,
    rewardGems: 8,
  },
  {
    id: 'coins-500',
    title: 'Royal Treasurer',
    description: 'Collect 500 gold coins in total.',
    metric: 'totalCoins',
    target: 500,
    rewardCoins: 150,
    rewardGems: 3,
  },
  {
    id: 'gems-25',
    title: 'Crystal Seeker',
    description: 'Gather 25 magical gems in total.',
    metric: 'totalGems',
    target: 25,
    rewardCoins: 200,
    rewardGems: 4,
  },
  {
    id: 'relics-5',
    title: 'Relic Hunter',
    description: 'Discover 5 rare astral relics.',
    metric: 'totalRelics',
    target: 5,
    rewardCoins: 260,
    rewardGems: 5,
  },
  {
    id: 'custom-avatar',
    title: 'World Shaper',
    description: 'Import your own 3D character (.glb or .gltf).',
    metric: 'customCharacters',
    target: 1,
    rewardCoins: 120,
    rewardGems: 3,
  },
  {
    id: 'fashion-3',
    title: 'Royal Armory',
    description: 'Unlock 3 character cosmetics.',
    metric: 'cosmeticsOwned',
    target: 3,
    rewardCoins: 160,
    rewardGems: 2,
  },
];

const MISSION_POOL: Array<Omit<RunMission, 'progress' | 'claimed'>> = [
  {
    id: 'dist-350',
    title: 'Morning Patrol',
    description: 'Run 350m across the kingdom.',
    metric: 'distance',
    target: 350,
    rewardCoins: 75,
    rewardGems: 1,
  },
  {
    id: 'dist-900',
    title: 'Bridge Crossing',
    description: 'Cover 900m in total today.',
    metric: 'distance',
    target: 900,
    rewardCoins: 140,
    rewardGems: 2,
  },
  {
    id: 'coins-60',
    title: 'Gilded Trail',
    description: 'Collect 60 gold coins.',
    metric: 'coins',
    target: 60,
    rewardCoins: 90,
    rewardGems: 1,
  },
  {
    id: 'gems-5',
    title: 'Shards of Light',
    description: 'Pick up 5 magical gems.',
    metric: 'gems',
    target: 5,
    rewardCoins: 110,
    rewardGems: 2,
  },
  {
    id: 'jumps-18',
    title: 'Sky Strider',
    description: 'Jump 18 times over hazards.',
    metric: 'jumps',
    target: 18,
    rewardCoins: 80,
    rewardGems: 1,
  },
  {
    id: 'slides-12',
    title: 'Arcane Limbo',
    description: 'Slide 12 times under barriers.',
    metric: 'slides',
    target: 12,
    rewardCoins: 85,
    rewardGems: 1,
  },
  {
    id: 'powerups-3',
    title: 'Empowered Run',
    description: 'Activate 3 power-ups.',
    metric: 'powerups',
    target: 3,
    rewardCoins: 100,
    rewardGems: 2,
  },
  {
    id: 'score-1500',
    title: 'Royal Record',
    description: 'Score 1,500 points in one run.',
    metric: 'score',
    target: 1500,
    rewardCoins: 130,
    rewardGems: 2,
  },
  {
    id: 'runs-2',
    title: 'Back on the Path',
    description: 'Finish 2 runs today.',
    metric: 'runs',
    target: 2,
    rewardCoins: 70,
    rewardGems: 1,
  },
];

export function getTodayDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function generateDailyMissions(dateKey: string = getTodayDateKey()): RunMission[] {
  const seed = hashSeed(`voidhub-run:${dateKey}`);
  const picked: RunMission[] = [];
  const used = new Set<number>();
  let cursor = seed;

  while (picked.length < 3 && used.size < MISSION_POOL.length) {
    const idx = cursor % MISSION_POOL.length;
    cursor = Math.imul(cursor ^ (cursor >>> 13), 1597334677) >>> 0;
    if (used.has(idx)) {
      cursor += 7;
      continue;
    }
    used.add(idx);
    const tpl = MISSION_POOL[idx];
    picked.push({
      ...tpl,
      id: `${dateKey}:${tpl.id}`,
      progress: 0,
      claimed: false,
    });
  }
  return picked;
}

export function createDefaultRunProgress(dateKey: string = getTodayDateKey()): RunProgress {
  return {
    bestScore: 0,
    longestDistance: 0,
    totalScore: 0,
    totalDistance: 0,
    coinsBalance: 0,
    totalCoinsCollected: 0,
    gemsBalance: 0,
    totalGemsCollected: 0,
    totalRelicsCollected: 0,
    runsPlayed: 0,
    totalJumps: 0,
    totalSlides: 0,
    totalPowerUps: 0,
    unlockedCosmeticIds: ['cloak-amethyst'],
    equippedCosmetics: { cloak: 'cloak-amethyst' },
    claimedAchievementIds: [],
    missionsDate: dateKey,
    missions: generateDailyMissions(dateKey),
    selectedCharacterId: DEFAULT_CHARACTER_ID,
    updatedAt: new Date().toISOString(),
  };
}

export function loadRunProgress(dateKey: string = getTodayDateKey()): RunProgress {
  const raw = loadRunProgressRaw();
  const base = createDefaultRunProgress(dateKey);
  if (!raw) return base;

  const unlocked = Array.isArray(raw.unlockedCosmeticIds)
    ? Array.from(new Set(['cloak-amethyst', ...raw.unlockedCosmeticIds.filter((x) => typeof x === 'string')]))
    : base.unlockedCosmeticIds;

  const missionsValid =
    raw.missionsDate === dateKey &&
    Array.isArray(raw.missions) &&
    raw.missions.length === 3;

  return {
    ...base,
    ...raw,
    bestScore: Number(raw.bestScore) || 0,
    longestDistance: Number(raw.longestDistance) || 0,
    totalScore: Number(raw.totalScore) || 0,
    totalDistance: Number(raw.totalDistance) || 0,
    coinsBalance: Number(raw.coinsBalance) || 0,
    totalCoinsCollected: Number(raw.totalCoinsCollected) || 0,
    gemsBalance: Number(raw.gemsBalance) || 0,
    totalGemsCollected: Number(raw.totalGemsCollected) || 0,
    totalRelicsCollected: Number(raw.totalRelicsCollected) || 0,
    runsPlayed: Number(raw.runsPlayed) || 0,
    totalJumps: Number(raw.totalJumps) || 0,
    totalSlides: Number(raw.totalSlides) || 0,
    totalPowerUps: Number(raw.totalPowerUps) || 0,
    unlockedCosmeticIds: unlocked,
    equippedCosmetics:
      raw.equippedCosmetics && typeof raw.equippedCosmetics === 'object'
        ? { cloak: 'cloak-amethyst', ...raw.equippedCosmetics }
        : base.equippedCosmetics,
    claimedAchievementIds: Array.isArray(raw.claimedAchievementIds)
      ? raw.claimedAchievementIds.filter((x) => typeof x === 'string')
      : [],
    missionsDate: dateKey,
    missions: missionsValid ? (raw.missions as RunMission[]) : generateDailyMissions(dateKey),
    selectedCharacterId:
      typeof raw.selectedCharacterId === 'string' && raw.selectedCharacterId
        ? raw.selectedCharacterId
        : DEFAULT_CHARACTER_ID,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : base.updatedAt,
  };
}

export function applyRunResultToProgress(
  current: RunProgress,
  summary: RunSummary
): { next: RunProgress; newlyCompletedMissionIds: string[] } {
  const bestScore = Math.max(current.bestScore, Math.round(summary.score));
  const longestDistance = Math.max(current.longestDistance, Math.round(summary.distance));
  const newlyCompletedMissionIds: string[] = [];

  const missions = current.missions.map((m) => {
    if (m.claimed) return m;
    let delta = 0;
    let nextProgress = m.progress;
    switch (m.metric) {
      case 'distance':
        delta = Math.round(summary.distance);
        nextProgress = Math.min(m.target, m.progress + delta);
        break;
      case 'coins':
        delta = summary.coins;
        nextProgress = Math.min(m.target, m.progress + delta);
        break;
      case 'gems':
        delta = summary.gems;
        nextProgress = Math.min(m.target, m.progress + delta);
        break;
      case 'jumps':
        delta = summary.jumps;
        nextProgress = Math.min(m.target, m.progress + delta);
        break;
      case 'slides':
        delta = summary.slides;
        nextProgress = Math.min(m.target, m.progress + delta);
        break;
      case 'powerups':
        delta = summary.powerUps;
        nextProgress = Math.min(m.target, m.progress + delta);
        break;
      case 'runs':
        nextProgress = Math.min(m.target, m.progress + 1);
        break;
      case 'score':
        nextProgress = Math.min(m.target, Math.max(m.progress, Math.round(summary.score)));
        break;
    }
    if (m.progress < m.target && nextProgress >= m.target) {
      newlyCompletedMissionIds.push(m.id);
    }
    return { ...m, progress: nextProgress };
  });

  const next: RunProgress = {
    ...current,
    bestScore,
    longestDistance,
    totalScore: current.totalScore + Math.round(summary.score),
    totalDistance: current.totalDistance + Math.round(summary.distance),
    coinsBalance: current.coinsBalance + summary.coins,
    totalCoinsCollected: current.totalCoinsCollected + summary.coins,
    gemsBalance: current.gemsBalance + summary.gems,
    totalGemsCollected: current.totalGemsCollected + summary.gems,
    totalRelicsCollected: current.totalRelicsCollected + summary.relics,
    runsPlayed: current.runsPlayed + 1,
    totalJumps: current.totalJumps + summary.jumps,
    totalSlides: current.totalSlides + summary.slides,
    totalPowerUps: current.totalPowerUps + summary.powerUps,
    missions,
    updatedAt: new Date().toISOString(),
  };

  saveRunProgressRaw(next);
  return { next, newlyCompletedMissionIds };
}

export function claimMissionReward(progress: RunProgress, missionId: string): RunProgress {
  const target = progress.missions.find((m) => m.id === missionId);
  if (!target || target.claimed || target.progress < target.target) {
    return progress;
  }
  const next: RunProgress = {
    ...progress,
    coinsBalance: progress.coinsBalance + target.rewardCoins,
    gemsBalance: progress.gemsBalance + target.rewardGems,
    missions: progress.missions.map((m) =>
      m.id === missionId ? { ...m, claimed: true } : m
    ),
    updatedAt: new Date().toISOString(),
  };
  saveRunProgressRaw(next);
  return next;
}

export function getAchievementMetricValue(
  progress: RunProgress,
  metric: RunAchievementItem['metric'],
  customCharacterCount: number
): number {
  switch (metric) {
    case 'bestScore':
      return progress.bestScore;
    case 'totalDistance':
      return progress.totalDistance;
    case 'totalCoins':
      return progress.totalCoinsCollected;
    case 'totalGems':
      return progress.totalGemsCollected;
    case 'totalRelics':
      return progress.totalRelicsCollected;
    case 'runsPlayed':
      return progress.runsPlayed;
    case 'customCharacters':
      return customCharacterCount;
    case 'cosmeticsOwned':
      return progress.unlockedCosmeticIds.length;
  }
}

export function claimRunAchievement(
  progress: RunProgress,
  achievementId: string,
  customCharacterCount: number
): RunProgress {
  if (progress.claimedAchievementIds.includes(achievementId)) return progress;
  const ach = RUN_ACHIEVEMENTS.find((a) => a.id === achievementId);
  if (!ach) return progress;
  const val = getAchievementMetricValue(progress, ach.metric, customCharacterCount);
  if (val < ach.target) return progress;

  const next: RunProgress = {
    ...progress,
    coinsBalance: progress.coinsBalance + ach.rewardCoins,
    gemsBalance: progress.gemsBalance + ach.rewardGems,
    claimedAchievementIds: [...progress.claimedAchievementIds, ach.id],
    updatedAt: new Date().toISOString(),
  };
  saveRunProgressRaw(next);
  return next;
}

export function unlockCosmetic(
  progress: RunProgress,
  cosmeticId: string
): { ok: true; next: RunProgress } | { ok: false; error: string } {
  const item = RUN_COSMETICS_CATALOG.find((c) => c.id === cosmeticId);
  if (!item) return { ok: false, error: 'Cosmetic item not found.' };
  if (progress.unlockedCosmeticIds.includes(cosmeticId)) {
    return {
      ok: true,
      next: equipCosmetic(progress, cosmeticId),
    };
  }
  if (progress.coinsBalance < item.costCoins || progress.gemsBalance < item.costGems) {
    return { ok: false, error: 'Not enough coins or gems to unlock this item.' };
  }
  const next: RunProgress = {
    ...progress,
    coinsBalance: progress.coinsBalance - item.costCoins,
    gemsBalance: progress.gemsBalance - item.costGems,
    unlockedCosmeticIds: [...progress.unlockedCosmeticIds, item.id],
    equippedCosmetics: { ...progress.equippedCosmetics, [item.slot]: item.id },
    updatedAt: new Date().toISOString(),
  };
  saveRunProgressRaw(next);
  return { ok: true, next };
}

export function equipCosmetic(progress: RunProgress, cosmeticId: string): RunProgress {
  const item = RUN_COSMETICS_CATALOG.find((c) => c.id === cosmeticId);
  if (!item || !progress.unlockedCosmeticIds.includes(cosmeticId)) return progress;
  const currentlyEquipped = progress.equippedCosmetics[item.slot] === item.id;
  const nextEquipped = { ...progress.equippedCosmetics };
  if (currentlyEquipped && item.slot !== 'cloak') {
    delete nextEquipped[item.slot];
  } else {
    nextEquipped[item.slot] = item.id;
  }
  const next: RunProgress = {
    ...progress,
    equippedCosmetics: nextEquipped,
    updatedAt: new Date().toISOString(),
  };
  saveRunProgressRaw(next);
  return next;
}

// ---------------------------------------------------------------------------
// Optional Supabase sync (gracefully skips if migration table is absent)
// ---------------------------------------------------------------------------

export async function syncRunProgressFromCloud(
  userId: string,
  local: RunProgress
): Promise<{ progress: RunProgress; synced: boolean }> {
  if (!supabase || !userId) return { progress: local, synced: false };
  try {
    const { data, error } = await supabase
      .from('voidhub_run_progress')
      .select('data, updated_at')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      const code = (error as { code?: string }).code || '';
      if (code === '42P01' || code === 'PGRST205') {
        return { progress: local, synced: false };
      }
      return { progress: local, synced: false };
    }

    if (!data?.data || typeof data.data !== 'object') {
      await pushRunProgressToCloud(userId, local);
      return { progress: local, synced: true };
    }

    const remote = data.data as Partial<RunProgress>;
    const merged: RunProgress = {
      ...local,
      bestScore: Math.max(local.bestScore, Number(remote.bestScore) || 0),
      longestDistance: Math.max(local.longestDistance, Number(remote.longestDistance) || 0),
      totalScore: Math.max(local.totalScore, Number(remote.totalScore) || 0),
      totalDistance: Math.max(local.totalDistance, Number(remote.totalDistance) || 0),
      coinsBalance: Math.max(local.coinsBalance, Number(remote.coinsBalance) || 0),
      totalCoinsCollected: Math.max(
        local.totalCoinsCollected,
        Number(remote.totalCoinsCollected) || 0
      ),
      gemsBalance: Math.max(local.gemsBalance, Number(remote.gemsBalance) || 0),
      totalGemsCollected: Math.max(
        local.totalGemsCollected,
        Number(remote.totalGemsCollected) || 0
      ),
      totalRelicsCollected: Math.max(
        local.totalRelicsCollected,
        Number(remote.totalRelicsCollected) || 0
      ),
      runsPlayed: Math.max(local.runsPlayed, Number(remote.runsPlayed) || 0),
      unlockedCosmeticIds: Array.from(
        new Set([
          ...local.unlockedCosmeticIds,
          ...(Array.isArray(remote.unlockedCosmeticIds) ? remote.unlockedCosmeticIds : []),
        ])
      ),
      claimedAchievementIds: Array.from(
        new Set([
          ...local.claimedAchievementIds,
          ...(Array.isArray(remote.claimedAchievementIds) ? remote.claimedAchievementIds : []),
        ])
      ),
      updatedAt: new Date().toISOString(),
    };
    saveRunProgressRaw(merged);
    await pushRunProgressToCloud(userId, merged);
    return { progress: merged, synced: true };
  } catch {
    return { progress: local, synced: false };
  }
}

export async function pushRunProgressToCloud(
  userId: string,
  progress: RunProgress
): Promise<boolean> {
  if (!supabase || !userId) return false;
  try {
    const { error } = await supabase.from('voidhub_run_progress').upsert(
      {
        user_id: userId,
        best_score: progress.bestScore,
        total_distance: progress.totalDistance,
        coins_balance: progress.coinsBalance,
        gems_balance: progress.gemsBalance,
        data: progress,
        updated_at: progress.updatedAt,
      },
      { onConflict: 'user_id' }
    );
    return !error;
  } catch {
    return false;
  }
}
