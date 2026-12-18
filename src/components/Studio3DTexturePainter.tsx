import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Eraser,
  Eye,
  EyeOff,
  MousePointerClick,
  Paintbrush,
  Redo2,
  RotateCcw,
  Save,
  Undo2,
} from 'lucide-react';

export interface Studio3DTexturePainterProps {
  hasUvs: boolean;
  uvTriangles: number[];
  slotLabel: string;
  paintCanvas: HTMLCanvasElement | null;
  paintBaseCanvas: HTMLCanvasElement | null;
  paintActive: boolean;
  paint3DMode: boolean;
  paintRevision: number;
  tool: 'brush' | 'eraser';
  color: string;
  size: number;
  opacity: number;
  canUndo: boolean;
  canRedo: boolean;
  onTogglePaintActive: () => void;
  onTogglePaint3DMode: () => void;
  onChangeTool: (tool: 'brush' | 'eraser') => void;
  onChangeColor: (color: string) => void;
  onChangeSize: (size: number) => void;
  onChangeOpacity: (opacity: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onResetCanvas: () => void;
  onCommitStroke: () => void;
  onCanvasMutated: () => void;
  onSavePaintedTexture: () => void;
}

const BRUSH_SWATCHES = [
  '#a855f7',
  '#7c3aed',
  '#f43f5e',
  '#38bdf8',
  '#22c55e',
  '#f59e0b',
  '#ffffff',
  '#09070f',
];

export const Studio3DTexturePainter: React.FC<Studio3DTexturePainterProps> = ({
  hasUvs,
  uvTriangles,
  slotLabel,
  paintCanvas,
  paintBaseCanvas,
  paintActive,
  paint3DMode,
  paintRevision,
  tool,
  color,
  size,
  opacity,
  canUndo,
  canRedo,
  onTogglePaintActive,
  onTogglePaint3DMode,
  onChangeTool,
  onChangeColor,
  onChangeSize,
  onChangeOpacity,
  onUndo,
  onRedo,
  onResetCanvas,
  onCommitStroke,
  onCanvasMutated,
  onSavePaintedTexture,
}) => {
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showUvGuide, setShowUvGuide] = useState(true);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  const redrawDisplay = useCallback(() => {
    const view = displayCanvasRef.current;
    if (!view || !paintCanvas) return;
    const ctx = view.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, view.width, view.height);
    ctx.drawImage(paintCanvas, 0, 0, view.width, view.height);

    if (showUvGuide && hasUvs && uvTriangles.length > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(216, 180, 254, 0.42)';
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      for (let i = 0; i + 5 < uvTriangles.length; i += 6) {
        const x0 = uvTriangles[i] * view.width;
        const y0 = (1 - uvTriangles[i + 1]) * view.height;
        const x1 = uvTriangles[i + 2] * view.width;
        const y1 = (1 - uvTriangles[i + 3]) * view.height;
        const x2 = uvTriangles[i + 4] * view.width;
        const y2 = (1 - uvTriangles[i + 5]) * view.height;
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x0, y0);
      }
      ctx.stroke();
      ctx.restore();
    }
  }, [paintCanvas, showUvGuide, hasUvs, uvTriangles]);

  useEffect(() => {
    redrawDisplay();
  }, [redrawDisplay, paintRevision]);

  const mapPointerToCanvas = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const view = displayCanvasRef.current;
    if (!view || !paintCanvas) return null;
    const rect = view.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    return {
      x: Math.max(0, Math.min(paintCanvas.width, nx * paintCanvas.width)),
      y: Math.max(0, Math.min(paintCanvas.height, ny * paintCanvas.height)),
    };
  };

  const paintAt = (pt: { x: number; y: number }, prev: { x: number; y: number } | null) => {
    if (!paintCanvas) return;
    const ctx = paintCanvas.getContext('2d');
    if (!ctx) return;
    const radius = Math.max(1, size * 0.5);

    ctx.save();
    if (tool === 'eraser') {
      if (paintBaseCanvas) {
        const steps = prev
          ? Math.max(1, Math.ceil(Math.hypot(pt.x - prev.x, pt.y - prev.y) / Math.max(1, radius * 0.35)))
          : 1;
        for (let s = 0; s <= steps; s++) {
          const t = steps === 0 ? 1 : s / steps;
          const ix = prev ? prev.x + (pt.x - prev.x) * t : pt.x;
          const iy = prev ? prev.y + (pt.y - prev.y) * t : pt.y;
          ctx.save();
          ctx.globalAlpha = opacity;
          ctx.beginPath();
          ctx.arc(ix, iy, radius, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(paintBaseCanvas, 0, 0, paintCanvas.width, paintCanvas.height);
          ctx.restore();
        }
      } else {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.globalAlpha = opacity;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.globalAlpha = opacity;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = size;

      if (prev) {
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    onCanvasMutated();
    redrawDisplay();
  };

  if (!hasUvs) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/5 p-6 text-center">
        <AlertCircle className="h-7 w-7 text-amber-300" />
        <div className="mt-2 text-sm font-semibold text-amber-100">
          Texture painting unavailable for {slotLabel}
        </div>
        <p className="mt-1 max-w-md text-xs text-amber-200/80">
          This material&apos;s geometry has no UV coordinates, so painted strokes cannot be mapped onto its surface.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left: Brush Toolbar & Settings */}
      <div className="space-y-4 lg:col-span-6">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onTogglePaintActive}
            aria-pressed={paintActive}
            className={`flex min-h-[42px] items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
              paintActive
                ? 'border-violet-400/60 bg-[var(--vh-accent)]/25 text-white'
                : 'border-[var(--vh-border)] bg-white/[0.03] text-[var(--vh-text-muted)] hover:text-white'
            }`}
          >
            {paintActive ? <Check className="h-4 w-4 text-violet-300" /> : <Paintbrush className="h-4 w-4" />}
            <span>{paintActive ? 'Live Paint Layer Active' : 'Enable Live Paint Layer'}</span>
          </button>

          <button
            type="button"
            disabled={!paintActive}
            onClick={onTogglePaint3DMode}
            aria-pressed={paint3DMode}
            className={`flex min-h-[42px] items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors disabled:opacity-45 ${
              paintActive && paint3DMode
                ? 'border-fuchsia-400/60 bg-fuchsia-500/20 text-fuchsia-100'
                : 'border-[var(--vh-border)] bg-white/[0.03] text-[var(--vh-text-muted)] hover:text-white'
            }`}
          >
            <MousePointerClick className="h-4 w-4" />
            <span>{paint3DMode ? '3D Direct Paint: ON' : 'Paint on 3D Mesh'}</span>
          </button>
        </div>

        {/* Tool + History row */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeTool('brush')}
              className={`flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                tool === 'brush'
                  ? 'accent-glow-btn'
                  : 'border border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-white'
              }`}
            >
              <Paintbrush className="h-3.5 w-3.5" />
              <span>Brush</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeTool('eraser')}
              className={`flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                tool === 'eraser'
                  ? 'accent-glow-btn'
                  : 'border border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-white'
              }`}
            >
              <Eraser className="h-3.5 w-3.5" />
              <span>Eraser</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title="Undo stroke"
              aria-label="Undo brush stroke"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[var(--vh-border)] text-[var(--vh-text)] hover:bg-white/5 disabled:opacity-35"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              title="Redo stroke"
              aria-label="Redo brush stroke"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[var(--vh-border)] text-[var(--vh-text)] hover:bg-white/5 disabled:opacity-35"
            >
              <Redo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onResetCanvas}
              title="Reset painted layer"
              aria-label="Reset painted texture"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-white"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Brush Color & Swatches */}
        <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--vh-text)]">Brush Color</span>
            <label className="flex cursor-pointer items-center gap-2 font-mono text-violet-200">
              <input
                type="color"
                value={color}
                onChange={(e) => onChangeColor(e.target.value)}
                aria-label="Brush color picker"
                className="h-6 w-8 cursor-pointer rounded border border-white/15 bg-transparent"
              />
              <span>{color.toUpperCase()}</span>
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            {BRUSH_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => {
                  onChangeColor(hex);
                  if (tool === 'eraser') onChangeTool('brush');
                }}
                aria-label={`Select brush swatch ${hex}`}
                className={`h-8 w-8 rounded-lg border-2 transition-transform ${
                  color.toLowerCase() === hex.toLowerCase()
                    ? 'scale-105 border-violet-300'
                    : 'border-white/20 hover:scale-105'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </div>

        {/* Size & Opacity Sliders */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--vh-text-muted)]">Brush Size</span>
              <span className="font-mono text-violet-300 tabular-nums">{size} px</span>
            </div>
            <input
              type="range"
              min={2}
              max={72}
              step={1}
              value={size}
              onChange={(e) => onChangeSize(Number(e.target.value))}
              aria-label="Brush size"
              className="vh-slider mt-2.5 w-full"
            />
          </div>

          <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--vh-text-muted)]">Brush Opacity</span>
              <span className="font-mono text-violet-300 tabular-nums">
                {Math.round(opacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={opacity}
              onChange={(e) => onChangeOpacity(Number(e.target.value))}
              aria-label="Brush opacity"
              className="vh-slider mt-2.5 w-full"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={onSavePaintedTexture}
          className="accent-glow-btn flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold sm:text-sm"
        >
          <Save className="h-4 w-4" />
          <span>Save Painted Texture to Library & Apply</span>
        </button>
      </div>

      {/* Right: Interactive 2D UV Paint Canvas */}
      <div className="flex flex-col items-center gap-3 rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3.5 lg:col-span-6">
        <div className="flex w-full items-center justify-between gap-2">
          <div className="text-xs font-semibold text-[var(--vh-text)]">
            2D UV Canvas ({slotLabel})
          </div>
          <button
            type="button"
            onClick={() => setShowUvGuide((v) => !v)}
            className="flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[var(--vh-border)] px-2.5 text-[11px] font-medium text-[var(--vh-text-muted)] hover:text-white"
          >
            {showUvGuide ? <Eye className="h-3.5 w-3.5 text-violet-300" /> : <EyeOff className="h-3.5 w-3.5" />}
            <span>UV Guide</span>
          </button>
        </div>

        <div className="relative aspect-square w-full max-w-[300px] overflow-hidden rounded-xl border border-[var(--vh-border-strong)] bg-[#09070f]">
          <canvas
            ref={displayCanvasRef}
            width={512}
            height={512}
            onPointerDown={(e) => {
              if (!paintActive) onTogglePaintActive();
              const pt = mapPointerToCanvas(e);
              if (!pt) return;
              isDrawingRef.current = true;
              lastPointRef.current = pt;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore synthetic capture
              }
              paintAt(pt, null);
            }}
            onPointerMove={(e) => {
              if (!isDrawingRef.current) return;
              const pt = mapPointerToCanvas(e);
              if (!pt) return;
              paintAt(pt, lastPointRef.current);
              lastPointRef.current = pt;
            }}
            onPointerUp={(e) => {
              if (!isDrawingRef.current) return;
              isDrawingRef.current = false;
              lastPointRef.current = null;
              try {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              } catch {
                // Ignore capture cleanup
              }
              onCommitStroke();
            }}
            onPointerCancel={() => {
              if (!isDrawingRef.current) return;
              isDrawingRef.current = false;
              lastPointRef.current = null;
              onCommitStroke();
            }}
            style={{ touchAction: 'none' }}
            className="h-full w-full cursor-crosshair"
            aria-label="2D UV texture painting canvas"
          />
        </div>

        <p className="text-center text-[11px] text-[var(--vh-text-muted)]">
          Draw here or toggle &ldquo;Paint on 3D Mesh&rdquo; to brush directly onto the 3D surface.
        </p>
      </div>
    </div>
  );
};
