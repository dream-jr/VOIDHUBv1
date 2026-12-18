const TEXTURE_DB_NAME = 'voidhub_3d_textures_v1';
const TEXTURE_DB_VERSION = 1;
const TEXTURE_STORE_NAME = 'texture_blobs';

export const MAX_TEXTURE_FILE_BYTES = 25 * 1024 * 1024; // 25 MB safety limit
export const MAX_TEXTURE_DIMENSION = 4096;

export interface StoredTextureBlobRecord {
  id: string;
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
  blob: Blob;
  updatedAt: string;
}

export interface ValidatedTextureFile {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  size: number;
  width: number;
  height: number;
  blob: Blob;
}

const ALLOWED_EXT_MIME: Record<string, 'image/png' | 'image/jpeg' | 'image/webp'> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

export function stripImageExtension(fileName: string): string {
  return fileName.replace(/\.(png|jpe?g|webp)$/i, '') || 'Untitled Texture';
}

export function detectImageMimeFromMagicBytes(bytes: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (bytes.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

export async function decodeImageDimensionsFromBlob(
  blob: Blob
): Promise<{ width: number; height: number }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      const dims = { width: bitmap.width, height: bitmap.height };
      bitmap.close();
      return dims;
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  return new Promise<{ width: number; height: number }>((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      URL.revokeObjectURL(url);
      if (width <= 0 || height <= 0) {
        reject(new Error('Image has empty pixel dimensions.'));
        return;
      }
      resolve({ width, height });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Browser could not decode this image file.'));
    };
    img.src = url;
  });
}

export async function validateAndReadTextureFile(file: File): Promise<ValidatedTextureFile> {
  if (!file || typeof file.size !== 'number') {
    throw new Error('No texture file was provided.');
  }
  if (file.size <= 0) {
    throw new Error(`"${file.name}" is empty (0 bytes).`);
  }
  if (file.size > MAX_TEXTURE_FILE_BYTES) {
    throw new Error(
      `"${file.name}" exceeds the 25 MB texture limit (${(file.size / (1024 * 1024)).toFixed(1)} MB).`
    );
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const extMime = ALLOWED_EXT_MIME[ext];
  const headerBuf = await file.slice(0, 16).arrayBuffer();
  const magicMime = detectImageMimeFromMagicBytes(new Uint8Array(headerBuf));

  const resolvedMime = magicMime || extMime;
  if (!resolvedMime) {
    throw new Error(
      `Unsupported image format "${file.name}". Please import a PNG, JPG/JPEG, or WebP image.`
    );
  }

  const blob = new Blob([await file.arrayBuffer()], { type: resolvedMime });
  const { width, height } = await decodeImageDimensionsFromBlob(blob);

  if (width > MAX_TEXTURE_DIMENSION || height > MAX_TEXTURE_DIMENSION) {
    throw new Error(
      `Texture resolution (${width}×${height}) exceeds ${MAX_TEXTURE_DIMENSION}px safety limit.`
    );
  }

  return {
    mimeType: resolvedMime,
    size: file.size,
    width,
    height,
    blob,
  };
}

function openTextureDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Browser IndexedDB is unavailable.'));
      return;
    }
    const req = indexedDB.open(TEXTURE_DB_NAME, TEXTURE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(TEXTURE_STORE_NAME)) {
        db.createObjectStore(TEXTURE_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open local texture storage.'));
  });
}

export async function savePrivateTextureBlob(
  id: string,
  fileName: string,
  mimeType: string,
  width: number,
  height: number,
  blob: Blob
): Promise<void> {
  const db = await openTextureDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TEXTURE_STORE_NAME, 'readwrite');
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to store private texture locally.'));
    };
    const record: StoredTextureBlobRecord = {
      id,
      fileName,
      mimeType,
      width,
      height,
      blob,
      updatedAt: new Date().toISOString(),
    };
    tx.objectStore(TEXTURE_STORE_NAME).put(record);
  });
}

export async function loadPrivateTextureBlob(id: string): Promise<StoredTextureBlobRecord | null> {
  try {
    const db = await openTextureDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(TEXTURE_STORE_NAME, 'readonly');
      const req = tx.objectStore(TEXTURE_STORE_NAME).get(id);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as StoredTextureBlobRecord | undefined) || null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error || new Error('Failed to load private texture.'));
      };
    });
  } catch {
    return null;
  }
}

export async function deletePrivateTextureBlob(id: string): Promise<void> {
  try {
    const db = await openTextureDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(TEXTURE_STORE_NAME, 'readwrite');
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.objectStore(TEXTURE_STORE_NAME).delete(id);
    });
  } catch {
    // Ignore cleanup errors
  }
}

export async function loadTextureAsImageElement(id: string): Promise<HTMLImageElement | null> {
  const stored = await loadPrivateTextureBlob(id);
  if (!stored) return null;

  const objectUrl = URL.createObjectURL(stored.blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode stored texture.'));
      el.src = objectUrl;
    });
    return img;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
