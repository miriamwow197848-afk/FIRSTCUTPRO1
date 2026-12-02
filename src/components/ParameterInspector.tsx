import React, { useState } from 'react';
import { Code2, RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { EffectPackage, ParamDef } from '../types/effects';
import {
  formatParamValue,
  hexToUint,
  readCurvePoints,
  uintToHex,
  writeCurvePoints,
} from '../utils/sampleMedia';
import { WheelControl } from './WheelControl';
import { CurveEditor } from './CurveEditor';

export interface ParameterKeyframeApi {
  hasKeyframeAtPlayhead: (paramKey: string) => boolean;
  hasAnyKeyframes: (paramKey: string) => boolean;
  onToggleKeyframe: (paramKey: string, currentVal: number) => void;
}

interface ParameterInspectorProps {
  pkg: EffectPackage;
  params: Record<string, number>;
  intensity?: number;
  onChangeParams: (next: Record<string, number>) => void;
  onChangeIntensity?: (next: number) => void;
  onReset: () => void;
  keyframeApi?: ParameterKeyframeApi;
}

const KeyframeDiamondBtn: React.FC<{
  atPlayhead: boolean;
  hasAny: boolean;
  onClick: () => void;
}> = ({ atPlayhead, hasAny, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    title={atPlayhead ? 'Quitar fotograma clave en el cabezal' : 'Añadir fotograma clave en el cabezal'}
    className="w-4 h-4 flex items-center justify-center rounded hover:bg-[var(--t-surface-hover)] transition-colors shrink-0 cursor-default"
    style={{
      color: atPlayhead ? '#f5b82e' : hasAny ? 'rgba(245, 184, 46, 0.55)' : 'var(--t-text-faint)',
    }}
  >
    <svg width="10" height="10" viewBox="0 0 10 10">
      <polygon
        points="5,1 9,5 5,9 1,5"
        fill={atPlayhead ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.3"
      />
    </svg>
  </button>
);

const CURVE_COLORS: Record<string, string> = {
  luma: '#F5F5F7',
  red: '#F2674F',
  green: '#8FC23A',
  blue: '#5E8DFF',
};

export const ParameterInspector: React.FC<ParameterInspectorProps> = ({
  pkg,
  params,
  intensity,
  onChangeParams,
  onChangeIntensity,
  onReset,
  keyframeApi,
}) => {
  const [showWgsl, setShowWgsl] = useState(false);

  const curveParams = pkg.params.filter((p) => p.type === 'curve');
  const wheelParams = pkg.params.filter((p) => p.type === 'wheel');
  const standardParams = pkg.params.filter((p) => p.type !== 'curve' && p.type !== 'wheel');

  const groupedStandard = new Map<string, ParamDef[]>();
  for (const p of standardParams) {
    const g = p.group || 'Ajustes';
    const arr = groupedStandard.get(g) ?? [];
    arr.push(p);
    groupedStandard.set(g, arr);
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-start justify-between gap-2 border-b border-[var(--t-hairline)] pb-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h3 className="truncate text-[12px] font-semibold text-[var(--t-text)]">{pkg.name}</h3>
            <span className="shrink-0 rounded bg-[var(--t-surface)] px-1.5 py-0.5 text-[9.5px] font-medium text-[var(--t-text-dim)]">
              {pkg.space === 'linear' ? 'lineal' : 'pantalla'}
            </span>
          </div>
          <p className="mt-0.5 text-[10.5px] leading-snug text-[var(--t-text-dim)]">{pkg.description}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setShowWgsl((v) => !v)}
            title="Ver código fuente del shader"
            className={`rounded-md p-1.5 transition-colors ${
              showWgsl
                ? 'bg-[var(--t-badge-bg)] text-[var(--t-badge-text)]'
                : 'bg-[var(--t-surface)] text-[var(--t-text-dim)] hover:text-[var(--t-text)]'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onReset}
            title="Restablecer parámetros"
            className="rounded-md bg-[var(--t-surface)] p-1.5 text-[var(--t-text-dim)] hover:text-[var(--t-accent)] transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {showWgsl && (
        <pre className="max-h-48 overflow-auto rounded-lg border border-[var(--t-surface-border)] bg-[var(--t-input)] p-2 text-[10px] leading-relaxed text-[var(--t-accent)] font-mono">
          {pkg.wgsl}
        </pre>
      )}

      {pkg.kind === 'filter' && typeof intensity === 'number' && onChangeIntensity && (
        <div className="flex flex-col gap-1.5 rounded-lg border border-[var(--t-surface-border)] bg-[var(--t-card)] p-2">
          <div className="flex items-center justify-between text-[11px] gap-1.5">
            <span className="font-medium text-[var(--t-text)]">Intensidad del filtro</span>
            <div className="flex items-center gap-1">
              <span className="font-semibold text-[var(--t-accent)] tnum">{Math.round(intensity)}%</span>
              {keyframeApi && (
                <KeyframeDiamondBtn
                  atPlayhead={keyframeApi.hasKeyframeAtPlayhead('__intensity')}
                  hasAny={keyframeApi.hasAnyKeyframes('__intensity')}
                  onClick={() => keyframeApi.onToggleKeyframe('__intensity', intensity)}
                />
              )}
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={intensity}
            onChange={(e) => onChangeIntensity(parseFloat(e.target.value))}
            className="concat-slider w-full"
          />
        </div>
      )}

      {Array.from(groupedStandard.entries()).map(([groupName, groupParams]) => (
        <div key={groupName} className="flex flex-col gap-2 rounded-lg border border-[var(--t-surface-border)] bg-[var(--t-card)] p-2">
          {groupedStandard.size > 1 && (
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--t-text-faint)]">
              {groupName}
            </div>
          )}

          {groupParams.map((param) => {
            const val = params[param.key] ?? param.default;

            if (param.type === 'bool') {
              const checked = val >= 0.5;
              return (
                <label
                  key={param.key}
                  className="flex cursor-pointer items-center justify-between gap-2 py-0.5"
                >
                  <span className="text-[11px] text-[var(--t-text)]">{param.label}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    onClick={() => onChangeParams({ ...params, [param.key]: checked ? 0 : 1 })}
                    className={`relative h-4 w-8 rounded-full transition-colors ${
                      checked ? 'bg-[var(--t-badge-bg)]' : 'bg-[var(--t-surface-border)]'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-3 w-3 rounded-full transition-transform ${
                        checked
                          ? 'left-[18px] bg-[var(--t-badge-text)]'
                          : 'left-0.5 bg-white'
                      }`}
                    />
                  </button>
                </label>
              );
            }

            if (param.type === 'enum') {
              return (
                <div key={param.key} className="flex flex-col gap-1">
                  <span className="text-[11px] text-[var(--t-text)]">{param.label}</span>
                  <div className="grid grid-cols-2 gap-1">
                    {param.values.map((ev, idx) => {
                      const active = Math.abs(val - ev) < 0.01;
                      return (
                        <button
                          key={ev}
                          type="button"
                          onClick={() => onChangeParams({ ...params, [param.key]: ev })}
                          className={`rounded-md px-2 py-1 text-[10.5px] font-medium transition-colors ${
                            active
                              ? 'bg-[var(--t-badge-bg)] text-[var(--t-badge-text)]'
                              : 'bg-[var(--t-surface)] text-[var(--t-text-dim)] hover:bg-[var(--t-surface-hover)] hover:text-[var(--t-text)]'
                          }`}
                        >
                          {param.labels[idx] ?? ev}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            }

            if (param.type === 'color') {
              const hex = uintToHex(val);
              const isAutoTransparent = (val >>> 0) === 0;
              return (
                <div key={param.key} className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--t-text)]">{param.label}</span>
                  <div className="flex items-center gap-1.5">
                    {pkg.id === 'concat.chroma-key' && (
                      <button
                        type="button"
                        onClick={() => onChangeParams({ ...params, [param.key]: isAutoTransparent ? 0x00b140ff : 0 })}
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          isAutoTransparent
                            ? 'bg-[var(--t-badge-bg)] text-[var(--t-badge-text)]'
                            : 'bg-[var(--t-surface)] text-[var(--t-text-dim)]'
                        }`}
                      >
                        Automático
                      </button>
                    )}
                    <input
                      type="color"
                      value={isAutoTransparent ? '#00b140' : hex}
                      onChange={(e) =>
                        onChangeParams({ ...params, [param.key]: hexToUint(e.target.value, 255) })
                      }
                      className="h-5 w-7 cursor-pointer rounded border border-[var(--t-surface-border)] bg-transparent p-0"
                    />
                    <span className="w-14 text-right font-mono text-[10px] text-[var(--t-text-dim)]">
                      {isAutoTransparent ? 'AUTOM.' : hex.toUpperCase()}
                    </span>
                  </div>
                </div>
              );
            }

            return (
              <div key={param.key} className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[11px] gap-1.5">
                  <span className="text-[var(--t-text)] truncate">{param.label}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[var(--t-text-dim)] tnum">{formatParamValue(param, val)}</span>
                    {keyframeApi && (
                      <KeyframeDiamondBtn
                        atPlayhead={keyframeApi.hasKeyframeAtPlayhead(param.key)}
                        hasAny={keyframeApi.hasAnyKeyframes(param.key)}
                        onClick={() => keyframeApi.onToggleKeyframe(param.key, val)}
                      />
                    )}
                  </div>
                </div>
                <input
                  type="range"
                  min={param.min}
                  max={param.max}
                  step={param.step || (param.type === 'int' ? 1 : 0.01)}
                  value={val}
                  onChange={(e) =>
                    onChangeParams({ ...params, [param.key]: parseFloat(e.target.value) })
                  }
                  className="concat-slider w-full"
                />
              </div>
            );
          })}
        </div>
      ))}

      {wheelParams.length > 0 && (
        <div className="grid grid-cols-3 gap-1.5">
          {wheelParams.map((wp) => (
            <WheelControl
              key={wp.key}
              label={wp.label}
              x={params[`${wp.key}.x`] ?? 0}
              y={params[`${wp.key}.y`] ?? 0}
              master={params[`${wp.key}.m`] ?? 0}
              onChange={(next) =>
                onChangeParams({
                  ...params,
                  [`${wp.key}.x`]: next.x,
                  [`${wp.key}.y`]: next.y,
                  [`${wp.key}.m`]: next.m,
                })
              }
            />
          ))}
        </div>
      )}

      {curveParams.length > 0 && (
        <CurveEditor
          channels={curveParams.map((cp) => ({
            key: cp.key,
            label: cp.label,
            stroke: CURVE_COLORS[cp.key] ?? '#CBF53F',
            points: readCurvePoints(params, cp.key),
          }))}
          onChangeChannel={(key, points) => onChangeParams(writeCurvePoints(params, key, points))}
        />
      )}

      {pkg.params.length === 0 && pkg.kind !== 'filter' && (
        <div className="flex items-center gap-2 rounded-lg border border-[var(--t-surface-border)] bg-[var(--t-card)] px-3 py-2 text-[11px] text-[var(--t-text-dim)]">
          <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--t-text-faint)]" />
          <span>Este módulo funciona automáticamente sin parámetros manuales.</span>
        </div>
      )}
    </div>
  );
};
