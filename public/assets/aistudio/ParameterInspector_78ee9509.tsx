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

interface ParameterInspectorProps {
  pkg: EffectPackage;
  params: Record<string, number>;
  intensity?: number;
  onChangeParams: (next: Record<string, number>) => void;
  onChangeIntensity?: (next: number) => void;
  onReset: () => void;
}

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
}) => {
  const [showWgsl, setShowWgsl] = useState(false);

  // Separate curve and wheel params for rich composite UIs
  const curveParams = pkg.params.filter((p) => p.type === 'curve');
  const wheelParams = pkg.params.filter((p) => p.type === 'wheel');
  const standardParams = pkg.params.filter((p) => p.type !== 'curve' && p.type !== 'wheel');

  // Group standard params by `param.group`
  const groupedStandard = new Map<string, ParamDef[]>();
  for (const p of standardParams) {
    const g = p.group || 'Ajustes';
    const arr = groupedStandard.get(g) ?? [];
    arr.push(p);
    groupedStandard.set(g, arr);
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-white/8 pb-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-[13px] font-semibold text-[#F5F5F7]">{pkg.name}</h3>
            <span className="rounded bg-[#2B2B2E] px-1.5 py-0.5 text-[10px] font-medium text-[#A1A1A6]">
              {pkg.space === 'linear' ? 'espacio lineal' : 'pantalla'}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] leading-snug text-[#A1A1A6]">{pkg.description}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setShowWgsl((v) => !v)}
            title="Ver código fuente del shader"
            className={`rounded-md p-1.5 transition-colors ${
              showWgsl
                ? 'bg-[#CBF53F] text-[#15220A]'
                : 'bg-[#26262B] text-[#A1A1A6] hover:text-[#F5F5F7]'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onReset}
            title="Restablecer parámetros"
            className="rounded-md bg-[#26262B] p-1.5 text-[#A1A1A6] hover:text-[#CBF53F] transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {showWgsl && (
        <pre className="max-h-56 overflow-auto rounded-lg border border-white/10 bg-[#0E0E10] p-2.5 text-[10.5px] leading-relaxed text-[#CBF53F]/90 font-mono">
          {pkg.wgsl}
        </pre>
      )}

      {/* Filter global intensity */}
      {pkg.kind === 'filter' && typeof intensity === 'number' && onChangeIntensity && (
        <div className="flex flex-col gap-1.5 rounded-lg border border-white/8 bg-[#19191B] p-2.5">
          <div className="flex items-center justify-between text-[11.5px]">
            <span className="font-medium text-[#F5F5F7]">Intensidad del filtro</span>
            <span className="font-semibold text-[#CBF53F] tnum">{Math.round(intensity)}%</span>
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

      {/* Standard parameter groups */}
      {Array.from(groupedStandard.entries()).map(([groupName, groupParams]) => (
        <div key={groupName} className="flex flex-col gap-2.5 rounded-lg border border-white/8 bg-[#19191B] p-2.5">
          {groupedStandard.size > 1 && (
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#6E6E73]">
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
                  <span className="text-[11.5px] text-[#F5F5F7]">{param.label}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    onClick={() => onChangeParams({ ...params, [param.key]: checked ? 0 : 1 })}
                    className={`relative h-5 w-9 rounded-full transition-colors ${
                      checked ? 'bg-[#CBF53F]' : 'bg-[#2B2B2E]'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-4 w-4 rounded-full transition-transform ${
                        checked
                          ? 'left-[18px] bg-[#15220A]'
                          : 'left-0.5 bg-[#A1A1A6]'
                      }`}
                    />
                  </button>
                </label>
              );
            }

            if (param.type === 'enum') {
              return (
                <div key={param.key} className="flex flex-col gap-1.5">
                  <span className="text-[11.5px] text-[#F5F5F7]">{param.label}</span>
                  <div className="grid grid-cols-2 gap-1">
                    {param.values.map((ev, idx) => {
                      const active = Math.abs(val - ev) < 0.01;
                      return (
                        <button
                          key={ev}
                          type="button"
                          onClick={() => onChangeParams({ ...params, [param.key]: ev })}
                          className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors ${
                            active
                              ? 'bg-[#CBF53F] text-[#15220A]'
                              : 'bg-[#26262B] text-[#A1A1A6] hover:bg-[#2B2B2E] hover:text-[#F5F5F7]'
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
                  <span className="text-[11.5px] text-[#F5F5F7]">{param.label}</span>
                  <div className="flex items-center gap-1.5">
                    {pkg.id === 'concat.chroma-key' && (
                      <button
                        type="button"
                        onClick={() => onChangeParams({ ...params, [param.key]: isAutoTransparent ? 0x00b140ff : 0 })}
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          isAutoTransparent
                            ? 'bg-[#CBF53F] text-[#15220A]'
                            : 'bg-[#26262B] text-[#A1A1A6]'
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
                      className="h-6 w-8 cursor-pointer rounded border border-white/15 bg-transparent p-0"
                    />
                    <span className="w-16 text-right font-mono text-[10.5px] text-[#A1A1A6]">
                      {isAutoTransparent ? 'AUTOM.' : hex.toUpperCase()}
                    </span>
                  </div>
                </div>
              );
            }

            // float / int slider
            return (
              <div key={param.key} className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="text-[#F5F5F7]">{param.label}</span>
                  <span className="text-[#A1A1A6] tnum">{formatParamValue(param, val)}</span>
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

      {/* Color wheels */}
      {wheelParams.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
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

      {/* Curves */}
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
        <div className="flex items-center gap-2 rounded-lg border border-white/8 bg-[#19191B] px-3 py-2.5 text-[11.5px] text-[#A1A1A6]">
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#6E6E73]" />
          <span>Este módulo funciona automáticamente sin parámetros manuales.</span>
        </div>
      )}
    </div>
  );
};
