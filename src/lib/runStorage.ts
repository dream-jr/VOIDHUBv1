import {
  validateAndReadModelFile,
  stripModelExtension,
  type ValidatedModelFile,
} from './modelStorage';
import {
  DEFAULT_CHARACTER_ID,
  type RunCustomCharacterMeta,
  type RunProgress,
  type RunSettings,
} from './runTypes';
import { createId } from '../utils/storage';

const RUN_CHAR_DB_NAME = 'voidhub_run_characters_v1';
const RUN_CHAR_STORE_NAME = 'character_models';

const RUN_SETTINGS_KEY = 'voidhub_run_settings_v1';
const RUN_PROGRESS_KEY = 'voidhub_run_progress_v1';
const RUN_CHAR_META_KEY = 'voidhub_run_characters_meta_v1';

export const DEFAULT_RUN_SETTINGS: RunSettings = {
  graphicsQuality: 'medium',
  musicEnabled: true,
  sfxEnabled: true,
  musicVolume: 0.45,
  sfxVolume: 0.65,
  controlMode: 'both',
  reduceMotion: false,
};

interface StoredRunCharacterRecord {
  id: string;
  fileName: string;
  format: 'glb' | 'gltf';
  size: number;
  buffer: ArrayBuffer;
  updatedAt: string;
}

function openRunCharacterDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Local 3D character storage (IndexedDB) is unavailable in this browser.'));
      return;
    }
    const req = indexedDB.open(RUN_CHAR_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(RUN_CHAR_STORE_NAME)) {
        db.createObjectStore(RUN_CHAR_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error || new Error('Failed to open local 3D character storage.'));
  });
}

export async function saveCustomRunCharacter(
  file: File,
  initialMeta?: Partial<Pick<RunCustomCharacterMeta, 'name' | 'animationNames' | 'animMap'>>
): Promise<{ meta: RunCustomCharacterMeta; validated: ValidatedModelFile }> {
  const validated = await validateAndReadModelFile(file);
  const id = `char_${createId()}`;
  const db = await openRunCharacterDb();

  const record: StoredRunCharacterRecord = {
    id,
    fileName: file.name,
    format: validated.format,
    size: validated.size,
    buffer: validated.buffer,
    updatedAt: new Date().toISOString(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(RUN_CHAR_STORE_NAME, 'readwrite');
    tx.objectStore(RUN_CHAR_STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save 3D character locally.'));
  });
  db.close();

  const meta: RunCustomCharacterMeta = {
    id,
    name: initialMeta?.name?.trim() || stripModelExtension(file.name),
    fileName: file.name,
    format: validated.format,
    size: validated.size,
    createdAt: record.updatedAt,
    externalAssetWarning: validated.externalAssetWarning,
    largeFileWarning: validated.largeFileWarning,
    animationNames: initialMeta?.animationNames || [],
    animMap: initialMeta?.animMap || {},
  };

  const list = loadCustomCharacterMetas();
  saveCustomCharacterMetas([meta, ...list]);
  return { meta, validated };
}

export async function readCustomRunCharacterBuffer(id: string): Promise<{
  buffer: ArrayBuffer;
  format: 'glb' | 'gltf';
  fileName: string;
} | null> {
  if (!id || id === DEFAULT_CHARACTER_ID) return null;
  const db = await openRunCharacterDb();
  const record = await new Promise<StoredRunCharacterRecord | undefined>((resolve, reject) => {
    const tx = db.transaction(RUN_CHAR_STORE_NAME, 'readonly');
    const req = tx.objectStore(RUN_CHAR_STORE_NAME).get(id);
    req.onsuccess = () => resolve(req.result as StoredRunCharacterRecord | undefined);
    req.onerror = () => reject(req.error || new Error('Failed to read saved 3D character.'));
  });
  db.close();
  if (!record) return null;
  return {
    buffer: record.buffer,
    format: record.format,
    fileName: record.fileName,
  };
}

export async function deleteCustomRunCharacter(id: string): Promise<void> {
  try {
    const db = await openRunCharacterDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(RUN_CHAR_STORE_NAME, 'readwrite');
      tx.objectStore(RUN_CHAR_STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete saved 3D character.'));
    });
    db.close();
  } catch {
    // Still prune metadata cleanly if DB entry is absent
  }
  const next = loadCustomCharacterMetas().filter((m) => m.id !== id);
  saveCustomCharacterMetas(next);
}

export function loadCustomCharacterMetas(): RunCustomCharacterMeta[] {
  try {
    const raw = localStorage.getItem(RUN_CHAR_META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is RunCustomCharacterMeta =>
        Boolean(item) && typeof item.id === 'string' && typeof item.name === 'string'
    );
  } catch {
    return [];
  }
}

export function saveCustomCharacterMetas(list: RunCustomCharacterMeta[]): void {
  try {
    localStorage.setItem(RUN_CHAR_META_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function updateCustomCharacterMeta(
  id: string,
  patch: Partial<Pick<RunCustomCharacterMeta, 'name' | 'animationNames' | 'animMap'>>
): RunCustomCharacterMeta[] {
  const updated = loadCustomCharacterMetas().map((item) =>
    item.id === id ? { ...item, ...patch } : item
  );
  saveCustomCharacterMetas(updated);
  return updated;
}

export function loadRunSettings(): RunSettings {
  try {
    const raw = localStorage.getItem(RUN_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_RUN_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<RunSettings>;
    const quality =
      parsed.graphicsQuality === 'low' ||
      parsed.graphicsQuality === 'medium' ||
      parsed.graphicsQuality === 'high'
        ? parsed.graphicsQuality
        : DEFAULT_RUN_SETTINGS.graphicsQuality;
    const controlMode =
      parsed.controlMode === 'swipe' ||
      parsed.controlMode === 'buttons' ||
      parsed.controlMode === 'both'
        ? parsed.controlMode
        : DEFAULT_RUN_SETTINGS.controlMode;
    return {
      graphicsQuality: quality,
      musicEnabled:
        typeof parsed.musicEnabled === 'boolean'
          ? parsed.musicEnabled
          : DEFAULT_RUN_SETTINGS.musicEnabled,
      sfxEnabled:
        typeof parsed.sfxEnabled === 'boolean'
          ? parsed.sfxEnabled
          : DEFAULT_RUN_SETTINGS.sfxEnabled,
      musicVolume:
        typeof parsed.musicVolume === 'number'
          ? Math.max(0, Math.min(1, parsed.musicVolume))
          : DEFAULT_RUN_SETTINGS.musicVolume,
      sfxVolume:
        typeof parsed.sfxVolume === 'number'
          ? Math.max(0, Math.min(1, parsed.sfxVolume))
          : DEFAULT_RUN_SETTINGS.sfxVolume,
      controlMode,
      reduceMotion: Boolean(parsed.reduceMotion),
    };
  } catch {
    return { ...DEFAULT_RUN_SETTINGS };
  }
}

export function saveRunSettings(settings: RunSettings): void {
  try {
    localStorage.setItem(RUN_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export function loadRunProgressRaw(): Partial<RunProgress> | null {
  try {
    const raw = localStorage.getItem(RUN_PROGRESS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<RunProgress>) : null;
  } catch {
    return null;
  }
}

export function saveRunProgressRaw(progress: RunProgress): void {
  try {
    localStorage.setItem(RUN_PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage errors
  }
}
