import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  RunAnimRole,
  RunCollectibleKind,
  RunCosmeticItem,
  RunCustomCharacterMeta,
  RunHudSnapshot,
  RunObstacleKind,
  RunPowerUpType,
  RunScreenMode,
  RunSettings,
  RunSummary,
} from '../lib/runTypes';
import { DEFAULT_CHARACTER_ID } from '../lib/runTypes';
import { readCustomRunCharacterBuffer } from '../lib/runStorage';
import {
  loadCustomCharacterFromBuffer,
  type LoadedCustomCharacter,
} from '../lib/runCharacterLoader';
import {
  CHUNK_LENGTH,
  KINGDOM_BIOMES,
  buildCollectibleMesh,
  buildDefaultVoidKnight,
  buildObstacleMesh,
  buildPowerUpMesh,
  buildTrackChunk,
  createDistantKingdomBackdrop,
  createFantasySkyDome,
  createSharedRunMaterials,
  getObstacleHitbox,
  type DefaultHeroHandle,
} from '../lib/runWorldBuilder';
import { LANE_WIDTH, generateFairLanePattern } from '../lib/runSpawner';
import { RUN_COSMETICS_CATALOG } from '../lib/runProgression';
import { runAudio } from '../lib/runAudio';

export interface VoidHubRunHandle {
  moveLeft: () => void;
  moveRight: () => void;
  jump: () => void;
  slide: () => void;
  restart: () => void;
}

interface VoidHubRunViewportProps {
  mode: RunScreenMode;
  settings: RunSettings;
  selectedCharacterId: string;
  customCharacterMeta?: RunCustomCharacterMeta | null;
  equippedCosmetics: Partial<Record<RunCosmeticItem['slot'], string>>;
  previousBestScore: number;
  onHudUpdate: (hud: RunHudSnapshot) => void;
  onGameOver: (summary: RunSummary) => void;
  onPauseRequest: () => void;
  onLoadStatus?: (status: { loading: boolean; error: string | null }) => void;
}

const GRAVITY = -36;
const JUMP_VELOCITY = 13.8;
const SLIDE_DURATION = 0.68;
const BASE_SPEED = 16.5;
const MAX_SPEED = 36;
const SPEED_ACCEL_PER_SEC = 0.34;
const POWERUP_DURATION = 8.5;
const CHUNK_COUNT = 7;

interface ActiveObstacle {
  mesh: THREE.Group;
  kind: RunObstacleKind;
  lane: -1 | 0 | 1;
  worldZ: number;
  smashed: boolean;
}

interface ActiveCollectible {
  mesh: THREE.Group;
  kind: RunCollectibleKind;
  baseX: number;
  baseY: number;
  worldZ: number;
  collected: boolean;
  phase: number;
}

