import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { ThemeId } from '../types/voidhub';
import {
  getThemePalette3D,
  type Dashboard3DSettings,
} from '../lib/dashboard3dSettings';

interface Dashboard3DOrbitalPreviewProps {
  settings: Dashboard3DSettings;
  theme: ThemeId;
  className?: string;
}

type WeaponMode = 'katana' | 'twin';

/**
 * Builds a sleek, curved VOIDHUB Void Katana using ExtrudeGeometry for a real
 * swept single-edged blade silhouette, habaki collar, ornate tsuba, wrapped tsuka,
 * kashira pommel, glowing rune hamon edge, and floating scabbard accent.
 */
function buildVoidKatana(mats: {
  steel: THREE.MeshPhysicalMaterial;
  darkMetal: THREE.MeshStandardMaterial;
  wrap: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  edgeGlow: THREE.MeshBasicMaterial;
  saya: THREE.MeshPhysicalMaterial;
}): { group: THREE.Group; geos: THREE.BufferGeometry[] } {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const tg = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };

  // Gently curved blade shape along +X (length ~3.25)
  const bladeLen = 3.25;
  const curve = (x: number) => Math.pow(x / bladeLen, 2) * 0.24;

  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, -0.075);
  for (let i = 1; i <= 16; i++) {
    const t = i / 16;
    const x = t * (bladeLen - 0.34);
    const halfH = 0.082 * (1 - t * 0.24);
    bladeShape.lineTo(x, -halfH + curve(x));
  }
  // Sharp tapered kissaki tip
  bladeShape.lineTo(bladeLen, 0.055 + curve(bladeLen));
  for (let i = 15; i >= 0; i--) {
    const t = i / 16;
    const x = t * (bladeLen - 0.28);
    const halfH = 0.082 * (1 - t * 0.24);
    bladeShape.lineTo(x, halfH + curve(x));
  }
  bladeShape.closePath();

  const bladeGeo = tg(
    new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.008,
      bevelSegments: 2,
    })
  );
  bladeGeo.center();
  // Re-shift so base sits at x = 0.1
  bladeGeo.translate(bladeLen * 0.5 + 0.08, 0.08, 0);
  const blade = new THREE.Mesh(bladeGeo, mats.steel);
  group.add(blade);

  // Glowing amethyst hamon / energy edge tracing the spine/cutting curve
  const glowPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const x = 0.12 + t * (bladeLen - 0.12);
    const y = -0.082 * (1 - t * 0.22) + curve(x) - 0.008;
    glowPts.push(new THREE.Vector3(x, y, 0));
  }
  const edgeCurve = new THREE.CatmullRomCurve3(glowPts);
  const edgeGeo = tg(new THREE.TubeGeometry(edgeCurve, 28, 0.013, 6, false));
  const edge = new THREE.Mesh(edgeGeo, mats.edgeGlow);
  group.add(edge);

  // Habaki (brushed metallic blade collar)
  const habaki = new THREE.Mesh(
    tg(new THREE.BoxGeometry(0.2, 0.21, 0.095)),
    mats.accent
  );
  habaki.position.set(0.06, 0.0, 0);
  group.add(habaki);

  // Tsuba (ornate handguard disk + violet inner ring)
  const tsubaMain = new THREE.Mesh(
    tg(new THREE.CylinderGeometry(0.28, 0.28, 0.055, 16)),
    mats.darkMetal
  );
  tsubaMain.rotation.z = Math.PI * 0.5;
  tsubaMain.position.set(-0.07, 0.0, 0);
  const tsubaRim = new THREE.Mesh(
    tg(new THREE.TorusGeometry(0.285, 0.022, 8, 28)),
    mats.accent
  );
  tsubaRim.rotation.y = Math.PI * 0.5;
  tsubaRim.position.set(-0.07, 0.0, 0);
  group.add(tsubaMain, tsubaRim);

  // Tsuka (wrapped handle along -X)
  const handle = new THREE.Mesh(
    tg(new THREE.CylinderGeometry(0.075, 0.082, 1.24, 12)),
    mats.wrap
  );
  handle.rotation.z = Math.PI * 0.5;
  handle.position.set(-0.71, -0.01, 0);
  group.add(handle);

  // Tsuka-ito diamond wrap bands
  const bandGeo = tg(new THREE.TorusGeometry(0.086, 0.014, 6, 12));
  for (let i = 0; i < 7; i++) {
    const band = new THREE.Mesh(bandGeo, i % 2 === 0 ? mats.accent : mats.darkMetal);
    band.rotation.y = Math.PI * 0.5;
    band.rotation.x = i % 2 === 0 ? 0.42 : -0.42;
    band.position.set(-0.26 - i * 0.145, -0.01, 0);
    group.add(band);
  }

  // Kashira pommel cap with glowing crystal stud
  const kashira = new THREE.Mesh(
    tg(new THREE.CylinderGeometry(0.085, 0.078, 0.14, 12)),
    mats.darkMetal
  );
  kashira.rotation.z = Math.PI * 0.5;
  kashira.position.set(-1.38, -0.01, 0);
  const pommelGem = new THREE.Mesh(
    tg(new THREE.OctahedronGeometry(0.068, 0)),
    mats.edgeGlow
  );
  pommelGem.position.set(-1.48, -0.01, 0);
  group.add(kashira, pommelGem);

  // Sleek offset floating lacquered saya (scabbard) accent below
  const sayaGroup = new THREE.Group();
  const sayaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.05, -0.02, 0),
    new THREE.Vector3(1.1, 0.01, 0),
    new THREE.Vector3(2.2, 0.1, 0),
    new THREE.Vector3(3.2, 0.24, 0),
  ]);
  const sayaTube = new THREE.Mesh(
    tg(new THREE.TubeGeometry(sayaCurve, 20, 0.072, 10, false)),
    mats.saya
  );
  sayaTube.scale.set(1, 1.45, 0.7);
  const sayaBand = new THREE.Mesh(
    tg(new THREE.CylinderGeometry(0.095, 0.095, 0.14, 12)),
    mats.accent
  );
  sayaBand.rotation.z = Math.PI * 0.5;
  sayaBand.position.set(0.7, 0.0, 0);
  sayaGroup.add(sayaTube, sayaBand);
  sayaGroup.position.set(-0.35, -0.82, -0.35);
  sayaGroup.rotation.set(0.08, 0.1, -0.14);
  group.add(sayaGroup);

  // Center the main katana composition cleanly around origin
  group.position.set(-0.85, 0.05, 0);
  const wrapper = new THREE.Group();
  wrapper.add(group);
  wrapper.rotation.z = 0.58; // Iconic heroic diagonal presentation
  return { group: wrapper, geos };
}

