import type {
  AchievementDefinition,
  CloudNotification,
  LocalProfile,
  LoginStreak,
  LuaScript,
  ProgressionStats,
  UserAchievement,
  UserProgression,
  XpTransaction,
} from '../types/voidhub';

const LOCAL_PROGRESSION_KEY = 'voidhub_progression_v1';

export const LEVEL_TITLES: Array<{ min: number; max: number | null; title: string }> = [
  { min: 1, max: 4, title: 'Beginner' },
  { min: 5, max: 9, title: 'Explorer' },
  { min: 10, max: 19, title: 'Skilled Creator' },
  { min: 20, max: 29, title: 'Expert' },
  { min: 30, max: 49, title: 'Elite' },
  { min: 50, max: 74, title: 'Master' },
  { min: 75, max: 99, title: 'Legend' },
  { min: 100, max: null, title: 'VOID LEGEND' },
];

export function totalXpForLevel(level: number): number {
  const lvl = Math.max(1, Math.floor(level));
  if (lvl === 1) return 0;
  return (lvl - 1) * (20 + 15 * lvl);
}

export function computeLevelFromXp(totalXp: number): number {
  const xp = Math.max(0, Math.floor(totalXp || 0));
  let lvl = 1;
  while (lvl < 500 && totalXpForLevel(lvl + 1) <= xp) {
    lvl += 1;
  }
  return lvl;
}

export function getLevelTitle(level: number): string {
  if (level >= 100) return 'VOID LEGEND';
  if (level >= 75) return 'Legend';
  if (level >= 50) return 'Master';
  if (level >= 30) return 'Elite';
  if (level >= 20) return 'Expert';
  if (level >= 10) return 'Skilled Creator';
  if (level >= 5) return 'Explorer';
  return 'Beginner';
}

export interface LevelProgressInfo {
  level: number;
  title: string;
  totalXp: number;
  currentLevelFloorXp: number;
  nextLevelXp: number;
  xpIntoLevel: number;
  xpNeededForNext: number;
  xpRemaining: number;
  percent: number;
}

export function getLevelProgress(totalXp: number): LevelProgressInfo {
  const safeXp = Math.max(0, Math.floor(totalXp || 0));
  const level = computeLevelFromXp(safeXp);
  const title = getLevelTitle(level);
  const currentLevelFloorXp = totalXpForLevel(level);
  const nextLevelXp = totalXpForLevel(level + 1);
  const xpNeededForNext = Math.max(1, nextLevelXp - currentLevelFloorXp);
  const xpIntoLevel = Math.max(0, safeXp - currentLevelFloorXp);
  const xpRemaining = Math.max(0, nextLevelXp - safeXp);
  const percent = Math.min(100, Math.max(0, Math.round((xpIntoLevel / xpNeededForNext) * 100)));

  return {
    level,
    title,
    totalXp: safeXp,
    currentLevelFloorXp,
    nextLevelXp,
    xpIntoLevel,
    xpNeededForNext,
    xpRemaining,
    percent,
  };
}

