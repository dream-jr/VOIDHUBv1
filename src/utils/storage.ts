import defaultAvatarUrl from '../assets/images/voidhub_dev_avatar_1797429920274.jpg';
import heroBackdropUrl from '../assets/images/voidhub_glass_backdrop_1797429920276.jpg';
import albumObsidianDriftUrl from '../assets/images/album_obsidian_drift_1797506824539.jpg';
import albumAmethystNocturneUrl from '../assets/images/album_amethyst_nocturne_1797506825426.jpg';
import albumMidnightCompilerUrl from '../assets/images/album_midnight_compiler_1797506825673.jpg';
import albumVelvetHorizonUrl from '../assets/images/album_velvet_horizon_1797506826699.jpg';
import type {
  AiConversation,
  AiSavedNote,
  BackupPayload,
  ChillSoundId,
  LocalProfile,
  LuaScript,
  ModelCategory,
  MusicTrack,
  PersistedChillState,
  PersistedMusicState,
  PersistedStudio3DState,
  ScriptCategory,
  ScriptVersion,
  StudioEnvironmentPreset,
  StudioMaterialPreset,
  StudioMaterialProject,
  StudioModelRecord,
  StudioTextureRecord,
  VoidHubSettings,
} from '../types/voidhub';

const KEYS = {
  SCRIPTS: 'voidhub_scripts_v1',
  VERSIONS: 'voidhub_versions_v1',
  SETTINGS: 'voidhub_settings_v1',
  PROFILE: 'voidhub_profile_v1',
  VAULT_HASH: 'voidhub_vault_hash_v1',
  INITIALIZED: 'voidhub_initialized_v1',
  LAST_SYNC: 'voidhub_last_sync_v1',
  EDITOR_TABS: 'voidhub_editor_tabs_v1',
  EDITOR_DRAFTS: 'voidhub_editor_drafts_v1',
  SCRIPT_FOLDERS: 'voidhub_script_folders_v1',
  AI_CONVERSATIONS: 'voidhub_ai_conversations_v1',
  AI_NOTES: 'voidhub_ai_notes_v1',
  MUSIC_STATE: 'voidhub_music_state_v1',
  CHILL_STATE: 'voidhub_chill_state_v1',
  STUDIO_3D_STATE: 'voidhub_studio3d_state_v1',
};

export const DEFAULT_AVATAR_URL = defaultAvatarUrl;
export const HERO_BACKDROP_URL = heroBackdropUrl;
export const BUILTIN_MUSIC_TRACKS: MusicTrack[] = [
  {
    id: 'builtin_obsidian_drift',
    title: 'Obsidian Drift',
    artist: 'VOIDHUB Sessions',
    album: 'Nocturnal Lo-Fi Vol. I',
    durationSeconds: 26,
    artworkUrl: albumObsidianDriftUrl,
    source: 'builtin',
    presetId: 'obsidian-drift',
    addedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin_amethyst_nocturne',
    title: 'Amethyst Nocturne',
    artist: 'VOIDHUB Sessions',
    album: 'Crystal Synthwave',
    durationSeconds: 23,
    artworkUrl: albumAmethystNocturneUrl,
    source: 'builtin',
    presetId: 'amethyst-nocturne',
    addedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin_midnight_compiler',
    title: 'Midnight Compiler',
    artist: 'VOIDHUB Sessions',
    album: 'Deep Focus Rhodes',
    durationSeconds: 28,
    artworkUrl: albumMidnightCompilerUrl,
    source: 'builtin',
    presetId: 'midnight-compiler',
    addedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin_velvet_horizon',
    title: 'Velvet Horizon',
    artist: 'VOIDHUB Sessions',
    album: 'Ambient Chillstep',
    durationSeconds: 31,
    artworkUrl: albumVelvetHorizonUrl,
    source: 'builtin',
    presetId: 'velvet-horizon',
    addedAt: '2026-01-01T00:00:00.000Z',
  },
];
export const CUSTOM_TRACK_ARTWORK_URL = albumObsidianDriftUrl;

export const SCRIPT_CATEGORIES: ScriptCategory[] = [
  'Utility',
  'Combat',
  'UI Library',
  'Admin',
  'Movement',
  'Farming',
  'Visuals',
  'Network',
];

export const DEFAULT_SETTINGS: VoidHubSettings = {
  theme: 'obsidian-violet',
  editorEngine: 'codemirror',
  editorTheme: 'voidhub-dark',
  fontSize: 14,
  fontFamily: 'jetbrains-mono',
  tabSize: 2,
  indentUsingTabs: false,
  wordWrap: true,
  minimap: false,
  showLineNumbers: true,
  autoSave: true,
  autoSnapshot: true,
  aiEnabled: true,
  aiResponseStyle: 'balanced',
  aiIncludeExplanations: true,
  aiSaveHistory: true,
};