interface ActivePowerUp {
  mesh: THREE.Group;
  type: RunPowerUpType;
  lane: -1 | 0 | 1;
  worldZ: number;
  collected: boolean;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

export const VoidHubRunViewport = React.forwardRef<VoidHubRunHandle, VoidHubRunViewportProps>(
  (
    {
      mode,
      settings,
      selectedCharacterId,
      customCharacterMeta,
      equippedCosmetics,
      previousBestScore,
      onHudUpdate,
      onGameOver,
      onPauseRequest,
      onLoadStatus,
    },
    ref
  ) => {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [contextLost, setContextLost] = useState(false);

    // Keep latest props accessible inside the isolated rAF loop without re-mounting WebGL
    const modeRef = useRef(mode);
    modeRef.current = mode;
    const settingsRef = useRef(settings);
    settingsRef.current = settings;
    const cosmeticsRef = useRef(equippedCosmetics);
    cosmeticsRef.current = equippedCosmetics;
    const prevBestRef = useRef(previousBestScore);
    prevBestRef.current = previousBestScore;
    const onHudRef = useRef(onHudUpdate);
    onHudRef.current = onHudUpdate;
    const onGameOverRef = useRef(onGameOver);
    onGameOverRef.current = onGameOver;
    const onPauseRef = useRef(onPauseRequest);
    onPauseRef.current = onPauseRequest;
    const onLoadStatusRef = useRef(onLoadStatus);
    onLoadStatusRef.current = onLoadStatus;

    // Player character handles
    const defaultHeroRef = useRef<DefaultHeroHandle | null>(null);
    const customHeroRef = useRef<LoadedCustomCharacter | null>(null);
    const playerContainerRef = useRef<THREE.Group | null>(null);
    const customAnimRoleRef = useRef<RunAnimRole>('idle');
    const activeActionRef = useRef<THREE.AnimationAction | null>(null);

    // Actions bridge exposed via ref & touch/keyboard
    const actionsRef = useRef<{
      moveLeft: () => void;
      moveRight: () => void;
      jump: () => void;
      slide: () => void;
      restart: () => void;
    }>({
      moveLeft: () => {},
      moveRight: () => {},
      jump: () => {},
      slide: () => {},
      restart: () => {},
    });

    useImperativeHandle(ref, () => ({
      moveLeft: () => actionsRef.current.moveLeft(),
      moveRight: () => actionsRef.current.moveRight(),
      jump: () => actionsRef.current.jump(),
      slide: () => actionsRef.current.slide(),
      restart: () => actionsRef.current.restart(),
    }));

    // Update default hero cosmetics live
    useEffect(() => {
      if (defaultHeroRef.current) {
        defaultHeroRef.current.applyCosmetics(equippedCosmetics, RUN_COSMETICS_CATALOG);
      }
    }, [equippedCosmetics]);

    // Update audio engine whenever settings change
    useEffect(() => {
      runAudio.configure({
        musicEnabled: settings.musicEnabled,
        sfxEnabled: settings.sfxEnabled,
        musicVolume: settings.musicVolume,
        sfxVolume: settings.sfxVolume,
      });
      if (mode === 'playing' && settings.musicEnabled) {
        runAudio.startMusic();
      } else {
        runAudio.stopMusic();
      }
    }, [
      mode,
      settings.musicEnabled,
      settings.sfxEnabled,
      settings.musicVolume,
      settings.sfxVolume,
    ]);

    // Swap custom GLB/GLTF character dynamically into playerContainer
    useEffect(() => {
      const container = playerContainerRef.current;
      if (!container) return;
      let cancelled = false;

      const clearCharacter = () => {
        activeActionRef.current = null;
        if (customHeroRef.current) {
          container.remove(customHeroRef.current.root);
          customHeroRef.current.dispose();
          customHeroRef.current = null;
        }
        if (defaultHeroRef.current) {
          container.remove(defaultHeroRef.current.root);
          defaultHeroRef.current.dispose();
          defaultHeroRef.current = null;
        }
      };

      const mountCharacter = async () => {
        if (!selectedCharacterId || selectedCharacterId === DEFAULT_CHARACTER_ID) {
          clearCharacter();
          const hero = buildDefaultVoidKnight();
          hero.applyCosmetics(cosmeticsRef.current, RUN_COSMETICS_CATALOG);
          container.add(hero.root);
          defaultHeroRef.current = hero;
          onLoadStatusRef.current?.({ loading: false, error: null });
          return;
        }

        onLoadStatusRef.current?.({ loading: true, error: null });
        try {
          const rec = await readCustomRunCharacterBuffer(selectedCharacterId);
          if (!rec) {
            throw new Error('Selected custom character was removed from local storage.');
          }
          const loaded = await loadCustomCharacterFromBuffer(rec.buffer, {
            overrideAnimMap: customCharacterMeta?.animMap,
            castShadow: settingsRef.current.graphicsQuality !== 'low',
            maxAnisotropy: settingsRef.current.graphicsQuality === 'high' ? 8 : 4,
          });
          if (cancelled) {
            loaded.dispose();
            return;
          }
          clearCharacter();
          container.add(loaded.root);
          customHeroRef.current = loaded;
          customAnimRoleRef.current = 'idle';
          onLoadStatusRef.current?.({ loading: false, error: null });
        } catch (err) {
          if (!cancelled) {
            clearCharacter();
            const fallback = buildDefaultVoidKnight();
            fallback.applyCosmetics(cosmeticsRef.current, RUN_COSMETICS_CATALOG);
            container.add(fallback.root);
            defaultHeroRef.current = fallback;
            onLoadStatusRef.current?.({
              loading: false,
              error: err instanceof Error ? err.message : 'Failed to load custom character.',
            });
          }
        }
      };

      void mountCharacter();
      return () => {
        cancelled = true;
      };
    }, [selectedCharacterId, customCharacterMeta?.animMap]);

    // Main isolated Three.js engine mount
    useEffect(() => {
      const mount = mountRef.current;
      if (!mount) return;

      const renderer = new THREE.WebGLRenderer({
        antialias: settingsRef.current.graphicsQuality !== 'low',
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;

      const gl = renderer.getContext();
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      const gpuRenderer = debugInfo ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)) : '';
      const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuRenderer);

      const applyQualitySettings = () => {
        const q = settingsRef.current.graphicsQuality;
        const maxDpr = isSoftwareGl ? 1 : q === 'high' ? 2 : q === 'medium' ? 1.5 : 1;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
        renderer.shadowMap.enabled = !isSoftwareGl && q !== 'low';
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      };
      applyQualitySettings();

      const w = Math.max(240, mount.clientWidth);
      const h = Math.max(240, mount.clientHeight);
      renderer.setSize(w, h);
      mount.appendChild(renderer.domElement);

      const onLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const onRestored = () => {
        setContextLost(false);
      };
      renderer.domElement.addEventListener('webglcontextlost', onLost);
      renderer.domElement.addEventListener('webglcontextrestored', onRestored);

      const scene = new THREE.Scene();
      const fog = new THREE.FogExp2(KINGDOM_BIOMES[0].fogColor, 0.0115);
      scene.fog = fog;
      scene.background = new THREE.Color(KINGDOM_BIOMES[0].skyTop);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;

      const camera = new THREE.PerspectiveCamera(62, w / h, 0.15, 240);
      camera.position.set(0, 4.4, 7.6);
      camera.lookAt(0, 1.5, -10);

      // Lighting
      const hemi = new THREE.HemisphereLight(0xc4b5fd, 0x16122c, 0.85);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xffe8cc, 2.0);
      keyLight.position.set(9, 16, 10);
      keyLight.castShadow = !isSoftwareGl && settingsRef.current.graphicsQuality !== 'low';
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 45;
      keyLight.shadow.camera.left = -12;
      keyLight.shadow.camera.right = 12;
      keyLight.shadow.camera.top = 14;
      keyLight.shadow.camera.bottom = -12;
      keyLight.shadow.bias = -0.001;
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0x8b5cf6, 0.95);
      rimLight.position.set(-10, 6, -12);
      scene.add(rimLight);

      // Shared materials & Fantasy Kingdom backdrop
      const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), isSoftwareGl ? 1 : 4);
      const mats = createSharedRunMaterials(maxAniso);
      const skyDome = createFantasySkyDome();
      scene.add(skyDome.mesh);
      const backdrop = createDistantKingdomBackdrop(mats);
      scene.add(backdrop.group);

      // Player group + fallback default shield bubble for custom models
      const playerGroup = new THREE.Group();
      playerGroup.position.set(0, 0, 0);
      scene.add(playerGroup);
      playerContainerRef.current = playerGroup;

      const externalShieldGeo = new THREE.IcosahedronGeometry(1.18, 1);
      const externalShieldMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        wireframe: true,
        transparent: true,
        opacity: 0.42,
      });
      const externalShield = new THREE.Mesh(externalShieldGeo, externalShieldMat);
      externalShield.position.y = 0.96;
      externalShield.visible = false;
      playerGroup.add(externalShield);

      // Mount initial default character immediately so frame 1 is never empty
      const initialHero = buildDefaultVoidKnight();
      initialHero.applyCosmetics(cosmeticsRef.current, RUN_COSMETICS_CATALOG);
      playerGroup.add(initialHero.root);
      defaultHeroRef.current = initialHero;

      // Ambient floating mana fireflies
      const fireflyCount = settingsRef.current.graphicsQuality === 'low' ? 45 : 110;
      const fireflyPositions = new Float32Array(fireflyCount * 3);
      for (let i = 0; i < fireflyCount; i++) {
        fireflyPositions[i * 3] = (Math.random() - 0.5) * 28;
        fireflyPositions[i * 3 + 1] = 0.8 + Math.random() * 7.5;
        fireflyPositions[i * 3 + 2] = -Math.random() * 95 + 10;
      }
      const fireflyGeo = new THREE.BufferGeometry();
      fireflyGeo.setAttribute('position', new THREE.BufferAttribute(fireflyPositions, 3));
      const fireflyMat = new THREE.PointsMaterial({
        color: 0xd8b4fe,
        size: 0.24,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      });
      const fireflies = new THREE.Points(fireflyGeo, fireflyMat);
      scene.add(fireflies);

      // Burst particle pool for coin/power-up/shield shatter juice
      const burstGeo = new THREE.OctahedronGeometry(0.16, 0);
      const burstMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      const bursts: BurstParticle[] = [];
      const spawnBurst = (x: number, y: number, z: number, colorHex: number, count = 7) => {
        for (let i = 0; i < count; i++) {
          const mat = burstMat.clone();
          mat.color.setHex(colorHex);
          const m = new THREE.Mesh(burstGeo, mat);
          m.position.set(x, y, z);
          scene.add(m);
          const angle = Math.random() * Math.PI * 2;
          const spd = 2.2 + Math.random() * 4.5;
          bursts.push({
            mesh: m,
            vx: Math.cos(angle) * spd,
            vy: 2.2 + Math.random() * 4.2,
            vz: Math.sin(angle) * spd,
            life: 0.45,
            maxLife: 0.45,
          });
        }
      };

      // Pooled track chunks
      const variants: Array<'forest' | 'bridge' | 'citadel'> = [
        'forest',
        'forest',
        'bridge',
        'citadel',
        'forest',
        'bridge',
        'citadel',
      ];
      const chunks: THREE.Group[] = [];
      for (let i = 0; i < CHUNK_COUNT; i++) {
        const chunk = buildTrackChunk(mats, variants[i % variants.length], i + 1);
        chunk.position.z = -i * CHUNK_LENGTH;
        scene.add(chunk);
        chunks.push(chunk);
      }

      // Dynamic active entities
      const entitiesGroup = new THREE.Group();
      scene.add(entitiesGroup);
      let activeObstacles: ActiveObstacle[] = [];
      let activeCollectibles: ActiveCollectible[] = [];
      let activePowerUps: ActivePowerUp[] = [];

      const disposeEntityGroup = (grp: THREE.Object3D) => {
        grp.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (mesh.geometry) {
            mesh.geometry.dispose();
          }
        });
      };

      const clearAllEntities = () => {
        for (const o of activeObstacles) {
          entitiesGroup.remove(o.mesh);
          disposeEntityGroup(o.mesh);
        }
        for (const c of activeCollectibles) {
          entitiesGroup.remove(c.mesh);
          disposeEntityGroup(c.mesh);
        }
        for (const p of activePowerUps) {
          entitiesGroup.remove(p.mesh);
          disposeEntityGroup(p.mesh);
        }
        activeObstacles = [];
        activeCollectibles = [];
        activePowerUps = [];
      };

      // Mutable game state
      let targetLane: -1 | 0 | 1 = 0;
      let currentX = 0;
      let playerY = 0;
      let velY = 0;
      let isGrounded = true;
      let slideTimer = 0;
      let invulnTimer = 0;
      let shakeTimer = 0;

      let speed = BASE_SPEED;
      let maxSpeedReached = BASE_SPEED;
      let distance = 0;
      let score = 0;
      let coins = 0;
      let gems = 0;
      let relics = 0;
      let jumps = 0;
      let slides = 0;
      let powerUpsCount = 0;
      let runElapsed = 0;
      let footstepAccum = 0;
      let footstepAlt = false;
      let chunkSpawnSeq = 0;
      let nextWaveDistance = 18;
      let hudThrottle = 0;
      let biomeIdx = 0;

      const powerTimers: Record<RunPowerUpType, number> = {
        magnet: 0,
        shield: 0,
        boost: 0,
        multiplier: 0,
      };
      let hasShield = false;

      const spawnWaveAtZ = (spawnZ: number) => {
        const pattern = generateFairLanePattern(distance, chunkSpawnSeq);
        chunkSpawnSeq++;

        for (const obs of pattern.obstacles) {
          const mesh = buildObstacleMesh(obs.kind, mats);
          const worldZ = spawnZ + (obs.zOffset ?? 0);
          mesh.position.set(obs.lane * LANE_WIDTH, 0, worldZ);
          entitiesGroup.add(mesh);
          activeObstacles.push({
            mesh,
            kind: obs.kind,
            lane: obs.lane,
            worldZ,
            smashed: false,
          });
        }

        for (let i = 0; i < pattern.collectibles.length; i++) {
          const col = pattern.collectibles[i];
          const mesh = buildCollectibleMesh(col.kind, mats);
          const worldZ = spawnZ + col.zOffset;
          const baseX = col.lane * LANE_WIDTH;
          mesh.position.set(baseX, col.yOffset, worldZ);
          entitiesGroup.add(mesh);
          activeCollectibles.push({
            mesh,
            kind: col.kind,
            baseX,
            baseY: col.yOffset,
            worldZ,
            collected: false,
            phase: i * 0.7,
          });
        }

        if (pattern.powerUp) {
          const p = pattern.powerUp;
          const mesh = buildPowerUpMesh(p.type, mats);
          const worldZ = spawnZ + p.zOffset;
          mesh.position.set(p.lane * LANE_WIDTH, 1.18, worldZ);
          entitiesGroup.add(mesh);
          activePowerUps.push({
            mesh,
            type: p.type,
            lane: p.lane,
            worldZ,
            collected: false,
          });
        }
      };

      const resetRun = () => {
        clearAllEntities();
        targetLane = 0;
        currentX = 0;
        playerY = 0;
        velY = 0;
        isGrounded = true;
        slideTimer = 0;
        invulnTimer = 0;
        shakeTimer = 0;
        speed = BASE_SPEED;
        maxSpeedReached = BASE_SPEED;
        distance = 0;
        score = 0;
        coins = 0;
        gems = 0;
        relics = 0;
        jumps = 0;
        slides = 0;
        powerUpsCount = 0;
        runElapsed = 0;
        footstepAccum = 0;
        chunkSpawnSeq = 0;
        nextWaveDistance = 16;
        hasShield = false;
        powerTimers.magnet = 0;
        powerTimers.shield = 0;
        powerTimers.boost = 0;
        powerTimers.multiplier = 0;
        playerGroup.position.set(0, 0, 0);
        playerGroup.rotation.set(0, 0, 0);
        playerGroup.scale.set(1, 1, 1);

        for (let i = 0; i < chunks.length; i++) {
          chunks[i].position.z = -i * CHUNK_LENGTH;
        }
        // Pre-seed two welcome waves ahead
        spawnWaveAtZ(-42);
        spawnWaveAtZ(-68);
        onHudRef.current({
          score: 0,
          distance: 0,
          coins: 0,
          gems: 0,
          relics: 0,
          speed: BASE_SPEED,
          multiplier: 1,
          hasShield: false,
          activePowerUps: { magnet: 0, shield: 0, boost: 0, multiplier: 0 },
          biomeName: KINGDOM_BIOMES[0].name,
        });
      };

      resetRun();

      // Player Controls
      const moveLeft = () => {
        if (modeRef.current !== 'playing') return;
        if (targetLane > -1) {
          targetLane = (targetLane - 1) as -1 | 0 | 1;
          runAudio.playLaneSwitch();
        }
      };
      const moveRight = () => {
        if (modeRef.current !== 'playing') return;
        if (targetLane < 1) {
          targetLane = (targetLane + 1) as -1 | 0 | 1;
          runAudio.playLaneSwitch();
        }
      };
      const jump = () => {
        if (modeRef.current !== 'playing') return;
        if (isGrounded) {
          velY = JUMP_VELOCITY;
          isGrounded = false;
          slideTimer = 0;
          jumps++;
          runAudio.playJump();
        }
      };
      const slide = () => {
        if (modeRef.current !== 'playing') return;
        if (!isGrounded) {
          // Fast-drop slam into immediate slide!
          velY = -26;
        }
        slideTimer = SLIDE_DURATION;
        slides++;
        runAudio.playSlide();
      };

      actionsRef.current = {
        moveLeft,
        moveRight,
        jump,
        slide,
        restart: resetRun,
      };

      // Keyboard input
      const onKeyDown = (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (modeRef.current === 'playing') {
          if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
            e.preventDefault();
          }
          if (e.code === 'ArrowLeft' || e.code === 'KeyA') moveLeft();
          else if (e.code === 'ArrowRight' || e.code === 'KeyD') moveRight();
          else if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') jump();
          else if (e.code === 'ArrowDown' || e.code === 'KeyS') slide();
          else if (e.code === 'KeyP' || e.code === 'Escape') onPauseRef.current();
        } else if (modeRef.current === 'paused' && (e.code === 'KeyP' || e.code === 'Escape')) {
          onPauseRef.current();
        }
      };
      window.addEventListener('keydown', onKeyDown);

      // Touch swipe controls (with page scroll prevention during active run)
      let touchStartX = 0;
      let touchStartY = 0;
      let touchActive = false;

      const onTouchStart = (e: TouchEvent) => {
        if (modeRef.current !== 'playing' || e.touches.length === 0) return;
        if (settingsRef.current.controlMode === 'buttons') return;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        touchActive = true;
      };
      const onTouchMove = (e: TouchEvent) => {
        if (modeRef.current === 'playing' && touchActive) {
          e.preventDefault();
        }
      };
      const onTouchEnd = (e: TouchEvent) => {
        if (!touchActive || modeRef.current !== 'playing') return;
        touchActive = false;
        const touch = e.changedTouches[0];
        if (!touch) return;
        const dx = touch.clientX - touchStartX;
        const dy = touch.clientY - touchStartY;
        const threshold = 28;
        if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return;
        if (Math.abs(dx) > Math.abs(dy)) {
          if (dx > 0) moveRight();
          else moveLeft();
        } else {
          if (dy < 0) jump();
          else slide();
        }
      };
      mount.addEventListener('touchstart', onTouchStart, { passive: true });
      mount.addEventListener('touchmove', onTouchMove, { passive: false });
      mount.addEventListener('touchend', onTouchEnd, { passive: true });

      const resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const nw = Math.max(160, Math.floor(entry.contentRect.width));
          const nh = Math.max(160, Math.floor(entry.contentRect.height));
          camera.aspect = nw / nh;
          camera.updateProjectionMatrix();
          renderer.setSize(nw, nh);
        }
      });
      resizeObserver.observe(mount);

      // Animation switcher for uploaded GLB/GLTF characters
      const setCustomRole = (role: RunAnimRole) => {
        const ch = customHeroRef.current;
        if (!ch || !ch.mixer) return;
        if (customAnimRoleRef.current === role && activeActionRef.current) return;
        const clipName =
          ch.animMap[role] ||
          (role === 'run' ? ch.animationNames[0] : ch.animMap.run || ch.animMap.idle);
        if (!clipName) return;
        const action = ch.actions.get(clipName);
        if (!action) return;
        if (activeActionRef.current && activeActionRef.current !== action) {
          activeActionRef.current.fadeOut(0.14);
        }
        action.reset().fadeIn(0.14).play();
        activeActionRef.current = action;
        customAnimRoleRef.current = role;
      };

      // Pre-allocated colors for biome transitions
      const targetFogColor = new THREE.Color();
      const targetTopColor = new THREE.Color();
      const targetHorizonColor = new THREE.Color();

      let disposed = false;
      let rafId = 0;
      let lastTime = performance.now();
      let prevMode: RunScreenMode = modeRef.current;
      let lastQuality = settingsRef.current.graphicsQuality;
      let menuTime = 0;

      const finishRun = (hitReason: RunObstacleKind | null) => {
        if (modeRef.current !== 'playing') return;
        modeRef.current = 'gameover';
        prevMode = 'gameover';
        runAudio.stopMusic();
        const finalScore = Math.round(score);
        const summary: RunSummary = {
          score: finalScore,
          distance: Math.round(distance),
          coins,
          gems,
          relics,
          jumps,
          slides,
          powerUps: powerUpsCount,
          durationSec: Math.round(runElapsed),
          maxSpeed: Number(maxSpeedReached.toFixed(1)),
          isNewBest: finalScore > prevBestRef.current && finalScore > 0,
          previousBest: prevBestRef.current,
          hitReason,
        };
        onGameOverRef.current(summary);
      };

      const renderFrame = (now: number) => {
        if (disposed) return;

        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        if (lastQuality !== settingsRef.current.graphicsQuality) {
          lastQuality = settingsRef.current.graphicsQuality;
          applyQualitySettings();
        }

        const curMode = modeRef.current;
        if (prevMode !== curMode) {
          if (curMode === 'playing' && (prevMode === 'menu' || prevMode === 'gameover')) {
            resetRun();
          }
          prevMode = curMode;
        }

        menuTime += dt;

        // Animate waterfall texture scroll + floating islands + clouds
        if (mats.waterfall.map) {
          mats.waterfall.map.offset.y -= dt * 0.65;
        }
        for (const isl of backdrop.floatingIslands) {
          const baseY = isl.userData.baseY as number;
          const phase = isl.userData.phase as number;
          isl.position.y = baseY + Math.sin(menuTime * 0.8 + phase) * 0.9;
        }
        for (let i = 0; i < backdrop.clouds.length; i++) {
          const c = backdrop.clouds[i];
          c.position.x += dt * (0.45 + (i % 3) * 0.2);
          if (c.position.x > 85) c.position.x = -85;
        }

        if (curMode === 'menu') {
          // Gentle animated kingdom fly-by vista behind Main Menu
          const demoScroll = dt * 6.5;
          for (const ch of chunks) {
            ch.position.z += demoScroll;
            if (ch.position.z > CHUNK_LENGTH) {
              ch.position.z -= CHUNK_LENGTH * CHUNK_COUNT;
            }
          }
          camera.position.set(Math.sin(menuTime * 0.25) * 1.4, 4.1, 7.2);
          camera.lookAt(0, 1.8, -14);
          playerGroup.position.set(0, 0, 0);
          playerGroup.rotation.set(0, 0, 0);
          playerGroup.scale.set(1, 1, 1);

          if (defaultHeroRef.current) {
            const hHero = defaultHeroRef.current;
            hHero.bodyGroup.position.y = Math.sin(menuTime * 2.2) * 0.04;
            hHero.cloak.rotation.x = 0.28 + Math.sin(menuTime * 3.5) * 0.1;
            hHero.auraRing.rotation.z = menuTime * 0.7;
            hHero.shieldBubble.visible = false;
            hHero.leftLeg.rotation.x = 0;
            hHero.rightLeg.rotation.x = 0;
            hHero.leftArm.rotation.x = 0;
            hHero.rightArm.rotation.x = 0;
          } else if (customHeroRef.current) {
            setCustomRole('idle');
            customHeroRef.current.mixer?.update(dt);
          }
          externalShield.visible = false;
        } else if (curMode === 'playing' && !document.hidden) {
          runElapsed += dt;

          // Update active power-ups
          const powerKeys: RunPowerUpType[] = ['magnet', 'shield', 'boost', 'multiplier'];
          for (const k of powerKeys) {
            if (powerTimers[k] > 0) {
              powerTimers[k] = Math.max(0, powerTimers[k] - dt);
            }
          }
          if (invulnTimer > 0) invulnTimer = Math.max(0, invulnTimer - dt);
          if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);

          const isBoosting = powerTimers.boost > 0;
          const mult = powerTimers.multiplier > 0 ? 2 : 1;

          // Progressive running speed curve
          const targetBaseSpeed = Math.min(MAX_SPEED, BASE_SPEED + runElapsed * SPEED_ACCEL_PER_SEC);
          speed = isBoosting ? Math.min(MAX_SPEED + 10, targetBaseSpeed * 1.42) : targetBaseSpeed;
          maxSpeedReached = Math.max(maxSpeedReached, speed);

          const moveZ = speed * dt;
          distance += moveZ * 0.85;
          score += moveZ * (isBoosting ? 2.1 : 1.0) * mult;

          // Smooth biome atmosphere progression every 400m
          const nextBiomeIdx = Math.floor(distance / 400) % KINGDOM_BIOMES.length;
          if (nextBiomeIdx !== biomeIdx) {
            biomeIdx = nextBiomeIdx;
          }
          const b = KINGDOM_BIOMES[biomeIdx];
          targetFogColor.setHex(b.fogColor);
          targetTopColor.setHex(b.skyTop);
          targetHorizonColor.setHex(b.skyHorizon);
          fog.color.lerp(targetFogColor, dt * 0.8);
          (scene.background as THREE.Color).lerp(targetTopColor, dt * 0.8);
          skyDome.material.uniforms.uTopColor.value.lerp(targetTopColor, dt * 0.8);
          skyDome.material.uniforms.uHorizonColor.value.lerp(targetHorizonColor, dt * 0.8);

          // Move track chunks seamlessly
          for (const ch of chunks) {
            ch.position.z += moveZ;
            if (ch.position.z > CHUNK_LENGTH * 1.15) {
              ch.position.z -= CHUNK_LENGTH * CHUNK_COUNT;
            }
          }

          // Spawn next wave at fixed distance intervals
          if (distance >= nextWaveDistance) {
            const gap = Math.max(18.5, 25 - Math.min(6, runElapsed * 0.1));
            spawnWaveAtZ(-98);
            nextWaveDistance = distance + gap * 0.85;
          }

          // Player horizontal lane interpolation with subtle lean
          const targetX = targetLane * LANE_WIDTH;
          const prevX = currentX;
          currentX = THREE.MathUtils.lerp(currentX, targetX, Math.min(1, dt * 13.5));
          const vx = (currentX - prevX) / dt;

          // Jump & gravity
          if (!isGrounded) {
            velY += GRAVITY * dt;
            playerY += velY * dt;
            if (playerY <= 0) {
              playerY = 0;
              velY = 0;
              isGrounded = true;
            }
          }

          // Slide timer
          if (slideTimer > 0) {
            slideTimer = Math.max(0, slideTimer - dt);
          }
          const isSliding = slideTimer > 0;

          // Footstep audio cadence when grounded & not sliding
          if (isGrounded && !isSliding) {
            footstepAccum += dt * (speed / BASE_SPEED);
            if (footstepAccum > 0.28) {
              footstepAccum = 0;
              footstepAlt = !footstepAlt;
              runAudio.playFootstep(footstepAlt);
            }
          }

          // Update player transform
          playerGroup.position.set(currentX, playerY, 0);
          const tiltZ = settingsRef.current.reduceMotion ? 0 : THREE.MathUtils.clamp(-vx * 0.032, -0.26, 0.26);
          playerGroup.rotation.z = tiltZ;

          // Visual animation (Default Knight OR Custom Model)
          if (defaultHeroRef.current) {
            const hHero = defaultHeroRef.current;
            const stridePhase = runElapsed * (speed * 0.72);
            if (isSliding) {
              hHero.bodyGroup.scale.set(1.06, 0.52, 1.06);
              hHero.bodyGroup.position.y = 0;
              hHero.bodyGroup.rotation.x = 0.55;
              hHero.leftLeg.rotation.x = -1.1;
              hHero.rightLeg.rotation.x = -1.1;
            } else if (!isGrounded) {
              hHero.bodyGroup.scale.set(1, 1, 1);
              hHero.bodyGroup.rotation.x = -0.14;
              hHero.leftLeg.rotation.x = 0.55;
              hHero.rightLeg.rotation.x = -0.45;
              hHero.leftArm.rotation.x = -0.8;
              hHero.rightArm.rotation.x = -0.6;
            } else {
              hHero.bodyGroup.scale.set(1, 1, 1);
              hHero.bodyGroup.rotation.x = 0.16;
              hHero.bodyGroup.position.y = Math.abs(Math.sin(stridePhase)) * 0.12;
              hHero.leftLeg.rotation.x = Math.sin(stridePhase) * 0.78;
              hHero.rightLeg.rotation.x = -Math.sin(stridePhase) * 0.78;
              hHero.leftArm.rotation.x = -Math.sin(stridePhase) * 0.65;
              hHero.rightArm.rotation.x = Math.sin(stridePhase) * 0.65;
            }
            hHero.cloak.rotation.x = 0.48 + Math.sin(stridePhase * 1.4) * 0.14;
            hHero.auraRing.rotation.z = runElapsed * 1.4;
            hHero.shieldBubble.visible = hasShield || isBoosting;
            if (hasShield || isBoosting) {
              (hHero.shieldBubble.material as THREE.MeshBasicMaterial).color.setHex(
                isBoosting ? 0xfacc15 : 0x38bdf8
              );
              hHero.shieldBubble.rotation.y += dt * 1.6;
            }
            externalShield.visible = false;
          } else if (customHeroRef.current) {
            const ch = customHeroRef.current;
            const role: RunAnimRole = isSliding ? 'slide' : !isGrounded ? 'jump' : 'run';
            setCustomRole(role);
            ch.mixer?.update(dt * (role === 'run' ? Math.min(1.6, speed / BASE_SPEED) : 1));
            // Procedural polish fallback when custom model lacks jump/slide clips
            const hasSlideClip = Boolean(ch.animMap.slide);
            const hasJumpClip = Boolean(ch.animMap.jump);
            if (isSliding && !hasSlideClip) {
              playerGroup.scale.set(1.06, 0.54, 1.06);
              playerGroup.rotation.x = 0.25;
            } else if (!isGrounded && !hasJumpClip) {
              playerGroup.scale.set(0.95, 1.08, 0.95);
              playerGroup.rotation.x = -0.1;
            } else {
              playerGroup.scale.set(1, 1, 1);
              playerGroup.rotation.x = 0;
            }
            externalShield.visible = hasShield || isBoosting;
            if (hasShield || isBoosting) {
              externalShieldMat.color.setHex(isBoosting ? 0xfacc15 : 0x38bdf8);
              externalShield.rotation.y += dt * 1.6;
            }
          }

          // Camera chase + FOV punch on boost + micro screen shake
          const targetFov = isBoosting ? 74 : 62 + ((speed - BASE_SPEED) / (MAX_SPEED - BASE_SPEED)) * 6;
          camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, dt * 5);
          camera.updateProjectionMatrix();
          const shakeX =
            shakeTimer > 0 && !settingsRef.current.reduceMotion
              ? (Math.random() - 0.5) * 0.45
              : 0;
          const shakeY =
            shakeTimer > 0 && !settingsRef.current.reduceMotion
              ? (Math.random() - 0.5) * 0.3
              : 0;
          camera.position.x = THREE.MathUtils.lerp(camera.position.x, currentX * 0.55, dt * 7) + shakeX;
          camera.position.y = THREE.MathUtils.lerp(camera.position.y, 4.35 + playerY * 0.35, dt * 7) + shakeY;
          camera.position.z = 7.6;
          camera.lookAt(currentX * 0.35, 1.45 + playerY * 0.25, -11);

          // Forgiving Player Hitbox bounds
          const pHalfW = 0.36;
          const pMinY = playerY;
          const pMaxY = playerY + (isSliding ? 0.78 : 1.66);
          const pHalfD = 0.36;

          // Update & check Obstacles
          for (let i = activeObstacles.length - 1; i >= 0; i--) {
            const obs = activeObstacles[i];
            obs.worldZ += moveZ;
            obs.mesh.position.z = obs.worldZ;
            if (obs.kind === 'creature') {
              obs.mesh.position.y = Math.sin(runElapsed * 4.5 + i) * 0.16;
            }

            if (obs.worldZ > 12) {
              entitiesGroup.remove(obs.mesh);
              disposeEntityGroup(obs.mesh);
              activeObstacles.splice(i, 1);
              continue;
            }

            if (obs.smashed) {
              obs.mesh.position.y += dt * 16;
              obs.mesh.rotation.x += dt * 8;
              continue;
            }

            if (Math.abs(obs.worldZ) < 1.3) {
              const hb = getObstacleHitbox(obs.kind);
              const obsX = obs.lane * LANE_WIDTH;
              const overlapX = Math.abs(currentX - obsX) < pHalfW + hb.halfW;
              const overlapZ = Math.abs(obs.worldZ) < pHalfD + hb.halfD;
              const overlapY = pMaxY > hb.minY && pMinY < hb.maxY;

              if (overlapX && overlapZ && overlapY) {
                if (isBoosting) {
                  obs.smashed = true;
                  score += 75 * mult;
                  shakeTimer = 0.14;
                  spawnBurst(obsX, 0.9, 0, 0xa855f7, 8);
                  runAudio.playShieldBreak();
                } else if (hasShield) {
                  hasShield = false;
                  powerTimers.shield = 0;
                  invulnTimer = 1.1;
                  shakeTimer = 0.25;
                  obs.smashed = true;
                  spawnBurst(currentX, 1.0, 0, 0x38bdf8, 12);
                  runAudio.playShieldBreak();
                } else if (invulnTimer <= 0) {
                  shakeTimer = 0.35;
                  runAudio.playHit();
                  finishRun(obs.kind);
                  break;
                }
              }
            }
          }

          // Update & check Collectibles (with Coin Magnet attraction)
          const magnetActive = powerTimers.magnet > 0;
          for (let i = activeCollectibles.length - 1; i >= 0; i--) {
            const col = activeCollectibles[i];
            col.worldZ += moveZ;
            col.mesh.position.z = col.worldZ;
            col.mesh.rotation.y += dt * (col.kind === 'relic' ? 2.8 : 3.6);
            col.mesh.position.y = col.baseY + Math.sin(runElapsed * 3.8 + col.phase) * 0.16;

            if (magnetActive && !col.collected && col.worldZ > -14 && col.worldZ < 2) {
              col.baseX = THREE.MathUtils.lerp(col.baseX, currentX, Math.min(1, dt * 11));
              col.baseY = THREE.MathUtils.lerp(col.baseY, playerY + 1.0, Math.min(1, dt * 11));
              col.mesh.position.x = col.baseX;
            }

            if (col.collected || col.worldZ > 10) {
              entitiesGroup.remove(col.mesh);
              disposeEntityGroup(col.mesh);
              activeCollectibles.splice(i, 1);
              continue;
            }

            const distSq =
              Math.pow(col.mesh.position.x - currentX, 2) +
              Math.pow(col.mesh.position.y - (playerY + 0.95), 2) +
              Math.pow(col.worldZ, 2);
            if (distSq < (magnetActive ? 2.4 : 1.5)) {
              col.collected = true;
              if (col.kind === 'coin') {
                coins += 1;
                score += 15 * mult;
                runAudio.playCoin();
                spawnBurst(col.mesh.position.x, col.mesh.position.y, 0, 0xfacc15, 5);
              } else if (col.kind === 'gem') {
                gems += 1;
                score += 80 * mult;
                runAudio.playGem();
                spawnBurst(col.mesh.position.x, col.mesh.position.y, 0, 0x38bdf8, 8);
              } else {
                relics += 1;
                score += 250 * mult;
                runAudio.playRelic();
                spawnBurst(col.mesh.position.x, col.mesh.position.y, 0, 0xc084fc, 12);
              }
            }
          }

          // Update & check Power-Ups
          for (let i = activePowerUps.length - 1; i >= 0; i--) {
            const p = activePowerUps[i];
            p.worldZ += moveZ;
            p.mesh.position.z = p.worldZ;
            p.mesh.rotation.y += dt * 2.4;
            p.mesh.position.y = 1.2 + Math.sin(runElapsed * 3.5 + i) * 0.2;

            if (p.collected || p.worldZ > 10) {
              entitiesGroup.remove(p.mesh);
              disposeEntityGroup(p.mesh);
              activePowerUps.splice(i, 1);
              continue;
            }

            const distSq =
              Math.pow(p.lane * LANE_WIDTH - currentX, 2) +
              Math.pow(p.mesh.position.y - (playerY + 1.0), 2) +
              Math.pow(p.worldZ, 2);
            if (distSq < 1.9) {
              p.collected = true;
              powerUpsCount++;
              runAudio.playPowerUp();
              spawnBurst(p.lane * LANE_WIDTH, 1.2, 0, 0xe879f9, 10);
              if (p.type === 'shield') {
                hasShield = true;
                powerTimers.shield = 1; // flag while active
              } else {
                powerTimers[p.type] = POWERUP_DURATION;
              }
            }
          }

          // Drift ambient fireflies past camera
          const fp = fireflyGeo.attributes.position as THREE.BufferAttribute;
          for (let i = 0; i < fireflyCount; i++) {
            let z = fp.getZ(i) + moveZ * 0.55;
            if (z > 14) z = -90 - Math.random() * 15;
            fp.setZ(i, z);
          }
          fp.needsUpdate = true;

          // Update burst particles
          for (let i = bursts.length - 1; i >= 0; i--) {
            const bp = bursts[i];
            bp.life -= dt;
            if (bp.life <= 0) {
              scene.remove(bp.mesh);
              (bp.mesh.material as THREE.Material).dispose();
              bursts.splice(i, 1);
              continue;
            }
            bp.vy -= 14 * dt;
            bp.mesh.position.x += bp.vx * dt;
            bp.mesh.position.y += bp.vy * dt;
            bp.mesh.position.z += bp.vz * dt;
            bp.mesh.scale.setScalar(bp.life / bp.maxLife);
          }

          // Throttled HUD updates (~15 Hz) so React stays silky on Android
          hudThrottle += dt;
          if (hudThrottle >= 0.065) {
            hudThrottle = 0;
            onHudRef.current({
              score: Math.round(score),
              distance: Math.round(distance),
              coins,
              gems,
              relics,
              speed,
              multiplier: mult,
              hasShield,
              activePowerUps: { ...powerTimers },
              biomeName: KINGDOM_BIOMES[biomeIdx].name,
            });
          }
        }

        renderer.render(scene, camera);

        // Software-WebGL pacing keeps headless/low-end browsers responsive
        if (isSoftwareGl) {
          gl.finish();
          window.setTimeout(() => {
            if (!disposed) rafId = requestAnimationFrame(renderFrame);
          }, 24);
        } else {
          rafId = requestAnimationFrame(renderFrame);
        }
      };

      rafId = requestAnimationFrame(renderFrame);

      return () => {
        disposed = true;
        cancelAnimationFrame(rafId);
        resizeObserver.disconnect();
        window.removeEventListener('keydown', onKeyDown);
        mount.removeEventListener('touchstart', onTouchStart);
        mount.removeEventListener('touchmove', onTouchMove);
        mount.removeEventListener('touchend', onTouchEnd);
        renderer.domElement.removeEventListener('webglcontextlost', onLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
        clearAllEntities();
        for (const bp of bursts) {
          scene.remove(bp.mesh);
          (bp.mesh.material as THREE.Material).dispose();
        }
        burstGeo.dispose();
        burstMat.dispose();
        fireflyGeo.dispose();
        fireflyMat.dispose();
        externalShieldGeo.dispose();
        externalShieldMat.dispose();
        if (customHeroRef.current) {
          customHeroRef.current.dispose();
          customHeroRef.current = null;
        }
        if (defaultHeroRef.current) {
          defaultHeroRef.current.dispose();
          defaultHeroRef.current = null;
        }
        skyDome.dispose();
        backdrop.dispose();
        mats.dispose();
        envTex.dispose();
        pmrem.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === mount) {
          mount.removeChild(renderer.domElement);
        }
        playerContainerRef.current = null;
      };
    }, []);

    return (
      <div className="relative h-full w-full overflow-hidden bg-[#090617] touch-none select-none">
        <div ref={mountRef} className="h-full w-full touch-none" />
        {contextLost && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#090617]/95 p-4 text-center text-sm text-purple-200">
            WebGL graphics context paused by device memory manager. Returning in a moment…
          </div>
        )}
      </div>
    );
  }
);

VoidHubRunViewport.displayName = 'VoidHubRunViewport';

export default VoidHubRunViewport;
