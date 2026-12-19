import React, { useCallback, useRef, useState } from 'react';

interface Dashboard3DCardProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  ariaLabel?: string;
  disabled?: boolean;
  maxTilt?: number;
  motionScale?: number;
  enabled?: boolean;
  glowColor?: string;
  floatDelayMs?: number;
  asButton?: boolean;
}

/**
 * Interactive 3D glass card with smooth mouse & touch tilt,
 * specular pointer-tracking sheen, click press depth, and gentle float animation.
 */
export const Dashboard3DCard: React.FC<Dashboard3DCardProps> = ({
  children,
  className = '',
  onClick,
  ariaLabel,
  disabled = false,
  maxTilt = 9,
  motionScale = 1,
  enabled = true,
  glowColor = 'rgba(167, 139, 250, 0.28)',
  floatDelayMs = 0,
  asButton = false,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [transform, setTransform] = useState('perspective(1050px) rotateX(0deg) rotateY(0deg) translateZ(0px)');
  const [sheen, setSheen] = useState<{ x: number; y: number; active: boolean }>({
    x: 50,
    y: 50,
    active: false,
  });
  const [pressed, setPressed] = useState(false);

  const applyTiltFromClientPoint = useCallback(
    (clientX: number, clientY: number) => {
      if (!enabled || disabled || !cardRef.current) return;
      const rect = cardRef.current.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const px = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const py = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const amp = maxTilt * Math.max(0.2, Math.min(1.5, motionScale));
      const rx = (0.5 - py) * amp * 2;
      const ry = (px - 0.5) * amp * 2;
      const lift = pressed ? 2 : 10 * Math.max(0.35, motionScale);
      setTransform(
        `perspective(1050px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateZ(${lift.toFixed(1)}px)`
      );
      setSheen({ x: px * 100, y: py * 100, active: true });
    },
    [disabled, enabled, maxTilt, motionScale, pressed]
  );

  const resetTilt = useCallback(() => {
    setPressed(false);
    setTransform('perspective(1050px) rotateX(0deg) rotateY(0deg) translateZ(0px)');
    setSheen((prev) => ({ ...prev, active: false }));
  }, []);

  const interactive = Boolean(onClick) || asButton;

  return (
    <div
      ref={cardRef}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive && !disabled ? 0 : undefined}
      aria-label={ariaLabel}
      aria-disabled={interactive && disabled ? true : undefined}
      onClick={disabled ? undefined : onClick}
      onKeyDown={
        interactive && !disabled && onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      onPointerMove={(e) => {
        if (e.pointerType === 'mouse') {
          applyTiltFromClientPoint(e.clientX, e.clientY);
        }
      }}
      onPointerDown={(e) => {
        setPressed(true);
        applyTiltFromClientPoint(e.clientX, e.clientY);
      }}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={resetTilt}
      onPointerCancel={resetTilt}
      onTouchMove={(e) => {
        if (e.touches[0]) {
          applyTiltFromClientPoint(e.touches[0].clientX, e.touches[0].clientY);
        }
      }}
      onTouchEnd={resetTilt}
      style={{
        transform: enabled ? transform : undefined,
        transformStyle: 'preserve-3d',
        animationDelay: enabled && floatDelayMs ? `${floatDelayMs}ms` : undefined,
      }}
      className={`vh-3d-card relative overflow-hidden ${
        interactive ? 'cursor-pointer select-none' : ''
      } ${enabled && motionScale >= 0.4 ? 'vh-3d-float' : ''} ${
        pressed && enabled ? 'scale-[0.985]' : ''
      } ${className}`}
    >
      {/* Pointer-tracking specular light sheen */}
      {enabled && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-200"
          style={{
            opacity: sheen.active ? 1 : 0,
            background: `radial-gradient(280px circle at ${sheen.x}% ${sheen.y}%, ${glowColor}, transparent 72%)`,
          }}
        />
      )}
      <div className="relative z-0 h-full w-full" style={{ transform: enabled ? 'translateZ(10px)' : undefined }}>
        {children}
      </div>
    </div>
  );
};
