import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import type {
  StudioDiscoveredMaterialSlot,
  StudioMaterialConfig,
  StudioUvConfig,
  TextureFilterMode,
  TextureMapSlot,
  TextureWrapMode,
} from '../types/voidhub';
import { DEFAULT_UV_CONFIG } from './studio3dPresets';

export interface ThreeOriginalMaterialSnapshot {
  colorHex: string;
  metalness: number;
  roughness: number;
  opacity: number;
  transparent: boolean;
  alphaTest: number;
  emissiveHex: string;
  emissiveIntensity: number;
  side: THREE.Side;
  normalScaleX: number;
  aoMapIntensity: number;
  maps: Record<TextureMapSlot, THREE.Texture | null>;
}

export interface DiscoveredMaterialEntry {
  slot: StudioDiscoveredMaterialSlot;
  materials: THREE.MeshStandardMaterial[];
  geometries: THREE.BufferGeometry[];
}

const SLOT_TEXTURE_PROPS: TextureMapSlot[] = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
];

function sanitizeKeyPart(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'material'
  );
}

export function wrapModeToThree(mode: TextureWrapMode): THREE.Wrapping {
  if (mode === 'clamp') return THREE.ClampToEdgeWrapping;
  if (mode === 'mirror') return THREE.MirroredRepeatWrapping;
  return THREE.RepeatWrapping;
}

export function threeWrapToMode(wrap: number): TextureWrapMode {
  if (wrap === THREE.ClampToEdgeWrapping) return 'clamp';
  if (wrap === THREE.MirroredRepeatWrapping) return 'mirror';
  return 'repeat';
}

export function applyUvConfigToTexture(tex: THREE.Texture, uv: StudioUvConfig): void {
  tex.wrapS = wrapModeToThree(uv.wrapS);
  tex.wrapT = wrapModeToThree(uv.wrapT);
  tex.repeat.set(
    Number.isFinite(uv.scaleX) ? Math.max(0.05, Math.min(20, uv.scaleX)) : 1,
    Number.isFinite(uv.scaleY) ? Math.max(0.05, Math.min(20, uv.scaleY)) : 1
  );
  tex.offset.set(
    Number.isFinite(uv.offsetX) ? uv.offsetX : 0,
    Number.isFinite(uv.offsetY) ? uv.offsetY : 0
  );
  tex.center.set(0.5, 0.5);
  tex.rotation = ((Number.isFinite(uv.rotationDeg) ? uv.rotationDeg : 0) * Math.PI) / 180;

  if (uv.filterMode === 'nearest') {
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestMipmapLinearFilter;
  } else {
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
  }
  tex.needsUpdate = true;
}

function readUvConfigFromTexture(tex: THREE.Texture | null | undefined): StudioUvConfig {
  if (!tex) return { ...DEFAULT_UV_CONFIG };
  const filterMode: TextureFilterMode =
    tex.magFilter === THREE.NearestFilter ? 'nearest' : 'linear';
  return {
    scaleX: Number((tex.repeat?.x ?? 1).toFixed(2)),
    scaleY: Number((tex.repeat?.y ?? 1).toFixed(2)),
    offsetX: Number((tex.offset?.x ?? 0).toFixed(2)),
    offsetY: Number((tex.offset?.y ?? 0).toFixed(2)),
    rotationDeg: Math.round((((tex.rotation ?? 0) * 180) / Math.PI) * 10) / 10,
    wrapS: threeWrapToMode(tex.wrapS),
    wrapT: threeWrapToMode(tex.wrapT),
    filterMode,
  };
}

function extractGeometryUvTriangles(
  geometry: THREE.BufferGeometry,
  maxTriangles = 4500
): number[] {
  const uvAttr = geometry.getAttribute('uv');
  if (!uvAttr || uvAttr.count < 3) return [];

  const result: number[] = [];
  const index = geometry.index;

  if (index) {
    const triTotal = Math.floor(index.count / 3);
    const step = Math.max(1, Math.floor(triTotal / maxTriangles));
    for (let t = 0; t < triTotal; t += step) {
      const i0 = index.getX(t * 3);
      const i1 = index.getX(t * 3 + 1);
      const i2 = index.getX(t * 3 + 2);
      result.push(
        uvAttr.getX(i0),
        uvAttr.getY(i0),
        uvAttr.getX(i1),
        uvAttr.getY(i1),
        uvAttr.getX(i2),
        uvAttr.getY(i2)
      );
      if (result.length / 6 >= maxTriangles) break;
    }
  } else {
    const triTotal = Math.floor(uvAttr.count / 3);
    const step = Math.max(1, Math.floor(triTotal / maxTriangles));
    for (let t = 0; t < triTotal; t += step) {
      const i0 = t * 3;
      const i1 = t * 3 + 1;
      const i2 = t * 3 + 2;
      result.push(
        uvAttr.getX(i0),
        uvAttr.getY(i0),
        uvAttr.getX(i1),
        uvAttr.getY(i1),
        uvAttr.getX(i2),
        uvAttr.getY(i2)
      );
      if (result.length / 6 >= maxTriangles) break;
    }
  }

  return result;
}

