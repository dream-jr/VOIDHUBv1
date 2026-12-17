import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Check,
  ChevronDown,
  ChevronUp,
  Cuboid,
  Edit3,
  FolderOpen,
  Grid3x3,
  Info,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  ModelCategory,
  PersistedStudio3DState,
  StudioAnimationClipInfo,
  StudioEnvironmentPreset,
  StudioModelRecord,
  StudioModelStats,
  ToastMessage,
} from '../types/voidhub';
import {
  BUILTIN_STUDIO_MODELS,
  MODEL_CATEGORIES,
  createId,
  formatBytes,
  loadStudio3DStateFromLocal,
  saveStudio3DStateToLocal,
} from '../utils/storage';
import {
  deletePrivateModelBinary,
  savePrivateModelBinary,
  stripModelExtension,
  validateAndReadModelFile,
} from '../lib/modelStorage';

const LazyStudio3DViewport = React.lazy(() => import('../components/Studio3DViewport'));

interface Studio3DPageProps {
  onToast: (title: string, tone?: ToastMessage['tone']) => void;
}

const ENV_PRESETS: Array<{ id: StudioEnvironmentPreset; label: string; description: string }> = [
  { id: 'obsidian-studio', label: 'Obsidian Studio', description: 'Balanced violet studio' },
  { id: 'cyber-violet', label: 'Cyber Violet', description: 'Neon magenta & indigo' },
  { id: 'warm-daylight', label: 'Warm Daylight', description: 'Natural sunlit sky' },
  { id: 'dark-showcase', label: 'Dark Showcase', description: 'Low-fill metallic sheen' },
  { id: 'rim-noir', label: 'Rim Noir', description: 'High-contrast silhouette' },
];

const BG_SWATCHES = [
  { hex: '#07050c', label: 'VOID Obsidian' },
  { hex: '#120924', label: 'Deep Amethyst' },
  { hex: '#000000', label: 'Pitch Black' },
  { hex: '#131622', label: 'Slate Dusk' },
  { hex: '#dcd8e8', label: 'Light Studio' },
];

const SPEED_PRESETS = [0.25, 0.5, 1.0, 1.5, 2.0];

