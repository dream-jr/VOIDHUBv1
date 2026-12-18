import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  StudioAnimationClipInfo,
  StudioDiscoveredMaterialSlot,
  StudioEnvironmentPreset,
  StudioMaterialConfig,
  StudioModelRecord,
  StudioModelStats,
  StudioTextureRecord,
} from '../types/voidhub';
import { buildBuiltinStudioModel } from '../lib/studio3dShowcase';
import { loadPrivateModelBinary } from '../lib/modelStorage';
import { loadTextureAsImageElement } from '../lib/textureStorage';
import {
  applyMaterialConfigToRuntime,
  createThreeTextureFromImage,
  discoverModelMaterialSlots,
  exportSceneObjectAsGlb,
  type DiscoveredMaterialEntry,
} from '../lib/studio3dMaterials';

export interface StudioPaintSessionProps {
  enabled: boolean;
  targetSlotKey: string;
  paintCanvas: HTMLCanvasElement | null;
  paintBaseCanvas: HTMLCanvasElement | null;
  paintActive: boolean;
  paintRevision: number;
  tool: 'brush' | 'eraser';
  color: string;
  size: number;
  opacity: number;
  onCanvasMutated?: () => void;
  onStrokeEnd?: () => void;
  onNoUvHit?: () => void;
}

export interface Studio3DViewportHandle {
  exportGlb: () => Promise<ArrayBuffer>;
}

export interface Studio3DViewportProps {
  model: StudioModelRecord;
  environmentPreset: StudioEnvironmentPreset;
  backgroundColor: string;
  lightIntensity: number;
  showGrid: boolean;
  wireframe: boolean;
  selectedClipIndex: number;
  isAnimating: boolean;
  playbackSpeed: number;
  resetCameraTrigger: number;
  textures: StudioTextureRecord[];
  materialConfigs: Record<string, StudioMaterialConfig>;
  paintSession?: StudioPaintSessionProps;
  onLoadingProgress: (percent: number | null, label: string) => void;
  onModelAnalyzed: (stats: StudioModelStats, clips: StudioAnimationClipInfo[]) => void;
  onMaterialsDiscovered?: (slots: StudioDiscoveredMaterialSlot[]) => void;
  onError: (message: string | null) => void;
}

const ENV_PRESET_CONFIG: Record<
  StudioEnvironmentPreset,
  {
    keyColor: number;
    keyBase: number;
    fillSky: number;
    fillGround: number;
    hemiBase: number;
    rimColor: number;
    rimBase: number;
    envBase: number;
  }
> = {
  'obsidian-studio': {
    keyColor: 0xf6f0ff,
    keyBase: 2.2,
    fillSky: 0x8b5cf6,
    fillGround: 0x160e26,
    hemiBase: 0.75,
    rimColor: 0xa855f7,
    rimBase: 1.4,
    envBase: 0.9,
  },
  'cyber-violet': {
    keyColor: 0xe879f9,
    keyBase: 2.1,
    fillSky: 0x6366f1,
    fillGround: 0x140824,
    hemiBase: 0.85,
    rimColor: 0x7c3aed,
    rimBase: 2.0,
    envBase: 0.85,
  },
  'warm-daylight': {
    keyColor: 0xfff1d6,
    keyBase: 2.6,
    fillSky: 0x93c5fd,
    fillGround: 0x3b2f2f,
    hemiBase: 0.95,
    rimColor: 0xc4b5fd,
    rimBase: 0.8,
    envBase: 1.05,
  },
  'dark-showcase': {
    keyColor: 0xffffff,
    keyBase: 2.4,
    fillSky: 0x312e81,
    fillGround: 0x050508,
    hemiBase: 0.35,
    rimColor: 0x9333ea,
    rimBase: 1.85,
    envBase: 0.6,
  },
  'rim-noir': {
    keyColor: 0xd8b4fe,
    keyBase: 1.35,
    fillSky: 0x1e1b4b,
    fillGround: 0x040308,
    hemiBase: 0.25,
    rimColor: 0xf3e8ff,
    rimBase: 2.7,
    envBase: 0.45,
  },
};

