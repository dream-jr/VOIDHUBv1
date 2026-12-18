import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Box,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Cuboid,
  Download,
  Edit3,
  FolderOpen,
  Grid3x3,
  Image as ImageIcon,
  Info,
  Layers,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Paintbrush,
  Palette,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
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
  StudioDiscoveredMaterialSlot,
  StudioEnvironmentPreset,
  StudioMaterialConfig,
  StudioMaterialPreset,
  StudioMaterialProject,
  StudioModelRecord,
  StudioModelStats,
  StudioTextureRecord,
  StudioUvConfig,
  TextureFilterMode,
  TextureMapSlot,
  TextureWrapMode,
  ToastMessage,
} from '../types/voidhub';
import type { Studio3DViewportHandle } from '../components/Studio3DViewport';
import { Studio3DUvPreview } from '../components/Studio3DUvPreview';
import { Studio3DTexturePainter } from '../components/Studio3DTexturePainter';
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
import {
  deletePrivateTextureBlob,
  loadPrivateTextureBlob,
  loadTextureAsImageElement,
  savePrivateTextureBlob,
  stripImageExtension,
  validateAndReadTextureFile,
} from '../lib/textureStorage';
import {
  BUILTIN_MATERIAL_PRESETS,
  DEFAULT_UV_CONFIG,
  TEXTURE_MAP_SLOT_META,
  applyPresetToMaterialConfig,
  cloneMaterialConfig,
  createDefaultMaterialConfig,
} from '../lib/studio3dPresets';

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

