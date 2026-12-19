export type PageId =
  | 'dashboard'
  | 'scripts'
  | 'favorites'
  | 'editor'
  | 'vault'
  | 'shared'
  | 'achievements'
  | 'history'
  | 'music'
  | 'chill'
  | 'studio3d'
  | 'run'
  | 'profile'
  | 'settings';

export type ScriptCategory =
  | 'Utility'
  | 'Combat'
  | 'UI Library'
  | 'Admin'
  | 'Movement'
  | 'Farming'
  | 'Visuals'
  | 'Network';

export type ThemeId =
  | 'obsidian-violet'
  | 'midnight-amethyst'
  | 'eclipse-noir'
  | 'amethyst-mist';

export type EditorEngine = 'codemirror' | 'monaco' | 'touch';

export type EditorThemeId =
  | 'voidhub-dark'
  | 'midnight-purple'
  | 'dracula'
  | 'monokai'
  | 'light';

export type EditorFontFamily =
  | 'jetbrains-mono'
  | 'fira-code'
  | 'cascadia-code'
  | 'system-mono';

export type AiResponseStyle = 'short' | 'balanced' | 'detailed';
export type AiContextMode = 'selection' | 'file' | 'none';
export type AiActionType =
  | 'chat'
  | 'explain'
  | 'explain-lines'
  | 'find-bugs'
  | 'fix'
  | 'generate'
  | 'optimize'
  | 'convert';

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  action?: AiActionType;
  contextMode?: AiContextMode;
  contextSnippet?: string;
  text: string;
  createdAt: string;
  error?: boolean;
}

export interface AiConversation {
  id: string;
  title: string;
  scriptId: string | null;
  scriptTitle: string | null;
  updatedAt: string;
  messages: AiChatMessage[];
}

export interface AiSavedNote {
  id: string;
  title: string;
  scriptTitle: string | null;
  content: string;
  createdAt: string;
}

export type SharePermission = 'read' | 'fork' | 'edit';
export type ShareType = 'direct_user' | 'public_link';

export interface LuaScript {
  id: string;
  ownerId?: string | null;
  title: string;
  description: string;
  gameName: string;
  category: ScriptCategory;
  tags: string[];
  code: string;
  isFavorite: boolean;
  isVault: boolean;
  isPublic: boolean;
  allowFork?: boolean;
  shareSlug: string;
  authorName?: string | null;
  sharedPermission?: SharePermission | null;
  createdAt: string;
  updatedAt: string;
  syncedAt?: string | null;
}

export interface ScriptVersion {
  id: string;
  scriptId: string;
  userId?: string | null;
  createdBy?: string | null;
  versionNumber: number;
  code: string;
  note: string;
  createdAt: string;
  lineCount: number;
}

export interface VoidHubSettings {
  theme: ThemeId;
  editorEngine: EditorEngine;
  editorTheme: EditorThemeId;
  fontSize: number;
  fontFamily: EditorFontFamily;
  tabSize: number;
  indentUsingTabs: boolean;
  wordWrap: boolean;
  minimap: boolean;
  showLineNumbers: boolean;
  autoSave: boolean;
  autoSnapshot: boolean;
  aiEnabled: boolean;
  aiResponseStyle: AiResponseStyle;
  aiIncludeExplanations: boolean;
  aiSaveHistory: boolean;
}

export interface LocalProfile {
  displayName: string;
  handle: string;
  bio: string;
  avatarUrl: string;
  showcaseAchievementIds?: string[];
}

