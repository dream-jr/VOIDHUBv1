import React, { useEffect, useRef } from 'react';
import { AlertCircle } from 'lucide-react';
import type { StudioUvConfig } from '../types/voidhub';

interface Studio3DUvPreviewProps {
  hasUvs: boolean;
  uvCoverageCount: number;
  uvTriangles: number[];
  uvConfig: StudioUvConfig;
  texturePreviewUrl: string | null;
  slotLabel: string;
}

export const Studio3DUvPreview: React.FC<Studio3DUvPreviewProps> = ({
  hasUvs,
  uvCoverageCount,
  uvTriangles,
  uvConfig,
  texturePreviewUrl,
  slotLabel,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!hasUvs || uvTriangles.length === 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    const w = canvas.width;
    const h = canvas.height;

    const drawUvOverlay = (bgImg: HTMLImageElement | null) => {
      if (cancelled) return;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#0a0712';
      ctx.fillRect(0, 0, w, h);

      if (bgImg) {
        ctx.save();
        ctx.translate(w * 0.5, h * 0.5);
        ctx.rotate((-uvConfig.rotationDeg * Math.PI) / 180);
        const sx = Math.max(0.1, uvConfig.scaleX);
        const sy = Math.max(0.1, uvConfig.scaleY);
        ctx.scale(1 / sx, 1 / sy);
        ctx.translate(
          -w * (0.5 + uvConfig.offsetX),
          -h * (0.5 - uvConfig.offsetY)
        );
        ctx.globalAlpha = 0.72;
        ctx.drawImage(bgImg, 0, 0, w, h);
        ctx.restore();
      } else {
        // Subtle 4x4 UV coordinate grid
        ctx.strokeStyle = 'rgba(139, 92, 246, 0.14)';
        ctx.lineWidth = 1;
        for (let i = 1; i < 4; i++) {
          const pos = (w / 4) * i;
          ctx.beginPath();
          ctx.moveTo(pos, 0);
          ctx.lineTo(pos, h);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, pos);
          ctx.lineTo(w, pos);
          ctx.stroke();
        }
      }

      // Draw actual geometry UV triangle edges
      ctx.strokeStyle = 'rgba(196, 181, 253, 0.78)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      for (let i = 0; i + 5 < uvTriangles.length; i += 6) {
        const u0 = uvTriangles[i] * w;
        const v0 = (1 - uvTriangles[i + 1]) * h;
        const u1 = uvTriangles[i + 2] * w;
        const v1 = (1 - uvTriangles[i + 3]) * h;
        const u2 = uvTriangles[i + 4] * w;
        const v2 = (1 - uvTriangles[i + 5]) * h;

        ctx.moveTo(u0, v0);
        ctx.lineTo(u1, v1);
        ctx.lineTo(u2, v2);
        ctx.lineTo(u0, v0);
      }
      ctx.stroke();
    };

    if (texturePreviewUrl) {
      const img = new Image();
      img.onload = () => drawUvOverlay(img);
      img.onerror = () => drawUvOverlay(null);
      img.src = texturePreviewUrl;
    } else {
      drawUvOverlay(null);
    }

    return () => {
      cancelled = true;
    };
  }, [hasUvs, uvTriangles, uvConfig, texturePreviewUrl]);

  if (!hasUvs || uvTriangles.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/5 p-5 text-center">
        <AlertCircle className="h-7 w-7 text-amber-300" />
        <div className="mt-2 text-xs font-semibold text-amber-100">
          No UV coordinates found on {slotLabel}
        </div>
        <p className="mt-1 max-w-xs text-[11px] leading-relaxed text-amber-200/80">
          This mesh geometry does not contain UV attributes. UV layout preview, UV tiling, and UV painting cannot run without UV data.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative mx-auto aspect-square w-full max-w-[260px] overflow-hidden rounded-xl border border-[var(--vh-border-strong)] bg-[#0a0712]">
        <canvas
          ref={canvasRef}
          width={256}
          height={256}
          className="h-full w-full object-contain"
          aria-label={`UV layout wireframe for ${slotLabel}`}
        />
        <div className="pointer-events-none absolute bottom-1.5 right-1.5 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[10px] text-violet-200 tabular-nums">
          {Math.floor(uvTriangles.length / 6).toLocaleString()} tris
        </div>
      </div>
      <div className="text-center font-mono text-[11px] text-[var(--vh-text-subtle)] tabular-nums">
        Verified UV vertices: {uvCoverageCount.toLocaleString()}
      </div>
    </div>
  );
};