export function ensureStandardMaterialCompatible(mat: THREE.Material): THREE.MeshStandardMaterial | null {
  const std = mat as THREE.MeshStandardMaterial;
  if (std.isMeshStandardMaterial) {
    return std;
  }
  return null;
}

export function discoverModelMaterialSlots(root: THREE.Object3D): DiscoveredMaterialEntry[] {
  const byMaterial = new Map<
    THREE.Material,
    {
      meshes: Set<string>;
      geometries: Set<THREE.BufferGeometry>;
      hasUvs: boolean;
      uvCoverageCount: number;
      uvTriangles: number[];
    }
  >();

  let unnamedCounter = 1;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;

    const meshName = mesh.name?.trim() || `Mesh ${unnamedCounter++}`;
    const geo = mesh.geometry;
    const uvAttr = geo?.getAttribute('uv');
    const hasGeoUvs = Boolean(uvAttr && uvAttr.count >= 3);

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((mat) => {
      if (!ensureStandardMaterialCompatible(mat)) return;
      let entry = byMaterial.get(mat);
      if (!entry) {
        entry = {
          meshes: new Set(),
          geometries: new Set(),
          hasUvs: false,
          uvCoverageCount: 0,
          uvTriangles: [],
        };
        byMaterial.set(mat, entry);
      }
      entry.meshes.add(meshName);
      if (geo) {
        entry.geometries.add(geo);
        if (hasGeoUvs) {
          entry.hasUvs = true;
          entry.uvCoverageCount += uvAttr!.count;
          if (entry.uvTriangles.length < 4500 * 6) {
            const extracted = extractGeometryUvTriangles(
              geo,
              Math.max(200, 4500 - Math.floor(entry.uvTriangles.length / 6))
            );
            for (let i = 0; i < extracted.length; i++) {
              entry.uvTriangles.push(extracted[i]);
            }
          }
        }
      }
    });
  });

  const entries: DiscoveredMaterialEntry[] = [];
  let idx = 0;

  byMaterial.forEach((data, rawMat) => {
    const mat = rawMat as THREE.MeshStandardMaterial;
    const label = mat.name?.trim() || (data.meshes.size === 1 ? Array.from(data.meshes)[0] : `Material ${idx + 1}`);
    const key = `mat_${idx}_${sanitizeKeyPart(label)}`;
    idx++;

    mat.userData._voidhubSlotKey = key;

    if (!mat.userData._voidhubOrigSnapshot) {
      const snapshot: ThreeOriginalMaterialSnapshot = {
        colorHex: `#${(mat.color ? mat.color.getHexString() : 'ffffff')}`,
        metalness: typeof mat.metalness === 'number' ? mat.metalness : 0,
        roughness: typeof mat.roughness === 'number' ? mat.roughness : 0.5,
        opacity: typeof mat.opacity === 'number' ? mat.opacity : 1,
        transparent: Boolean(mat.transparent),
        alphaTest: typeof mat.alphaTest === 'number' ? mat.alphaTest : 0,
        emissiveHex: `#${(mat.emissive ? mat.emissive.getHexString() : '000000')}`,
        emissiveIntensity: typeof mat.emissiveIntensity === 'number' ? mat.emissiveIntensity : 0,
        side: mat.side ?? THREE.FrontSide,
        normalScaleX: mat.normalScale ? mat.normalScale.x : 1,
        aoMapIntensity: typeof mat.aoMapIntensity === 'number' ? mat.aoMapIntensity : 1,
        maps: {
          map: mat.map ?? null,
          normalMap: mat.normalMap ?? null,
          roughnessMap: mat.roughnessMap ?? null,
          metalnessMap: mat.metalnessMap ?? null,
          aoMap: mat.aoMap ?? null,
          emissiveMap: mat.emissiveMap ?? null,
        },
      };
      mat.userData._voidhubOrigSnapshot = snapshot;
    }

    const snap = mat.userData._voidhubOrigSnapshot as ThreeOriginalMaterialSnapshot;
    const embeddedSlots: TextureMapSlot[] = SLOT_TEXTURE_PROPS.filter((s) => Boolean(snap.maps[s]));
    const firstTex = embeddedSlots.length > 0 ? snap.maps[embeddedSlots[0]] : null;

    const defaults: StudioMaterialConfig = {
      baseColor: snap.colorHex,
      metalness: Number(snap.metalness.toFixed(2)),
      roughness: Number(snap.roughness.toFixed(2)),
      opacity: Number(snap.opacity.toFixed(2)),
      transparent: snap.transparent,
      alphaTest: Number(snap.alphaTest.toFixed(2)),
      emissiveColor: snap.emissiveHex,
      emissiveIntensity: Number(snap.emissiveIntensity.toFixed(2)),
      doubleSided: snap.side === THREE.DoubleSide,
      normalScale: Number(snap.normalScaleX.toFixed(2)),
      aoMapIntensity: Number(snap.aoMapIntensity.toFixed(2)),
      maps: {},
      uv: readUvConfigFromTexture(firstTex),
      paintedTextureId: null,
    };

    entries.push({
      slot: {
        key,
        name: label,
        meshNames: Array.from(data.meshes),
        meshCount: data.meshes.size,
        hasUvs: data.hasUvs,
        uvCoverageCount: data.uvCoverageCount,
        uvTriangles: data.uvTriangles,
        defaults,
        embeddedSlots,
      },
      materials: [mat],
      geometries: Array.from(data.geometries),
    });
  });

  return entries;
}