export const Studio3DPage: React.FC<Studio3DPageProps> = ({ onToast }) => {
  const initial = useRef(loadStudio3DStateFromLocal()).current;
  const [studioState, setStudioState] = useState<PersistedStudio3DState>(initial);

  // Viewer runtime controls
  const [selectedClipIndex, setSelectedClipIndex] = useState(0);
  const [isAnimating, setIsAnimating] = useState(true);
  const [resetCameraTrigger, setResetCameraTrigger] = useState(0);
  const [loadingProgress, setLoadingProgress] = useState<number | null>(null);
  const [loadingLabel, setLoadingLabel] = useState('');
  const [viewerError, setViewerError] = useState<string | null>(null);
  const [modelStats, setModelStats] = useState<StudioModelStats | null>(null);
  const [clips, setClips] = useState<StudioAnimationClipInfo[]>([]);

  // Dock / UI controls
  const [activeControlTab, setActiveControlTab] = useState<'animation' | 'environment' | 'info'>(
    'animation'
  );
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Library / Organization controls
  const [activeCategory, setActiveCategory] = useState<'All' | 'Favorites' | ModelCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [importCategory, setImportCategory] = useState<ModelCategory>('Roblox Characters');
  const [isDragging, setIsDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [editingModelId, setEditingModelId] = useState<string | null>(null);
  const [editNameValue, setEditNameValue] = useState('');
  const [editNotesValue, setEditNotesValue] = useState('');

  const viewportStageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    saveStudio3DStateToLocal(studioState);
  }, [studioState]);

  // Listen to native fullscreen exit (e.g., Escape key or Android back button)
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const allModels = useMemo<StudioModelRecord[]>(() => {
    const builtins = BUILTIN_STUDIO_MODELS.map((m) => ({
      ...m,
      isFavorite: studioState.builtinFavorites.includes(m.id),
      notes: studioState.builtinNotes[m.id] ?? m.notes,
    }));
    return [...studioState.customModels, ...builtins];
  }, [studioState.customModels, studioState.builtinFavorites, studioState.builtinNotes]);

  const activeModel = useMemo<StudioModelRecord>(() => {
    return (
      allModels.find((m) => m.id === studioState.selectedModelId) ||
      allModels[0] ||
      BUILTIN_STUDIO_MODELS[0]
    );
  }, [allModels, studioState.selectedModelId]);

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allModels.filter((m) => {
      if (activeCategory === 'Favorites' && !m.isFavorite) return false;
      if (
        activeCategory !== 'All' &&
        activeCategory !== 'Favorites' &&
        m.category !== activeCategory
      ) {
        return false;
      }
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.notes.toLowerCase().includes(q)
      );
    });
  }, [allModels, activeCategory, searchQuery]);

  const categoryCounts = useMemo(() => {
    const map: Record<ModelCategory, number> = {
      'Roblox Characters': 0,
      'Roblox Accessories': 0,
      Cars: 0,
      Characters: 0,
      'Weapons and Props': 0,
      'Environment Models': 0,
      'Miscellaneous Objects': 0,
    };
    allModels.forEach((m) => {
      map[m.category] = (map[m.category] || 0) + 1;
    });
    return map;
  }, [allModels]);

  const handleSelectModel = useCallback((model: StudioModelRecord) => {
    setSelectedClipIndex(0);
    setIsAnimating(true);
    setViewerError(null);
    setStudioState((prev) => ({
      ...prev,
      selectedModelId: model.id,
    }));
  }, []);

  const handleModelAnalyzed = useCallback(
    (stats: StudioModelStats, detectedClips: StudioAnimationClipInfo[]) => {
      setModelStats(stats);
      setClips(detectedClips);
      setSelectedClipIndex(0);
    },
    []
  );

  const handleLoadingProgress = useCallback((percent: number | null, label: string) => {
    setLoadingProgress(percent);
    setLoadingLabel(label);
  }, []);

  const handleToggleFullscreen = async () => {
    const el = viewportStageRef.current;
    if (!isFullscreen) {
      setIsFullscreen(true);
      if (el && typeof el.requestFullscreen === 'function') {
        try {
          await el.requestFullscreen();
        } catch {
          // Fixed CSS fullscreen fallback remains active cleanly
        }
      }
    } else {
      setIsFullscreen(false);
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        try {
          await document.exitFullscreen();
        } catch {
          // Ignore exit errors
        }
      }
    }
  };

  const handleImportFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setImporting(true);
    let importedCount = 0;
    let firstNewId: string | null = null;

    for (const file of files) {
      try {
        const validated = await validateAndReadModelFile(file);
        const modelId = createId('model3d');
        await savePrivateModelBinary(modelId, file.name, validated.format, validated.buffer);

        const now = new Date().toISOString();
        const newRecord: StudioModelRecord = {
          id: modelId,
          name: stripModelExtension(file.name),
          category: importCategory,
          source: 'local-import',
          fileName: file.name,
          format: validated.format,
          fileSize: validated.size,
          notes:
            validated.externalAssetWarning ||
            'Private local 3D model stored in encrypted browser IndexedDB.',
          isFavorite: false,
          isPrivate: true,
          createdAt: now,
          updatedAt: now,
        };

        setStudioState((prev) => ({
          ...prev,
          customModels: [newRecord, ...prev.customModels],
          selectedModelId: firstNewId ? prev.selectedModelId : newRecord.id,
        }));

        if (!firstNewId) {
          firstNewId = newRecord.id;
          setSelectedClipIndex(0);
          setIsAnimating(true);
          setViewerError(null);
        }

        importedCount++;
        if (validated.externalAssetWarning) {
          onToast(validated.externalAssetWarning, 'info');
        } else if (validated.largeFileWarning) {
          onToast(validated.largeFileWarning, 'info');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : `Failed to import ${file.name}.`;
        onToast(msg, 'error');
      }
    }

    setImporting(false);
    if (importedCount > 0) {
      onToast(
        importedCount === 1
          ? 'Imported 3D model to your private library'
          : `Imported ${importedCount} 3D models to your private library`,
        'success'
      );
    }
  };

  const handleToggleFavorite = (model: StudioModelRecord) => {
    if (model.source === 'builtin') {
      setStudioState((prev) => {
        const exists = prev.builtinFavorites.includes(model.id);
        return {
          ...prev,
          builtinFavorites: exists
            ? prev.builtinFavorites.filter((id) => id !== model.id)
            : [...prev.builtinFavorites, model.id],
        };
      });
    } else {
      setStudioState((prev) => ({
        ...prev,
        customModels: prev.customModels.map((m) =>
          m.id === model.id ? { ...m, isFavorite: !m.isFavorite } : m
        ),
      }));
    }
  };

  const handleUpdateModelCategory = (model: StudioModelRecord, category: ModelCategory) => {
    if (model.source !== 'local-import') return;
    setStudioState((prev) => ({
      ...prev,
      customModels: prev.customModels.map((m) =>
        m.id === model.id ? { ...m, category, updatedAt: new Date().toISOString() } : m
      ),
    }));
    onToast(`Moved "${model.name}" to ${category}`, 'success');
  };

  const handleSaveModelDetails = (model: StudioModelRecord) => {
    const trimmedName = editNameValue.trim();
    if (model.source === 'builtin') {
      setStudioState((prev) => ({
        ...prev,
        builtinNotes: {
          ...prev.builtinNotes,
          [model.id]: editNotesValue.trim(),
        },
      }));
    } else {
      setStudioState((prev) => ({
        ...prev,
        customModels: prev.customModels.map((m) =>
          m.id === model.id
            ? {
                ...m,
                name: trimmedName || m.name,
                notes: editNotesValue.trim(),
                updatedAt: new Date().toISOString(),
              }
            : m
        ),
      }));
    }
    setEditingModelId(null);
    onToast('Model details updated', 'success');
  };

  const handleDeleteCustomModel = async (model: StudioModelRecord) => {
    if (model.source !== 'local-import') return;
    await deletePrivateModelBinary(model.id);

    setStudioState((prev) => {
      const remaining = prev.customModels.filter((m) => m.id !== model.id);
      const nextSelected =
        prev.selectedModelId === model.id
          ? remaining[0]?.id || BUILTIN_STUDIO_MODELS[0].id
          : prev.selectedModelId;
      return {
        ...prev,
        customModels: remaining,
        selectedModelId: nextSelected,
      };
    });

    onToast(`Deleted "${model.name}" from local storage`, 'info');
  };

  return (
    <div className="space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleImportFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--vh-text)] sm:text-3xl">
            VOIDHUB 3D Studio
          </h1>
          <p className="mt-1 text-sm text-[var(--vh-text-muted)]">
            Private workspace to inspect GLB & GLTF models, animations, lighting, and custom collections.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-xl border border-[var(--vh-border)] bg-white/[0.03] px-3 py-2 text-xs text-[var(--vh-text-muted)]">
            <Lock className="h-3.5 w-3.5 text-violet-400" />
            <span>Private Local Storage</span>
          </div>

          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className="accent-glow-btn flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold sm:text-sm disabled:opacity-60"
          >
            {importing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            <span>Import .GLB / .GLTF</span>
          </button>
        </div>
      </div>

      {/* Main 3D Viewport Stage (no backdrop-blur over WebGL canvas) */}
      <section
        ref={viewportStageRef}
        className={
          isFullscreen
            ? 'fixed inset-0 z-50 flex flex-col bg-[#07050c]'
            : 'relative overflow-hidden rounded-2xl border border-[var(--vh-border-strong)] bg-[#07050c] shadow-[0_24px_64px_rgba(0,0,0,0.65)]'
        }
      >
        {/* Top HUD Strip (solid/alpha non-blur for fast GPU performance) */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-3 sm:p-4">
          <div className="pointer-events-auto min-w-0 rounded-xl border border-white/10 bg-[#0d0917]/90 px-3 py-2">
            <div className="truncate font-display text-sm font-bold text-white">
              {activeModel.name}
            </div>
            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-violet-300">
              <span>{activeModel.category}</span>
              <span>·</span>
              <span className="uppercase">{activeModel.format}</span>
            </div>
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setResetCameraTrigger((n) => n + 1)}
              title="Reset Camera"
              aria-label="Reset camera view"
              className="flex min-h-[42px] min-w-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#0d0917]/90 px-2.5 text-xs font-medium text-white hover:border-violet-400/60 hover:bg-[#19112b]"
            >
              <RotateCcw className="h-4 w-4 text-violet-300" />
              <span className="hidden sm:inline">Reset</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setStudioState((prev) => ({ ...prev, showGrid: !prev.showGrid }))
              }
              aria-pressed={studioState.showGrid}
              title="Toggle Floor Grid"
              aria-label="Toggle floor grid"
              className={`flex min-h-[42px] min-w-[42px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors ${
                studioState.showGrid
                  ? 'border-violet-400/60 bg-[#23163d] text-white'
                  : 'border-white/15 bg-[#0d0917]/90 text-zinc-300 hover:text-white'
              }`}
            >
              <Grid3x3 className="h-4 w-4" />
              <span className="hidden sm:inline">Grid</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setStudioState((prev) => ({ ...prev, wireframe: !prev.wireframe }))
              }
              aria-pressed={studioState.wireframe}
              title="Toggle Wireframe"
              aria-label="Toggle wireframe mode"
              className={`flex min-h-[42px] min-w-[42px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors ${
                studioState.wireframe
                  ? 'border-violet-400/60 bg-[#23163d] text-white'
                  : 'border-white/15 bg-[#0d0917]/90 text-zinc-300 hover:text-white'
              }`}
            >
              <Cuboid className="h-4 w-4" />
              <span className="hidden sm:inline">Wire</span>
            </button>

            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Viewport'}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-white/15 bg-[#0d0917]/90 text-white hover:border-violet-400/60 hover:bg-[#19112b]"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4 text-violet-300" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Interactive Canvas Area */}
        <div
          className={
            isFullscreen
              ? 'relative flex-1 w-full overflow-hidden'
              : 'relative h-[48dvh] min-h-[330px] max-h-[600px] w-full overflow-hidden sm:h-[56dvh]'
          }
        >
          <Suspense
            fallback={
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[#07050c] text-violet-200">
                <Loader2 className="h-8 w-8 animate-spin text-violet-400" />
                <div className="text-sm font-medium">Loading Three.js 3D Engine…</div>
              </div>
            }
          >
            <LazyStudio3DViewport
              model={activeModel}
              environmentPreset={studioState.environmentPreset}
              backgroundColor={studioState.backgroundColor}
              lightIntensity={studioState.lightIntensity}
              showGrid={studioState.showGrid}
              wireframe={studioState.wireframe}
              selectedClipIndex={selectedClipIndex}
              isAnimating={isAnimating}
              playbackSpeed={studioState.playbackSpeed}
              resetCameraTrigger={resetCameraTrigger}
              onLoadingProgress={handleLoadingProgress}
              onModelAnalyzed={handleModelAnalyzed}
              onError={setViewerError}
            />
          </Suspense>

          {/* Model Loading Progress Bar Overlay */}
          {loadingProgress !== null && (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/70 p-4">
              <div className="w-full max-w-xs rounded-2xl border border-violet-500/35 bg-[#0e0a18] p-4 text-center shadow-2xl">
                <div className="flex items-center justify-center gap-2 text-xs font-semibold text-violet-200">
                  <Loader2 className="h-4 w-4 animate-spin text-violet-400" />
                  <span>{loadingLabel || 'Loading 3D asset…'}</span>
                </div>
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full bg-violet-500 transition-[width] duration-150"
                    style={{ width: `${loadingProgress}%` }}
                  />
                </div>
                <div className="mt-1.5 font-mono text-[11px] text-violet-300 tabular-nums">
                  {loadingProgress}%
                </div>
              </div>
            </div>
          )}

          {/* Invalid / Missing File Error Overlay */}
          {viewerError && (
            <div className="absolute inset-x-4 bottom-12 z-20 mx-auto max-w-lg rounded-2xl border border-red-500/45 bg-[#1b0b12]/95 p-4 text-sm text-red-100 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
                  <div>
                    <div className="font-semibold">Unable to display 3D model</div>
                    <p className="mt-1 text-xs text-red-200/90">{viewerError}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewerError(null)}
                  className="rounded-lg p-1 text-red-300 hover:bg-white/10 hover:text-white"
                  aria-label="Dismiss error"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* Bottom-left Touch / Mouse Gesture Tip */}
          <div className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-lg bg-[#0d0917]/80 px-2.5 py-1 text-[11px] text-zinc-300">
            Drag to rotate · Pinch / scroll to zoom · Two-finger drag / right-click to pan
          </div>

          {/* Fullscreen quick Animation Play/Pause bar */}
          {isFullscreen && clips.length > 0 && (
            <div className="absolute bottom-3 right-3 z-20 flex items-center gap-2 rounded-xl border border-white/15 bg-[#0d0917]/90 p-1.5">
              <button
                type="button"
                onClick={() => setIsAnimating((v) => !v)}
                className="accent-glow-btn flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold"
              >
                {isAnimating ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{isAnimating ? 'Pause' : 'Play'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Collapsible Studio Controls Dock (directly underneath canvas, never occluding center) */}
        {!isFullscreen && (
          <div className="border-t border-[var(--vh-border)] bg-[var(--vh-bg-elevated)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--vh-border)] px-3 py-2 sm:px-4">
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'animation', label: 'Animations', icon: Play, badge: clips.length },
                    { id: 'environment', label: 'Lighting & Scene', icon: Sun },
                    { id: 'info', label: 'Model Info', icon: Info },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeControlTab === tab.id && !dockCollapsed;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setActiveControlTab(tab.id);
                        setDockCollapsed(false);
                      }}
                      className={`flex min-h-[40px] items-center gap-2 rounded-xl px-3 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[var(--vh-accent)]/20 text-violet-200 border border-[var(--vh-border-strong)]'
                          : 'text-[var(--vh-text-muted)] border border-transparent hover:bg-white/5 hover:text-[var(--vh-text)]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{tab.label}</span>
                      {'badge' in tab && typeof tab.badge === 'number' && (
                        <span className="font-mono text-[11px] text-violet-300 tabular-nums">
                          {tab.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setDockCollapsed((v) => !v)}
                aria-label={dockCollapsed ? 'Expand controls dock' : 'Collapse controls dock'}
                className="flex min-h-[38px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]"
              >
                {dockCollapsed ? (
                  <>
                    <ChevronUp className="h-4 w-4" />
                    <span className="hidden sm:inline">Show Controls</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-4 w-4" />
                    <span className="hidden sm:inline">Hide Controls</span>
                  </>
                )}
              </button>
            </div>

            {!dockCollapsed && (
              <div className="p-4 sm:p-5">
                {/* TAB 1: ANIMATION VIEWER */}
                {activeControlTab === 'animation' && (
                  <div className="space-y-4">
                    {clips.length === 0 ? (
                      <div className="flex flex-col items-start justify-between gap-2 rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-4 sm:flex-row sm:items-center">
                        <div>
                          <div className="text-sm font-semibold text-[var(--vh-text)]">
                            No animations embedded in this model
                          </div>
                          <p className="mt-0.5 text-xs text-[var(--vh-text-muted)]">
                            Static meshes inspect cleanly with OrbitControls. Try a rigged built-in showcase or upload an animated .glb/.gltf file.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-center">
                        {/* Play/Pause + Clip Selector */}
                        <div className="flex flex-wrap items-center gap-3 lg:col-span-6">
                          <button
                            type="button"
                            onClick={() => setIsAnimating((v) => !v)}
                            className="accent-glow-btn flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-xs font-semibold sm:text-sm"
                          >
                            {isAnimating ? (
                              <Pause className="h-4 w-4" />
                            ) : (
                              <Play className="h-4 w-4 translate-x-0.5" />
                            )}
                            <span>{isAnimating ? 'Pause' : 'Play'}</span>
                          </button>

                          <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                            {clips.map((clip, idx) => {
                              const selected = idx === selectedClipIndex;
                              return (
                                <button
                                  key={`${clip.name}_${idx}`}
                                  type="button"
                                  onClick={() => {
                                    setSelectedClipIndex(idx);
                                    setIsAnimating(true);
                                  }}
                                  className={`flex min-h-[40px] items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                                    selected
                                      ? 'border-violet-400/60 bg-[var(--vh-accent)]/25 text-white'
                                      : 'border-[var(--vh-border)] bg-white/[0.02] text-[var(--vh-text-muted)] hover:text-white'
                                  }`}
                                >
                                  <span className="truncate max-w-[160px]">{clip.name}</span>
                                  <span className="font-mono text-[11px] text-violet-300 tabular-nums">
                                    {clip.duration}s
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Playback Speed Control */}
                        <div className="flex flex-col gap-2 rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3 lg:col-span-6">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-[var(--vh-text-muted)]">
                              Playback Speed
                            </span>
                            <div className="flex items-center gap-1">
                              {SPEED_PRESETS.map((spd) => (
                                <button
                                  key={spd}
                                  type="button"
                                  onClick={() =>
                                    setStudioState((prev) => ({ ...prev, playbackSpeed: spd }))
                                  }
                                  className={`min-h-[28px] rounded-lg px-2 font-mono text-[11px] tabular-nums transition-colors ${
                                    Math.abs(studioState.playbackSpeed - spd) < 0.05
                                      ? 'bg-[var(--vh-accent)] text-white'
                                      : 'text-[var(--vh-text-muted)] hover:bg-white/10 hover:text-white'
                                  }`}
                                >
                                  {spd}x
                                </button>
                              ))}
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <input
                              type="range"
                              min={0.1}
                              max={3}
                              step={0.05}
                              value={studioState.playbackSpeed}
                              onChange={(e) =>
                                setStudioState((prev) => ({
                                  ...prev,
                                  playbackSpeed: Number(e.target.value),
                                }))
                              }
                              aria-label="Animation playback speed"
                              className="vh-slider flex-1"
                            />
                            <span className="w-11 text-right font-mono text-xs text-violet-300 tabular-nums">
                              {studioState.playbackSpeed.toFixed(2)}x
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2: LIGHTING & ENVIRONMENT */}
                {activeControlTab === 'environment' && (
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                    {/* Environment Presets */}
                    <div className="space-y-2 lg:col-span-5">
                      <div className="text-xs font-semibold uppercase tracking-wider text-[var(--vh-text-subtle)]">
                        Environment Presets
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2">
                        {ENV_PRESETS.map((preset) => {
                          const active = studioState.environmentPreset === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() =>
                                setStudioState((prev) => ({
                                  ...prev,
                                  environmentPreset: preset.id,
                                }))
                              }
                              className={`flex min-h-[46px] flex-col justify-center rounded-xl border px-3 py-2 text-left transition-colors ${
                                active
                                  ? 'border-violet-400/60 bg-[var(--vh-accent)]/20 text-white'
                                  : 'border-[var(--vh-border)] bg-white/[0.02] text-[var(--vh-text-muted)] hover:border-[var(--vh-border-strong)] hover:text-white'
                              }`}
                            >
                              <span className="text-xs font-semibold">{preset.label}</span>
                              <span className="text-[10px] opacity-75">{preset.description}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Lighting Intensity + Background Color */}
                    <div className="space-y-4 lg:col-span-7">
                      <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3.5">
                        <div className="flex items-center justify-between text-xs font-medium">
                          <span className="text-[var(--vh-text)]">Studio Light Intensity</span>
                          <span className="font-mono text-violet-300 tabular-nums">
                            {Math.round(studioState.lightIntensity * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.15}
                          max={2.6}
                          step={0.05}
                          value={studioState.lightIntensity}
                          onChange={(e) =>
                            setStudioState((prev) => ({
                              ...prev,
                              lightIntensity: Number(e.target.value),
                            }))
                          }
                          aria-label="Lighting intensity"
                          className="vh-slider mt-2.5 w-full"
                        />
                      </div>

                      <div className="flex flex-col gap-3 rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3.5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-xs font-semibold text-[var(--vh-text)]">
                            Viewport Background
                          </div>
                          <div className="text-[11px] text-[var(--vh-text-muted)]">
                            Select preset backdrop or pick any custom color
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {BG_SWATCHES.map((swatch) => {
                            const active =
                              studioState.backgroundColor.toLowerCase() ===
                              swatch.hex.toLowerCase();
                            return (
                              <button
                                key={swatch.hex}
                                type="button"
                                onClick={() =>
                                  setStudioState((prev) => ({
                                    ...prev,
                                    backgroundColor: swatch.hex,
                                  }))
                                }
                                title={swatch.label}
                                aria-label={`Background color ${swatch.label}`}
                                className={`h-9 w-9 rounded-xl border-2 transition-transform ${
                                  active
                                    ? 'scale-105 border-violet-400'
                                    : 'border-white/20 hover:scale-105'
                                }`}
                                style={{ backgroundColor: swatch.hex }}
                              />
                            );
                          })}
                          <label
                            title="Custom background color"
                            className="flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--vh-border)] bg-white/[0.04] px-2.5 text-xs font-mono text-[var(--vh-text)]"
                          >
                            <input
                              type="color"
                              value={studioState.backgroundColor}
                              onChange={(e) =>
                                setStudioState((prev) => ({
                                  ...prev,
                                  backgroundColor: e.target.value,
                                }))
                              }
                              aria-label="Custom background hex color"
                              className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0"
                            />
                            <span>{studioState.backgroundColor}</span>
                          </label>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 3: CLEAN MODEL INFORMATION PANEL */}
                {activeControlTab === 'info' && (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:col-span-7">
                      <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3">
                        <div className="text-[11px] text-[var(--vh-text-subtle)]">Triangles</div>
                        <div className="mt-1 font-mono text-base font-bold text-[var(--vh-text)] tabular-nums">
                          {(modelStats?.triangleCount ?? 0).toLocaleString()}
                        </div>
                      </div>
                      <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3">
                        <div className="text-[11px] text-[var(--vh-text-subtle)]">Vertices</div>
                        <div className="mt-1 font-mono text-base font-bold text-[var(--vh-text)] tabular-nums">
                          {(modelStats?.vertexCount ?? 0).toLocaleString()}
                        </div>
                      </div>
                      <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3">
                        <div className="text-[11px] text-[var(--vh-text-subtle)]">
                          Meshes / Materials
                        </div>
                        <div className="mt-1 font-mono text-base font-bold text-[var(--vh-text)] tabular-nums">
                          {modelStats?.meshCount ?? 0} / {modelStats?.materialCount ?? 0}
                        </div>
                      </div>
                      <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3">
                        <div className="text-[11px] text-[var(--vh-text-subtle)]">
                          Normalized Size (W×H×D)
                        </div>
                        <div className="mt-1 font-mono text-sm font-semibold text-[var(--vh-text)] tabular-nums">
                          {modelStats
                            ? `${modelStats.dimensions.width} × ${modelStats.dimensions.height} × ${modelStats.dimensions.depth}`
                            : '—'}
                        </div>
                      </div>
                      <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3">
                        <div className="text-[11px] text-[var(--vh-text-subtle)]">
                          Format / Size
                        </div>
                        <div className="mt-1 font-mono text-sm font-semibold text-[var(--vh-text)] uppercase tabular-nums">
                          {activeModel.format}
                          {activeModel.fileSize ? ` · ${formatBytes(activeModel.fileSize)}` : ''}
                        </div>
                      </div>
                      <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3">
                        <div className="text-[11px] text-[var(--vh-text-subtle)]">
                          Privacy & Origin
                        </div>
                        <div className="mt-1 text-xs font-semibold text-violet-300">
                          {activeModel.source === 'builtin'
                            ? 'Built-in Studio Rig'
                            : 'Private Local File'}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col justify-between rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3.5 lg:col-span-5">
                      {editingModelId === activeModel.id ? (
                        <div className="space-y-2.5">
                          {activeModel.source === 'local-import' && (
                            <input
                              type="text"
                              value={editNameValue}
                              onChange={(e) => setEditNameValue(e.target.value)}
                              placeholder="Model name"
                              className="w-full rounded-lg border border-[var(--vh-border)] bg-[var(--vh-bg)] px-2.5 py-1.5 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
                            />
                          )}
                          <textarea
                            rows={2}
                            value={editNotesValue}
                            onChange={(e) => setEditNotesValue(e.target.value)}
                            placeholder="Add private workspace notes…"
                            className="w-full rounded-lg border border-[var(--vh-border)] bg-[var(--vh-bg)] px-2.5 py-1.5 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingModelId(null)}
                              className="rounded-lg border border-[var(--vh-border)] px-3 py-1.5 text-xs text-[var(--vh-text-muted)]"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveModelDetails(activeModel)}
                              className="accent-glow-btn flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Save
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[var(--vh-text)]">
                                Asset Notes
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingModelId(activeModel.id);
                                  setEditNameValue(activeModel.name);
                                  setEditNotesValue(activeModel.notes);
                                }}
                                className="flex items-center gap-1 text-xs font-medium text-violet-300 hover:text-violet-200"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                Edit
                              </button>
                            </div>
                            <p className="mt-1.5 text-xs leading-relaxed text-[var(--vh-text-muted)]">
                              {activeModel.notes || 'No notes added yet.'}
                            </p>
                            {modelStats?.generator && (
                              <p className="mt-2 truncate font-mono text-[11px] text-[var(--vh-text-subtle)]">
                                Exporter: {modelStats.generator}
                              </p>
                            )}
                          </div>

                          {activeModel.source === 'local-import' && (
                            <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--vh-border)] pt-2.5">
                              <span className="text-[11px] text-[var(--vh-text-subtle)]">
                                Category:
                              </span>
                              <select
                                value={activeModel.category}
                                onChange={(e) =>
                                  handleUpdateModelCategory(
                                    activeModel,
                                    e.target.value as ModelCategory
                                  )
                                }
                                aria-label="Change model category"
                                className="rounded-lg border border-[var(--vh-border)] bg-[var(--vh-bg)] px-2.5 py-1 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
                              >
                                {MODEL_CATEGORIES.map((cat) => (
                                  <option key={cat} value={cat}>
                                    {cat}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* MODEL IMPORT & PRIVATE LIBRARY SECTION */}
      <section className="glass-panel rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-4 border-b border-[var(--vh-border)] pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--vh-text)]">
              3D Model Library
            </h2>
            <p className="text-xs text-[var(--vh-text-muted)] tabular-nums">
              {allModels.length} models · {studioState.customModels.length} private local imports across 7 categories
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--vh-text-subtle)]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search models or categories…"
                className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)]/80 py-2 pl-9 pr-3 text-sm text-[var(--vh-text)] placeholder:text-[var(--vh-text-subtle)] focus:border-[var(--vh-accent)] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Drag & Drop / Android File Import Strip */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
              void handleImportFiles(e.dataTransfer.files);
            }
          }}
          className={`flex flex-col gap-3 rounded-2xl border border-dashed p-4 transition-colors lg:flex-row lg:items-center lg:justify-between ${
            isDragging
              ? 'border-violet-400 bg-violet-500/15'
              : 'border-[var(--vh-border-strong)] bg-white/[0.02]'
          }`}
        >
          <div className="flex items-start gap-3 sm:items-center">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
              <Upload className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-[var(--vh-text)]">
                Import local .GLB or .GLTF models
              </div>
              <div className="text-xs text-[var(--vh-text-muted)]">
                Files stay private on your device (up to 100 MB). Validated safely without executing code.
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={importCategory}
              onChange={(e) => setImportCategory(e.target.value as ModelCategory)}
              aria-label="Category for imported models"
              className="min-h-[42px] rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 text-xs font-medium text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
            >
              {MODEL_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[42px] rounded-xl border border-[var(--vh-border-strong)] bg-violet-500/15 px-4 text-xs font-semibold text-violet-200 hover:bg-violet-500/25 disabled:opacity-60"
            >
              {importing ? 'Validating…' : 'Choose .GLB / .GLTF'}
            </button>
          </div>
        </div>

        {/* 7 Required Category Filter Tabs */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveCategory('All')}
            className={`min-h-[40px] rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
              activeCategory === 'All'
                ? 'border-violet-400/60 bg-[var(--vh-accent)]/25 text-white'
                : 'border-[var(--vh-border)] bg-white/[0.02] text-[var(--vh-text-muted)] hover:text-white'
            }`}
          >
            All ({allModels.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveCategory('Favorites')}
            className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
              activeCategory === 'Favorites'
                ? 'border-violet-400/60 bg-[var(--vh-accent)]/25 text-white'
                : 'border-[var(--vh-border)] bg-white/[0.02] text-[var(--vh-text-muted)] hover:text-white'
            }`}
          >
            <Star className="h-3.5 w-3.5" />
            <span>Favorites</span>
          </button>

          {MODEL_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`min-h-[40px] rounded-xl border px-3.5 text-xs font-medium transition-colors ${
                activeCategory === cat
                  ? 'border-violet-400/60 bg-[var(--vh-accent)]/25 text-white'
                  : 'border-[var(--vh-border)] bg-white/[0.02] text-[var(--vh-text-muted)] hover:text-white'
              }`}
            >
              {cat} ({categoryCounts[cat] || 0})
            </button>
          ))}
        </div>

        {/* Model Grid */}
        {filteredModels.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--vh-border)] bg-white/[0.015] px-4 py-12 text-center">
            <FolderOpen className="h-9 w-9 text-[var(--vh-text-subtle)]" />
            <p className="mt-3 text-sm font-semibold text-[var(--vh-text)]">
              No models in this view
            </p>
            <p className="mt-1 text-xs text-[var(--vh-text-muted)]">
              Import a .glb or .gltf model into {activeCategory === 'All' || activeCategory === 'Favorites' ? 'any category' : activeCategory} or switch category filters.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
            {filteredModels.map((item) => {
              const selected = item.id === activeModel.id;
              return (
                <article
                  key={item.id}
                  className={`flex flex-col justify-between rounded-2xl border p-4 transition-all ${
                    selected
                      ? 'border-violet-400/60 bg-[var(--vh-accent)]/14 shadow-[0_0_24px_-6px_var(--vh-accent-glow)]'
                      : 'border-[var(--vh-border)] bg-white/[0.02] hover:border-[var(--vh-border-strong)] hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleSelectModel(item)}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left"
                    >
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                          selected
                            ? 'accent-glow-btn border-transparent'
                            : 'border-[var(--vh-border)] bg-white/[0.04] text-violet-300'
                        }`}
                      >
                        {item.source === 'builtin' ? (
                          <Sparkles className="h-5 w-5" />
                        ) : (
                          <Box className="h-5 w-5" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate font-display text-sm font-bold text-[var(--vh-text)]">
                          {item.name}
                        </h3>
                        <div className="mt-0.5 truncate text-xs text-violet-300">
                          {item.category}
                        </div>
                        <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-[var(--vh-text-subtle)] uppercase tabular-nums">
                          <span>{item.format}</span>
                          {item.fileSize && <span>· {formatBytes(item.fileSize)}</span>}
                          {item.source === 'local-import' && <span>· Private</span>}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleFavorite(item)}
                      aria-label={item.isFavorite ? 'Remove favorite' : 'Favorite model'}
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors ${
                        item.isFavorite
                          ? 'text-violet-300 hover:bg-white/5'
                          : 'text-[var(--vh-text-subtle)] hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <Star
                        className={`h-4 w-4 ${item.isFavorite ? 'fill-violet-400 text-violet-400' : ''}`}
                      />
                    </button>
                  </div>

                  <p className="mt-3 line-clamp-2 text-xs text-[var(--vh-text-muted)]">
                    {item.notes}
                  </p>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--vh-border)] pt-3">
                    <button
                      type="button"
                      onClick={() => handleSelectModel(item)}
                      className={`min-h-[36px] rounded-xl px-3 text-xs font-semibold transition-colors ${
                        selected
                          ? 'bg-violet-500/25 text-violet-100'
                          : 'border border-[var(--vh-border)] text-[var(--vh-text)] hover:bg-white/5'
                      }`}
                    >
                      {selected ? 'Active in Viewport' : 'Inspect in 3D'}
                    </button>

                    <div className="flex items-center gap-1.5">
                      {item.source === 'local-import' && (
                        <>
                          <select
                            value={item.category}
                            onChange={(e) =>
                              handleUpdateModelCategory(item, e.target.value as ModelCategory)
                            }
                            aria-label={`Organize ${item.name} category`}
                            className="max-w-[130px] rounded-lg border border-[var(--vh-border)] bg-[var(--vh-bg)] px-2 py-1 text-[11px] text-[var(--vh-text-muted)] focus:border-[var(--vh-accent)] focus:outline-none"
                          >
                            {MODEL_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => void handleDeleteCustomModel(item)}
                            aria-label={`Delete ${item.name}`}
                            title="Delete imported model"
                            className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--vh-text-subtle)] hover:bg-red-500/15 hover:text-red-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