function disposeObjectSubtree(root: THREE.Object3D): void {
  const textures = new Set<THREE.Texture>();
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      geometries.add(mesh.geometry);
    }
    if (mesh.material) {
      const matList = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of matList) {
        materials.add(mat);
        const rec = mat as unknown as Record<string, unknown>;
        for (const val of Object.values(rec)) {
          if (val && (val as THREE.Texture).isTexture) {
            textures.add(val as THREE.Texture);
          }
        }
      }
    }
  });

  textures.forEach((t) => t.dispose());
  materials.forEach((m) => m.dispose());
  geometries.forEach((g) => g.dispose());
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 124);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
    grad.addColorStop(0.5, 'rgba(12, 8, 22, 0.28)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function applyWireframeRecursive(root: THREE.Object3D, enabled: boolean): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      const mat = m as THREE.MeshStandardMaterial;
      if (typeof mat.wireframe === 'boolean') {
        if (mat.userData._origWireframe === undefined) {
          mat.userData._origWireframe = mat.wireframe;
        }
        mat.wireframe = enabled ? true : Boolean(mat.userData._origWireframe);
        mat.needsUpdate = true;
      }
    });
  });
}

function inspectLoadedModel(root: THREE.Object3D, clips: THREE.AnimationClip[], generator?: string): StudioModelStats {
  let meshCount = 0;
  let triangleCount = 0;
  let vertexCount = 0;
  const materials = new Set<THREE.Material>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      meshCount++;
      const geo = mesh.geometry;
      if (geo) {
        const pos = geo.getAttribute('position');
        if (pos) {
          vertexCount += pos.count;
        }
        if (geo.index) {
          triangleCount += Math.floor(geo.index.count / 3);
        } else if (pos) {
          triangleCount += Math.floor(pos.count / 3);
        }
      }
      if (mesh.material) {
        const matList = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        matList.forEach((m) => materials.add(m));
      }
    }
  });

  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);

  return {
    meshCount,
    materialCount: materials.size,
    triangleCount,
    vertexCount,
    animationCount: clips.length,
    dimensions: {
      width: Number(size.x.toFixed(2)),
      height: Number(size.y.toFixed(2)),
      depth: Number(size.z.toFixed(2)),
    },
    generator,
  };
}