type StudioDockTab =
  | 'materials'
  | 'textures'
  | 'uv'
  | 'paint'
  | 'presets'
  | 'animation'
  | 'environment'
  | 'info';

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

  // Material & Texture Studio State
  const [discoveredSlots, setDiscoveredSlots] = useState<StudioDiscoveredMaterialSlot[]>([]);
  const [selectedSlotKey, setSelectedSlotKey] = useState<string>('__all__');
  const [materialConfigs, setMaterialConfigs] = useState<Record<string, StudioMaterialConfig>>({});
  const [textureUrls, setTextureUrls] = useState<Record<string, string>>({});
  const [importingTextures, setImportingTextures] = useState(false);
  const [isDraggingTexture, setIsDraggingTexture] = useState(false);
  const [activeAssignSlot, setActiveAssignSlot] = useState<TextureMapSlot>('map');
  const [replaceTextureId, setReplaceTextureId] = useState<string | null>(null);
  const [uvLockAspect, setUvLockAspect] = useState(true);
  const [exportingGlb, setExportingGlb] = useState(false);

  // Custom Presets & Projects UI Inputs
  const [customPresetName, setCustomPresetName] = useState('');
  const [projectNameInput, setProjectNameInput] = useState('');

  // Texture Painting State (2D + 3D synchronized offscreen canvas)
  const paintCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const paintBaseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const undoStackRef = useRef<ImageData[]>([]);
  const redoStackRef = useRef<ImageData[]>([]);
  const [paintActive, setPaintActive] = useState(false);
  const [paint3DMode, setPaint3DMode] = useState(false);
  const [paintRevision, setPaintRevision] = useState(0);
  const [paintTool, setPaintTool] = useState<'brush' | 'eraser'>('brush');
  const [paintColor, setPaintColor] = useState('#a855f7');
  const [paintSize, setPaintSize] = useState(18);
  const [paintOpacity, setPaintOpacity] = useState(0.95);
  const [canUndoPaint, setCanUndoPaint] = useState(false);
  const [canRedoPaint, setCanRedoPaint] = useState(false);

  // Dock / UI controls
  const [activeControlTab, setActiveControlTab] = useState<StudioDockTab>('materials');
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

  const viewportRef = useRef<Studio3DViewportHandle | null>(null);
  const viewportStageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textureFileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTextureInputRef = useRef<HTMLInputElement | null>(null);
  const textureUrlsRef = useRef<Record<string, string>>({});

  useEffect(() => {
    saveStudio3DStateToLocal(studioState);
  }, [studioState]);

  // Synchronize private IndexedDB texture thumbnails into memory-safe object URLs
  useEffect(() => {
    let cancelled = false;
    const validIds = new Set(studioState.textures.map((t) => t.id));

    // Revoke removed URLs
    const nextUrls = { ...textureUrlsRef.current };
    let changed = false;
    for (const id of Object.keys(nextUrls)) {
      if (!validIds.has(id)) {
        URL.revokeObjectURL(nextUrls[id]);
        delete nextUrls[id];
        changed = true;
      }
    }
    if (changed) {
      textureUrlsRef.current = nextUrls;
      setTextureUrls(nextUrls);
    }

    const missing = studioState.textures.filter((t) => !textureUrlsRef.current[t.id]);
    if (missing.length > 0) {
      Promise.all(
        missing.map(async (tex) => {
          const rec = await loadPrivateTextureBlob(tex.id);
          if (!rec || cancelled) return null;
          return { id: tex.id, url: URL.createObjectURL(rec.blob) };
        })
      ).then((loaded) => {
        if (cancelled) {
          loaded.forEach((entry) => {
            if (entry) URL.revokeObjectURL(entry.url);
          });
          return;
        }
        const merged = { ...textureUrlsRef.current };
        let added = false;
        loaded.forEach((entry) => {
          if (entry && !merged[entry.id]) {
            merged[entry.id] = entry.url;
            added = true;
          } else if (entry) {
            URL.revokeObjectURL(entry.url);
          }
        });
        if (added) {
          textureUrlsRef.current = merged;
          setTextureUrls(merged);
        }
      });
    }
  }, [studioState.textures]);

  useEffect(() => {
    return () => {
      Object.values(textureUrlsRef.current).forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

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

  const ensurePaintBuffers = useCallback(() => {
    if (!paintCanvasRef.current) {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 512;
      paintCanvasRef.current = c;
    }
    if (!paintBaseCanvasRef.current) {
      const b = document.createElement('canvas');
      b.width = 512;
      b.height = 512;
      paintBaseCanvasRef.current = b;
    }
    return {
      canvas: paintCanvasRef.current,
      base: paintBaseCanvasRef.current,
    };
  }, []);

  const seedPaintCanvasFromConfig = useCallback(
    async (cfg: StudioMaterialConfig | undefined) => {
      const { canvas, base } = ensurePaintBuffers();
      const ctx = canvas.getContext('2d');
      const baseCtx = base.getContext('2d');
      if (!ctx || !baseCtx) return;

      const fillHex = cfg?.baseColor || '#8b5cf6';
      baseCtx.clearRect(0, 0, base.width, base.height);
      baseCtx.fillStyle = fillHex;
      baseCtx.fillRect(0, 0, base.width, base.height);

      const mapId = cfg?.maps.map;
      if (typeof mapId === 'string' && mapId) {
        const img = await loadTextureAsImageElement(mapId);
        if (img) {
          baseCtx.drawImage(img, 0, 0, base.width, base.height);
        }
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(base, 0, 0);

      try {
        const initialShot = ctx.getImageData(0, 0, canvas.width, canvas.height);
        undoStackRef.current = [initialShot];
        redoStackRef.current = [];
        setCanUndoPaint(false);
        setCanRedoPaint(false);
      } catch {
        undoStackRef.current = [];
        redoStackRef.current = [];
      }
      setPaintRevision((r) => r + 1);
    },
    [ensurePaintBuffers]
  );

  const handleMaterialsDiscovered = useCallback(
    (slots: StudioDiscoveredMaterialSlot[]) => {
      setDiscoveredSlots(slots);
      setSelectedSlotKey('__all__');
      const defaultsMap: Record<string, StudioMaterialConfig> = {};
      slots.forEach((slot) => {
        defaultsMap[slot.key] = cloneMaterialConfig(slot.defaults);
      });
      setMaterialConfigs(defaultsMap);
      setPaintActive(false);
      setPaint3DMode(false);
      void seedPaintCanvasFromConfig(slots[0]?.defaults);
    },
    [seedPaintCanvasFromConfig]
  );

  const activeSlotInfo = useMemo(() => {
    if (discoveredSlots.length === 0) return null;
    if (selectedSlotKey === '__all__') {
      const anyUv = discoveredSlots.some((s) => s.hasUvs);
      const mergedTris: number[] = [];
      let totalUvCount = 0;
      for (const s of discoveredSlots) {
        totalUvCount += s.uvCoverageCount;
        for (let i = 0; i < s.uvTriangles.length && mergedTris.length < 4500 * 6; i++) {
          mergedTris.push(s.uvTriangles[i]);
        }
      }
      return {
        key: '__all__',
        name: `All Materials (${discoveredSlots.length})`,
        hasUvs: anyUv,
        uvCoverageCount: totalUvCount,
        uvTriangles: mergedTris,
        embeddedSlots: discoveredSlots[0].embeddedSlots,
      };
    }
    return discoveredSlots.find((s) => s.key === selectedSlotKey) || discoveredSlots[0];
  }, [discoveredSlots, selectedSlotKey]);

  const currentMaterialConfig = useMemo<StudioMaterialConfig>(() => {
    if (selectedSlotKey === '__all__') {
      const firstKey = discoveredSlots[0]?.key;
      return (firstKey && materialConfigs[firstKey]) || createDefaultMaterialConfig();
    }
    return (
      materialConfigs[selectedSlotKey] ||
      (discoveredSlots[0]?.key && materialConfigs[discoveredSlots[0].key]) ||
      createDefaultMaterialConfig()
    );
  }, [discoveredSlots, materialConfigs, selectedSlotKey]);

  const updateTargetMaterialConfigs = useCallback(
    (updater: (prev: StudioMaterialConfig, slotKey: string) => StudioMaterialConfig) => {
      setMaterialConfigs((prevMap) => {
        const nextMap = { ...prevMap };
        if (selectedSlotKey === '__all__') {
          discoveredSlots.forEach((slot) => {
            const base = prevMap[slot.key] || cloneMaterialConfig(slot.defaults);
            nextMap[slot.key] = updater(base, slot.key);
          });
        } else {
          const slot = discoveredSlots.find((s) => s.key === selectedSlotKey);
          if (slot) {
            const base = prevMap[slot.key] || cloneMaterialConfig(slot.defaults);
            nextMap[slot.key] = updater(base, slot.key);
          }
        }
        return nextMap;
      });
    },
    [discoveredSlots, selectedSlotKey]
  );

  const handleSelectMaterialSlot = (slotKey: string) => {
    setSelectedSlotKey(slotKey);
    const cfg =
      slotKey === '__all__'
        ? discoveredSlots[0] && materialConfigs[discoveredSlots[0].key]
        : materialConfigs[slotKey];
    void seedPaintCanvasFromConfig(cfg);
  };

  const handleResetMaterial = () => {
    if (discoveredSlots.length === 0) return;
    setMaterialConfigs((prevMap) => {
      const next = { ...prevMap };
      if (selectedSlotKey === '__all__') {
        discoveredSlots.forEach((slot) => {
          next[slot.key] = cloneMaterialConfig(slot.defaults);
        });
      } else {
        const slot = discoveredSlots.find((s) => s.key === selectedSlotKey);
        if (slot) {
          next[slot.key] = cloneMaterialConfig(slot.defaults);
        }
      }
      return next;
    });
    setPaintActive(false);
    setPaint3DMode(false);
    const targetDefault =
      selectedSlotKey === '__all__'
        ? discoveredSlots[0]?.defaults
        : discoveredSlots.find((s) => s.key === selectedSlotKey)?.defaults;
    void seedPaintCanvasFromConfig(targetDefault);
    onToast(
      selectedSlotKey === '__all__'
        ? 'Reset all materials to original defaults'
        : 'Reset selected material to default',
      'info'
    );
  };

  const handleImportTextures = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setImportingTextures(true);
    let importedCount = 0;

    for (const file of files) {
      try {
        const validated = await validateAndReadTextureFile(file);
        const texId = createId('tex3d');
        await savePrivateTextureBlob(
          texId,
          file.name,
          validated.mimeType,
          validated.width,
          validated.height,
          validated.blob
        );

        const rec: StudioTextureRecord = {
          id: texId,
          name: stripImageExtension(file.name),
          fileName: file.name,
          mimeType: validated.mimeType,
          size: validated.size,
          width: validated.width,
          height: validated.height,
          createdAt: new Date().toISOString(),
          source: 'import',
        };

        setStudioState((prev) => ({
          ...prev,
          textures: [rec, ...prev.textures],
        }));
        importedCount++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : `Failed to import texture "${file.name}".`;
        onToast(msg, 'error');
      }
    }

    setImportingTextures(false);
    if (importedCount > 0) {
      onToast(
        importedCount === 1
          ? 'Imported texture into private library'
          : `Imported ${importedCount} textures into private library`,
        'success'
      );
    }
  };

  const handleReplaceTextureFile = async (textureId: string, file: File) => {
    try {
      const validated = await validateAndReadTextureFile(file);
      await savePrivateTextureBlob(
        textureId,
        file.name,
        validated.mimeType,
        validated.width,
        validated.height,
        validated.blob
      );

      // Refresh object URL so previews & viewport pick up the new blob
      if (textureUrlsRef.current[textureId]) {
        URL.revokeObjectURL(textureUrlsRef.current[textureId]);
        delete textureUrlsRef.current[textureId];
      }
      const nextUrl = URL.createObjectURL(validated.blob);
      textureUrlsRef.current = { ...textureUrlsRef.current, [textureId]: nextUrl };
      setTextureUrls({ ...textureUrlsRef.current });

      setStudioState((prev) => ({
        ...prev,
        textures: prev.textures.map((t) =>
          t.id === textureId
            ? {
                ...t,
                name: stripImageExtension(file.name),
                fileName: file.name,
                mimeType: validated.mimeType,
                size: validated.size,
                width: validated.width,
                height: validated.height,
              }
            : t
        ),
      }));
      onToast('Texture replaced and updated live', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to replace texture.';
      onToast(msg, 'error');
    } finally {
      setReplaceTextureId(null);
    }
  };

  const handleDeleteTexture = async (tex: StudioTextureRecord) => {
    await deletePrivateTextureBlob(tex.id);

    setMaterialConfigs((prevMap) => {
      const next = { ...prevMap };
      Object.keys(next).forEach((key) => {
        const cfg = cloneMaterialConfig(next[key]);
        let modified = false;
        (Object.keys(cfg.maps) as TextureMapSlot[]).forEach((slot) => {
          if (cfg.maps[slot] === tex.id) {
            delete cfg.maps[slot];
            modified = true;
          }
        });
        if (modified) next[key] = cfg;
      });
      return next;
    });

    setStudioState((prev) => ({
      ...prev,
      textures: prev.textures.filter((t) => t.id !== tex.id),
    }));
    onToast(`Removed texture "${tex.name}"`, 'info');
  };

  const handleAssignTextureSlot = (slot: TextureMapSlot, textureId: string | null | undefined) => {
    updateTargetMaterialConfigs((prev) => {
      const next = cloneMaterialConfig(prev);
      if (textureId === undefined) {
        delete next.maps[slot];
      } else {
        next.maps[slot] = textureId;
      }
      return next;
    });
    if (slot === 'map' && typeof textureId === 'string') {
      // Also update underlying paint base layer so painting aligns nicely
      setTimeout(() => {
        void seedPaintCanvasFromConfig({
          ...currentMaterialConfig,
          maps: { ...currentMaterialConfig.maps, map: textureId },
        });
      }, 0);
    }
  };

  const handleUpdateUv = (patch: Partial<StudioUvConfig>) => {
    updateTargetMaterialConfigs((prev) => ({
      ...cloneMaterialConfig(prev),
      uv: {
        ...prev.uv,
        ...patch,
      },
    }));
  };

  const handleCommitPaintStroke = useCallback(() => {
    const canvas = paintCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    try {
      const snapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const stack = undoStackRef.current;
      stack.push(snapshot);
      if (stack.length > 25) {
        stack.shift();
      }
      redoStackRef.current = [];
      setCanUndoPaint(stack.length > 1);
      setCanRedoPaint(false);
    } catch {
      // Ignore canvas readback errors
    }
    setPaintRevision((r) => r + 1);
  }, []);

  const handleUndoPaint = () => {
    const canvas = paintCanvasRef.current;
    if (!canvas || undoStackRef.current.length <= 1) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const current = undoStackRef.current.pop();
    if (current) redoStackRef.current.push(current);
    const previous = undoStackRef.current[undoStackRef.current.length - 1];
    if (previous) {
      ctx.putImageData(previous, 0, 0);
    }
    setCanUndoPaint(undoStackRef.current.length > 1);
    setCanRedoPaint(redoStackRef.current.length > 0);
    setPaintRevision((r) => r + 1);
  };

  const handleRedoPaint = () => {
    const canvas = paintCanvasRef.current;
    if (!canvas || redoStackRef.current.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const restored = redoStackRef.current.pop();
    if (restored) {
      undoStackRef.current.push(restored);
      ctx.putImageData(restored, 0, 0);
    }
    setCanUndoPaint(undoStackRef.current.length > 1);
    setCanRedoPaint(redoStackRef.current.length > 0);
    setPaintRevision((r) => r + 1);
  };

  const handleSavePaintedTexture = async () => {
    const canvas = paintCanvasRef.current;
    if (!canvas) return;
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (!blob) {
      onToast('Unable to encode painted PNG texture.', 'error');
      return;
    }

    const texId = createId('texpaint');
    const cleanName = `${activeModel.name} Paint ${new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
    const fileName = `${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.png`;
    await savePrivateTextureBlob(texId, fileName, 'image/png', canvas.width, canvas.height, blob);

    const record: StudioTextureRecord = {
      id: texId,
      name: cleanName,
      fileName,
      mimeType: 'image/png',
      size: blob.size,
      width: canvas.width,
      height: canvas.height,
      createdAt: new Date().toISOString(),
      source: 'painted',
    };

    setStudioState((prev) => ({
      ...prev,
      textures: [record, ...prev.textures],
    }));

    updateTargetMaterialConfigs((prev) => {
      const next = cloneMaterialConfig(prev);
      next.maps.map = texId;
      next.paintedTextureId = texId;
      return next;
    });
    setPaintActive(false);
    setPaint3DMode(false);
    onToast('Saved painted texture and applied it to Base Color', 'success');
  };

  const handleApplyPreset = (preset: StudioMaterialPreset) => {
    updateTargetMaterialConfigs((prev) => applyPresetToMaterialConfig(prev, preset));
    onToast(`Applied "${preset.name}" preset`, 'success');
  };

  const handleSaveCustomPreset = () => {
    const name = customPresetName.trim();
    if (!name) {
      onToast('Enter a name for your custom material preset.', 'error');
      return;
    }
    const cfg = currentMaterialConfig;
    const newPreset: StudioMaterialPreset = {
      id: createId('matpreset'),
      name,
      category: 'custom',
      description: `Saved from ${activeSlotInfo?.name || activeModel.name}`,
      swatchColor: cfg.baseColor,
      config: {
        baseColor: cfg.baseColor,
        metalness: cfg.metalness,
        roughness: cfg.roughness,
        opacity: cfg.opacity,
        transparent: cfg.transparent,
        alphaTest: cfg.alphaTest,
        emissiveColor: cfg.emissiveColor,
        emissiveIntensity: cfg.emissiveIntensity,
        doubleSided: cfg.doubleSided,
        normalScale: cfg.normalScale,
        aoMapIntensity: cfg.aoMapIntensity,
      },
    };
    setStudioState((prev) => ({
      ...prev,
      customPresets: [newPreset, ...prev.customPresets],
    }));
    setCustomPresetName('');
    onToast(`Saved custom preset "${name}"`, 'success');
  };

  const handleSaveMaterialProject = () => {
    const rawName =
      projectNameInput.trim() || `${activeModel.name} Setup (${studioState.savedProjects.length + 1})`;
    const now = new Date().toISOString();
    const clonedSlots: Record<string, StudioMaterialConfig> = {};
    Object.entries(materialConfigs).forEach(([k, v]) => {
      clonedSlots[k] = cloneMaterialConfig(v);
    });

    const project: StudioMaterialProject = {
      id: createId('matproj'),
      name: rawName,
      modelId: activeModel.id,
      modelName: activeModel.name,
      slotConfigs: clonedSlots,
      activeSlotKey: selectedSlotKey,
      createdAt: now,
      updatedAt: now,
    };

    setStudioState((prev) => ({
      ...prev,
      savedProjects: [project, ...prev.savedProjects.slice(0, 29)],
    }));
    setProjectNameInput('');
    onToast(`Saved material project "${rawName}"`, 'success');
  };

  const handleLoadMaterialProject = (project: StudioMaterialProject) => {
    if (project.modelId !== activeModel.id) {
      const targetModel = allModels.find((m) => m.id === project.modelId);
      if (targetModel) {
        onToast(
          `Switch to "${targetModel.name}" first or apply matching slots on current model.`,
          'info'
        );
      }
    }

    setMaterialConfigs((prevMap) => {
      const next: Record<string, StudioMaterialConfig> = { ...prevMap };
      discoveredSlots.forEach((slot, index) => {
        if (project.slotConfigs[slot.key]) {
          next[slot.key] = cloneMaterialConfig(project.slotConfigs[slot.key]);
        } else {
          // Positional fallback if loading a saved material config onto another compatible mesh
          const projEntries = Object.values(project.slotConfigs);
          if (projEntries[index]) {
            next[slot.key] = cloneMaterialConfig(projEntries[index]);
          }
        }
      });
      return next;
    });
    if (
      project.activeSlotKey === '__all__' ||
      discoveredSlots.some((s) => s.key === project.activeSlotKey)
    ) {
      setSelectedSlotKey(project.activeSlotKey);
    }
    onToast(`Loaded material project "${project.name}"`, 'success');
  };

  const handleExportModifiedGlb = async () => {
    if (!viewportRef.current) {
      onToast('3D viewport is still initializing.', 'error');
      return;
    }
    setExportingGlb(true);
    try {
      const buffer = await viewportRef.current.exportGlb();
      const blob = new Blob([buffer], { type: 'model/gltf-binary' });
      const url = URL.createObjectURL(blob);
      const safeName =
        activeModel.name
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, '_')
          .replace(/^_+|_+$/g, '') || 'voidhub_model';
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeName}_textured.glb`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onToast(`Exported ${safeName}_textured.glb (${formatBytes(blob.size)})`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to export modified .glb model.';
      onToast(msg, 'error');
    } finally {
      setExportingGlb(false);
    }
  };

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

  const allPresets = useMemo(
    () => [...studioState.customPresets, ...BUILTIN_MATERIAL_PRESETS],
    [studioState.customPresets]
  );

  const activeAlbedoPreviewUrl = useMemo(() => {
    const id = currentMaterialConfig.maps.map;
    return typeof id === 'string' && textureUrls[id] ? textureUrls[id] : null;
  }, [currentMaterialConfig.maps.map, textureUrls]);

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

      <input
        ref={textureFileInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleImportTextures(e.target.files);
          }
          e.target.value = '';
        }}
      />

      <input
        ref={replaceTextureInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const targetId = replaceTextureId;
          const file = e.target.files?.[0];
          if (targetId && file) {
            void handleReplaceTextureFile(targetId, file);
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
            PBR Material &amp; Texture Editing Workspace for GLB, GLTF, and built-in studio assets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-xl border border-[var(--vh-border)] bg-white/[0.03] px-3 py-2 text-xs text-[var(--vh-text-muted)]">
            <Lock className="h-3.5 w-3.5 text-violet-400" />
            <span>Private Local Storage</span>
          </div>

          <button
            type="button"
            disabled={importingTextures}
            onClick={() => textureFileInputRef.current?.click()}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--vh-border-strong)] bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-500/15 disabled:opacity-60"
          >
            {importingTextures ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ImageIcon className="h-4 w-4 text-violet-300" />
            )}
            <span>Import Texture</span>
          </button>

          <button
            type="button"
            disabled={exportingGlb || loadingProgress !== null}
            onClick={() => void handleExportModifiedGlb()}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--vh-border-strong)] bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-[var(--vh-text)] hover:bg-violet-500/15 disabled:opacity-60"
          >
            {exportingGlb ? (
              <Loader2 className="h-4 w-4 animate-spin text-violet-300" />
            ) : (
              <Download className="h-4 w-4 text-violet-300" />
            )}
            <span>Export .GLB</span>
          </button>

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
              onClick={() => {
                if (!paintActive) {
                  setPaintActive(true);
                  setPaint3DMode(true);
                  setActiveControlTab('paint');
                  setDockCollapsed(false);
                } else {
                  setPaint3DMode((v) => !v);
                }
              }}
              aria-pressed={paintActive && paint3DMode}
              title="Toggle Direct 3D Mesh Painting"
              aria-label="Toggle 3D texture paint mode"
              className={`flex min-h-[42px] min-w-[42px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors ${
                paintActive && paint3DMode
                  ? 'border-fuchsia-400/70 bg-fuchsia-600/30 text-fuchsia-100'
                  : 'border-white/15 bg-[#0d0917]/90 text-zinc-300 hover:text-white'
              }`}
            >
              <Paintbrush className="h-4 w-4" />
              <span className="hidden sm:inline">
                {paintActive && paint3DMode ? '3D Paint ON' : '3D Paint'}
              </span>
            </button>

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
              ref={viewportRef}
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
              textures={studioState.textures}
              materialConfigs={materialConfigs}
              paintSession={{
                enabled: paint3DMode,
                targetSlotKey: selectedSlotKey,
                paintCanvas: paintCanvasRef.current,
                paintBaseCanvas: paintBaseCanvasRef.current,
                paintActive,
                paintRevision,
                tool: paintTool,
                color: paintColor,
                size: paintSize,
                opacity: paintOpacity,
                onCanvasMutated: () => setPaintRevision((r) => r + 1),
                onStrokeEnd: handleCommitPaintStroke,
                onNoUvHit: () =>
                  onToast(
                    'Selected mesh has no UV coordinates—3D painting requires UV mapping.',
                    'error'
                  ),
              }}
              onLoadingProgress={handleLoadingProgress}
              onModelAnalyzed={handleModelAnalyzed}
              onMaterialsDiscovered={handleMaterialsDiscovered}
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
              <div className="flex max-w-full flex-1 items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
                {(
                  [
                    { id: 'materials', label: 'Materials', icon: Palette, badge: discoveredSlots.length },
                    { id: 'textures', label: 'Textures', icon: ImageIcon, badge: studioState.textures.length },
                    { id: 'uv', label: 'UV & Map', icon: Compass },
                    { id: 'paint', label: 'Paint', icon: Paintbrush },
                    { id: 'presets', label: 'Presets & Save', icon: Layers },
                    { id: 'animation', label: 'Animations', icon: Play, badge: clips.length },
                    { id: 'environment', label: 'Lighting', icon: Sun },
                    { id: 'info', label: 'Info', icon: Info },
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
                      className={`flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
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
                className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]"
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
              <div className="p-4 sm:p-5 space-y-4">
                {/* Shared Material Target Selector Bar for Material/Texture/UV/Paint/Presets */}
                {(['materials', 'textures', 'uv', 'paint', 'presets'] as StudioDockTab[]).includes(
                  activeControlTab
                ) &&
                  discoveredSlots.length > 0 && (
                    <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--vh-border)] bg-white/[0.02] px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--vh-text-subtle)]">
                          Target Material
                        </span>
                        <select
                          value={selectedSlotKey}
                          onChange={(e) => handleSelectMaterialSlot(e.target.value)}
                          aria-label="Select target material slot"
                          className="min-h-[38px] max-w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg)] px-3 text-xs font-semibold text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
                        >
                          <option value="__all__">
                            All Materials ({discoveredSlots.length} slots)
                          </option>
                          {discoveredSlots.map((slot) => (
                            <option key={slot.key} value={slot.key}>
                              {slot.name} ({slot.meshCount} {slot.meshCount === 1 ? 'mesh' : 'meshes'})
                            </option>
                          ))}
                        </select>
                        {activeSlotInfo && (
                          <span className="font-mono text-[11px] text-violet-300">
                            {activeSlotInfo.hasUvs ? 'UV Ready' : 'No UVs'}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleResetMaterial}
                          className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--vh-border)] px-3 text-xs font-medium text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-white"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Reset Material</span>
                        </button>
                      </div>
                    </div>
                  )}

                {/* TAB A: MATERIAL EDITOR */}
                {activeControlTab === 'materials' && (
                  <div className="space-y-4">
                    {discoveredSlots.length === 0 ? (
                      <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-4 text-xs text-[var(--vh-text-muted)]">
                        No editable standard PBR materials detected on this asset yet.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                        {/* Base Color & Emissive & Options */}
                        <div className="space-y-3 lg:col-span-5">
                          <div className="flex items-center justify-between rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3.5">
                            <div>
                              <div className="text-xs font-semibold text-[var(--vh-text)]">
                                Base Color
                              </div>
                              <div className="font-mono text-[11px] text-[var(--vh-text-subtle)] uppercase">
                                {currentMaterialConfig.baseColor}
                              </div>
                            </div>
                            <input
                              type="color"
                              value={currentMaterialConfig.baseColor}
                              onChange={(e) =>
                                updateTargetMaterialConfigs((prev) => ({
                                  ...cloneMaterialConfig(prev),
                                  baseColor: e.target.value,
                                }))
                              }
                              aria-label="Material base color"
                              className="h-10 w-14 cursor-pointer rounded-xl border border-white/20 bg-transparent p-0.5"
                            />
                          </div>

                          <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3.5 space-y-3">
                            <div className="flex items-center justify-between">
                              <div>
                                <div className="text-xs font-semibold text-[var(--vh-text)]">
                                  Emissive Color &amp; Glow
                                </div>
                                <div className="font-mono text-[11px] text-[var(--vh-text-subtle)] uppercase">
                                  {currentMaterialConfig.emissiveColor}
                                </div>
                              </div>
                              <input
                                type="color"
                                value={currentMaterialConfig.emissiveColor}
                                onChange={(e) =>
                                  updateTargetMaterialConfigs((prev) => ({
                                    ...cloneMaterialConfig(prev),
                                    emissiveColor: e.target.value,
                                  }))
                                }
                                aria-label="Material emissive color"
                                className="h-9 w-12 cursor-pointer rounded-xl border border-white/20 bg-transparent p-0.5"
                              />
                            </div>
                            <div>
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-[var(--vh-text-muted)]">
                                  Emissive Intensity
                                </span>
                                <span className="font-mono text-violet-300 tabular-nums">
                                  {currentMaterialConfig.emissiveIntensity.toFixed(2)}
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={4}
                                step={0.05}
                                value={currentMaterialConfig.emissiveIntensity}
                                onChange={(e) =>
                                  updateTargetMaterialConfigs((prev) => ({
                                    ...cloneMaterialConfig(prev),
                                    emissiveIntensity: Number(e.target.value),
                                  }))
                                }
                                aria-label="Emissive intensity"
                                className="vh-slider mt-2 w-full"
                              />
                            </div>
                          </div>

                          {/* Transparency & Double-Sided */}
                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            <button
                              type="button"
                              onClick={() =>
                                updateTargetMaterialConfigs((prev) => ({
                                  ...cloneMaterialConfig(prev),
                                  transparent: !prev.transparent,
                                }))
                              }
                              aria-pressed={currentMaterialConfig.transparent}
                              className={`flex min-h-[44px] items-center justify-between rounded-xl border px-3 text-xs font-semibold transition-colors ${
                                currentMaterialConfig.transparent
                                  ? 'border-violet-400/60 bg-[var(--vh-accent)]/20 text-white'
                                  : 'border-[var(--vh-border)] bg-white/[0.02] text-[var(--vh-text-muted)] hover:text-white'
                              }`}
                            >
                              <span>Transparent</span>
                              <span>{currentMaterialConfig.transparent ? 'ON' : 'OFF'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                updateTargetMaterialConfigs((prev) => ({
                                  ...cloneMaterialConfig(prev),
                                  doubleSided: !prev.doubleSided,
                                }))
                              }
                              aria-pressed={currentMaterialConfig.doubleSided}
                              className={`flex min-h-[44px] items-center justify-between rounded-xl border px-3 text-xs font-semibold transition-colors ${
                                currentMaterialConfig.doubleSided
                                  ? 'border-violet-400/60 bg-[var(--vh-accent)]/20 text-white'
                                  : 'border-[var(--vh-border)] bg-white/[0.02] text-[var(--vh-text-muted)] hover:text-white'
                              }`}
                            >
                              <span>Double-Sided</span>
                              <span>{currentMaterialConfig.doubleSided ? 'ON' : 'OFF'}</span>
                            </button>
                          </div>
                        </div>

                        {/* PBR Sliders + Quick Presets */}
                        <div className="space-y-3 lg:col-span-7">
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3.5">
                              <div className="flex items-center justify-between text-xs font-medium">
                                <span className="text-[var(--vh-text)]">Metallic</span>
                                <span className="font-mono text-violet-300 tabular-nums">
                                  {Math.round(currentMaterialConfig.metalness * 100)}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={1}
                                step={0.01}
                                value={currentMaterialConfig.metalness}
                                onChange={(e) =>
                                  updateTargetMaterialConfigs((prev) => ({
                                    ...cloneMaterialConfig(prev),
                                    metalness: Number(e.target.value),
                                  }))
                                }
                                aria-label="Material metallic"
                                className="vh-slider mt-2.5 w-full"
                              />
                            </div>

                            <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3.5">
                              <div className="flex items-center justify-between text-xs font-medium">
                                <span className="text-[var(--vh-text)]">Roughness</span>
                                <span className="font-mono text-violet-300 tabular-nums">
                                  {Math.round(currentMaterialConfig.roughness * 100)}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={1}
                                step={0.01}
                                value={currentMaterialConfig.roughness}
                                onChange={(e) =>
                                  updateTargetMaterialConfigs((prev) => ({
                                    ...cloneMaterialConfig(prev),
                                    roughness: Number(e.target.value),
                                  }))
                                }
                                aria-label="Material roughness"
                                className="vh-slider mt-2.5 w-full"
                              />
                            </div>

                            <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3.5">
                              <div className="flex items-center justify-between text-xs font-medium">
                                <span className="text-[var(--vh-text)]">Opacity</span>
                                <span className="font-mono text-violet-300 tabular-nums">
                                  {Math.round(currentMaterialConfig.opacity * 100)}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.05}
                                max={1}
                                step={0.01}
                                value={currentMaterialConfig.opacity}
                                onChange={(e) => {
                                  const nextOpacity = Number(e.target.value);
                                  updateTargetMaterialConfigs((prev) => ({
                                    ...cloneMaterialConfig(prev),
                                    opacity: nextOpacity,
                                    transparent: nextOpacity < 1 ? true : prev.transparent,
                                  }));
                                }}
                                aria-label="Material opacity"
                                className="vh-slider mt-2.5 w-full"
                              />
                            </div>

                            <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3.5">
                              <div className="flex items-center justify-between text-xs font-medium">
                                <span className="text-[var(--vh-text)]">Alpha Cutoff</span>
                                <span className="font-mono text-violet-300 tabular-nums">
                                  {currentMaterialConfig.alphaTest.toFixed(2)}
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={0.95}
                                step={0.01}
                                value={currentMaterialConfig.alphaTest}
                                onChange={(e) =>
                                  updateTargetMaterialConfigs((prev) => ({
                                    ...cloneMaterialConfig(prev),
                                    alphaTest: Number(e.target.value),
                                  }))
                                }
                                aria-label="Material alpha test cutoff"
                                className="vh-slider mt-2.5 w-full"
                              />
                            </div>
                          </div>

                          {/* Quick Built-in Material Presets Strip */}
                          <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3">
                            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--vh-text-subtle)]">
                              Quick Material Presets
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {BUILTIN_MATERIAL_PRESETS.map((preset) => (
                                <button
                                  key={preset.id}
                                  type="button"
                                  onClick={() => handleApplyPreset(preset)}
                                  className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--vh-border)] bg-white/[0.03] px-2.5 text-xs font-medium text-[var(--vh-text)] hover:border-violet-400/60 hover:bg-violet-500/15"
                                >
                                  <span
                                    className="h-3 w-3 rounded-full border border-white/25"
                                    style={{ backgroundColor: preset.swatchColor }}
                                  />
                                  <span>{preset.name}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB B: TEXTURE MAP SLOTS & PRIVATE TEXTURE IMPORTER */}
                {activeControlTab === 'textures' && (
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                    {/* 6 PBR Map Slots */}
                    <div className="space-y-3 lg:col-span-6">
                      <div className="flex items-center justify-between">
                        <div className="text-xs font-semibold uppercase tracking-wider text-[var(--vh-text-subtle)]">
                          PBR Texture Map Slots
                        </div>
                        <span className="text-[11px] text-violet-300">
                          Click a slot, then pick a texture
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {TEXTURE_MAP_SLOT_META.map((meta) => {
                          const assignedId = currentMaterialConfig.maps[meta.slot];
                          const assignedRecord =
                            typeof assignedId === 'string'
                              ? studioState.textures.find((t) => t.id === assignedId)
                              : null;
                          const isEmbeddedKept =
                            assignedId === undefined &&
                            activeSlotInfo?.embeddedSlots.includes(meta.slot);
                          const isCleared = assignedId === null;
                          const isSelectedSlot = activeAssignSlot === meta.slot;
                          const previewUrl =
                            assignedRecord && textureUrls[assignedRecord.id]
                              ? textureUrls[assignedRecord.id]
                              : null;

                          return (
                            <div
                              key={meta.slot}
                              onClick={() => setActiveAssignSlot(meta.slot)}
                              className={`cursor-pointer rounded-xl border p-2.5 transition-colors ${
                                isSelectedSlot
                                  ? 'border-violet-400/70 bg-violet-500/12'
                                  : 'border-[var(--vh-border)] bg-white/[0.02] hover:border-[var(--vh-border-strong)]'
                              }`}
                            >
                              <div className="flex items-center gap-2.5">
                                <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-[#080510]">
                                  {previewUrl ? (
                                    <img
                                      src={previewUrl}
                                      alt={assignedRecord?.name || meta.label}
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <ImageIcon className="h-4 w-4 text-[var(--vh-text-subtle)]" />
                                  )}
                                </div>

                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-xs font-semibold text-[var(--vh-text)]">
                                    {meta.label}
                                  </div>
                                  <div className="truncate text-[11px] text-[var(--vh-text-muted)]">
                                    {assignedRecord
                                      ? assignedRecord.name
                                      : isEmbeddedKept
                                      ? 'Embedded Model Map'
                                      : isCleared
                                      ? 'Removed'
                                      : 'None assigned'}
                                  </div>
                                </div>

                                {(assignedRecord || isEmbeddedKept) && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleAssignTextureSlot(meta.slot, null);
                                    }}
                                    title={`Remove ${meta.label}`}
                                    aria-label={`Remove ${meta.label}`}
                                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--vh-text-subtle)] hover:bg-red-500/15 hover:text-red-300"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Normal Scale & AO Intensity Adjustments */}
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[var(--vh-text-muted)]">Normal Strength</span>
                            <span className="font-mono text-violet-300 tabular-nums">
                              {currentMaterialConfig.normalScale.toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={3}
                            step={0.05}
                            value={currentMaterialConfig.normalScale}
                            onChange={(e) =>
                              updateTargetMaterialConfigs((prev) => ({
                                ...cloneMaterialConfig(prev),
                                normalScale: Number(e.target.value),
                              }))
                            }
                            aria-label="Normal map scale"
                            className="vh-slider mt-2 w-full"
                          />
                        </div>

                        <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[var(--vh-text-muted)]">AO Intensity</span>
                            <span className="font-mono text-violet-300 tabular-nums">
                              {currentMaterialConfig.aoMapIntensity.toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={2.5}
                            step={0.05}
                            value={currentMaterialConfig.aoMapIntensity}
                            onChange={(e) =>
                              updateTargetMaterialConfigs((prev) => ({
                                ...cloneMaterialConfig(prev),
                                aoMapIntensity: Number(e.target.value),
                              }))
                            }
                            aria-label="Ambient occlusion intensity"
                            className="vh-slider mt-2 w-full"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Right: Private Texture Library & Android Importer */}
                    <div className="space-y-3 lg:col-span-6">
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setIsDraggingTexture(true);
                        }}
                        onDragLeave={() => setIsDraggingTexture(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setIsDraggingTexture(false);
                          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                            void handleImportTextures(e.dataTransfer.files);
                          }
                        }}
                        className={`flex flex-col gap-2.5 rounded-xl border border-dashed p-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                          isDraggingTexture
                            ? 'border-violet-400 bg-violet-500/15'
                            : 'border-[var(--vh-border-strong)] bg-white/[0.02]'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-semibold text-[var(--vh-text)]">
                            Import PNG, JPG / JPEG, or WebP Textures
                          </div>
                          <div className="text-[11px] text-[var(--vh-text-muted)]">
                            Assigning to:{' '}
                            <span className="font-semibold text-violet-300">
                              {TEXTURE_MAP_SLOT_META.find((m) => m.slot === activeAssignSlot)?.label}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={importingTextures}
                          onClick={() => textureFileInputRef.current?.click()}
                          className="accent-glow-btn flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold disabled:opacity-60"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          <span>{importingTextures ? 'Importing…' : 'Choose Image'}</span>
                        </button>
                      </div>

                      {studioState.textures.length === 0 ? (
                        <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.015] px-4 py-8 text-center text-xs text-[var(--vh-text-muted)]">
                          No local textures imported yet. Import PNG, JPG, or WebP images from your device to assign them to PBR slots.
                        </div>
                      ) : (
                        <div className="grid max-h-[280px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                          {studioState.textures.map((tex) => {
                            const isAssignedToActive =
                              currentMaterialConfig.maps[activeAssignSlot] === tex.id;
                            const thumb = textureUrls[tex.id];
                            return (
                              <div
                                key={tex.id}
                                className={`flex items-center gap-2.5 rounded-xl border p-2 transition-colors ${
                                  isAssignedToActive
                                    ? 'border-violet-400/70 bg-violet-500/15'
                                    : 'border-[var(--vh-border)] bg-white/[0.02]'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleAssignTextureSlot(activeAssignSlot, tex.id)}
                                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                                >
                                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-[#080510]">
                                    {thumb && (
                                      <img
                                        src={thumb}
                                        alt={tex.name}
                                        className="h-full w-full object-cover"
                                      />
                                    )}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="truncate text-xs font-semibold text-[var(--vh-text)]">
                                      {tex.name}
                                    </div>
                                    <div className="truncate font-mono text-[10px] text-[var(--vh-text-subtle)] tabular-nums">
                                      {tex.width}×{tex.height} · {formatBytes(tex.size)}
                                    </div>
                                  </div>
                                </button>

                                <div className="flex shrink-0 items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReplaceTextureId(tex.id);
                                      replaceTextureInputRef.current?.click();
                                    }}
                                    title="Replace image"
                                    aria-label={`Replace ${tex.name}`}
                                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--vh-text-subtle)] hover:bg-white/10 hover:text-white"
                                  >
                                    <RefreshCw className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteTexture(tex)}
                                    title="Delete texture"
                                    aria-label={`Delete ${tex.name}`}
                                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--vh-text-subtle)] hover:bg-red-500/15 hover:text-red-300"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB C: UV TEXTURE CONTROLS & HONEST UV LAYOUT PREVIEW */}
                {activeControlTab === 'uv' && (
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                    <div className="space-y-3 lg:col-span-7">
                      <div className="flex items-center justify-between">
                        <div className="text-xs font-semibold uppercase tracking-wider text-[var(--vh-text-subtle)]">
                          UV Transform, Wrapping &amp; Filtering
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setUvLockAspect((v) => !v)}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                              uvLockAspect
                                ? 'border-violet-400/60 bg-violet-500/15 text-violet-200'
                                : 'border-[var(--vh-border)] text-[var(--vh-text-muted)]'
                            }`}
                          >
                            {uvLockAspect ? 'Uniform Scale: ON' : 'Uniform Scale: OFF'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateUv({ ...DEFAULT_UV_CONFIG })}
                            className="rounded-lg border border-[var(--vh-border)] px-2.5 py-1 text-[11px] font-medium text-[var(--vh-text-muted)] hover:text-white"
                          >
                            Reset UV
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[var(--vh-text-muted)]">UV Scale U</span>
                            <span className="font-mono text-violet-300 tabular-nums">
                              {currentMaterialConfig.uv.scaleX.toFixed(2)}×
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.1}
                            max={10}
                            step={0.05}
                            value={currentMaterialConfig.uv.scaleX}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              handleUpdateUv(
                                uvLockAspect ? { scaleX: val, scaleY: val } : { scaleX: val }
                              );
                            }}
                            aria-label="UV scale X"
                            className="vh-slider mt-2 w-full"
                          />
                        </div>

                        <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[var(--vh-text-muted)]">UV Scale V</span>
                            <span className="font-mono text-violet-300 tabular-nums">
                              {currentMaterialConfig.uv.scaleY.toFixed(2)}×
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.1}
                            max={10}
                            step={0.05}
                            value={currentMaterialConfig.uv.scaleY}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              handleUpdateUv(
                                uvLockAspect ? { scaleX: val, scaleY: val } : { scaleY: val }
                              );
                            }}
                            aria-label="UV scale Y"
                            className="vh-slider mt-2 w-full"
                          />
                        </div>

                        <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[var(--vh-text-muted)]">UV Offset U</span>
                            <span className="font-mono text-violet-300 tabular-nums">
                              {currentMaterialConfig.uv.offsetX.toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-1}
                            max={1}
                            step={0.02}
                            value={currentMaterialConfig.uv.offsetX}
                            onChange={(e) => handleUpdateUv({ offsetX: Number(e.target.value) })}
                            aria-label="UV offset X"
                            className="vh-slider mt-2 w-full"
                          />
                        </div>

                        <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[var(--vh-text-muted)]">UV Offset V</span>
                            <span className="font-mono text-violet-300 tabular-nums">
                              {currentMaterialConfig.uv.offsetY.toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-1}
                            max={1}
                            step={0.02}
                            value={currentMaterialConfig.uv.offsetY}
                            onChange={(e) => handleUpdateUv({ offsetY: Number(e.target.value) })}
                            aria-label="UV offset V"
                            className="vh-slider mt-2 w-full"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[var(--vh-text-muted)]">Rotation</span>
                            <span className="font-mono text-violet-300 tabular-nums">
                              {currentMaterialConfig.uv.rotationDeg}°
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-180}
                            max={180}
                            step={1}
                            value={currentMaterialConfig.uv.rotationDeg}
                            onChange={(e) =>
                              handleUpdateUv({ rotationDeg: Number(e.target.value) })
                            }
                            aria-label="UV rotation"
                            className="vh-slider mt-2.5 w-full"
                          />
                        </div>

                        <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3">
                          <label className="block text-[11px] font-medium text-[var(--vh-text-muted)]">
                            Wrap Mode (S / T)
                          </label>
                          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                            <select
                              value={currentMaterialConfig.uv.wrapS}
                              onChange={(e) =>
                                handleUpdateUv({ wrapS: e.target.value as TextureWrapMode })
                              }
                              aria-label="Horizontal texture wrapping"
                              className="rounded-lg border border-[var(--vh-border)] bg-[var(--vh-bg)] px-2 py-1.5 text-[11px] text-[var(--vh-text)]"
                            >
                              <option value="repeat">Repeat U</option>
                              <option value="clamp">Clamp U</option>
                              <option value="mirror">Mirror U</option>
                            </select>
                            <select
                              value={currentMaterialConfig.uv.wrapT}
                              onChange={(e) =>
                                handleUpdateUv({ wrapT: e.target.value as TextureWrapMode })
                              }
                              aria-label="Vertical texture wrapping"
                              className="rounded-lg border border-[var(--vh-border)] bg-[var(--vh-bg)] px-2 py-1.5 text-[11px] text-[var(--vh-text)]"
                            >
                              <option value="repeat">Repeat V</option>
                              <option value="clamp">Clamp V</option>
                              <option value="mirror">Mirror V</option>
                            </select>
                          </div>
                        </div>

                        <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3">
                          <label className="block text-[11px] font-medium text-[var(--vh-text-muted)]">
                            Texture Filtering
                          </label>
                          <select
                            value={currentMaterialConfig.uv.filterMode}
                            onChange={(e) =>
                              handleUpdateUv({ filterMode: e.target.value as TextureFilterMode })
                            }
                            aria-label="Texture filtering mode"
                            className="mt-1.5 w-full rounded-lg border border-[var(--vh-border)] bg-[var(--vh-bg)] px-2.5 py-1.5 text-xs text-[var(--vh-text)]"
                          >
                            <option value="linear">Linear (Smooth)</option>
                            <option value="nearest">Nearest (Crisp / Pixel)</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Right: UV Layout Wireframe Preview */}
                    <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3.5 lg:col-span-5">
                      <div className="mb-2 text-xs font-semibold text-[var(--vh-text)]">
                        UV Layout Preview
                      </div>
                      <Studio3DUvPreview
                        hasUvs={Boolean(activeSlotInfo?.hasUvs)}
                        uvCoverageCount={activeSlotInfo?.uvCoverageCount ?? 0}
                        uvTriangles={activeSlotInfo?.uvTriangles ?? []}
                        uvConfig={currentMaterialConfig.uv}
                        texturePreviewUrl={activeAlbedoPreviewUrl}
                        slotLabel={activeSlotInfo?.name || activeModel.name}
                      />
                    </div>
                  </div>
                )}

                {/* TAB D: 3D & 2D TEXTURE PAINTING WORKSPACE */}
                {activeControlTab === 'paint' && (
                  <Studio3DTexturePainter
                    hasUvs={Boolean(activeSlotInfo?.hasUvs)}
                    uvTriangles={activeSlotInfo?.uvTriangles ?? []}
                    slotLabel={activeSlotInfo?.name || activeModel.name}
                    paintCanvas={paintCanvasRef.current}
                    paintBaseCanvas={paintBaseCanvasRef.current}
                    paintActive={paintActive}
                    paint3DMode={paint3DMode}
                    paintRevision={paintRevision}
                    tool={paintTool}
                    color={paintColor}
                    size={paintSize}
                    opacity={paintOpacity}
                    canUndo={canUndoPaint}
                    canRedo={canRedoPaint}
                    onTogglePaintActive={() => {
                      const next = !paintActive;
                      setPaintActive(next);
                      if (!next) setPaint3DMode(false);
                      setPaintRevision((r) => r + 1);
                    }}
                    onTogglePaint3DMode={() => setPaint3DMode((v) => !v)}
                    onChangeTool={setPaintTool}
                    onChangeColor={setPaintColor}
                    onChangeSize={setPaintSize}
                    onChangeOpacity={setPaintOpacity}
                    onUndo={handleUndoPaint}
                    onRedo={handleRedoPaint}
                    onResetCanvas={() => void seedPaintCanvasFromConfig(currentMaterialConfig)}
                    onCommitStroke={handleCommitPaintStroke}
                    onCanvasMutated={() => setPaintRevision((r) => r + 1)}
                    onSavePaintedTexture={() => void handleSavePaintedTexture()}
                  />
                )}

                {/* TAB E: PRESETS, SAVED PROJECTS & GLB EXPORT */}
                {activeControlTab === 'presets' && (
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                    {/* Left: Built-in + Custom Presets */}
                    <div className="space-y-3 lg:col-span-6">
                      <div className="text-xs font-semibold uppercase tracking-wider text-[var(--vh-text-subtle)]">
                        Material Presets ({allPresets.length})
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={customPresetName}
                          onChange={(e) => setCustomPresetName(e.target.value)}
                          placeholder="Save current look as preset…"
                          className="flex-1 rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg)] px-3 py-2 text-xs text-[var(--vh-text)] placeholder:text-[var(--vh-text-subtle)] focus:border-[var(--vh-accent)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleSaveCustomPreset}
                          className="accent-glow-btn flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
                        >
                          <Bookmark className="h-3.5 w-3.5" />
                          <span>Save Preset</span>
                        </button>
                      </div>

                      <div className="grid max-h-[240px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                        {allPresets.map((preset) => (
                          <div
                            key={preset.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-2.5 hover:border-violet-400/50"
                          >
                            <button
                              type="button"
                              onClick={() => handleApplyPreset(preset)}
                              className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                            >
                              <span
                                className="h-7 w-7 shrink-0 rounded-lg border border-white/20"
                                style={{ backgroundColor: preset.swatchColor }}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-xs font-semibold text-[var(--vh-text)]">
                                  {preset.name}
                                </div>
                                <div className="truncate text-[10px] text-[var(--vh-text-subtle)]">
                                  {preset.category === 'custom' ? 'Custom Preset' : preset.description}
                                </div>
                              </div>
                            </button>

                            {preset.category === 'custom' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setStudioState((prev) => ({
                                    ...prev,
                                    customPresets: prev.customPresets.filter((p) => p.id !== preset.id),
                                  }));
                                  onToast(`Deleted custom preset "${preset.name}"`, 'info');
                                }}
                                aria-label={`Delete preset ${preset.name}`}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--vh-text-subtle)] hover:bg-red-500/15 hover:text-red-300"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Right: Saved Material Projects & Binary GLB Export */}
                    <div className="space-y-3 lg:col-span-6">
                      <div className="flex items-center justify-between">
                        <div className="text-xs font-semibold uppercase tracking-wider text-[var(--vh-text-subtle)]">
                          Saved Material Projects ({studioState.savedProjects.length})
                        </div>
                        <button
                          type="button"
                          disabled={exportingGlb}
                          onClick={() => void handleExportModifiedGlb()}
                          className="flex min-h-[34px] items-center gap-1.5 rounded-xl border border-violet-400/50 bg-violet-500/15 px-3 text-xs font-semibold text-violet-100 hover:bg-violet-500/25 disabled:opacity-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>{exportingGlb ? 'Exporting…' : 'Export Modified .GLB'}</span>
                        </button>
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={projectNameInput}
                          onChange={(e) => setProjectNameInput(e.target.value)}
                          placeholder={`Project name (default: ${activeModel.name} Setup)`}
                          className="flex-1 rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg)] px-3 py-2 text-xs text-[var(--vh-text)] placeholder:text-[var(--vh-text-subtle)] focus:border-[var(--vh-accent)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleSaveMaterialProject}
                          className="accent-glow-btn flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
                        >
                          <Save className="h-3.5 w-3.5" />
                          <span>Save Project</span>
                        </button>
                      </div>

                      {studioState.savedProjects.length === 0 ? (
                        <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.015] px-4 py-8 text-center text-xs text-[var(--vh-text-muted)]">
                          Save material &amp; texture setups to switch looks instantly across sessions.
                        </div>
                      ) : (
                        <div className="space-y-2 max-h-[210px] overflow-y-auto pr-1">
                          {studioState.savedProjects.map((proj) => (
                            <div
                              key={proj.id}
                              className="flex items-center justify-between gap-2 rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-2.5"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-xs font-semibold text-[var(--vh-text)]">
                                  {proj.name}
                                </div>
                                <div className="truncate text-[11px] text-[var(--vh-text-subtle)]">
                                  {proj.modelName} · {Object.keys(proj.slotConfigs).length} material slots
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleLoadMaterialProject(proj)}
                                  className="min-h-[34px] rounded-lg border border-violet-400/50 bg-violet-500/15 px-2.5 text-xs font-semibold text-violet-100 hover:bg-violet-500/25"
                                >
                                  Load
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setStudioState((prev) => ({
                                      ...prev,
                                      savedProjects: prev.savedProjects.filter((p) => p.id !== proj.id),
                                    }));
                                    onToast(`Deleted project "${proj.name}"`, 'info');
                                  }}
                                  aria-label={`Delete project ${proj.name}`}
                                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--vh-text-subtle)] hover:bg-red-500/15 hover:text-red-300"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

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
