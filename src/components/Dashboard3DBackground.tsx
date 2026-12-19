import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { ThemeId } from '../types/voidhub';
import {
  getThemePalette3D,
  type Dashboard3DSettings,
} from '../lib/dashboard3dSettings';

interface Dashboard3DBackgroundProps {
  settings: Dashboard3DSettings;
  theme: ThemeId;
}

/**
 * Lightweight ambient Three.js depth backdrop for the VOIDHUB Dashboard.
 * Strictly pointer-events-none so it never blocks buttons, links, or scrolling.
 */
export const Dashboard3DBackground: React.FC<Dashboard3DBackgroundProps> = ({
  settings,
  theme,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const themeRef = useRef(theme);
  themeRef.current = theme;

  useEffect(() => {
    const container = mountRef.current;
    if (!container || settings.graphicsQuality === 'low') return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: settings.graphicsQuality === 'high',
        powerPreference: 'low-power',
      });
    } catch {
      return;
    }

    const gl = renderer.getContext();
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const gpuStr = debugInfo ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuStr);

    const maxDpr = isSoftwareGl ? 1 : settings.graphicsQuality === 'high' ? 1.75 : 1.25;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      48,
      Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight),
      0.5,
      80
    );
    camera.position.set(0, 0, 18);

    const palette = getThemePalette3D(themeRef.current);

    const hemi = new THREE.HemisphereLight(palette.highlight, palette.ambient, 0.75);
    scene.add(hemi);
    const light1 = new THREE.PointLight(palette.primary, 18, 45, 1.4);
    light1.position.set(-7, 5, 8);
    scene.add(light1);
    const light2 = new THREE.PointLight(palette.secondary, 15, 42, 1.4);
    light2.position.set(8, -4, 6);
    scene.add(light2);

    // Floating subtle geometric crystals & rings
    const group = new THREE.Group();
    scene.add(group);

    const crystalGeo = new THREE.OctahedronGeometry(1.15, 0);
    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: palette.primary,
      emissive: palette.secondary,
      emissiveIntensity: 0.25,
      roughness: 0.22,
      metalness: 0.65,
      transparent: true,
      opacity: palette.isLight ? 0.2 : 0.3,
    });
    const wireGeo = new THREE.IcosahedronGeometry(2.1, 0);
    const wireMat = new THREE.MeshBasicMaterial({
      color: palette.highlight,
      wireframe: true,
      transparent: true,
      opacity: palette.isLight ? 0.14 : 0.11,
    });
    const ringGeo = new THREE.TorusGeometry(3.4, 0.035, 8, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: palette.primary,
      transparent: true,
      opacity: palette.isLight ? 0.16 : 0.22,
    });

    interface Floater {
      mesh: THREE.Object3D;
      baseX: number;
      baseY: number;
      baseZ: number;
      speed: number;
      phase: number;
    }

    const floaters: Floater[] = [];
    const specs: Array<[number, number, number, number, 'crystal' | 'wire' | 'ring']> = [
      [-9.5, 4.6, -4, 1.0, 'crystal'],
      [10.2, 3.8, -6, 1.25, 'wire'],
      [-8.2, -4.8, -3, 0.85, 'ring'],
      [8.6, -4.2, -5, 0.9, 'crystal'],
      [0.8, 6.2, -9, 1.4, 'ring'],
    ];
    specs.forEach(([x, y, z, sc, type], idx) => {
      const m = new THREE.Mesh(
        type === 'crystal' ? crystalGeo : type === 'wire' ? wireGeo : ringGeo,
        type === 'crystal' ? crystalMat : type === 'wire' ? wireMat : ringMat
      );
      m.position.set(x, y, z);
      m.scale.setScalar(sc);
      if (type === 'ring') m.rotation.set(0.6, idx * 0.7, 0.2);
      group.add(m);
      floaters.push({ mesh: m, baseX: x, baseY: y, baseZ: z, speed: 0.45 + idx * 0.12, phase: idx * 1.4 });
    });

    // Lightweight particle dust field
    const pCount = settings.graphicsQuality === 'high' ? 140 : 75;
    const positions = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 34;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 22;
      positions[i * 3 + 2] = -Math.random() * 16 + 4;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const pMat = new THREE.PointsMaterial({
      color: palette.particle,
      size: 0.14,
      transparent: true,
      opacity: palette.isLight ? 0.38 : 0.58,
      depthWrite: false,
    });
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);

    // Non-blocking window pointer parallax
    let targetPx = 0;
    let targetPy = 0;
    let curPx = 0;
    let curPy = 0;

    const onPointerMove = (e: PointerEvent) => {
      if (!settingsRef.current.parallaxEnabled || settingsRef.current.reducedMotion) return;
      targetPx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      targetPy = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      const nw = Math.max(1, window.innerWidth);
      const nh = Math.max(1, window.innerHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize, { passive: true });

    const onLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', onLost);

    let disposed = false;
    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const renderLoop = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const s = settingsRef.current;
      const p = getThemePalette3D(themeRef.current);

      // Update live theme colors & lighting intensity
      hemi.color.setHex(p.highlight);
      hemi.groundColor.setHex(p.ambient);
      light1.color.setHex(p.primary);
      light1.intensity = 18 * s.lightingIntensity;
      light2.color.setHex(p.secondary);
      light2.intensity = 14 * s.lightingIntensity;
      crystalMat.color.setHex(p.primary);
      crystalMat.emissive.setHex(p.secondary);
      crystalMat.opacity = p.isLight ? 0.18 : 0.28;
      wireMat.color.setHex(p.highlight);
      ringMat.color.setHex(p.primary);
      pMat.color.setHex(p.particle);

      const motion =
        s.animationsEnabled && !s.reducedMotion ? s.motionIntensity : 0;

      if (!document.hidden) {
        elapsed += dt * motion;

        curPx = THREE.MathUtils.lerp(curPx, s.parallaxEnabled && !s.reducedMotion ? targetPx : 0, dt * 3.5);
        curPy = THREE.MathUtils.lerp(curPy, s.parallaxEnabled && !s.reducedMotion ? targetPy : 0, dt * 3.5);

        camera.position.x = curPx * 1.45 * Math.max(0.3, s.motionIntensity);
        camera.position.y = -curPy * 0.95 * Math.max(0.3, s.motionIntensity);
        camera.lookAt(0, 0, -2);

        for (const f of floaters) {
          f.mesh.position.y = f.baseY + Math.sin(elapsed * f.speed + f.phase) * 0.7;
          f.mesh.rotation.x += dt * 0.18 * motion;
          f.mesh.rotation.y += dt * 0.24 * motion;
        }
        particles.rotation.y = elapsed * 0.04;
        particles.rotation.x = Math.sin(elapsed * 0.08) * 0.08;

        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        gl.finish();
        window.setTimeout(() => {
          if (!disposed) rafId = requestAnimationFrame(renderLoop);
        }, 45);
      } else {
        rafId = requestAnimationFrame(renderLoop);
      }
    };
    rafId = requestAnimationFrame(renderLoop);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      crystalGeo.dispose();
      crystalMat.dispose();
      wireGeo.dispose();
      wireMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      pGeo.dispose();
      pMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [settings.graphicsQuality]);

  if (settings.graphicsQuality === 'low') {
    return null;
  }

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden opacity-90"
    />
  );
};

export default Dashboard3DBackground;