export const DEFAULT_ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: 'first_steps',
    name: 'First Steps',
    description: 'Create your VOIDHUB developer account and enter the workspace.',
    category: 'Beginner',
    icon: 'trophy',
    xpReward: 25,
    conditionType: 'account_created',
    conditionTarget: 1,
    conditionLabel: 'Create your account',
    isActive: true,
    sortOrder: 10,
  },
  {
    id: 'profile_complete',
    name: 'Profile Complete',
    description: 'Complete your display name, username handle, and bio.',
    category: 'Beginner',
    icon: 'user-check',
    xpReward: 50,
    conditionType: 'profile_complete',
    conditionTarget: 1,
    conditionLabel: 'Complete your profile',
    isActive: true,
    sortOrder: 20,
  },
  {
    id: 'script_creator',
    name: 'Script Creator',
    description: 'Publish your first public Roblox Lua script to the community.',
    category: 'Beginner',
    icon: 'code',
    xpReward: 100,
    conditionType: 'published_scripts',
    conditionTarget: 1,
    conditionLabel: 'Publish your first script',
    isActive: true,
    sortOrder: 30,
  },
  {
    id: 'rising_creator',
    name: 'Rising Creator',
    description: 'Publish 5 public Lua scripts to share with other scripters.',
    category: 'Creator',
    icon: 'rocket',
    xpReward: 150,
    conditionType: 'published_scripts',
    conditionTarget: 5,
    conditionLabel: 'Publish 5 public scripts',
    isActive: true,
    sortOrder: 40,
  },
  {
    id: 'master_creator',
    name: 'Master Creator',
    description: 'Publish 25 public Lua scripts and build a serious script library.',
    category: 'Creator',
    icon: 'crown',
    xpReward: 500,
    conditionType: 'published_scripts',
    conditionTarget: 25,
    conditionLabel: 'Publish 25 public scripts',
    isActive: true,
    sortOrder: 50,
  },
  {
    id: 'popular_creator',
    name: 'Popular Creator',
    description: 'Earn 100 favorites from developers across your scripts.',
    category: 'Creator',
    icon: 'heart',
    xpReward: 400,
    conditionType: 'favorites_received',
    conditionTarget: 100,
    conditionLabel: 'Receive 100 favorites',
    isActive: true,
    sortOrder: 60,
  },
  {
    id: 'community_member',
    name: 'Community Member',
    description: 'Receive your first comment from another developer.',
    category: 'Community',
    icon: 'message-circle',
    xpReward: 50,
    conditionType: 'comments_received',
    conditionTarget: 1,
    conditionLabel: 'Receive your first comment',
    isActive: true,
    sortOrder: 70,
  },
  {
    id: 'social_star',
    name: 'Social Star',
    description: 'Receive 50 comments from community developers.',
    category: 'Community',
    icon: 'sparkles',
    xpReward: 300,
    conditionType: 'comments_received',
    conditionTarget: 50,
    conditionLabel: 'Receive 50 comments',
    isActive: true,
    sortOrder: 80,
  },
  {
    id: 'sharer',
    name: 'Sharer',
    description: 'Share your first script via public link or direct user share.',
    category: 'Community',
    icon: 'share-2',
    xpReward: 50,
    conditionType: 'scripts_shared',
    conditionTarget: 1,
    conditionLabel: 'Share your first script',
    isActive: true,
    sortOrder: 90,
  },
  {
    id: 'consistent',
    name: 'Consistent',
    description: 'Check in 3 days in a row to build momentum.',
    category: 'Dedication',
    icon: 'flame',
    xpReward: 75,
    conditionType: 'login_streak',
    conditionTarget: 3,
    conditionLabel: 'Reach a 3-day login streak',
    isActive: true,
    sortOrder: 100,
  },
  {
    id: 'dedicated',
    name: 'Dedicated',
    description: 'Maintain a 7-day daily login streak.',
    category: 'Dedication',
    icon: 'zap',
    xpReward: 150,
    conditionType: 'login_streak',
    conditionTarget: 7,
    conditionLabel: 'Reach a 7-day login streak',
    isActive: true,
    sortOrder: 110,
  },
  {
    id: 'veteran',
    name: 'Veteran',
    description: 'Reach a 30-day login streak and prove long-term mastery.',
    category: 'Dedication',
    icon: 'shield',
    xpReward: 600,
    conditionType: 'login_streak',
    conditionTarget: 30,
    conditionLabel: 'Reach a 30-day login streak',
    isActive: true,
    sortOrder: 120,
  },
];

export const EMPTY_PROGRESSION_STATS: ProgressionStats = {
  account_created: 0,
  profile_complete: 0,
  published_scripts: 0,
  favorites_received: 0,
  comments_received: 0,
  scripts_shared: 0,
  login_streak: 0,
};

export function getAchievementProgress(
  achievement: AchievementDefinition,
  stats: ProgressionStats,
  isUnlocked: boolean
): { current: number; target: number; percent: number } {
  const target = Math.max(1, achievement.conditionTarget || 1);
  if (isUnlocked) {
    return { current: target, target, percent: 100 };
  }

  let raw = 0;
  switch (achievement.conditionType) {
    case 'account_created':
      raw = stats.account_created;
      break;
    case 'profile_complete':
      raw = stats.profile_complete;
      break;
    case 'published_scripts':
      raw = stats.published_scripts;
      break;
    case 'favorites_received':
      raw = stats.favorites_received;
      break;
    case 'comments_received':
      raw = stats.comments_received;
      break;
    case 'scripts_shared':
      raw = stats.scripts_shared;
      break;
    case 'login_streak':
      raw = stats.login_streak;
      break;
    default:
      raw = 0;
  }

  const current = Math.min(target, Math.max(0, raw));
  const percent = Math.min(100, Math.round((current / target) * 100));
  return { current, target, percent };
}

interface StoredLocalProgression {
  totalXp: number;
  streak: LoginStreak;
  unlockedAchievements: UserAchievement[];
  transactions: XpTransaction[];
  showcaseIds: string[];
  notifications: CloudNotification[];
}