export interface CloudProfile {
  id: string;
  username: string | null;
  displayName: string;
  avatarUrl: string | null;
  bio: string;
  preferredTheme: ThemeId;
  role: 'user' | 'admin';
  showcaseAchievementIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ScriptShare {
  id: string;
  scriptId: string;
  ownerId: string;
  shareType: ShareType;
  sharedWithUserId: string | null;
  shareToken: string | null;
  permission: SharePermission;
  isActive: boolean;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type NotificationType =
  | 'script_shared'
  | 'script_forked'
  | 'system'
  | 'achievement_unlocked'
  | 'level_up'
  | 'title_unlocked'
  | 'script_comment';

export interface CloudNotification {
  id: string;
  userId: string;
  actorId: string | null;
  scriptId: string | null;
  type: NotificationType;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export type AchievementCategory = 'Beginner' | 'Creator' | 'Community' | 'Dedication';

export interface AchievementDefinition {
  id: string;
  name: string;
  description: string;
  category: AchievementCategory;
  icon: string;
  xpReward: number;
  conditionType: string;
  conditionTarget: number;
  conditionLabel: string;
  isActive: boolean;
  sortOrder: number;
}

export interface UserAchievement {
  id: string;
  userId: string;
  achievementId: string;
  unlockedAt: string;
}

export interface XpTransaction {
  id: string;
  userId: string;
  actionType: string;
  xpAmount: number;
  referenceKey: string;
  description: string;
  createdAt: string;
}

export interface LoginStreak {
  currentStreak: number;
  longestStreak: number;
  lastCheckinDate: string | null;
}

export interface ProgressionStats {
  account_created: number;
  profile_complete: number;
  published_scripts: number;
  favorites_received: number;
  comments_received: number;
  scripts_shared: number;
  login_streak: number;
}

export interface UserProgression {
  totalXp: number;
  level: number;
  levelTitle: string;
  streak: LoginStreak;
  stats: ProgressionStats;
  achievements: AchievementDefinition[];
  unlockedAchievements: UserAchievement[];
  transactions: XpTransaction[];
  showcaseIds: string[];
  role: 'user' | 'admin';
  source: 'cloud' | 'local';
}

export interface AdminAchievementStat {
  achievementId: string;
  name: string;
  category: AchievementCategory;
  isActive: boolean;
  xpReward: number;
  unlockCount: number;
  totalUsers: number;
}

export interface ScriptComment {
  id: string;
  scriptId: string;
  userId: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface TokenResolvedScript {
  id: string;
  title: string;
  description: string;
  gameName: string;
  category: ScriptCategory;
  tags: string[];
  code: string;
  authorName: string;
  sharePermission: 'read' | 'fork';
  allowFork: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BackupPayload {
  app: 'VOIDHUB';
  schemaVersion: 1;
  exportedAt: string;
  scripts: LuaScript[];
  versions: ScriptVersion[];
  settings?: VoidHubSettings;
  profile?: LocalProfile;
}

export interface SyncResult {
  pushed: number;
  pulled: number;
  mergedScripts: LuaScript[];
  mergedVersions: ScriptVersion[];
  syncedAt: string;
}

export interface ToastMessage {
  id: string;
  title: string;
  tone: 'info' | 'success' | 'error';
}

export type RepeatMode = 'off' | 'all' | 'one';

export type BuiltinTrackPresetId =
  | 'obsidian-drift'
  | 'amethyst-nocturne'
  | 'midnight-compiler'
  | 'velvet-horizon';

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSeconds: number;
  artworkUrl: string;
  source: 'builtin' | 'local-file';
  presetId?: BuiltinTrackPresetId;
  mimeType?: string;
  fileName?: string;
  fileSize?: number;
  addedAt: string;
}

export interface PersistedMusicState {
  currentTrackId: string;
  currentTime: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  wasPlaying: boolean;
  miniPlayerHidden: boolean;
  customTracks: MusicTrack[];
}

export type ChillSoundId = 'rain' | 'ocean' | 'fireplace' | 'night' | 'forest';

export interface ChillChannelSettings {
  enabled: boolean;
  volume: number;
  customAudioName: string | null;
}

export interface PersistedChillState {
  enabled: boolean;
  masterVolume: number;
  activeAmbience: ChillSoundId;
  backdropAcrossApp: boolean;
  channels: Record<ChillSoundId, ChillChannelSettings>;
}

export type ModelCategory =
  | 'Roblox Characters'
  | 'Roblox Accessories'
  | 'Cars'
  | 'Characters'
  | 'Weapons and Props'
  | 'Environment Models'
  | 'Miscellaneous Objects';

export type BuiltinStudioModelId =
  | 'void-r15-rig'
  | 'cyber-valkyrie-helm'
  | 'obsidian-gt-coupe'
  | 'sentinel-mech'
  | 'voidbreaker-blade'
  | 'amethyst-shrine'
  | 'gyro-relic';

export type StudioEnvironmentPreset =
  | 'obsidian-studio'
  | 'cyber-violet'
  | 'warm-daylight'
  | 'dark-showcase'
  | 'rim-noir';

export interface StudioModelRecord {
  id: string;
  name: string;
  category: ModelCategory;
  source: 'builtin' | 'local-import';
  presetId?: BuiltinStudioModelId;
  fileName?: string;
  format: 'procedural' | 'glb' | 'gltf';
  fileSize?: number;
  notes: string;
  isFavorite: boolean;
  isPrivate: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StudioAnimationClipInfo {
  name: string;
  duration: number;
}

export interface StudioModelStats {
  meshCount: number;
  materialCount: number;
  triangleCount: number;
  vertexCount: number;
  animationCount: number;
  dimensions: {
    width: number;
    height: number;
    depth: number;
  };
  generator?: string;
}

export type TextureMapSlot =
  | 'map'
  | 'normalMap'
  | 'roughnessMap'
  | 'metalnessMap'
  | 'aoMap'
  | 'emissiveMap';

export type TextureWrapMode = 'repeat' | 'clamp' | 'mirror';
export type TextureFilterMode = 'linear' | 'nearest';

export interface StudioTextureRecord {
  id: string;
  name: string;
  fileName: string;
  mimeType: string;
  size: number;
  width: number;
  height: number;
  createdAt: string;
  source: 'import' | 'painted';
}

export interface StudioUvConfig {
  scaleX: number;
  scaleY: number;
  offsetX: number;
  offsetY: number;
  rotationDeg: number;
  wrapS: TextureWrapMode;
  wrapT: TextureWrapMode;
  filterMode: TextureFilterMode;
}

export interface StudioMaterialConfig {
  baseColor: string;
  metalness: number;
  roughness: number;
  opacity: number;
  transparent: boolean;
  alphaTest: number;
  emissiveColor: string;
  emissiveIntensity: number;
  doubleSided: boolean;
  normalScale: number;
  aoMapIntensity: number;
  maps: Partial<Record<TextureMapSlot, string | null>>;
  uv: StudioUvConfig;
  paintedTextureId?: string | null;
}

export interface StudioDiscoveredMaterialSlot {
  key: string;
  name: string;
  meshNames: string[];
  meshCount: number;
  hasUvs: boolean;
  uvCoverageCount: number;
  uvTriangles: number[];
  defaults: StudioMaterialConfig;
  embeddedSlots: TextureMapSlot[];
}

export interface StudioMaterialPreset {
  id: string;
  name: string;
  category: 'builtin' | 'custom';
  description: string;
  swatchColor: string;
  config: Partial<Omit<StudioMaterialConfig, 'maps' | 'uv' | 'paintedTextureId'>>;
}

export interface StudioMaterialProject {
  id: string;
  name: string;
  modelId: string;
  modelName: string;
  slotConfigs: Record<string, StudioMaterialConfig>;
  activeSlotKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface PersistedStudio3DState {
  selectedModelId: string;
  environmentPreset: StudioEnvironmentPreset;
  backgroundColor: string;
  lightIntensity: number;
  showGrid: boolean;
  wireframe: boolean;
  playbackSpeed: number;
  customModels: StudioModelRecord[];
  builtinFavorites: string[];
  builtinNotes: Record<string, string>;
  textures: StudioTextureRecord[];
  customPresets: StudioMaterialPreset[];
  savedProjects: StudioMaterialProject[];
}



