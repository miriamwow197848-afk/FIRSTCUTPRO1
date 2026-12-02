import React, { useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { CurvePoint } from '../utils/sampleMedia';

interface CurveChannel {
  key: string;
  label: string;
  stroke: string;
  points: CurvePoint[];
}

interface CurveEditorProps {
  channels: CurveChannel[];
  onChangeChannel: (key: string, points: CurvePoint[]) => void;
}

export const CurveEditor: React.FC<CurveEditorProps> = ({ channels, onChangeChannel }) => {
  const [activeKey, setActiveKey] = useState(channels[0]?.key ?? 'luma');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const active = channels.find((c) => c.key === activeKey) ?? channels[0];
  if (!active) return null;

  const toNormalized = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0.5, y: 0.5 };
    const rect = svg.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const pos = toNormalized(e.clientX, e.clientY);
    const pts = [...active.points];
    let hit = -1;
    let bestDist = 0.08;
    pts.forEach((p, idx) => {
      const d = Math.hypot(p.x - pos.x, p.y - pos.y);
      if (d < bestDist) {
        bestDist = d;
        hit = idx;
      }
    });

    if (e.button === 2 && hit > 0 && hit < pts.length - 1) {
      e.preventDefault();
      pts.splice(hit, 1);
      onChangeChannel(active.key, pts);
      return;
    }

    if (hit >= 0) {
      setDragIdx(hit);
      e.currentTarget.setPointerCapture(e.pointerId);
    } else if (pts.length < 8) {
      pts.push(pos);
      pts.sort((a, b) => a.x - b.x);
      const newIdx = pts.findIndex((p) => p.x === pos.x && p.y === pos.y);
      setDragIdx(newIdx);
      onChangeChannel(active.key, pts);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragIdx === null || e.buttons !== 1) return;
    const pos = toNormalized(e.clientX, e.clientY);
    const pts = [...active.points];
    if (!pts[dragIdx]) return;
    const minX = dragIdx === 0 ? 0 : pts[dragIdx - 1].x + 0.02;
    const maxX = dragIdx === pts.length - 1 ? 1 : pts[dragIdx + 1].x - 0.02;
    pts[dragIdx] = {
      x: Math.max(minX, Math.min(maxX, pos.x)),
      y: pos.y,
    };
    onChangeChannel(active.key, pts);
  };

  const handlePointerUp = () => setDragIdx(null);

  const pathPoints = active.points.map((p) => `${(p.x * 240).toFixed(1)},${((1 - p.y) * 160).toFixed(1)}`);
  const d = pathPoints.length ? `M ${pathPoints.join(' L ')}` : 'M 0,160 L 240,0';

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-[var(--t-surface-border)] bg-[var(--t-card)] p-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {channels.map((ch) => (
            <button
              key={ch.key}
              type="button"
              onClick={() => setActiveKey(ch.key)}
              className={`rounded px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                active.key === ch.key
                  ? 'bg-[var(--t-surface)] text-[var(--t-text)]'
                  : 'text-[var(--t-text-dim)] hover:text-[var(--t-text)]'
              }`}
              style={{
                borderBottom: active.key === ch.key ? `2px solid ${ch.stroke}` : '2px solid transparent',
              }}
            >
              {ch.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() =>
            onChangeChannel(active.key, [
              { x: 0, y: 0 },
              { x: 1, y: 1 },
            ])
          }
          title="Restablecer curva"
          className="text-[var(--t-text-dim)] hover:text-[var(--t-accent)] transition-colors"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      <svg
        ref={svgRef}
        viewBox="0 0 240 160"
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="h-32 w-full cursor-crosshair rounded border border-[var(--t-surface-border)] bg-[#0E0E10] select-none"
      >
        {[0.25, 0.5, 0.75].map((t) => (
          <React.Fragment key={t}>
            <line x1={t * 240} y1={0} x2={t * 240} y2={160} stroke="rgba(255,255,255,0.08)" />
            <line x1={0} y1={t * 160} x2={240} y2={t * 160} stroke="rgba(255,255,255,0.08)" />
          </React.Fragment>
        ))}
        <line x1={0} y1={160} x2={240} y2={0} stroke="rgba(255,255,255,0.16)" strokeDasharray="3 3" />
        <path d={d} fill="none" stroke={active.stroke} strokeWidth={2.2} strokeLinejoin="round" />
        {active.points.map((p, idx) => (
          <circle
            key={idx}
            cx={p.x * 240}
            cy={(1 - p.y) * 160}
            r={dragIdx === idx ? 5.5 : 4.5}
            fill="#CBF53F"
            stroke="#0E0E10"
            strokeWidth={1.5}
          />
        ))}
      </svg>

      <p className="text-[10px] text-[var(--t-text-faint)]">
        Clic para añadir punto (máx. 8) · Clic derecho para eliminar
      </p>
    </div>
  );
};
