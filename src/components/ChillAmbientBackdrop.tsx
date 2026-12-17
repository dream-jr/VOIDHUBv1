import React, { useEffect, useRef } from 'react';
import type { ChillSoundId } from '../types/voidhub';

interface ChillAmbientBackdropProps {
  scene: ChillSoundId;
  active: boolean;
  variant?: 'global' | 'preview';
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
}

const SCENE_GRADIENTS: Record<ChillSoundId, string> = {
  rain:
    'radial-gradient(75% 60% at 25% 10%, rgba(124, 58, 237, 0.24) 0%, transparent 70%), radial-gradient(60% 55% at 80% 85%, rgba(76, 29, 149, 0.22) 0%, transparent 72%)',
  ocean:
    'radial-gradient(80% 60% at 50% 85%, rgba(99, 102, 241, 0.24) 0%, transparent 70%), radial-gradient(55% 50% at 20% 20%, rgba(124, 58, 237, 0.16) 0%, transparent 72%)',
  fireplace:
    'radial-gradient(70% 55% at 50% 95%, rgba(168, 85, 247, 0.28) 0%, transparent 68%), radial-gradient(50% 45% at 50% 75%, rgba(236, 72, 153, 0.12) 0%, transparent 70%)',
  night:
    'radial-gradient(65% 55% at 22% 18%, rgba(139, 92, 246, 0.22) 0%, transparent 70%), radial-gradient(60% 55% at 82% 24%, rgba(67, 56, 202, 0.18) 0%, transparent 72%)',
  forest:
    'radial-gradient(70% 60% at 30% 15%, rgba(147, 51, 234, 0.22) 0%, transparent 70%), radial-gradient(65% 55% at 75% 85%, rgba(88, 28, 135, 0.22) 0%, transparent 72%)',
};

export const ChillAmbientBackdrop: React.FC<ChillAmbientBackdropProps> = ({
  scene,
  active,
  variant = 'global',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !active) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const count =
      scene === 'rain' ? 70 : scene === 'fireplace' ? 42 : scene === 'night' ? 48 : scene === 'forest' ? 36 : 0;

    const particles: Particle[] = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx:
        scene === 'rain'
          ? -1.4 - Math.random() * 0.9
          : scene === 'fireplace'
          ? (Math.random() - 0.5) * 0.7
          : (Math.random() - 0.5) * 0.35,
      vy:
        scene === 'rain'
          ? 8 + Math.random() * 6
          : scene === 'fireplace'
          ? -0.9 - Math.random() * 1.4
          : scene === 'forest'
          ? 0.25 + Math.random() * 0.45
          : (Math.random() - 0.5) * 0.15,
      size:
        scene === 'rain'
          ? 12 + Math.random() * 16
          : scene === 'fireplace'
          ? 1.5 + Math.random() * 2.8
          : 1.2 + Math.random() * 2.2,
      alpha: 0.2 + Math.random() * 0.55,
      phase: Math.random() * Math.PI * 2,
    }));

    let time = 0;
    const renderFrame = () => {
      if (document.hidden) {
        animId = window.requestAnimationFrame(renderFrame);
        return;
      }

      time += 0.016;
      ctx.clearRect(0, 0, width, height);

      if (scene === 'rain') {
        ctx.lineCap = 'round';
        for (const p of particles) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.y > height + 24) {
            p.y = -20;
            p.x = Math.random() * (width + 60);
          }
          if (p.x < -30) {
            p.x = width + 20;
          }
          ctx.strokeStyle = `rgba(196, 181, 253, ${p.alpha * 0.5})`;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + p.vx * 1.8, p.y + p.size);
          ctx.stroke();
        }
      } else if (scene === 'ocean') {
        const layers = [
          { base: 0.64, amp: 14, freq: 0.008, speed: 0.75, color: 'rgba(139, 92, 246, 0.14)' },
          { base: 0.74, amp: 18, freq: 0.006, speed: -0.55, color: 'rgba(99, 102, 241, 0.16)' },
          { base: 0.84, amp: 12, freq: 0.01, speed: 0.45, color: 'rgba(167, 139, 250, 0.14)' },
        ];
        for (const layer of layers) {
          ctx.fillStyle = layer.color;
          ctx.beginPath();
          ctx.moveTo(0, height);
          const step = Math.max(12, Math.floor(width / 36));
          for (let x = 0; x <= width + step; x += step) {
            const y =
              height * layer.base +
              Math.sin(x * layer.freq + time * layer.speed) * layer.amp +
              Math.cos(x * layer.freq * 0.5 - time * 0.4) * (layer.amp * 0.45);
            ctx.lineTo(x, y);
          }
          ctx.lineTo(width, height);
          ctx.closePath();
          ctx.fill();
        }
      } else if (scene === 'fireplace') {
        // Warm hearth glow at bottom
        const hearthGrad = ctx.createRadialGradient(
          width * 0.5,
          height * 0.96,
          10,
          width * 0.5,
          height * 0.92,
          Math.max(width, height) * 0.55
        );
        hearthGrad.addColorStop(0, 'rgba(192, 132, 252, 0.28)');
        hearthGrad.addColorStop(0.45, 'rgba(147, 51, 234, 0.12)');
        hearthGrad.addColorStop(1, 'transparent');
        ctx.fillStyle = hearthGrad;
        ctx.fillRect(0, 0, width, height);

        for (const p of particles) {
          p.phase += 0.05;
          p.x += p.vx + Math.sin(p.phase) * 0.45;
          p.y += p.vy;
          if (p.y < -12) {
            p.y = height + 8;
            p.x = width * (0.2 + Math.random() * 0.6);
          }
          const fade = Math.max(0, Math.min(1, p.y / (height * 0.85)));
          ctx.fillStyle =
            p.phase % 2 > 1
              ? `rgba(216, 180, 254, ${p.alpha * fade})`
              : `rgba(244, 114, 182, ${p.alpha * 0.75 * fade})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (scene === 'night') {
        for (const p of particles) {
          p.phase += 0.025;
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < 0) p.x = width;
          if (p.x > width) p.x = 0;
          if (p.y < 0) p.y = height;
          if (p.y > height) p.y = 0;
          const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(p.phase));
          ctx.fillStyle = `rgba(221, 214, 254, ${p.alpha * twinkle})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (scene === 'forest') {
        for (const p of particles) {
          p.phase += 0.02;
          p.x += p.vx + Math.sin(p.phase) * 0.35;
          p.y += p.vy;
          if (p.y > height + 10) {
            p.y = -10;
            p.x = Math.random() * width;
          }
          if (p.x < -10) p.x = width + 10;
          if (p.x > width + 10) p.x = -10;
          ctx.fillStyle = `rgba(192, 132, 252, ${p.alpha * 0.55})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      animId = window.requestAnimationFrame(renderFrame);
    };

    animId = window.requestAnimationFrame(renderFrame);
    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, [active, scene]);

  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className={
        variant === 'global'
          ? 'pointer-events-none fixed inset-0 z-0 overflow-hidden transition-opacity duration-500'
          : 'pointer-events-none absolute inset-0 z-0 overflow-hidden'
      }
      style={{ backgroundImage: SCENE_GRADIENTS[scene] }}
    >
      <canvas
        ref={canvasRef}
        className={`h-full w-full ${variant === 'global' ? 'opacity-55' : 'opacity-90'}`}
      />
    </div>
  );
};