/**
 * Builds twin crossed VOIDHUB runic swords framing a floating violet crest gem.
 */
function buildTwinCrossedSwords(mats: {
  steel: THREE.MeshPhysicalMaterial;
  darkMetal: THREE.MeshStandardMaterial;
  wrap: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  edgeGlow: THREE.MeshBasicMaterial;
}): { group: THREE.Group; geos: THREE.BufferGeometry[] } {
  const root = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const tg = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };

  const makeSingleSword = (mirror: number) => {
    const s = new THREE.Group();

    // Diamond-section straight greatsword blade pointing +Y
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0, 0);
    bladeShape.lineTo(-0.14, 0.05);
    bladeShape.lineTo(-0.11, 2.05);
    bladeShape.lineTo(0, 2.48);
    bladeShape.lineTo(0.11, 2.05);
    bladeShape.lineTo(0.14, 0.05);
    bladeShape.closePath();

    const bGeo = tg(
      new THREE.ExtrudeGeometry(bladeShape, {
        depth: 0.04,
        bevelEnabled: true,
        bevelThickness: 0.018,
        bevelSize: 0.012,
        bevelSegments: 2,
      })
    );
    bGeo.translate(0, 0.06, -0.02);
    const blade = new THREE.Mesh(bGeo, mats.steel);

    // Center glowing fuller rune line
    const fuller = new THREE.Mesh(
      tg(new THREE.BoxGeometry(0.032, 1.82, 0.088)),
      mats.edgeGlow
    );
    fuller.position.set(0, 1.05, 0);

    // Winged crossguard
    const guardL = new THREE.Mesh(tg(new THREE.BoxGeometry(0.46, 0.1, 0.14)), mats.accent);
    guardL.position.set(-0.24, 0.04, 0);
    guardL.rotation.z = -0.22;
    const guardR = new THREE.Mesh(tg(new THREE.BoxGeometry(0.46, 0.1, 0.14)), mats.accent);
    guardR.position.set(0.24, 0.04, 0);
    guardR.rotation.z = 0.22;
    const guardCenter = new THREE.Mesh(
      tg(new THREE.OctahedronGeometry(0.11, 0)),
      mats.edgeGlow
    );
    guardCenter.position.set(0, 0.04, 0);

    // Grip & Pommel
    const grip = new THREE.Mesh(
      tg(new THREE.CylinderGeometry(0.062, 0.072, 0.85, 10)),
      mats.wrap
    );
    grip.position.set(0, -0.44, 0);
    const pommel = new THREE.Mesh(
      tg(new THREE.OctahedronGeometry(0.125, 0)),
      mats.darkMetal
    );
    pommel.position.set(0, -0.94, 0);

    s.add(blade, fuller, guardL, guardR, guardCenter, grip, pommel);
    s.position.set(mirror * 0.06, -0.82, mirror * 0.08);
    s.rotation.z = mirror * 0.56;
    return s;
  };

  root.add(makeSingleSword(-1), makeSingleSword(1));

  // Floating amethyst crest gem at the crossing intersection
  const crest = new THREE.Mesh(tg(new THREE.OctahedronGeometry(0.24, 0)), mats.edgeGlow);
  crest.position.set(0, 0.1, 0.26);
  root.add(crest);

  return { group: root, geos };
}

