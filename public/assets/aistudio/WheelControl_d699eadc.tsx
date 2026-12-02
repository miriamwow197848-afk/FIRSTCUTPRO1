import React, { useRef } from 'react';
import { RotateCcw } from 'lucide-react';

interface WheelControlProps {
  label: string;
  x: number;
  y: number;
  master: number;
  onChange: (next: { x: number; y: number; m: number }) => void;
}

export const WheelControl: React.FC<WheelControlProps> = ({
  label,
  x,
  y,
  master,
  onChange,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = rect.width / 2 - 6;
    let dx = (clientX - cx) / radius;
    let dy = -(clientY - cy) / radius;
    const dist = Math.hypot(dx, dy);
    if (dist > 1) {
      dx /= dist;
      dy /= dist;
    }
    onChange({
      x: Math.round(dx * 1000) / 1000,
      y: Math.round(dy * 1000) / 1000,
      m: master,
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClient(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 1) return;
    updateFromClient(e.clientX, e.clientY);
  };

  const isNeutral = Math.abs(x) < 0.005 && Math.abs(y) < 0.005 && Math.abs(master) < 0.005;

  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-white/8 bg-[#19191B] p-2.5">
      <div className="flex w-full items-center justify-between">
        <span className="text-[11px] font-semibold text-[#F5F5F7]">{label}</span>
        {!isNeutral && (
          <button
            type="button"
            onClick={() => onChange({ x: 0, y: 0, m: 0 })}
            title="Restablecer rueda"
            className="text-[#A1A1A6] hover:text-[#CBF53F] transition-colors"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        )}
      </div>

      {/* Color wheel circle */}
      <div
        ref={padRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onDoubleClick={() => onChange({ x: 0, y: 0, m: master })}
        className="relative h-24 w-24 cursor-crosshair rounded-full border border-white/15 shadow-inner select-none"
        style={{
          background:
            'radial-gradient(circle, rgba(255,255,255,0.12) 0%, rgba(25,25,27,0.45) 70%), conic-gradient(from 0deg, #ff3b30, #ffcc00, #34c759, #00c7be, #007aff, #af52de, #ff3b30)',
        }}
      >
        <div className="pointer-events-none absolute inset-0 rounded-full bg-[#161619]/45" />
        {/* Center crosshair */}
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/30" />
        {/* Active puck */}
        <div
          className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#0E0E10] bg-[#CBF53F] shadow"
          style={{
            left: `${50 + x * 42}%`,
            top: `${50 - y * 42}%`,
          }}
        />
      </div>

      {/* Master luminance slider */}
      <div className="flex w-full flex-col gap-1">
        <div className="flex items-center justify-between text-[10px] text-[#A1A1A6] tnum">
          <span>Nivel</span>
          <span>{master >= 0 ? `+${master.toFixed(2)}` : master.toFixed(2)}</span>
        </div>
        <input
          type="range"
          min={-1}
          max={1}
          step={0.01}
          value={master}
          onChange={(e) => onChange({ x, y, m: parseFloat(e.target.value) })}
          className="concat-slider w-full"
        />
      </div>
    </div>
  );
};
