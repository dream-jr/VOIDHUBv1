import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Loader2, AlertTriangle } from 'lucide-react';
import type { RunAnimRole, RunCosmeticItem } from '../lib/runTypes';
import { DEFAULT_CHARACTER_ID } from '../lib/runTypes';
import { readCustomRunCharacterBuffer } from '../lib/runStorage';
import {
  loadCustomCharacterFromBuffer,
  type LoadedCustomCharacter,
} from '../lib/runCharacterLoader';
import { buildDefaultVoidKnight, type DefaultHeroHandle } from '../lib/runWorldBuilder';
import { RUN_COSMETICS_CATALOG } from '../lib/runProgression';

interface RunCharacterPreviewProps {
  characterId: string;
  previewBuffer?: ArrayBuffer | null;
  activeClipName?: string | null;
  equippedCosmetics?: Partial<Record<RunCosmeticItem['slot'], string>>;
  onCharacterLoaded?: (info: {
    animationNames: string[];
    animMap: Partial<Record<RunAnimRole, string>>;
    measuredHeight: number;
    triangleCount: number;
  }) => void;
  className?: string;
}

export const RunCharacterPreview: React.FC<RunCharacterPreviewProps> = ({
  characterId,
  previewBuffer = null,
  activeClipName = null,
  equippedCosmetics,
  onCharacterLoaded,
  className = '',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const customHandleRef = useRef<LoadedCustomCharacter | null>(null);
  const defaultHandleRef = useRef<DefaultHeroHandle | null>(null);
  const activeActionRef = useRef<THREE.AnimationAction | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const onLoadedRef = useRef(onCharacterLoaded);
  onLoadedRef.current = onCharacterLoaded;

  const equippedRef = useRef(equippedCosmetics);
  equippedRef.current = equippedCosmetics;

  const activeClipRef = useRef(activeClipName);
  activeClipRef.current = activeClipName;

  // Apply cosmetics live whenever equippedCosmetics changes on default hero
  useEffect(() => {
    if (defaultHandleRef.current && equippedCosmetics) {
      defaultHandleRef.current.applyCosmetics(equippedCosmetics, RUN_COSMETICS_CATALOG);
    }
  }, [equippedCosmetics]);

  // Switch active animation clip on custom model
  useEffect(() => {
    const handle = customHandleRef.current;
    if (!handle || !handle.mixer) return;
    const nextName = activeClipName || handle.animMap.idle || handle.animMap.run || handle.animationNames[0];
    if (!nextName) return;
    const nextAction = handle.actions.get(nextName);
    if (!nextAction) return;
    if (activeActionRef.current && activeActionRef.current !== nextAction) {
      activeActionRef.current.fadeOut(0.2);
    }
    nextAction.reset().fadeIn(0.2).play();
    activeActionRef.current = nextAction;
  }, [activeClipName]);

  // One-time WebGL viewport setup
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      setError('3D preview requires WebGL, which is unavailable on this browser.');
      return;
    }

    const w = Math.max(200, container.clientWidth);
    const h = Math.max(200, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 40);
    camera.position.set(2.1, 1.85, -3.5);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 1.8;
    controls.maxDistance = 7.5;
    controls.target.set(0, 0.95, 0);
    controls.maxPolarAngle = Math.PI * 0.52;
    controls.update();

    // Lighting
    const hemi = new THREE.HemisphereLight(0xc4b5fd, 0x1e1b4b, 0.9);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff1d6, 2.2);
    key.position.set(3, 5, -3);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x8b5cf6, 1.1);
    rim.position.set(-3, 2.5, 4);
    scene.add(rim);

    // Subtle enchanted pedestal disk
    const pedGeo = new THREE.CylinderGeometry(1.15, 1.28, 0.16, 28);
    const pedMat = new THREE.MeshStandardMaterial({
      color: 0x201936,
      roughness: 0.72,
      metalness: 0.25,
    });
    const ped = new THREE.Mesh(pedGeo, pedMat);
    ped.position.y = -0.08;
    scene.add(ped);

    const ringGeo = new THREE.RingGeometry(1.06, 1.16, 36);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.7,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = 0.01;
    scene.add(ring);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nw = Math.max(120, Math.floor(entry.contentRect.width));
        const nh = Math.max(120, Math.floor(entry.contentRect.height));
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
      }
    });
    resizeObserver.observe(container);

    let rafId = 0;
    const clock = new THREE.Clock();
    const tick = () => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, clock.getDelta());
      const t = clock.elapsedTime;
      if (customHandleRef.current?.mixer) {
        customHandleRef.current.mixer.update(dt);
      }
      if (defaultHandleRef.current) {
        const hHero = defaultHandleRef.current;
        hHero.bodyGroup.position.y = Math.sin(t * 2.2) * 0.025;
        hHero.cloak.rotation.x = 0.22 + Math.sin(t * 3.1) * 0.08;
        hHero.auraRing.rotation.z = t * 0.8;
        hHero.crownGroup.position.y = Math.sin(t * 2.6) * 0.03;
      }
      controls.update();
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.dispose();
      if (customHandleRef.current) {
        scene.remove(customHandleRef.current.root);
        customHandleRef.current.dispose();
        customHandleRef.current = null;
      }
      if (defaultHandleRef.current) {
        scene.remove(defaultHandleRef.current.root);
        defaultHandleRef.current.dispose();
        defaultHandleRef.current = null;
      }
      pedGeo.dispose();
      pedMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
    };
  }, []);

  // Load selected character model whenever characterId or previewBuffer changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    let cancelled = false;

    const clearCurrent = () => {
      activeActionRef.current = null;
      if (customHandleRef.current) {
        scene.remove(customHandleRef.current.root);
        customHandleRef.current.dispose();
        customHandleRef.current = null;
      }
      if (defaultHandleRef.current) {
        scene.remove(defaultHandleRef.current.root);
        defaultHandleRef.current.dispose();
        defaultHandleRef.current = null;
      }
    };

    const runLoad = async () => {
      setError(null);
      if (!previewBuffer && (!characterId || characterId === DEFAULT_CHARACTER_ID)) {
        clearCurrent();
        const hero = buildDefaultVoidKnight();
        if (equippedRef.current) {
          hero.applyCosmetics(equippedRef.current, RUN_COSMETICS_CATALOG);
        }
        scene.add(hero.root);
        defaultHandleRef.current = hero;
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        let buf = previewBuffer;
        if (!buf) {
          const rec = await readCustomRunCharacterBuffer(characterId);
          if (!rec) {
            throw new Error('Saved character file could not be found in local storage.');
          }
          buf = rec.buffer;
        }
        const loaded = await loadCustomCharacterFromBuffer(buf, {
          castShadow: false,
          maxAnisotropy: 4,
        });
        if (cancelled) {
          loaded.dispose();
          return;
        }
        clearCurrent();
        scene.add(loaded.root);
        customHandleRef.current = loaded;

        const firstClip =
          activeClipRef.current ||
          loaded.animMap.idle ||
          loaded.animMap.run ||
          loaded.animationNames[0];
        if (firstClip && loaded.actions.has(firstClip)) {
          const act = loaded.actions.get(firstClip)!;
          act.reset().play();
          activeActionRef.current = act;
        }

        onLoadedRef.current?.({
          animationNames: loaded.animationNames,
          animMap: loaded.animMap,
          measuredHeight: loaded.measuredHeight,
          triangleCount: loaded.triangleCount,
        });
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load 3D character preview.');
          clearCurrent();
          const fallback = buildDefaultVoidKnight();
          scene.add(fallback.root);
          defaultHandleRef.current = fallback;
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void runLoad();
    return () => {
      cancelled = true;
    };
  }, [characterId, previewBuffer]);

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-[var(--vh-border)] bg-[radial-gradient(circle_at_50%_40%,rgba(124,58,237,0.22),rgba(10,7,20,0.95)_75%)] ${className}`}
    >
      <div ref={mountRef} className="h-full w-full touch-none" />
      {loading && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#090612]/70 text-xs text-purple-200">
          <Loader2 className="h-5 w-5 animate-spin text-purple-400" />
          <span>Loading 3D character…</span>
        </div>
      )}
      {error && (
        <div className="absolute inset-x-3 bottom-3 flex items-start gap-2 rounded-xl border border-amber-500/40 bg-[#1a1026]/95 px-3 py-2 text-[11px] text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>{error}</span>
        </div>
      )}
      <div className="pointer-events-none absolute left-3 top-2.5 text-[10px] font-medium tracking-wide text-purple-200/75 uppercase">
        Drag to rotate • Pinch/scroll to zoom
      </div>
    </div>
  );
};

export default RunCharacterPreview;