/**
 * Interactive drag- and touch-rotatable 3D Void Katana & Twin Swords centerpiece
 * embedded in the Dashboard hero panel. Tap/click triggers an energy slash pulse!
 */
export const Dashboard3DOrbitalPreview: React.FC<Dashboard3DOrbitalPreviewProps> = ({
  settings,
  theme,
  className = '',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [weaponMode, setWeaponMode] = useState<WeaponMode>('katana');

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const weaponModeRef = useRef<WeaponMode>(weaponMode);
  weaponModeRef.current = weaponMode;
  const slashTriggerRef = useRef<() => void>(() => {});

  useEffect(() => {
    const container = mountRef.current;
    if (!container || settings.graphicsQuality === 'low') return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
      });
    } catch {
      return;
    }

    const gl = renderer.getContext();
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const gpuStr = debugInfo ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuStr);

    const w = Math.max(160, container.clientWidth);
    const h = Math.max(160, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
    renderer.setSize(w, h);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.22;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 45);
    camera.position.set(0, 0.15, 5.6);

    const palette = getThemePalette3D(themeRef.current);

    const hemi = new THREE.HemisphereLight(palette.highlight, palette.ambient, 1.0);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.2);
    keyLight.position.set(4, 6, 5);
    scene.add(keyLight);
    const rimLight = new THREE.PointLight(palette.primary, 24, 20, 1.4);
    rimLight.position.set(-3.2, -1.2, 3.2);
    scene.add(rimLight);
    const slashLight = new THREE.PointLight(palette.highlight, 0, 14, 1.6);
    slashLight.position.set(0.4, 0.2, 2.6);
    scene.add(slashLight);

    // Shared PBR weapon materials
    const steel = new THREE.MeshPhysicalMaterial({
      color: 0xe6e4f2,
      roughness: 0.14,
      metalness: 0.96,
      clearcoat: 0.8,
      clearcoatRoughness: 0.12,
    });
    const darkMetal = new THREE.MeshStandardMaterial({
      color: 0x1b1628,
      roughness: 0.34,
      metalness: 0.82,
    });
    const wrap = new THREE.MeshStandardMaterial({
      color: 0x15111f,
      roughness: 0.86,
      metalness: 0.08,
    });
    const accent = new THREE.MeshStandardMaterial({
      color: palette.primary,
      emissive: palette.secondary,
      emissiveIntensity: 0.5,
      roughness: 0.24,
      metalness: 0.82,
    });
    const edgeGlow = new THREE.MeshBasicMaterial({
      color: palette.highlight,
      transparent: true,
      opacity: 0.92,
    });
    const saya = new THREE.MeshPhysicalMaterial({
      color: 0x130d21,
      roughness: 0.2,
      metalness: 0.3,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
    });

    const stage = new THREE.Group();
    scene.add(stage);

    const katana = buildVoidKatana({ steel, darkMetal, wrap, accent, edgeGlow, saya });
    const twin = buildTwinCrossedSwords({ steel, darkMetal, wrap, accent, edgeGlow });
    stage.add(katana.group);
    stage.add(twin.group);

    // Expanding slash arc wave triggered on tap/click
    const slashArcGeo = new THREE.TorusGeometry(2.15, 0.045, 8, 42, Math.PI * 1.15);
    const slashArcMat = new THREE.MeshBasicMaterial({
      color: palette.highlight,
      transparent: true,
      opacity: 0,
    });
    const slashArc = new THREE.Mesh(slashArcGeo, slashArcMat);
    slashArc.rotation.z = -0.35;
    stage.add(slashArc);

    // Subtle orbiting rune diamond shards
    const shardGeo = new THREE.OctahedronGeometry(0.11, 0);
    const shardMat = new THREE.MeshBasicMaterial({
      color: palette.primary,
      transparent: true,
      opacity: 0.75,
    });
    const shards: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const sh = new THREE.Mesh(shardGeo, shardMat);
      stage.add(sh);
      shards.push(sh);
    }

    // Subtle floating rune halo behind the blades
    const haloGeo = new THREE.TorusGeometry(2.15, 0.015, 6, 64);
    const haloMat = new THREE.MeshBasicMaterial({
      color: palette.primary,
      transparent: true,
      opacity: 0.34,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.z = -0.6;
    stage.add(halo);

    // Drag / touch rotation + tap-to-slash detection
    let dragging = false;
    let movedDist = 0;
    let lastX = 0;
    let lastY = 0;
    let velX = 0;
    let velY = 0;
    let userRotX = 0.08;
    let userRotY = -0.25;
    let slashTimer = 0;
    let slashSpinImpulse = 0;

    slashTriggerRef.current = () => {
      slashTimer = 0.65;
      slashSpinImpulse = Math.PI * 2;
      slashArc.rotation.z = -0.6 + Math.random() * 1.2;
      slashArc.rotation.x = (Math.random() - 0.5) * 0.5;
    };

    const onDown = (e: PointerEvent) => {
      dragging = true;
      movedDist = 0;
      lastX = e.clientX;
      lastY = e.clientY;
      velX = 0;
      velY = 0;
      container.setPointerCapture?.(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      movedDist += Math.hypot(dx, dy);
      lastX = e.clientX;
      lastY = e.clientY;
      velY = dx * 0.009;
      velX = dy * 0.0075;
      userRotY += velY;
      userRotX = THREE.MathUtils.clamp(userRotX + velX, -1.0, 1.0);
    };
    const onUp = () => {
      if (dragging && movedDist < 7) {
        slashTriggerRef.current();
      }
      dragging = false;
    };

    container.addEventListener('pointerdown', onDown);
    container.addEventListener('pointermove', onMove);
    container.addEventListener('pointerup', onUp);
    container.addEventListener('pointercancel', onUp);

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

    let disposed = false;
    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const s = settingsRef.current;
      const p = getThemePalette3D(themeRef.current);
      const isKatana = weaponModeRef.current === 'katana';
      katana.group.visible = isKatana;
      twin.group.visible = !isKatana;

      // Sync theme palette & lighting intensity
      keyLight.intensity = 2.2 * s.lightingIntensity;
      rimLight.intensity = 24 * s.lightingIntensity;
      rimLight.color.setHex(p.primary);
      hemi.color.setHex(p.highlight);
      accent.color.setHex(p.primary);
      accent.emissive.setHex(p.secondary);
      edgeGlow.color.setHex(p.highlight);
      shardMat.color.setHex(p.primary);
      haloMat.color.setHex(p.primary);
      slashArcMat.color.setHex(p.highlight);
      slashLight.color.setHex(p.highlight);

      const motion = s.animationsEnabled && !s.reducedMotion ? s.motionIntensity : 0;

      // Slash burst energy arc decay
      if (slashTimer > 0) {
        slashTimer = Math.max(0, slashTimer - dt);
        const progress = 1 - slashTimer / 0.65;
        const arcScale = 0.72 + progress * 0.75;
        slashArc.scale.setScalar(arcScale);
        slashArcMat.opacity = Math.sin(progress * Math.PI) * 0.92;
        slashLight.intensity = Math.sin(progress * Math.PI) * 32 * s.lightingIntensity;
        accent.emissiveIntensity = 0.5 + Math.sin(progress * Math.PI) * 1.1;
      } else {
        slashArcMat.opacity = 0;
        slashLight.intensity = 0;
        accent.emissiveIntensity = 0.5;
      }

      if (slashSpinImpulse > 0.01) {
        const step = slashSpinImpulse * Math.min(1, dt * 8);
        userRotY += step;
        slashSpinImpulse -= step;
      }

      if (!dragging) {
        userRotY += velY;
        userRotX = THREE.MathUtils.clamp(userRotX + velX, -1.0, 1.0);
        velX *= 0.92;
        velY *= 0.92;
        userRotY += dt * 0.24 * motion;
      }

      elapsed += dt * motion;
      stage.rotation.set(userRotX, userRotY, 0);
      stage.position.y = Math.sin(elapsed * 1.35) * 0.12;
      halo.rotation.z = elapsed * 0.2;

      shards.forEach((sh, i) => {
        const a = elapsed * 0.75 + (i * Math.PI * 2) / shards.length;
        const r = 1.9 + Math.sin(elapsed * 1.4 + i) * 0.15;
        sh.position.set(Math.cos(a) * r, Math.sin(a * 1.3) * 0.65, Math.sin(a) * 0.85);
        sh.rotation.y += dt * 1.5 * motion;
        sh.rotation.x += dt * 0.8 * motion;
      });

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        gl.finish();
        window.setTimeout(() => {
          if (!disposed) rafId = requestAnimationFrame(tick);
        }, 36);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      container.removeEventListener('pointerdown', onDown);
      container.removeEventListener('pointermove', onMove);
      container.removeEventListener('pointerup', onUp);
      container.removeEventListener('pointercancel', onUp);
      katana.geos.forEach((g) => g.dispose());
      twin.geos.forEach((g) => g.dispose());
      slashArcGeo.dispose();
      slashArcMat.dispose();
      shardGeo.dispose();
      shardMat.dispose();
      haloGeo.dispose();
      haloMat.dispose();
      steel.dispose();
      darkMetal.dispose();
      wrap.dispose();
      accent.dispose();
      edgeGlow.dispose();
      saya.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [settings.graphicsQuality]);

  if (settings.graphicsQuality === 'low') {
    return (
      <div className={`flex flex-col items-center justify-center gap-2 ${className}`}>
        <svg
          viewBox="0 0 180 60"
          className="h-16 w-48 -rotate-12 drop-shadow-[0_0_20px_rgba(168,85,247,0.55)]"
          aria-hidden="true"
        >
          <path d="M52 34 L170 16 L154 27 L52 38 Z" fill="#e9d5ff" />
          <path d="M52 36 L168 18" stroke="#a855f7" strokeWidth="2.5" />
          <rect x="44" y="24" width="8" height="24" rx="2" fill="#2e1065" stroke="#c084fc" />
          <rect x="10" y="32" width="34" height="8" rx="2" fill="#181226" stroke="#7c3aed" />
        </svg>
        <span className="text-[11px] font-medium text-violet-300/80">Void Katana (Light Mode)</span>
      </div>
    );
  }

  return (
    <div className={`relative ${className}`}>
      <div
        ref={mountRef}
        title="Drag to rotate • Tap to slash"
        className="h-full w-full cursor-grab active:cursor-grabbing touch-none"
      />
      {/* Compact weapon selector overlay */}
      <div className="absolute right-3 top-2.5 z-10 flex items-center gap-1 rounded-lg border border-white/10 bg-[#0b0716]/85 p-0.5 text-[10px] font-semibold">
        <button
          type="button"
          onClick={() => {
            setWeaponMode('katana');
            slashTriggerRef.current();
          }}
          className={`rounded-md px-2 py-1 transition-colors ${
            weaponMode === 'katana'
              ? 'bg-violet-600/80 text-white'
              : 'text-violet-200/70 hover:text-white'
          }`}
        >
          Katana
        </button>
        <button
          type="button"
          onClick={() => {
            setWeaponMode('twin');
            slashTriggerRef.current();
          }}
          className={`rounded-md px-2 py-1 transition-colors ${
            weaponMode === 'twin'
              ? 'bg-violet-600/80 text-white'
              : 'text-violet-200/70 hover:text-white'
          }`}
        >
          Twin Swords
        </button>
      </div>
    </div>
  );
};

export default Dashboard3DOrbitalPreview;
