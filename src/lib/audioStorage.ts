const DB_NAME = 'voidhub_audio_store_v1';
const STORE_NAME = 'audio_blobs';

const SUPPORTED_AUDIO_EXTENSIONS = ['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac', '.webm', '.opus'];

export interface StoredAudioMeta {
  key: string;
  name: string;
  mimeType: string;
  size: number;
  updatedAt: string;
}

interface StoredAudioRecord extends StoredAudioMeta {
  blob: Blob;
}

export function isSupportedAudioFile(file: File): boolean {
  if (file.type && file.type.startsWith('audio/')) {
    return true;
  }
  const lower = file.name.toLowerCase();
  return SUPPORTED_AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function stripFileExtension(fileName: string): string {
  return fileName.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').trim() || 'Untitled Track';
}

function openAudioDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Browser IndexedDB storage is unavailable in this session.'));
      return;
    }

    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open audio storage database.'));
  });
}

export async function saveAudioBlob(key: string, file: File | Blob, name?: string): Promise<StoredAudioMeta> {
  const db = await openAudioDatabase();
  const record: StoredAudioRecord = {
    key,
    name: name || (file instanceof File ? file.name : key),
    mimeType: file.type || 'audio/mpeg',
    size: file.size,
    updatedAt: new Date().toISOString(),
    blob: file,
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(record);
    tx.oncomplete = () => {
      db.close();
      resolve({
        key: record.key,
        name: record.name,
        mimeType: record.mimeType,
        size: record.size,
        updatedAt: record.updatedAt,
      });
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to persist audio file locally.'));
    };
  });
}

export async function loadAudioBlob(key: string): Promise<StoredAudioRecord | null> {
  try {
    const db = await openAudioDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        db.close();
        const result = req.result as StoredAudioRecord | undefined;
        if (!result || !(result.blob instanceof Blob) || result.blob.size === 0) {
          resolve(null);
          return;
        }
        resolve(result);
      };
      req.onerror = () => {
        db.close();
        reject(req.error || new Error('Failed to read saved audio file.'));
      };
    });
  } catch {
    return null;
  }
}

export async function deleteAudioBlob(key: string): Promise<void> {
  try {
    const db = await openAudioDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore storage cleanup errors
  }
}

export async function readAudioFileDuration(file: Blob): Promise<number> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return 0;
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise<number>((resolve) => {
      const audio = document.createElement('audio');
      audio.preload = 'metadata';
      const cleanup = (val: number) => {
        audio.removeAttribute('src');
        URL.revokeObjectURL(objectUrl);
        resolve(Number.isFinite(val) && val > 0 ? val : 0);
      };
      const timer = window.setTimeout(() => cleanup(0), 2500);
      audio.onloadedmetadata = () => {
        window.clearTimeout(timer);
        cleanup(audio.duration);
      };
      audio.onerror = () => {
        window.clearTimeout(timer);
        cleanup(0);
      };
      audio.src = objectUrl;
    });
  } catch {
    URL.revokeObjectURL(objectUrl);
    return 0;
  }
}