function getUtcDateString(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function getYesterdayUtcString(date = new Date()): string {
  const copy = new Date(date.getTime() - 24 * 60 * 60 * 1000);
  return copy.toISOString().slice(0, 10);
}

function loadStoredLocalProgression(): StoredLocalProgression {
  try {
    const raw = localStorage.getItem(LOCAL_PROGRESSION_KEY);
    if (!raw) {
      return {
        totalXp: 0,
        streak: { currentStreak: 0, longestStreak: 0, lastCheckinDate: null },
        unlockedAchievements: [],
        transactions: [],
        showcaseIds: [],
        notifications: [],
      };
    }
    const parsed = JSON.parse(raw) as Partial<StoredLocalProgression>;
    return {
      totalXp: Math.max(0, Number(parsed.totalXp) || 0),
      streak: parsed.streak || { currentStreak: 0, longestStreak: 0, lastCheckinDate: null },
      unlockedAchievements: Array.isArray(parsed.unlockedAchievements) ? parsed.unlockedAchievements : [],
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      showcaseIds: Array.isArray(parsed.showcaseIds) ? parsed.showcaseIds.slice(0, 5) : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
    };
  } catch {
    return {
      totalXp: 0,
      streak: { currentStreak: 0, longestStreak: 0, lastCheckinDate: null },
      unlockedAchievements: [],
      transactions: [],
      showcaseIds: [],
      notifications: [],
    };
  }
}

function saveStoredLocalProgression(data: StoredLocalProgression): void {
  try {
    localStorage.setItem(LOCAL_PROGRESSION_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export function loadLocalNotifications(): CloudNotification[] {
  return loadStoredLocalProgression().notifications;
}

export function saveLocalNotifications(notifications: CloudNotification[]): void {
  const stored = loadStoredLocalProgression();
  stored.notifications = notifications.slice(0, 50);
  saveStoredLocalProgression(stored);
}

function isProfileCompleteLocal(profile: LocalProfile): boolean {
  return (
    profile.displayName.trim().length >= 2 &&
    profile.handle.trim().length >= 3 &&
    profile.bio.trim().length >= 5
  );
}

function pushLocalNotificationOnce(
  stored: StoredLocalProgression,
  dedupeKey: string,
  notif: Omit<CloudNotification, 'id' | 'userId' | 'actorId' | 'scriptId' | 'isRead' | 'createdAt'>
): CloudNotification | null {
  const existing = stored.notifications.some((n) => n.id === `local_${dedupeKey}`);
  if (existing) return null;
  const created: CloudNotification = {
    id: `local_${dedupeKey}`,
    userId: 'local',
    actorId: null,
    scriptId: null,
    type: notif.type,
    title: notif.title,
    body: notif.body,
    isRead: false,
    createdAt: new Date().toISOString(),
  };
  stored.notifications = [created, ...stored.notifications].slice(0, 50);
  return created;
}

function grantLocalXpOnce(
  stored: StoredLocalProgression,
  actionType: string,
  xpAmount: number,
  referenceKey: string,
  description: string
): { awarded: boolean; newNotifications: CloudNotification[] } {
  const newNotifications: CloudNotification[] = [];
  if (xpAmount <= 0 || stored.transactions.some((t) => t.referenceKey === referenceKey)) {
    return { awarded: false, newNotifications };
  }

  const oldLevel = computeLevelFromXp(stored.totalXp);
  const oldTitle = getLevelTitle(oldLevel);

  stored.totalXp += xpAmount;
  stored.transactions = [
    {
      id: `ltx_${referenceKey}`,
      userId: 'local',
      actionType,
      xpAmount,
      referenceKey,
      description,
      createdAt: new Date().toISOString(),
    },
    ...stored.transactions,
  ].slice(0, 60);

  const newLevel = computeLevelFromXp(stored.totalXp);
  const newTitle = getLevelTitle(newLevel);

  if (newLevel > oldLevel) {
    const n = pushLocalNotificationOnce(stored, `lvl_${newLevel}`, {
      type: 'level_up',
      title: `Level Up! Reached Level ${newLevel}`,
      body: `You earned ${stored.totalXp} Total XP and reached Level ${newLevel} (${newTitle}).`,
    });
    if (n) newNotifications.push(n);
  }

  if (newTitle !== oldTitle) {
    const n = pushLocalNotificationOnce(stored, `title_${newTitle}`, {
      type: 'title_unlocked',
      title: `New Rank Title: ${newTitle}`,
      body: `Your progression unlocked the "${newTitle}" title at Level ${newLevel}.`,
    });
    if (n) newNotifications.push(n);
  }

  return { awarded: true, newNotifications };
}

/**
 * Evaluates local offline progression strictly with idempotent reference keys
 * (never grants duplicate XP or duplicate unlocks).
 */
export function evaluateLocalProgression(
  profile: LocalProfile,
  scripts: LuaScript[],
  options?: { claimDailyStreak?: boolean }
): {
  progression: UserProgression;
  newlyUnlocked: AchievementDefinition[];
  newNotifications: CloudNotification[];
  dailyXpAwarded: boolean;
} {
  const stored = loadStoredLocalProgression();
  const newlyUnlocked: AchievementDefinition[] = [];
  const newNotifications: CloudNotification[] = [];
  let dailyXpAwarded = false;

  if (options?.claimDailyStreak) {
    const today = getUtcDateString();
    const yesterday = getYesterdayUtcString();
    if (stored.streak.lastCheckinDate !== today) {
      const nextCurrent =
        stored.streak.lastCheckinDate === yesterday ? stored.streak.currentStreak + 1 : 1;
      const nextLongest = Math.max(nextCurrent, stored.streak.longestStreak);
      stored.streak = {
        currentStreak: nextCurrent,
        longestStreak: nextLongest,
        lastCheckinDate: today,
      };
      const res = grantLocalXpOnce(
        stored,
        'daily_streak',
        10,
        `daily_streak:${today}`,
        `Daily login streak (${nextCurrent} day${nextCurrent === 1 ? '' : 's'})`
      );
      dailyXpAwarded = res.awarded;
      newNotifications.push(...res.newNotifications);
    }
  }

  const publicScripts = scripts.filter((s) => s.isPublic && !s.isVault);
  const stats: ProgressionStats = {
    account_created: 0, // Account achievement requires Supabase Auth account
    profile_complete: isProfileCompleteLocal(profile) ? 1 : 0,
    published_scripts: publicScripts.length,
    favorites_received: 0,
    comments_received: 0,
    scripts_shared: publicScripts.length,
    login_streak: Math.max(stored.streak.currentStreak, stored.streak.longestStreak),
  };

  const hasFirstPublish = stored.unlockedAchievements.some(
    (ua) => ua.achievementId === 'script_creator'
  );
  if (hasFirstPublish) {
    for (const s of publicScripts) {
      const res = grantLocalXpOnce(
        stored,
        'publish_script',
        25,
        `publish_script:${s.id}`,
        `Published script: ${s.title}`
      );
      newNotifications.push(...res.newNotifications);
    }
  }

  const unlockedSet = new Set(stored.unlockedAchievements.map((u) => u.achievementId));
  for (const ach of DEFAULT_ACHIEVEMENTS) {
    if (unlockedSet.has(ach.id)) continue;
    const prog = getAchievementProgress(ach, stats, false);
    if (prog.current >= prog.target) {
      unlockedSet.add(ach.id);
      stored.unlockedAchievements = [
        {
          id: `lua_${ach.id}`,
          userId: 'local',
          achievementId: ach.id,
          unlockedAt: new Date().toISOString(),
        },
        ...stored.unlockedAchievements,
      ];
      newlyUnlocked.push(ach);

      const xpRes = grantLocalXpOnce(
        stored,
        'achievement_reward',
        ach.xpReward,
        `achievement:${ach.id}`,
        `Unlocked achievement: ${ach.name}`
      );
      newNotifications.push(...xpRes.newNotifications);

      const n = pushLocalNotificationOnce(stored, `ach_${ach.id}`, {
        type: 'achievement_unlocked',
        title: `Achievement Unlocked: ${ach.name} (+${ach.xpReward} XP)`,
        body: `[${ach.icon}] ${ach.description} · +${ach.xpReward} XP`,
      });
      if (n) newNotifications.push(n);
    }
  }

  // Keep valid showcase IDs synced
  const validShowcase = (profile.showcaseAchievementIds ?? stored.showcaseIds)
    .filter((id) => unlockedSet.has(id))
    .slice(0, 5);
  stored.showcaseIds = validShowcase;

  saveStoredLocalProgression(stored);

  const level = computeLevelFromXp(stored.totalXp);
  const levelTitle = getLevelTitle(level);

  return {
    progression: {
      totalXp: stored.totalXp,
      level,
      levelTitle,
      streak: stored.streak,
      stats,
      achievements: DEFAULT_ACHIEVEMENTS,
      unlockedAchievements: stored.unlockedAchievements,
      transactions: stored.transactions,
      showcaseIds: stored.showcaseIds,
      role: 'user',
      source: 'local',
    },
    newlyUnlocked,
    newNotifications,
    dailyXpAwarded,
  };
}

export function setLocalShowcaseBadges(achievementIds: string[]): string[] {
  const stored = loadStoredLocalProgression();
  const unlockedSet = new Set(stored.unlockedAchievements.map((u) => u.achievementId));
  const next = Array.from(new Set(achievementIds)).filter((id) => unlockedSet.has(id)).slice(0, 5);
  stored.showcaseIds = next;
  saveStoredLocalProgression(stored);
  return next;
}