export const DEFAULT_PROFILE: LocalProfile = {
  displayName: 'Void Developer',
  handle: 'void_scripter',
  bio: 'Roblox Luau engineer building modular utilities, UI frameworks, and service controllers.',
  avatarUrl: DEFAULT_AVATAR_URL,
};

export function createId(prefix = 'vh'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createShareSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28) || 'script';
  const suffix = Math.random().toString(36).slice(2, 7);
  return `${base}-${suffix}`;
}

export function getStarterScripts(): { scripts: LuaScript[]; versions: ScriptVersion[] } {
  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();

  const s1Id = 'vh_starter_smooth_cam';
  const s2Id = 'vh_starter_remote_guard';
  const s3Id = 'vh_starter_tween_hud';
  const s4Id = 'vh_starter_vault_token';

  const s1Code = `-- Smooth Orbital Camera Controller (Client)
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local UserInputService = game:GetService("UserInputService")

local LocalPlayer = Players.LocalPlayer
local Camera = workspace.CurrentCamera

local CameraConfig = {
  Sensitivity = 0.28,
  Damping = 0.14,
  MinPitch = -65,
  MaxPitch = 65,
  ZoomDistance = 14,
}

local targetYaw, targetPitch = 0, -18
local currentYaw, currentPitch = 0, -18

local function clamp(val, minVal, maxVal)
  return math.max(minVal, math.min(maxVal, val))
end

UserInputService.InputChanged:Connect(function(input, processed)
  if processed then return end
  if input.UserInputType == Enum.UserInputType.MouseMovement then
    targetYaw -= input.Delta.X * CameraConfig.Sensitivity
    targetPitch = clamp(targetPitch - input.Delta.Y * CameraConfig.Sensitivity, CameraConfig.MinPitch, CameraConfig.MaxPitch)
  end
end)

RunService.RenderStepped:Connect(function()
  local character = LocalPlayer.Character
  local root = character and character:FindFirstChild("HumanoidRootPart")
  if not root then return end

  currentYaw += (targetYaw - currentYaw) * CameraConfig.Damping
  currentPitch += (targetPitch - currentPitch) * CameraConfig.Damping

  local rotation = CFrame.fromOrientation(math.rad(currentPitch), math.rad(currentYaw), 0)
  local focus = root.Position + Vector3.new(0, 2.5, 0)
  Camera.CameraType = Enum.CameraType.Scriptable
  Camera.CFrame = CFrame.new(focus) * rotation * CFrame.new(0, 0, CameraConfig.ZoomDistance)
end)`;

  const s2Code = `-- Server RemoteEvent Rate Limiter & Schema Validator
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Players = game:GetService("Players")

local RemoteGuard = {}
local lastInvocation = {}

function RemoteGuard.CanInvoke(player, actionName, cooldownSeconds)
  local userMap = lastInvocation[player.UserId]
  if not userMap then
    userMap = {}
    lastInvocation[player.UserId] = userMap
  end

  local now = os.clock()
  local previous = userMap[actionName] or 0
  if (now - previous) < cooldownSeconds then
    return false
  end

  userMap[actionName] = now
  return true
end

Players.PlayerRemoving:Connect(function(player)
  lastInvocation[player.UserId] = nil
end)

return RemoteGuard`;

  const s3Code = `-- Glassmorphic Tween Notification Banner
local TweenService = game:GetService("TweenService")
local Players = game:GetService("Players")

local LocalPlayer = Players.LocalPlayer
local PlayerGui = LocalPlayer:WaitForChild("PlayerGui")

local function createBanner(titleText, subtitleText)
  local gui = Instance.new("ScreenGui")
  gui.Name = "VoidNotification"
  gui.ResetOnSpawn = false
  gui.Parent = PlayerGui

  local card = Instance.new("Frame")
  card.Size = UDim2.fromOffset(320, 68)
  card.Position = UDim2.new(1, 20, 1, -92)
  card.BackgroundColor3 = Color3.fromRGB(16, 12, 28)
  card.BackgroundTransparency = 0.15
  card.Parent = gui

  local corner = Instance.new("UICorner")
  corner.CornerRadius = UDim.new(0, 12)
  corner.Parent = card

  local stroke = Instance.new("UIStroke")
  stroke.Color = Color3.fromRGB(139, 92, 246)
  stroke.Transparency = 0.45
  stroke.Thickness = 1
  stroke.Parent = card

  local title = Instance.new("TextLabel")
  title.Size = UDim2.new(1, -24, 0, 24)
  title.Position = UDim2.fromOffset(12, 10)
  title.BackgroundTransparency = 1
  title.Font = Enum.Font.GothamBold
  title.TextSize = 15
  title.TextColor3 = Color3.fromRGB(244, 242, 250)
  title.TextXAlignment = Enum.TextXAlignment.Left
  title.Text = titleText
  title.Parent = card

  local sub = Instance.new("TextLabel")
  sub.Size = UDim2.new(1, -24, 0, 20)
  sub.Position = UDim2.fromOffset(12, 36)
  sub.BackgroundTransparency = 1
  sub.Font = Enum.Font.Gotham
  sub.TextSize = 13
  sub.TextColor3 = Color3.fromRGB(167, 139, 250)
  sub.TextXAlignment = Enum.TextXAlignment.Left
  sub.Text = subtitleText
  sub.Parent = card

  local slideIn = TweenService:Create(card, TweenInfo.new(0.32, Enum.EasingStyle.Quint, Enum.EasingDirection.Out), {
    Position = UDim2.new(1, -340, 1, -92),
  })
  slideIn:Play()

  task.delay(3.5, function()
    local slideOut = TweenService:Create(card, TweenInfo.new(0.25, Enum.EasingStyle.Quad, Enum.EasingDirection.In), {
      Position = UDim2.new(1, 20, 1, -92),
    })
    slideOut:Play()
    slideOut.Completed:Wait()
    gui:Destroy()
  end)
end

createBanner("VOIDHUB Module", "Client HUD controller loaded.")`;

  const s4Code = `-- Private Anti-Tamper Checksum Helper (Vault)
local HttpService = game:GetService("HttpService")

local Integrity = {}

function Integrity.SignPayload(payloadTable, secretSalt)
  local serialized = HttpService:JSONEncode(payloadTable)
  local acc = 2166136261
  local combined = serialized .. "::" .. secretSalt

  for i = 1, #combined do
    acc = bit32.bxor(acc, string.byte(combined, i))
    acc = (acc * 16777619) % 4294967296
  end

  return string.format("%08x", acc)
end

return Integrity`;

  const scripts: LuaScript[] = [
    {
      id: s1Id,
      title: 'Smooth Orbital Camera',
      description: 'Damped mouse-orbit camera controller with pitch clamping for third-person experiences.',
      gameName: 'Universal / R15',
      category: 'Movement',
      tags: ['camera', 'client', 'renderstepped'],
      code: s1Code,
      isFavorite: true,
      isVault: false,
      isPublic: true,
      shareSlug: 'smooth-orbital-camera',
      createdAt: hoursAgo(48),
      updatedAt: hoursAgo(2),
      syncedAt: null,
    },
    {
      id: s2Id,
      title: 'RemoteGuard Rate Limiter',
      description: 'Server-side cooldown and player cleanup utility to throttle RemoteEvent spam.',
      gameName: 'Server Architecture',
      category: 'Network',
      tags: ['server', 'security', 'remotes'],
      code: s2Code,
      isFavorite: true,
      isVault: false,
      isPublic: false,
      shareSlug: 'remoteguard-limiter',
      createdAt: hoursAgo(72),
      updatedAt: hoursAgo(9),
      syncedAt: null,
    },
    {
      id: s3Id,
      title: 'Glass Tween Notification',
      description: 'Reusable Roblox ScreenGui toast banner with Quint easing and violet UIStroke.',
      gameName: 'UI Kit',
      category: 'UI Library',
      tags: ['ui', 'tweenservice', 'hud'],
      code: s3Code,
      isFavorite: false,
      isVault: false,
      isPublic: true,
      shareSlug: 'glass-tween-notification',
      createdAt: hoursAgo(96),
      updatedAt: hoursAgo(18),
      syncedAt: null,
    },
    {
      id: s4Id,
      title: 'FNV-1a Payload Signer',
      description: 'Private checksum signing module kept in the encrypted local vault.',
      gameName: 'Internal Core',
      category: 'Admin',
      tags: ['vault', 'checksum', 'bit32'],
      code: s4Code,
      isFavorite: false,
      isVault: true,
      isPublic: false,
      shareSlug: 'fnv1a-payload-signer',
      createdAt: hoursAgo(120),
      updatedAt: hoursAgo(24),
      syncedAt: null,
    },
  ];

  const versions: ScriptVersion[] = [
    {
      id: 'ver_starter_1',
      scriptId: s1Id,
      versionNumber: 1,
      code: s1Code.replace('Damping = 0.14', 'Damping = 0.08'),
      note: 'Initial camera rig with slower 0.08 damping',
      createdAt: hoursAgo(36),
      lineCount: s1Code.split('\n').length,
    },
    {
      id: 'ver_starter_2',
      scriptId: s1Id,
      versionNumber: 2,
      code: s1Code,
      note: 'Tuned damping to 0.14 for tighter response',
      createdAt: hoursAgo(2),
      lineCount: s1Code.split('\n').length,
    },
    {
      id: 'ver_starter_3',
      scriptId: s2Id,
      versionNumber: 1,
      code: s2Code,
      note: 'Added PlayerRemoving memory cleanup',
      createdAt: hoursAgo(9),
      lineCount: s2Code.split('\n').length,
    },
  ];

  return { scripts, versions };
}

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadInitialWorkspace(): {
  scripts: LuaScript[];
  versions: ScriptVersion[];
  settings: VoidHubSettings;
  profile: LocalProfile;
  lastSync: string | null;
  hasVaultPasscode: boolean;
} {
  const initialized = localStorage.getItem(KEYS.INITIALIZED);
  let scripts = safeParse<LuaScript[]>(localStorage.getItem(KEYS.SCRIPTS), []);
  let versions = safeParse<ScriptVersion[]>(localStorage.getItem(KEYS.VERSIONS), []);

  if (!initialized) {
    const starter = getStarterScripts();
    scripts = starter.scripts;
    versions = starter.versions;
    localStorage.setItem(KEYS.SCRIPTS, JSON.stringify(scripts));
    localStorage.setItem(KEYS.VERSIONS, JSON.stringify(versions));
    localStorage.setItem(KEYS.INITIALIZED, '1');
  }

  const settings = {
    ...DEFAULT_SETTINGS,
    ...safeParse<Partial<VoidHubSettings>>(localStorage.getItem(KEYS.SETTINGS), {}),
  };

  const rawProfile = {
    ...DEFAULT_PROFILE,
    ...safeParse<Partial<LocalProfile>>(localStorage.getItem(KEYS.PROFILE), {}),
  };
  const profile: LocalProfile = {
    ...rawProfile,
    avatarUrl:
      !rawProfile.avatarUrl || rawProfile.avatarUrl.startsWith('/src/assets/images/')
        ? DEFAULT_AVATAR_URL
        : rawProfile.avatarUrl,
  };

  const lastSync = localStorage.getItem(KEYS.LAST_SYNC);
  const hasVaultPasscode = Boolean(localStorage.getItem(KEYS.VAULT_HASH));

  return { scripts, versions, settings, profile, lastSync, hasVaultPasscode };
}