export const Studio3DViewport = forwardRef<Studio3DViewportHandle, Studio3DViewportProps>(({
  model,
  environmentPreset,
  backgroundColor,
  lightIntensity,
  showGrid,
  wireframe,
  selectedClipIndex,
  isAnimating,
  playbackSpeed,
  resetCameraTrigger,
  textures,
  materialConfigs,
  paintSession,
  onLoadingProgress,
  onModelAnalyzed,
  onMaterialsDiscovered,
  onError,
}, ref) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  // Mutable refs for zero-teardown reactive updates
  const callbacksRef = useRef({
    onLoadingProgress,
    onModelAnalyzed,
    onMaterialsDiscovered,
    onError,
  });
  callbacksRef.current = {
    onLoadingProgress,
    onModelAnalyzed,
    onMaterialsDiscovered,
    onError,
  };

  const settingsRef = useRef({
    environmentPreset,
    backgroundColor,
    lightIntensity,
    showGrid,
    wireframe,
    selectedClipIndex,
    isAnimating,
    playbackSpeed,
  });
  settingsRef.current = {
    environmentPreset,
    backgroundColor,
    lightIntensity,
    showGrid,
    wireframe,
    selectedClipIndex,
    isAnimating,
    playbackSpeed,
  };

  const materialStateRef = useRef({
    materialConfigs,
    paintSession,
  });
  materialStateRef.current = {
    materialConfigs,
    paintSession,
  };

  const textureCacheRef = useRef<Map<string, THREE.Texture>>(new Map());
  const textureLoadingRef = useRef<Set<string>>(new Set());
  const paintCanvasTexRef = useRef<{
    canvas: HTMLCanvasElement;
    tex: THREE.CanvasTexture;
  } | null>(null);

  const runtimeRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    keyLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    rimLight: THREE.DirectionalLight;
    gridHelper: THREE.GridHelper;
    shadowPlane: THREE.Mesh;
    modelHolder: THREE.Group;
    discoveredMaterials: DiscoveredMaterialEntry[];
    mixer: THREE.AnimationMixer | null;
    clips: THREE.AnimationClip[];
    activeAction: THREE.AnimationAction | null;
    envMapTexture: THREE.Texture | null;
    defaultCamPos: THREE.Vector3;
    defaultTarget: THREE.Vector3;
    isSoftwareGl: boolean;
    requestRender: () => void;
    applyVisualSettings: () => void;
    applyAllMaterials: () => void;
    syncAnimationPlayback: () => void;
    resetCamera: () => void;
  } | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      exportGlb: async () => {
        const rt = runtimeRef.current;
        if (!rt || rt.modelHolder.children.length === 0) {
          throw new Error('No 3D model is currently loaded in the viewport.');
        }
        return exportSceneObjectAsGlb(rt.modelHolder.children[0]);
      },
    }),
    []
  );

  // 1. Mount isolated WebGL canvas & Three.js engine once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = Math.max(240, container.clientWidth);
    const height = Math.max(240, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(settingsRef.current.backgroundColor);
    scene.fog = new THREE.FogExp2(settingsRef.current.backgroundColor, 0.025);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.05, 200);
    camera.position.set(3.4, 2.3, 4.2);

    // Studio Environment Reflection Map
    let envMapTexture: THREE.Texture | null = null;
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envMapTexture = pmrem.fromScene(roomEnv, 0.04).texture;
      scene.environment = envMapTexture;
      roomEnv.dispose();
      pmrem.dispose();
    } catch {
      envMapTexture = null;
    }

    // 3-Point Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0x8b5cf6, 0x160e26, 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xf6f0ff, 2.2);
    keyLight.position.set(4.5, 7.2, 5.2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 26;
    const d = 4.2;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xa855f7, 1.4);
    rimLight.position.set(-4.5, 3.8, -5.0);
    scene.add(rimLight);

    // Grid & Contact Shadow Floor
    const gridHelper = new THREE.GridHelper(14, 28, 0x8b5cf6, 0x261d3f);
    const gridMats = Array.isArray(gridHelper.material)
      ? gridHelper.material
      : [gridHelper.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.45;
      m.polygonOffset = true;
      m.polygonOffsetFactor = -1;
      m.polygonOffsetUnits = -1;
    });
    scene.add(gridHelper);

    const contactTex = createContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(5.5, 5.5),
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.003;
    scene.add(shadowPlane);

    const modelHolder = new THREE.Group();
    scene.add(modelHolder);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.enablePan = true;
    controls.enableZoom = true;
    controls.enableRotate = true;
    controls.minDistance = 0.35;
    controls.maxDistance = 40;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    controls.target.set(0, 1.0, 0);
    controls.update();

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let continuousLoopRunning = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed || continuousLoopRunning) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = window.requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty && !disposed) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const tickContinuous = () => {
      if (disposed || !continuousLoopRunning) return;
      const delta = Math.min(clock.getDelta(), 0.1);
      const rt = runtimeRef.current;
      if (rt?.mixer && settingsRef.current.isAnimating && rt.clips.length > 0) {
        rt.mixer.update(delta);
      }
      controls.update();
      renderer.render(scene, camera);

      const rtHasActiveAnim =
        Boolean(rt?.mixer) && settingsRef.current.isAnimating && (rt?.clips.length ?? 0) > 0;
      if (!rtHasActiveAnim) {
        continuousLoopRunning = false;
        return;
      }

      if (isSoftwareGl) {
        afterDraw(tickContinuous);
      } else {
        frameId = window.requestAnimationFrame(tickContinuous);
      }
    };

    const ensureLoopState = () => {
      const rt = runtimeRef.current;
      const shouldAnimate =
        Boolean(rt?.mixer) && settingsRef.current.isAnimating && (rt?.clips.length ?? 0) > 0;
      if (shouldAnimate && !continuousLoopRunning) {
        continuousLoopRunning = true;
        clock.getDelta();
        if (isSoftwareGl) afterDraw(tickContinuous);
        else frameId = window.requestAnimationFrame(tickContinuous);
      } else if (!shouldAnimate) {
        continuousLoopRunning = false;
        requestRender();
      }
    };

    const applyVisualSettings = () => {
      const cfg = settingsRef.current;
      const preset = ENV_PRESET_CONFIG[cfg.environmentPreset] || ENV_PRESET_CONFIG['obsidian-studio'];

      scene.background = new THREE.Color(cfg.backgroundColor);
      scene.fog = new THREE.FogExp2(cfg.backgroundColor, 0.022);

      keyLight.color.setHex(preset.keyColor);
      keyLight.intensity = preset.keyBase * cfg.lightIntensity;
      hemiLight.color.setHex(preset.fillSky);
      hemiLight.groundColor.setHex(preset.fillGround);
      hemiLight.intensity = preset.hemiBase * cfg.lightIntensity;
      rimLight.color.setHex(preset.rimColor);
      rimLight.intensity = preset.rimBase * cfg.lightIntensity;
      scene.environmentIntensity = preset.envBase * cfg.lightIntensity;

      gridHelper.visible = cfg.showGrid;
      shadowPlane.visible = cfg.showGrid;

      applyWireframeRecursive(modelHolder, cfg.wireframe);
      requestRender();
    };

    const syncAnimationPlayback = () => {
      const rt = runtimeRef.current;
      if (!rt || !rt.mixer) return;
      const cfg = settingsRef.current;

      if (rt.clips.length === 0) {
        if (rt.activeAction) {
          rt.activeAction.stop();
          rt.activeAction = null;
        }
        ensureLoopState();
        return;
      }

      const safeIdx = Math.max(0, Math.min(cfg.selectedClipIndex, rt.clips.length - 1));
      const targetClip = rt.clips[safeIdx];
      const nextAction = rt.mixer.clipAction(targetClip);

      if (rt.activeAction !== nextAction) {
        rt.activeAction?.stop();
        rt.activeAction = nextAction;
        nextAction.reset();
        nextAction.play();
      }

      nextAction.setEffectiveTimeScale(cfg.playbackSpeed);
      nextAction.paused = !cfg.isAnimating;
      if (cfg.isAnimating && !nextAction.isRunning()) {
        nextAction.play();
      }

      rt.mixer.update(0);
      ensureLoopState();
    };

    const defaultCamPos = new THREE.Vector3(3.4, 2.3, 4.2);
    const defaultTarget = new THREE.Vector3(0, 1.0, 0);

    const resetCamera = () => {
      camera.position.copy(defaultCamPos);
      controls.target.copy(defaultTarget);
      controls.update();
      requestRender();
    };

    const applyAllMaterials = () => {
      const rt = runtimeRef.current;
      if (!rt) return;

      const { materialConfigs: configs, paintSession: ps } = materialStateRef.current;

      let activePaintTex: THREE.CanvasTexture | null = null;
      if (ps?.paintActive && ps.paintCanvas) {
        if (!paintCanvasTexRef.current || paintCanvasTexRef.current.canvas !== ps.paintCanvas) {
          paintCanvasTexRef.current?.tex.dispose();
          const newTex = new THREE.CanvasTexture(ps.paintCanvas);
          newTex.colorSpace = THREE.SRGBColorSpace;
          paintCanvasTexRef.current = { canvas: ps.paintCanvas, tex: newTex };
        }
        activePaintTex = paintCanvasTexRef.current.tex;
        activePaintTex.needsUpdate = true;
      }

      for (const entry of rt.discoveredMaterials) {
        const slotKey = entry.slot.key;
        const cfg = configs[slotKey];
        if (!cfg) continue;

        const appliesPaintHere =
          Boolean(activePaintTex) &&
          (ps?.targetSlotKey === '__all__' || ps?.targetSlotKey === slotKey);

        applyMaterialConfigToRuntime(
          entry,
          cfg,
          textureCacheRef.current,
          appliesPaintHere ? activePaintTex : null
        );
      }

      applyWireframeRecursive(modelHolder, settingsRef.current.wireframe);
      requestRender();
    };

    runtimeRef.current = {
      scene,
      camera,
      renderer,
      controls,
      keyLight,
      hemiLight,
      rimLight,
      gridHelper,
      shadowPlane,
      modelHolder,
      discoveredMaterials: [],
      mixer: null,
      clips: [],
      activeAction: null,
      envMapTexture,
      defaultCamPos,
      defaultTarget,
      isSoftwareGl,
      requestRender,
      applyVisualSettings,
      applyAllMaterials,
      syncAnimationPlayback,
      resetCamera,
    };

    controls.addEventListener('change', requestRender);

    // 3D Raycast Texture Painting Pointer Pipeline
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let activeStrokePointerId: number | null = null;
    let lastPaintUvPx: { x: number; y: number } | null = null;
    let lastNoUvToastMs = 0;

    const drawUvPoint = (
      uv: THREE.Vector2,
      prevPx: { x: number; y: number } | null,
      ps: StudioPaintSessionProps
    ): { x: number; y: number } | null => {
      const canvas = ps.paintCanvas;
      if (!canvas) return null;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      const u = ((uv.x % 1) + 1) % 1;
      const v = ((uv.y % 1) + 1) % 1;
      const x = u * canvas.width;
      const y = (1 - v) * canvas.height;

      const radius = Math.max(1, ps.size * 0.5);
      ctx.save();

      if (ps.tool === 'eraser') {
        if (ps.paintBaseCanvas) {
          // Restore from underlying base image snapshot smoothly inside circular clip
          const steps = prevPx
            ? Math.max(1, Math.ceil(Math.hypot(x - prevPx.x, y - prevPx.y) / Math.max(1, radius * 0.35)))
            : 1;
          for (let s = 0; s <= steps; s++) {
            const t = steps === 0 ? 1 : s / steps;
            const ix = prevPx ? prevPx.x + (x - prevPx.x) * t : x;
            const iy = prevPx ? prevPx.y + (y - prevPx.y) * t : y;
            ctx.save();
            ctx.globalAlpha = ps.opacity;
            ctx.beginPath();
            ctx.arc(ix, iy, radius, 0, Math.PI * 2);
            ctx.clip();
            ctx.drawImage(ps.paintBaseCanvas, 0, 0, canvas.width, canvas.height);
            ctx.restore();
          }
        } else {
          ctx.globalCompositeOperation = 'destination-out';
          ctx.globalAlpha = ps.opacity;
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.globalAlpha = ps.opacity;
        ctx.strokeStyle = ps.color;
        ctx.fillStyle = ps.color;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = ps.size;

        if (prevPx && Math.hypot(x - prevPx.x, y - prevPx.y) < canvas.width * 0.35) {
          ctx.beginPath();
          ctx.moveTo(prevPx.x, prevPx.y);
          ctx.lineTo(x, y);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
      return { x, y };
    };

    const hitPaintableMesh = (clientX: number, clientY: number, ps: StudioPaintSessionProps) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const intersects = raycaster.intersectObjects(modelHolder.children, true);
      for (const hit of intersects) {
        const mesh = hit.object as THREE.Mesh;
        if (!mesh.isMesh) continue;
        if (ps.targetSlotKey !== '__all__') {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const matchesSlot = mats.some((m) => m.userData?._voidhubSlotKey === ps.targetSlotKey);
          if (!matchesSlot) continue;
        }
        return hit;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      const ps = materialStateRef.current.paintSession;
      if (!ps?.enabled || !ps.paintActive || !ps.paintCanvas) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;

      const hit = hitPaintableMesh(e.clientX, e.clientY, ps);
      if (!hit) return;

      if (!hit.uv) {
        const now = Date.now();
        if (now - lastNoUvToastMs > 2500) {
          lastNoUvToastMs = now;
          ps.onNoUvHit?.();
        }
        return;
      }

      activeStrokePointerId = e.pointerId;
      controls.enabled = false;
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture issues on synthetic pointers
      }

      lastPaintUvPx = drawUvPoint(hit.uv, null, ps);
      if (paintCanvasTexRef.current) {
        paintCanvasTexRef.current.tex.needsUpdate = true;
      }
      ps.onCanvasMutated?.();
      requestRender();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (activeStrokePointerId !== e.pointerId) return;
      const ps = materialStateRef.current.paintSession;
      if (!ps?.enabled || !ps.paintActive || !ps.paintCanvas) return;

      const hit = hitPaintableMesh(e.clientX, e.clientY, ps);
      if (!hit || !hit.uv) {
        lastPaintUvPx = null;
        return;
      }

      lastPaintUvPx = drawUvPoint(hit.uv, lastPaintUvPx, ps);
      if (paintCanvasTexRef.current) {
        paintCanvasTexRef.current.tex.needsUpdate = true;
      }
      ps.onCanvasMutated?.();
      requestRender();
    };

    const finishPaintStroke = (e: PointerEvent) => {
      if (activeStrokePointerId !== e.pointerId) return;
      activeStrokePointerId = null;
      lastPaintUvPx = null;
      controls.enabled = true;
      try {
        if (renderer.domElement.hasPointerCapture(e.pointerId)) {
          renderer.domElement.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore capture cleanup
      }
      materialStateRef.current.paintSession?.onStrokeEnd?.();
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', finishPaintStroke);
    renderer.domElement.addEventListener('pointercancel', finishPaintStroke);

    const resizeObserver = new ResizeObserver((entries) => {
      if (disposed) return;
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(240, Math.floor(entry.contentRect.width));
      const h = Math.max(240, Math.floor(entry.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    applyVisualSettings();
    requestRender();

    return () => {
      disposed = true;
      continuousLoopRunning = false;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', finishPaintStroke);
      renderer.domElement.removeEventListener('pointercancel', finishPaintStroke);
      controls.removeEventListener('change', requestRender);
      controls.dispose();

      if (runtimeRef.current?.mixer) {
        runtimeRef.current.mixer.stopAllAction();
      }
      disposeObjectSubtree(modelHolder);
      disposeObjectSubtree(gridHelper);
      disposeObjectSubtree(shadowPlane);
      textureCacheRef.current.forEach((tex) => tex.dispose());
      textureCacheRef.current.clear();
      paintCanvasTexRef.current?.tex.dispose();
      paintCanvasTexRef.current = null;
      contactTex.dispose();
      envMapTexture?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      runtimeRef.current = null;
    };
  }, []);

  // 2. Load selected model (Built-in Procedural OR Private IndexedDB GLB/GLTF)
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;

    let cancelled = false;

    const clearCurrentModel = () => {
      if (rt.mixer) {
        rt.mixer.stopAllAction();
        rt.mixer.uncacheRoot(rt.modelHolder);
        rt.mixer = null;
      }
      rt.activeAction = null;
      rt.clips = [];
      while (rt.modelHolder.children.length > 0) {
        const child = rt.modelHolder.children[0];
        rt.modelHolder.remove(child);
        disposeObjectSubtree(child);
      }
    };

    const mountLoadedScene = (
      loadedRoot: THREE.Object3D,
      clips: THREE.AnimationClip[],
      generator?: string
    ) => {
      if (cancelled) {
        disposeObjectSubtree(loadedRoot);
        return;
      }

      clearCurrentModel();

      // Ensure shadows + bounding fit
      loadedRoot.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(loadedRoot);
      const rawSize = new THREE.Vector3();
      const rawCenter = new THREE.Vector3();
      rawBox.getSize(rawSize);
      rawBox.getCenter(rawCenter);

      const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.001);
      const targetScale = 2.6 / maxDim;
      loadedRoot.scale.multiplyScalar(targetScale);

      loadedRoot.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(loadedRoot);
      const scaledCenter = new THREE.Vector3();
      const scaledSize = new THREE.Vector3();
      scaledBox.getCenter(scaledCenter);
      scaledBox.getSize(scaledSize);

      // Center X/Z at 0 and sit bottom flush at Y=0
      loadedRoot.position.x -= scaledCenter.x;
      loadedRoot.position.z -= scaledCenter.z;
      loadedRoot.position.y -= scaledBox.min.y;

      loadedRoot.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = !rt.isSoftwareGl;
          mesh.receiveShadow = !rt.isSoftwareGl;
        }
      });

      rt.modelHolder.add(loadedRoot);
      rt.clips = clips;

      if (clips.length > 0) {
        rt.mixer = new THREE.AnimationMixer(loadedRoot);
      }

      // Discover PBR material slots & real UV coordinates
      const discovered = discoverModelMaterialSlots(loadedRoot);
      rt.discoveredMaterials = discovered;

      // Compute clean inspection framing
      const targetY = Math.max(0.35, scaledSize.y * 0.48);
      const radius = Math.max(1.1, Math.hypot(scaledSize.x, scaledSize.y, scaledSize.z) * 0.65);
      rt.defaultTarget.set(0, targetY, 0);
      rt.defaultCamPos.set(radius * 1.45, targetY + radius * 0.72, radius * 1.75);
      rt.resetCamera();

      // Adjust contact shadow scale subtly to object footprint
      const footprint = Math.max(1.2, Math.min(4.8, Math.max(scaledSize.x, scaledSize.z) * 1.45));
      rt.shadowPlane.scale.setScalar(footprint / 2.6);

      const stats = inspectLoadedModel(loadedRoot, clips, generator);
      const clipInfos: StudioAnimationClipInfo[] = clips.map((c, idx) => ({
        name: c.name || `Animation ${idx + 1}`,
        duration: Number(c.duration.toFixed(2)),
      }));

      rt.applyVisualSettings();
      rt.syncAnimationPlayback();
      rt.applyAllMaterials();

      if (!rt.isSoftwareGl) {
        try {
          rt.renderer.compile(rt.scene, rt.camera);
        } catch {
          // Ignore shader compile hints on complex custom materials
        }
      }

      callbacksRef.current.onError(null);
      callbacksRef.current.onLoadingProgress(null, '');
      callbacksRef.current.onMaterialsDiscovered?.(discovered.map((d) => d.slot));
      callbacksRef.current.onModelAnalyzed(stats, clipInfos);
    };

    const loadSelected = async () => {
      callbacksRef.current.onError(null);

      if (model.source === 'builtin') {
        callbacksRef.current.onLoadingProgress(65, `Building ${model.name}…`);
        const built = buildBuiltinStudioModel(model.presetId || 'void-r15-rig');
        mountLoadedScene(built.root, built.animations, 'VOIDHUB Procedural Studio');
        return;
      }

      callbacksRef.current.onLoadingProgress(15, `Reading ${model.name} from private storage…`);
      const stored = await loadPrivateModelBinary(model.id);
      if (cancelled) return;

      if (!stored) {
        clearCurrentModel();
        callbacksRef.current.onLoadingProgress(null, '');
        callbacksRef.current.onModelAnalyzed(
          {
            meshCount: 0,
            materialCount: 0,
            triangleCount: 0,
            vertexCount: 0,
            animationCount: 0,
            dimensions: { width: 0, height: 0, depth: 0 },
          },
          []
        );
        callbacksRef.current.onError(
          `Private model data for "${model.name}" could not be found in browser storage. Re-import the .glb or .gltf file.`
        );
        rt.requestRender();
        return;
      }

      callbacksRef.current.onLoadingProgress(55, `Parsing ${stored.format.toUpperCase()} geometry…`);

      const loader = new GLTFLoader();
      const dracoLoader = new DRACOLoader();
      const basePath = import.meta.env.BASE_URL || '/';
      dracoLoader.setDecoderPath(`${basePath}draco/`);
      loader.setDRACOLoader(dracoLoader);

      try {
        const gltf = await new Promise<{
          scene: THREE.Group;
          animations: THREE.AnimationClip[];
          asset?: { generator?: string };
        }>((resolve, reject) => {
          loader.parse(
            stored.buffer,
            '',
            (parsed) => resolve(parsed),
            (err) => reject(err)
          );
        });

        if (cancelled) {
          disposeObjectSubtree(gltf.scene);
          return;
        }

        callbacksRef.current.onLoadingProgress(95, 'Preparing PBR shaders…');
        mountLoadedScene(
          gltf.scene,
          gltf.animations || [],
          gltf.asset?.generator || `${stored.format.toUpperCase()} Import`
        );
      } catch (err) {
        if (!cancelled) {
          clearCurrentModel();
          callbacksRef.current.onLoadingProgress(null, '');
          const reason =
            err instanceof Error ? err.message : 'Unable to parse 3D model structure.';
          callbacksRef.current.onError(
            `Failed to load "${model.name}": ${reason}`
          );
          rt.requestRender();
        }
      } finally {
        dracoLoader.dispose();
      }
    };

    void loadSelected();

    return () => {
      cancelled = true;
    };
  }, [model.id, model.source, model.presetId, model.name, model.updatedAt]);

  // 3. Apply visual lighting / environment / background / grid / wireframe reactively
  useEffect(() => {
    runtimeRef.current?.applyVisualSettings();
  }, [environmentPreset, backgroundColor, lightIntensity, showGrid, wireframe]);

  // 4. Sync animation clip / play-pause / speed
  useEffect(() => {
    runtimeRef.current?.syncAnimationPlayback();
  }, [selectedClipIndex, isAnimating, playbackSpeed]);

  // 5. Camera Reset trigger
  useEffect(() => {
    if (resetCameraTrigger > 0) {
      runtimeRef.current?.resetCamera();
    }
  }, [resetCameraTrigger]);

  // 6. Sync imported textures cache (dispose deleted textures, load assigned ones lazily)
  useEffect(() => {
    let cancelled = false;
    const validIds = new Set(textures.map((t) => t.id));

    // Dispose removed textures from cache
    for (const [id, tex] of textureCacheRef.current.entries()) {
      if (!validIds.has(id)) {
        tex.dispose();
        textureCacheRef.current.delete(id);
      }
    }

    // Collect referenced texture IDs across current material configs
    const neededIds = new Set<string>();
    Object.values(materialConfigs).forEach((cfg) => {
      Object.values(cfg.maps).forEach((id) => {
        if (typeof id === 'string' && validIds.has(id)) {
          neededIds.add(id);
        }
      });
    });

    const missingIds = Array.from(neededIds).filter(
      (id) => !textureCacheRef.current.has(id) && !textureLoadingRef.current.has(id)
    );

    if (missingIds.length > 0) {
      Promise.all(
        missingIds.map(async (id) => {
          textureLoadingRef.current.add(id);
          try {
            const img = await loadTextureAsImageElement(id);
            if (!cancelled && img) {
              const tex = createThreeTextureFromImage(img);
              textureCacheRef.current.set(id, tex);
            }
          } catch {
            // Ignore unreadable cached texture
          } finally {
            textureLoadingRef.current.delete(id);
          }
        })
      ).then(() => {
        if (!cancelled) {
          runtimeRef.current?.applyAllMaterials();
        }
      });
    }

    runtimeRef.current?.applyAllMaterials();

    return () => {
      cancelled = true;
    };
  }, [
    textures,
    materialConfigs,
    paintSession?.paintActive,
    paintSession?.targetSlotKey,
    paintSession?.paintCanvas,
    paintSession?.paintRevision,
  ]);

  return (
    <div
      ref={mountRef}
      className={`h-full w-full select-none ${
        paintSession?.enabled && paintSession?.paintActive ? 'cursor-crosshair' : ''
      }`}
      aria-label={`Interactive 3D viewport displaying ${model.name}`}
    />
  );
});

Studio3DViewport.displayName = 'Studio3DViewport';

export default Studio3DViewport;
