import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import type { RunAnimRole } from './runTypes';

export const TARGET_PLAYER_HEIGHT = 1.82;

export interface LoadedCustomCharacter {
  root: THREE.Group;
  model: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  clips: THREE.AnimationClip[];
  animationNames: string[];
  animMap: Partial<Record<RunAnimRole, string>>;
  actions: Map<string, THREE.AnimationAction>;
  measuredHeight: number;
  triangleCount: number;
  dispose: () => void;
}

/**
 * Pure heuristic mapper from GLB/GLTF animation clip names to endless runner states.
 */
export function inferRunAnimationMap(clipNames: string[]): Partial<Record<RunAnimRole, string>> {
  const map: Partial<Record<RunAnimRole, string>> = {};
  const normalized = clipNames.map((raw) => ({
    raw,
    clean: raw
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/[_\-|/\\.]+/g, ' ')
      .toLowerCase(),
  }));

  const match = (patterns: RegExp[]): string | undefined => {
    for (const pattern of patterns) {
      const found = normalized.find((item) => pattern.test(item.clean));
      if (found) return found.raw;
    }
    return undefined;
  };

  const run = match([
    /\brun(ning)?\b/,
    /\bsprint\b/,
    /\bjog\b/,
    /\bdash\b/,
    /\bwalk\b/,
    /locomot/,
  ]);
  const jump = match([
    /\bjump(ing)?\b/,
    /\bleap\b/,
    /\bair\b/,
    /\bfall\b/,
    /\bvault\b/,
  ]);
  const slide = match([
    /\bslide\b/,
    /\bcrouch\b/,
    /\broll\b/,
    /\bduck\b/,
    /\bdodge\b/,
    /\bsneak\b/,
  ]);
  const idle = match([
    /\bidle\b/,
    /\bstand\b/,
    /\bbreath/,
    /\bwait\b/,
    /\bpose\b/,
  ]);

  if (run) map.run = run;
  if (jump) map.jump = jump;
  if (slide) map.slide = slide;
  if (idle) map.idle = idle;

  // Safe fallback so an uploaded model with 1 generic clip still animates during runs
  if (!map.run && clipNames.length === 1) {
    map.run = clipNames[0];
  }
  return map;
}

function getDracoDecoderPath(): string {
  const base = import.meta.env?.BASE_URL || '/';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}draco/`;
}

function disposeObjectTree(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      geometries.add(mesh.geometry);
    }
    const rawMat = mesh.material;
    const matList = Array.isArray(rawMat) ? rawMat : rawMat ? [rawMat] : [];
    for (const mat of matList) {
      materials.add(mat);
      for (const value of Object.values(mat)) {
        if (value && value instanceof THREE.Texture) {
          textures.add(value);
        }
      }
    }
  });

  textures.forEach((t) => t.dispose());
  materials.forEach((m) => m.dispose());
  geometries.forEach((g) => g.dispose());
}

/**
 * Parses an ArrayBuffer containing a validated .glb or .gltf model, auto-scales
 * to fit the runner hitbox height, aligns bottom-center pivot flush at y = 0,
 * preserves embedded PBR materials/textures, and prepares animation actions.
 */
export async function loadCustomCharacterFromBuffer(
  buffer: ArrayBuffer,
  options?: {
    overrideAnimMap?: Partial<Record<RunAnimRole, string>>;
    maxAnisotropy?: number;
    castShadow?: boolean;
  }
): Promise<LoadedCustomCharacter> {
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath(getDracoDecoderPath());
  loader.setDRACOLoader(draco);

  try {
    // Pass a sliced copy so cached IndexedDB buffers remain detached-safe
    const copy = buffer.slice(0);
    const gltf = await new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>(
      (resolve, reject) => {
        loader.parse(copy, '', resolve, reject);
      }
    );

    const model = gltf.scene;
    model.updateMatrixWorld(true);

    let triangleCount = 0;
    const maxAniso = options?.maxAnisotropy ?? 4;
    const castShadow = options?.castShadow ?? true;

    model.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = castShadow;
        mesh.receiveShadow = false;
        const pos = mesh.geometry?.attributes?.position;
        if (mesh.geometry?.index) {
          triangleCount += Math.floor(mesh.geometry.index.count / 3);
        } else if (pos) {
          triangleCount += Math.floor(pos.count / 3);
        }
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (!m) continue;
          const std = m as THREE.MeshStandardMaterial;
          if (std.map) {
            std.map.colorSpace = THREE.SRGBColorSpace;
            std.map.anisotropy = Math.min(maxAniso, std.map.anisotropy || maxAniso);
          }
          if (std.emissiveMap) {
            std.emissiveMap.colorSpace = THREE.SRGBColorSpace;
          }
          if (std.normalMap) {
            std.normalMap.anisotropy = Math.min(maxAniso, 4);
          }
        }
      }
    });

    // Compute raw bounds to auto-scale and seat feet flush on y = 0
    const rawBox = new THREE.Box3().setFromObject(model);
    const rawSize = new THREE.Vector3();
    const rawCenter = new THREE.Vector3();
    rawBox.getSize(rawSize);
    rawBox.getCenter(rawCenter);

    const safeHeight = Math.max(0.001, rawSize.y);
    const safeMaxHorizontal = Math.max(0.001, rawSize.x, rawSize.z);
    // Keep tall skinny characters at target height and wide bulky models from spilling into neighbors
    const heightScale = TARGET_PLAYER_HEIGHT / safeHeight;
    const widthCapScale = 1.45 / safeMaxHorizontal;
    const scale = Math.min(heightScale, Math.max(widthCapScale, heightScale * 0.65));

    model.scale.setScalar(scale);
    model.updateMatrixWorld(true);

    const scaledBox = new THREE.Box3().setFromObject(model);
    const scaledCenter = new THREE.Vector3();
    const scaledSize = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);
    scaledBox.getSize(scaledSize);

    // Center X and Z around 0, lift so min.y sits exactly on y = 0
    model.position.x -= scaledCenter.x;
    model.position.z -= scaledCenter.z;
    model.position.y -= scaledBox.min.y;

    const root = new THREE.Group();
    root.name = 'CustomRunnerCharacter';
    root.add(model);

    const clips = Array.isArray(gltf.animations) ? gltf.animations : [];
    const animationNames = clips.map((c, idx) => c.name?.trim() || `Clip ${idx + 1}`);
    clips.forEach((c, idx) => {
      if (!c.name || !c.name.trim()) {
        c.name = animationNames[idx];
      }
    });

    const detectedMap = inferRunAnimationMap(animationNames);
    const animMap: Partial<Record<RunAnimRole, string>> = {
      ...detectedMap,
      ...(options?.overrideAnimMap || {}),
    };

    let mixer: THREE.AnimationMixer | null = null;
    const actions = new Map<string, THREE.AnimationAction>();
    if (clips.length > 0) {
      mixer = new THREE.AnimationMixer(model);
      for (const clip of clips) {
        const action = mixer.clipAction(clip);
        actions.set(clip.name, action);
      }
    }

    return {
      root,
      model,
      mixer,
      clips,
      animationNames,
      animMap,
      actions,
      measuredHeight: scaledSize.y,
      triangleCount,
      dispose: () => {
        if (mixer) {
          mixer.stopAllAction();
          mixer.uncacheRoot(model);
        }
        disposeObjectTree(root);
      },
    };
  } finally {
    draco.dispose();
  }
}