export function saveScriptsToLocal(scripts: LuaScript[]): void {
  localStorage.setItem(KEYS.SCRIPTS, JSON.stringify(scripts));
}

export function saveVersionsToLocal(versions: ScriptVersion[]): void {
  localStorage.setItem(KEYS.VERSIONS, JSON.stringify(versions));
}

export function saveSettingsToLocal(settings: VoidHubSettings): void {
  localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
}

export function saveProfileToLocal(profile: LocalProfile): void {
  localStorage.setItem(KEYS.PROFILE, JSON.stringify(profile));
}

export function saveLastSyncToLocal(timestamp: string): void {
  localStorage.setItem(KEYS.LAST_SYNC, timestamp);
}

export async function hashPasscode(pin: string): Promise<string> {
  const encoded = new TextEncoder().encode(`voidhub_vault::${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function setVaultPasscode(pin: string): Promise<void> {
  const hash = await hashPasscode(pin);
  localStorage.setItem(KEYS.VAULT_HASH, hash);
}

export async function verifyVaultPasscode(pin: string): Promise<boolean> {
  const stored = localStorage.getItem(KEYS.VAULT_HASH);
  if (!stored) return true;
  const hash = await hashPasscode(pin);
  return hash === stored;
}

export function clearVaultPasscode(): void {
  localStorage.removeItem(KEYS.VAULT_HASH);
}

export function getLocalStorageUsageBytes(): number {
  let total = 0;
  for (const key of Object.values(KEYS)) {
    const val = localStorage.getItem(key);
    if (val) total += (key.length + val.length) * 2;
  }
  return total;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function downloadLuaFile(script: Pick<LuaScript, 'title' | 'code'>): void {
  const safeName =
    script.title
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'voidhub_script';
  const blob = new Blob([script.code], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.lua`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportBackupJson(
  scripts: LuaScript[],
  versions: ScriptVersion[],
  settings: VoidHubSettings,
  profile: LocalProfile
): void {
  const payload: BackupPayload = {
    app: 'VOIDHUB',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    scripts,
    versions,
    settings,
    profile,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const datePart = new Date().toISOString().slice(0, 10);
  const a = document.createElement('a');
  a.href = url;
  a.download = `voidhub-backup-${datePart}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseBackupJson(rawText: string): BackupPayload {
  const parsed = JSON.parse(rawText) as Partial<BackupPayload>;
  if (!parsed || !Array.isArray(parsed.scripts)) {
    throw new Error('Invalid VOIDHUB backup file: missing scripts array.');
  }

  const validScripts: LuaScript[] = parsed.scripts.map((s) => ({
    id: typeof s.id === 'string' && s.id ? s.id : createId('vh'),
    title: typeof s.title === 'string' && s.title ? s.title : 'Untitled Script',
    description: typeof s.description === 'string' ? s.description : '',
    gameName: typeof s.gameName === 'string' ? s.gameName : 'Universal',
    category: SCRIPT_CATEGORIES.includes(s.category) ? s.category : 'Utility',
    tags: Array.isArray(s.tags) ? s.tags.filter((t): t is string => typeof t === 'string') : [],
    code: typeof s.code === 'string' ? s.code : '',
    isFavorite: Boolean(s.isFavorite),
    isVault: Boolean(s.isVault),
    isPublic: Boolean(s.isPublic),
    shareSlug:
      typeof s.shareSlug === 'string' && s.shareSlug
        ? s.shareSlug
        : createShareSlug(s.title || 'script'),
    createdAt: typeof s.createdAt === 'string' ? s.createdAt : new Date().toISOString(),
    updatedAt: typeof s.updatedAt === 'string' ? s.updatedAt : new Date().toISOString(),
    syncedAt: s.syncedAt ?? null,
  }));

  const validVersions: ScriptVersion[] = Array.isArray(parsed.versions)
    ? parsed.versions
        .filter((v) => v && typeof v.scriptId === 'string' && typeof v.code === 'string')
        .map((v, idx) => ({
          id: typeof v.id === 'string' ? v.id : createId('ver'),
          scriptId: v.scriptId,
          versionNumber: typeof v.versionNumber === 'number' ? v.versionNumber : idx + 1,
          code: v.code,
          note: typeof v.note === 'string' ? v.note : 'Imported snapshot',
          createdAt: typeof v.createdAt === 'string' ? v.createdAt : new Date().toISOString(),
          lineCount: v.code.split('\n').length,
        }))
    : [];

  return {
    app: 'VOIDHUB',
    schemaVersion: 1,
    exportedAt: parsed.exportedAt || new Date().toISOString(),
    scripts: validScripts,
    versions: validVersions,
    settings: parsed.settings,
    profile: parsed.profile,
  };
}

export function encodeSharePayload(script: LuaScript): string {
  const minimal = {
    t: script.title,
    d: script.description,
    g: script.gameName,
    c: script.category,
    code: script.code,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(minimal));
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeSharePayload(
  encoded: string
): { title: string; description: string; gameName: string; category: ScriptCategory; code: string } | null {
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = JSON.parse(new TextDecoder().decode(bytes)) as {
      t?: string;
      d?: string;
      g?: string;
      c?: ScriptCategory;
      code?: string;
    };
    if (typeof json.code !== 'string') return null;
    return {
      title: json.t || 'Shared Script',
      description: json.d || '',
      gameName: json.g || 'Universal',
      category: json.c && SCRIPT_CATEGORIES.includes(json.c) ? json.c : 'Utility',
      code: json.code,
    };
  } catch {
    return null;
  }
}

export function formatRelativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(isoDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export interface EditorDraftRecord {
  title: string;
  description: string;
  gameName: string;
  category: ScriptCategory;
  tagsRaw: string;
  code: string;
  baseUpdatedAt: string;
  savedAt: string;
}

export interface ScriptFolderState {
  folders: string[];
  assignments: Record<string, string>;
}

export function loadEditorTabsFromLocal(): string[] {
  const parsed = safeParse<unknown>(localStorage.getItem(KEYS.EDITOR_TABS), []);
  return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
}

export function saveEditorTabsToLocal(tabIds: string[]): void {
  try {
    localStorage.setItem(KEYS.EDITOR_TABS, JSON.stringify(tabIds));
  } catch {
    // Ignore quota errors
  }
}

export function loadEditorDraftsFromLocal(): Record<string, EditorDraftRecord> {
  const parsed = safeParse<unknown>(localStorage.getItem(KEYS.EDITOR_DRAFTS), {});
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  return parsed as Record<string, EditorDraftRecord>;
}

export function saveEditorDraftsToLocal(drafts: Record<string, EditorDraftRecord>): void {
  try {
    localStorage.setItem(KEYS.EDITOR_DRAFTS, JSON.stringify(drafts));
  } catch {
    // Ignore quota errors
  }
}

export function loadScriptFoldersFromLocal(): ScriptFolderState {
  const parsed = safeParse<Partial<ScriptFolderState>>(localStorage.getItem(KEYS.SCRIPT_FOLDERS), {});
  return {
    folders: Array.isArray(parsed.folders)
      ? parsed.folders.filter((f): f is string => typeof f === 'string' && Boolean(f.trim()))
      : [],
    assignments:
      parsed.assignments && typeof parsed.assignments === 'object' && !Array.isArray(parsed.assignments)
        ? (parsed.assignments as Record<string, string>)
        : {},
  };
}

export function saveScriptFoldersToLocal(state: ScriptFolderState): void {
  try {
    localStorage.setItem(KEYS.SCRIPT_FOLDERS, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

export function loadAiConversationsFromLocal(): AiConversation[] {
  const parsed = safeParse<unknown>(localStorage.getItem(KEYS.AI_CONVERSATIONS), []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (c): c is AiConversation =>
      Boolean(c) &&
      typeof c === 'object' &&
      typeof (c as AiConversation).id === 'string' &&
      Array.isArray((c as AiConversation).messages)
  );
}

export function saveAiConversationsToLocal(conversations: AiConversation[]): void {
  try {
    localStorage.setItem(KEYS.AI_CONVERSATIONS, JSON.stringify(conversations.slice(0, 25)));
  } catch {
    // Ignore quota errors
  }
}

export function clearAiConversationsFromLocal(): void {
  try {
    localStorage.removeItem(KEYS.AI_CONVERSATIONS);
  } catch {
    // Ignore storage errors
  }
}

export function loadAiNotesFromLocal(): AiSavedNote[] {
  const parsed = safeParse<unknown>(localStorage.getItem(KEYS.AI_NOTES), []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (n): n is AiSavedNote =>
      Boolean(n) &&
      typeof n === 'object' &&
      typeof (n as AiSavedNote).id === 'string' &&
      typeof (n as AiSavedNote).content === 'string'
  );
}

export function saveAiNotesToLocal(notes: AiSavedNote[]): void {
  try {
    localStorage.setItem(KEYS.AI_NOTES, JSON.stringify(notes.slice(0, 60)));
  } catch {
    // Ignore quota errors
  }
}

export const DEFAULT_MUSIC_STATE: PersistedMusicState = {
  currentTrackId: BUILTIN_MUSIC_TRACKS[0].id,
  currentTime: 0,
  volume: 0.72,
  muted: false,
  shuffle: false,
  repeat: 'all',
  wasPlaying: false,
  miniPlayerHidden: false,
  customTracks: [],
};

export function loadMusicStateFromLocal(): PersistedMusicState {
  const parsed = safeParse<Partial<PersistedMusicState>>(localStorage.getItem(KEYS.MUSIC_STATE), {});
  const customTracks = Array.isArray(parsed.customTracks)
    ? parsed.customTracks
        .filter((t): t is MusicTrack => Boolean(t && typeof t.id === 'string' && typeof t.title === 'string'))
        .map((t) => ({
          ...t,
          artworkUrl:
            !t.artworkUrl || t.artworkUrl.startsWith('/src/assets/images/')
              ? CUSTOM_TRACK_ARTWORK_URL
              : t.artworkUrl,
        }))
    : [];

  return {
    currentTrackId:
      typeof parsed.currentTrackId === 'string' && parsed.currentTrackId
        ? parsed.currentTrackId
        : DEFAULT_MUSIC_STATE.currentTrackId,
    currentTime:
      typeof parsed.currentTime === 'number' && Number.isFinite(parsed.currentTime) && parsed.currentTime >= 0
        ? parsed.currentTime
        : 0,
    volume:
      typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
        ? Math.max(0, Math.min(1, parsed.volume))
        : DEFAULT_MUSIC_STATE.volume,
    muted: Boolean(parsed.muted),
    shuffle: Boolean(parsed.shuffle),
    repeat: parsed.repeat === 'off' || parsed.repeat === 'all' || parsed.repeat === 'one' ? parsed.repeat : 'all',
    wasPlaying: Boolean(parsed.wasPlaying),
    miniPlayerHidden: Boolean(parsed.miniPlayerHidden),
    customTracks,
  };
}

export function saveMusicStateToLocal(state: PersistedMusicState): void {
  try {
    localStorage.setItem(KEYS.MUSIC_STATE, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

export const DEFAULT_CHILL_STATE: PersistedChillState = {
  enabled: false,
  masterVolume: 0.7,
  activeAmbience: 'rain',
  backdropAcrossApp: true,
  channels: {
    rain: { enabled: true, volume: 0.65, customAudioName: null },
    ocean: { enabled: false, volume: 0.45, customAudioName: null },
    fireplace: { enabled: true, volume: 0.4, customAudioName: null },
    night: { enabled: false, volume: 0.4, customAudioName: null },
    forest: { enabled: false, volume: 0.45, customAudioName: null },
  },
};

export function loadChillStateFromLocal(): PersistedChillState {
  const parsed = safeParse<Partial<PersistedChillState>>(localStorage.getItem(KEYS.CHILL_STATE), {});
  const soundIds: ChillSoundId[] = ['rain', 'ocean', 'fireplace', 'night', 'forest'];
  const channels = { ...DEFAULT_CHILL_STATE.channels };

  for (const id of soundIds) {
    const incoming = parsed.channels?.[id];
    if (incoming && typeof incoming === 'object') {
      channels[id] = {
        enabled: typeof incoming.enabled === 'boolean' ? incoming.enabled : DEFAULT_CHILL_STATE.channels[id].enabled,
        volume:
          typeof incoming.volume === 'number' && Number.isFinite(incoming.volume)
            ? Math.max(0, Math.min(1, incoming.volume))
            : DEFAULT_CHILL_STATE.channels[id].volume,
        customAudioName: typeof incoming.customAudioName === 'string' ? incoming.customAudioName : null,
      };
    }
  }

  return {
    enabled: Boolean(parsed.enabled),
    masterVolume:
      typeof parsed.masterVolume === 'number' && Number.isFinite(parsed.masterVolume)
        ? Math.max(0, Math.min(1, parsed.masterVolume))
        : DEFAULT_CHILL_STATE.masterVolume,
    activeAmbience: soundIds.includes(parsed.activeAmbience as ChillSoundId)
      ? (parsed.activeAmbience as ChillSoundId)
      : DEFAULT_CHILL_STATE.activeAmbience,
    backdropAcrossApp:
      typeof parsed.backdropAcrossApp === 'boolean' ? parsed.backdropAcrossApp : true,
    channels,
  };
}

export function saveChillStateToLocal(state: PersistedChillState): void {
  try {
    localStorage.setItem(KEYS.CHILL_STATE, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

export function formatDurationSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const rounded = Math.floor(seconds);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const MODEL_CATEGORIES: ModelCategory[] = [
  'Roblox Characters',
  'Roblox Accessories',
  'Cars',
  'Characters',
  'Weapons and Props',
  'Environment Models',
  'Miscellaneous Objects',
];

export const BUILTIN_STUDIO_MODELS: StudioModelRecord[] = [
  {
    id: 'builtin_model_void_r15',
    name: 'Void R15 Guardian',
    category: 'Roblox Characters',
    source: 'builtin',
    presetId: 'void-r15-rig',
    format: 'procedural',
    notes: 'Articulated Roblox-style R15 character rig with obsidian armor plates and glowing amethyst visor.',
    isFavorite: true,
    isPrivate: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin_model_cyber_valk',
    name: 'Amethyst Cyber Valkyrie',
    category: 'Roblox Accessories',
    source: 'builtin',
    presetId: 'cyber-valkyrie-helm',
    format: 'procedural',
    notes: 'Winged cyber-valkyrie crown helm accessory with crystal crest and satin obsidian trim.',
    isFavorite: false,
    isPrivate: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin_model_obsidian_gt',
    name: 'Obsidian GT Hypercar',
    category: 'Cars',
    source: 'builtin',
    presetId: 'obsidian-gt-coupe',
    format: 'procedural',
    notes: 'Widebody aerodynamic sports coupe with tinted glass canopy, aero wing, and rotating alloy wheels.',
    isFavorite: true,
    isPrivate: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin_model_sentinel_mech',
    name: 'Sentinel Mech Unit-04',
    category: 'Characters',
    source: 'builtin',
    presetId: 'sentinel-mech',
    format: 'procedural',
    notes: 'Bipedal recon mech with dual shoulder pods, sensor bar, and articulated arm rigs.',
    isFavorite: false,
    isPrivate: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin_model_voidbreaker',
    name: 'Voidbreaker Greatsword',
    category: 'Weapons and Props',
    source: 'builtin',
    presetId: 'voidbreaker-blade',
    format: 'procedural',
    notes: 'Beveled amethyst plasma greatsword with crossguard, energy core, and wrapped metallic hilt.',
    isFavorite: false,
    isPrivate: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin_model_shrine',
    name: 'Amethyst Monolith Shrine',
    category: 'Environment Models',
    source: 'builtin',
    presetId: 'amethyst-shrine',
    format: 'procedural',
    notes: 'Stepped obsidian stone dais framed by torii pillars and a levitating crystal monolith.',
    isFavorite: false,
    isPrivate: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin_model_gyro_relic',
    name: 'Gyroscopic Void Relic',
    category: 'Miscellaneous Objects',
    source: 'builtin',
    presetId: 'gyro-relic',
    format: 'procedural',
    notes: 'Tri-axis brushed metallic gimbal rings orbiting an optical amethyst core.',
    isFavorite: false,
    isPrivate: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

const VALID_ENV_PRESETS: StudioEnvironmentPreset[] = [
  'obsidian-studio',
  'cyber-violet',
  'warm-daylight',
  'dark-showcase',
  'rim-noir',
];

export const DEFAULT_STUDIO_3D_STATE: PersistedStudio3DState = {
  selectedModelId: BUILTIN_STUDIO_MODELS[0].id,
  environmentPreset: 'obsidian-studio',
  backgroundColor: '#07050c',
  lightIntensity: 1.15,
  showGrid: true,
  wireframe: false,
  playbackSpeed: 1.0,
  customModels: [],
  builtinFavorites: [BUILTIN_STUDIO_MODELS[0].id, BUILTIN_STUDIO_MODELS[2].id],
  builtinNotes: {},
  textures: [],
  customPresets: [],
  savedProjects: [],
};

export function loadStudio3DStateFromLocal(): PersistedStudio3DState {
  const parsed = safeParse<Partial<PersistedStudio3DState>>(
    localStorage.getItem(KEYS.STUDIO_3D_STATE),
    {}
  );

  const customModels = Array.isArray(parsed.customModels)
    ? parsed.customModels
        .filter(
          (m): m is StudioModelRecord =>
            Boolean(m && typeof m.id === 'string' && typeof m.name === 'string')
        )
        .map((m) => ({
          ...m,
          category: MODEL_CATEGORIES.includes(m.category) ? m.category : 'Miscellaneous Objects',
          format: m.format === 'gltf' ? ('gltf' as const) : ('glb' as const),
          source: 'local-import' as const,
          isPrivate: true,
        }))
    : [];

  return {
    selectedModelId:
      typeof parsed.selectedModelId === 'string' && parsed.selectedModelId
        ? parsed.selectedModelId
        : DEFAULT_STUDIO_3D_STATE.selectedModelId,
    environmentPreset: VALID_ENV_PRESETS.includes(
      parsed.environmentPreset as StudioEnvironmentPreset
    )
      ? (parsed.environmentPreset as StudioEnvironmentPreset)
      : DEFAULT_STUDIO_3D_STATE.environmentPreset,
    backgroundColor:
      typeof parsed.backgroundColor === 'string' && /^#[0-9a-f]{6}$/i.test(parsed.backgroundColor)
        ? parsed.backgroundColor
        : DEFAULT_STUDIO_3D_STATE.backgroundColor,
    lightIntensity:
      typeof parsed.lightIntensity === 'number' && Number.isFinite(parsed.lightIntensity)
        ? Math.max(0.1, Math.min(3.0, parsed.lightIntensity))
        : DEFAULT_STUDIO_3D_STATE.lightIntensity,
    showGrid: typeof parsed.showGrid === 'boolean' ? parsed.showGrid : DEFAULT_STUDIO_3D_STATE.showGrid,
    wireframe:
      typeof parsed.wireframe === 'boolean' ? parsed.wireframe : DEFAULT_STUDIO_3D_STATE.wireframe,
    playbackSpeed:
      typeof parsed.playbackSpeed === 'number' && Number.isFinite(parsed.playbackSpeed)
        ? Math.max(0.1, Math.min(3.0, parsed.playbackSpeed))
        : DEFAULT_STUDIO_3D_STATE.playbackSpeed,
    customModels,
    builtinFavorites: Array.isArray(parsed.builtinFavorites)
      ? parsed.builtinFavorites.filter((id): id is string => typeof id === 'string')
      : DEFAULT_STUDIO_3D_STATE.builtinFavorites,
    builtinNotes:
      parsed.builtinNotes && typeof parsed.builtinNotes === 'object' && !Array.isArray(parsed.builtinNotes)
        ? (parsed.builtinNotes as Record<string, string>)
        : {},
    textures: Array.isArray(parsed.textures)
      ? parsed.textures.filter(
          (t): t is StudioTextureRecord =>
            Boolean(t && typeof t.id === 'string' && typeof t.name === 'string')
        )
      : [],
    customPresets: Array.isArray(parsed.customPresets)
      ? parsed.customPresets.filter(
          (p): p is StudioMaterialPreset =>
            Boolean(p && typeof p.id === 'string' && typeof p.name === 'string' && p.config)
        )
      : [],
    savedProjects: Array.isArray(parsed.savedProjects)
      ? parsed.savedProjects.filter(
          (proj): proj is StudioMaterialProject =>
            Boolean(
              proj &&
                typeof proj.id === 'string' &&
                typeof proj.modelId === 'string' &&
                proj.slotConfigs &&
                typeof proj.slotConfigs === 'object'
            )
        )
      : [],
  };
}

export function saveStudio3DStateToLocal(state: PersistedStudio3DState): void {
  try {
    localStorage.setItem(KEYS.STUDIO_3D_STATE, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}



