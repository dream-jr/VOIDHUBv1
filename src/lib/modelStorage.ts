const MODEL_DB_NAME = 'voidhub_3d_models_v1';
const MODEL_STORE_NAME = 'model_files';

export const MAX_MODEL_FILE_BYTES = 100 * 1024 * 1024; // 100 MB hard cap
export const LARGE_MODEL_WARN_BYTES = 30 * 1024 * 1024; // 30 MB mobile GPU advisory

export interface ValidatedModelFile {
  format: 'glb' | 'gltf';
  buffer: ArrayBuffer;
  size: number;
  externalAssetWarning: string | null;
  largeFileWarning: string | null;
}

interface StoredModelRecord {
  id: string;
  fileName: string;
  format: 'glb' | 'gltf';
  size: number;
  buffer: ArrayBuffer;
  updatedAt: string;
}

function openModelDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB local storage is unavailable in this browser.'));
      return;
    }

    const req = indexedDB.open(MODEL_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(MODEL_STORE_NAME)) {
        db.createObjectStore(MODEL_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open private 3D model storage.'));
  });
}

export function getModelExtension(fileName: string): 'glb' | 'gltf' | null {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.glb')) return 'glb';
  if (lower.endsWith('.gltf')) return 'gltf';
  return null;
}

export function stripModelExtension(fileName: string): string {
  return fileName.replace(/\.(glb|gltf)$/i, '').replace(/[_-]+/g, ' ').trim() || 'Imported 3D Model';
}

export function validateGlbBuffer(buffer: ArrayBuffer): { ok: true } | { ok: false; error: string } {
  if (buffer.byteLength < 12) {
    return { ok: false, error: 'File is too small to be a valid binary .glb model.' };
  }
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  const version = view.getUint32(4, true);
  const declaredLength = view.getUint32(8, true);

  // "glTF" little-endian = 0x46546C67
  if (magic !== 0x46546c67) {
    return { ok: false, error: 'Invalid GLB binary header. Please select a genuine .glb file.' };
  }
  if (version !== 2) {
    return {
      ok: false,
      error: `Unsupported glTF binary version (${version}). Only glTF 2.0 (.glb) is supported.`,
    };
  }
  if (declaredLength > buffer.byteLength) {
    return {
      ok: false,
      error: 'The .glb file appears truncated or corrupted (incomplete binary payload).',
    };
  }
  return { ok: true };
}

export function validateGltfJsonText(text: string): {
  ok: true;
  externalRefsCount: number;
} | {
  ok: false;
  error: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Invalid .gltf file: malformed JSON syntax.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Invalid .gltf file: root JSON must be an object.' };
  }

  const doc = parsed as {
    asset?: { version?: string };
    buffers?: Array<{ uri?: string }>;
    images?: Array<{ uri?: string }>;
  };

  if (!doc.asset || typeof doc.asset.version !== 'string') {
    return { ok: false, error: 'Invalid .gltf file: missing required glTF "asset.version" metadata.' };
  }

  let externalRefsCount = 0;
  const checkUri = (uri?: string) => {
    if (typeof uri === 'string' && uri.trim() && !uri.trim().startsWith('data:')) {
      externalRefsCount++;
    }
  };
  doc.buffers?.forEach((b) => checkUri(b?.uri));
  doc.images?.forEach((img) => checkUri(img?.uri));

  return { ok: true, externalRefsCount };
}

export async function validateAndReadModelFile(file: File): Promise<ValidatedModelFile> {
  const format = getModelExtension(file.name);
  if (!format) {
    throw new Error(`Unsupported file "${file.name}". Only .glb and .gltf 3D models are supported.`);
  }

  if (file.size === 0) {
    throw new Error(`"${file.name}" is empty (0 bytes).`);
  }

  if (file.size > MAX_MODEL_FILE_BYTES) {
    throw new Error(
      `"${file.name}" exceeds the 100 MB safety limit. Export a lighter or Draco-compressed .glb model.`
    );
  }

  const buffer = await file.arrayBuffer();
  let externalAssetWarning: string | null = null;

  if (format === 'glb') {
    const check = validateGlbBuffer(buffer);
    if (!check.ok) {
      throw new Error(check.error);
    }
  } else {
    const text = new TextDecoder().decode(buffer);
    const check = validateGltfJsonText(text);
    if (!check.ok) {
      throw new Error(check.error);
    }
    if (check.externalRefsCount > 0) {
      externalAssetWarning =
        'This .gltf references external .bin/texture files that cannot be loaded from a single file upload. If textures or geometry fail, export as self-contained .glb.';
    }
  }

  const largeFileWarning =
    file.size > LARGE_MODEL_WARN_BYTES
      ? 'Large 3D file (>30 MB): rendering may take a moment on mobile GPUs.'
      : null;

  return {
    format,
    buffer,
    size: file.size,
    externalAssetWarning,
    largeFileWarning,
  };
}

export async function savePrivateModelBinary(
  id: string,
  fileName: string,
  format: 'glb' | 'gltf',
  buffer: ArrayBuffer
): Promise<void> {
  const db = await openModelDatabase();
  const record: StoredModelRecord = {
    id,
    fileName,
    format,
    size: buffer.byteLength,
    buffer,
    updatedAt: new Date().toISOString(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(MODEL_STORE_NAME, 'readwrite');
    tx.objectStore(MODEL_STORE_NAME).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to save 3D model in private browser storage.'));
    };
  });
}

export async function loadPrivateModelBinary(id: string): Promise<StoredModelRecord | null> {
  try {
    const db = await openModelDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(MODEL_STORE_NAME, 'readonly');
      const req = tx.objectStore(MODEL_STORE_NAME).get(id);
      req.onsuccess = () => {
        db.close();
        const result = req.result as StoredModelRecord | undefined;
        if (!result || !(result.buffer instanceof ArrayBuffer) || result.buffer.byteLength === 0) {
          resolve(null);
          return;
        }
        resolve(result);
      };
      req.onerror = () => {
        db.close();
        reject(req.error || new Error('Failed to read saved 3D model.'));
      };
    });
  } catch {
    return null;
  }
}

export async function deletePrivateModelBinary(id: string): Promise<void> {
  try {
    const db = await openModelDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(MODEL_STORE_NAME, 'readwrite');
      tx.objectStore(MODEL_STORE_NAME).delete(id);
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