export function applyMaterialConfigToRuntime(
  entry: DiscoveredMaterialEntry,
  config: StudioMaterialConfig,
  textureCache: Map<string, THREE.Texture>,
  paintTexture: THREE.CanvasTexture | null
): void {
  const mat = entry.materials[0];
  if (!mat) return;

  const snap = mat.userData._voidhubOrigSnapshot as ThreeOriginalMaterialSnapshot | undefined;

  mat.color.set(config.baseColor || '#ffffff');
  mat.metalness = Math.max(0, Math.min(1, config.metalness));
  mat.roughness = Math.max(0, Math.min(1, config.roughness));
  mat.opacity = Math.max(0, Math.min(1, config.opacity));
  mat.transparent = Boolean(config.transparent || config.opacity < 0.999);
  mat.alphaTest = Math.max(0, Math.min(1, config.alphaTest));
  mat.emissive.set(config.emissiveColor || '#000000');
  mat.emissiveIntensity = Math.max(0, Math.min(5, config.emissiveIntensity));
  mat.side = config.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
  if (mat.normalScale) {
    mat.normalScale.set(config.normalScale, config.normalScale);
  }
  mat.aoMapIntensity = Math.max(0, Math.min(3, config.aoMapIntensity));

  // Ensure UV channel compatibility for AO maps
  if (config.maps.aoMap || snap?.maps.aoMap) {
    entry.geometries.forEach((geo) => {
      const uv = geo.getAttribute('uv');
      if (uv && !geo.getAttribute('uv1')) {
        geo.setAttribute('uv1', uv);
      }
    });
  }

  for (const slotName of SLOT_TEXTURE_PROPS) {
    if (slotName === 'map' && paintTexture) {
      paintTexture.colorSpace = THREE.SRGBColorSpace;
      applyUvConfigToTexture(paintTexture, config.uv);
      mat.map = paintTexture;
      continue;
    }

    const assignedId = config.maps[slotName];
    let targetTex: THREE.Texture | null = null;

    if (typeof assignedId === 'string' && assignedId) {
      targetTex = textureCache.get(assignedId) ?? null;
    } else if (assignedId === undefined) {
      targetTex = snap?.maps[slotName] ?? null;
    } else {
      // Explicit null clears embedded or assigned texture
      targetTex = null;
    }

    if (targetTex) {
      targetTex.colorSpace =
        slotName === 'map' || slotName === 'emissiveMap'
          ? THREE.SRGBColorSpace
          : THREE.NoColorSpace;
      if (slotName === 'aoMap') {
        targetTex.channel = 0;
      }
      applyUvConfigToTexture(targetTex, config.uv);
    }

    (mat as unknown as Record<string, THREE.Texture | null>)[slotName] = targetTex;
  }

  mat.needsUpdate = true;
}

export function createThreeTextureFromImage(img: HTMLImageElement): THREE.Texture {
  const tex = new THREE.Texture(img);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.flipY = true;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export async function exportSceneObjectAsGlb(root: THREE.Object3D): Promise<ArrayBuffer> {
  // Temporarily clear editor wireframe preview state so exported GLB reflects actual surfaces
  const restoredWireframes: Array<{ mat: THREE.MeshStandardMaterial; value: boolean }> = [];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      const std = m as THREE.MeshStandardMaterial;
      if (typeof std.wireframe === 'boolean' && std.wireframe) {
        restoredWireframes.push({ mat: std, value: std.wireframe });
        std.wireframe = false;
      }
    });
  });

  try {
    const exporter = new GLTFExporter();
    const glb = await new Promise<ArrayBuffer>((resolve, reject) => {
      exporter.parse(
        root,
        (result) => {
          if (result instanceof ArrayBuffer) {
            resolve(result);
          } else {
            reject(new Error('GLTFExporter did not return a binary GLB buffer.'));
          }
        },
        (error) => {
          reject(error instanceof Error ? error : new Error('Failed to export .glb file.'));
        },
        { binary: true }
      );
    });
    return glb;
  } finally {
    restoredWireframes.forEach(({ mat, value }) => {
      mat.wireframe = value;
    });
  }
}
