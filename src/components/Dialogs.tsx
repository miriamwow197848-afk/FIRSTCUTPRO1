import React, { useEffect, useRef, useState } from 'react';
import { isWebCodecsAvailable } from '../exportWebCodecs';
import { parseTimecode, timecode } from '../model';
import {
  NativeCapabilities,
  getNativeCapabilities,
  isNativeDesktop,
  revealNativeFile,
  saveNativeFileAs,
} from '../nativeBridge';
import { THEME } from '../theme';
import { ExportJob, ExportSettings, WINDOWS_CODECS, isCodecSupportedInBrowser, resolveRecorderFormat } from '../types';

export type VideoFormatId = '1080p HD' | '4K' | 'Vertical' | '720p HD' | 'Cuadrado' | 'Personalizado';

export interface NewProjectConfig {
  name: string;
  custom: boolean;
  eventId: string;
  eventName: string;
  startTimecodeSeconds: number;
  dropFrame: boolean;
  width: number;
  height: number;
  fps: number;
  renderCodec: string;
  colorSpace: string;
  audioChannels: string;
  audioSampleRate: number;
}

const FORMAT_PRESETS: Record<Exclude<VideoFormatId, 'Personalizado'>, { w: number; h: number }[]> = {
  '1080p HD': [{ w: 1920, h: 1080 }],
  '4K': [
    { w: 3840, h: 2160 },
    { w: 4096, h: 2160 },
  ],
  Vertical: [
    { w: 1080, h: 1920 },
    { w: 2160, h: 3840 },
    { w: 720, h: 1280 },
  ],
  '720p HD': [{ w: 1280, h: 720 }],
  Cuadrado: [
    { w: 1080, h: 1080 },
    { w: 2160, h: 2160 },
  ],
};

const FPS_OPTIONS: { value: number; label: string }[] = [
  { value: 23.976, label: '23.98p' },
  { value: 24, label: '24p' },
  { value: 25, label: '25p' },
  { value: 29.97, label: '29.97p' },
  { value: 30, label: '30p' },
  { value: 50, label: '50p' },
  { value: 59.94, label: '59.94p' },
  { value: 60, label: '60p' },
];

export const NewProjectDialog: React.FC<{
  events: { id: string; name: string }[];
  defaultEventId: string;
  onConfirm: (cfg: NewProjectConfig) => void;
  onOpenTemplates?: () => void;
  onClose: () => void;
}> = ({ events, defaultEventId, onConfirm, onOpenTemplates, onClose }) => {
  const [custom, setCustom] = useState(false);
  const [name, setName] = useState('Proyecto sin título');
  const [eventId, setEventId] = useState<string>(defaultEventId || events[0]?.id || '');
  const [fps, setFps] = useState<number>(30);
  const [dropFrame, setDropFrame] = useState<boolean>(false);
  const [startTcText, setStartTcText] = useState<string>('00:00:00:00');
  const [format, setFormat] = useState<VideoFormatId>('1080p HD');
  const [width, setWidth] = useState<number>(1920);
  const [height, setHeight] = useState<number>(1080);
  const [renderCodec, setRenderCodec] = useState<string>('H.264 (AVC)');
  const [colorSpace, setColorSpace] = useState<string>('sRGB / Rec. 709 (Estándar Windows)');
  const [audioChannels, setAudioChannels] = useState<string>('Estéreo');
  const [audioSampleRate, setAudioSampleRate] = useState<number>(48000);

  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = nameInputRef.current;
    if (el) {
      el.focus();
      el.select();
    }
  }, [custom]);

  const handleFormatChange = (nextFmt: VideoFormatId) => {
    setFormat(nextFmt);
    if (nextFmt !== 'Personalizado') {
      const first = FORMAT_PRESETS[nextFmt][0];
      setWidth(first.w);
      setHeight(first.h);
    }
  };

  const handleDropFrameChange = (checked: boolean) => {
    setDropFrame(checked);
    const parsed = parseTimecode(startTcText, fps) ?? 0;
    setStartTcText(timecode(parsed, fps, 0, checked));
  };

  const handleAccept = () => {
    const cleanName = name.trim() || 'Proyecto sin título';
    const parsedTc = custom ? (parseTimecode(startTcText, fps) ?? 0) : 0;
    const chosenEv = events.find((ev) => ev.id === eventId) ?? events[0];
    onConfirm({
      name: cleanName,
      custom,
      eventId: chosenEv?.id || defaultEventId,
      eventName: chosenEv?.name || 'Evento',
      startTimecodeSeconds: parsedTc,
      dropFrame: custom ? dropFrame : false,
      width: custom ? Math.max(160, Math.min(7680, width)) : 1920,
      height: custom ? Math.max(160, Math.min(4320, height)) : 1080,
      fps: custom ? fps : 30,
      renderCodec,
      colorSpace,
      audioChannels,
      audioSampleRate,
    });
  };

  const selectStyle: React.CSSProperties = {
    backgroundColor: THEME.SURFACE,
    borderColor: THEME.SURFACE_BORDER,
    color: THEME.TEXT,
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 select-none"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        else if (e.key === 'Enter' && (e.target as HTMLElement)?.tagName !== 'SELECT') {
          e.preventDefault();
          handleAccept();
        }
      }}
    >
      <div
        className={`${custom ? 'w-[560px]' : 'w-[470px]'} rounded-[10px] border shadow-2xl overflow-hidden transition-all`}
        style={{ backgroundColor: THEME.PANEL, borderColor: THEME.MENU_BORDER }}
      >
        {/* Title bar */}
        <div
          className="h-[30px] px-3 flex items-center justify-between border-b"
          style={{ backgroundColor: THEME.HEADER, borderColor: THEME.BORDER }}
        >
          <span className="text-[12px] font-medium" style={{ color: THEME.TEXT }}>
            Nuevo proyecto
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] px-1 rounded hover:bg-[var(--t-surface-hover)] cursor-default"
            style={{ color: THEME.TEXT_DIM }}
          >
            ✕
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Nombre del proyecto */}
          <div className="grid grid-cols-[160px_1fr] items-center gap-3">
            <label className="text-right text-[12px]" style={{ color: THEME.TEXT }}>
              Nombre del proyecto:
            </label>
            <input
              ref={nameInputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-[26px] px-2 rounded-[4px] border text-[12px] outline-none focus:border-[#3d8bf0]"
              style={{
                backgroundColor: THEME.INPUT,
                borderColor: THEME.ACCENT,
                color: THEME.TEXT,
              }}
            />
          </div>

          {!custom ? (
            /* Modo automático */
            <div className="grid grid-cols-[160px_1fr] items-center gap-3 py-1">
              <span className="text-right text-[12px]" style={{ color: THEME.TEXT }}>
                Vídeo:
              </span>
              <span className="text-[12px]" style={{ color: THEME.TEXT_DIM }}>
                Ajustar según las propiedades del primer clip de vídeo
              </span>
            </div>
          ) : (
            /* Modo personalizado (como la captura) */
            <div className="space-y-3.5">
              {/* En el evento */}
              <div className="grid grid-cols-[160px_1fr] items-center gap-3">
                <label className="text-right text-[12px]" style={{ color: THEME.TEXT }}>
                  En el evento:
                </label>
                <select
                  value={eventId}
                  onChange={(e) => setEventId(e.target.value)}
                  className="w-full h-[24px] px-2 rounded-[5px] border text-[12px] outline-none"
                  style={selectStyle}
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Código de tiempo inicial */}
              <div className="grid grid-cols-[160px_1fr] items-center gap-3">
                <label className="text-right text-[12px]" style={{ color: THEME.TEXT }}>
                  Código de tiempo inicial:
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    value={startTcText}
                    onChange={(e) => setStartTcText(e.target.value)}
                    onBlur={() => {
                      const parsed = parseTimecode(startTcText, fps);
                      if (parsed !== null) {
                        setStartTcText(timecode(parsed, fps, 0, dropFrame));
                      } else {
                        setStartTcText(timecode(0, fps, 0, dropFrame));
                      }
                    }}
                    className="w-[128px] h-[24px] px-2 rounded-[4px] border text-center font-mono text-[12px] outline-none focus:border-[var(--t-accent)]"
                    style={{
                      backgroundColor: THEME.INPUT,
                      borderColor: THEME.INPUT_BORDER,
                      color: THEME.TEXT,
                    }}
                  />
                  <label className="flex items-center gap-1.5 text-[11.5px] cursor-pointer" style={{ color: THEME.TEXT }}>
                    <input
                      type="checkbox"
                      checked={dropFrame}
                      onChange={(e) => handleDropFrameChange(e.target.checked)}
                    />
                    <span>Eliminación de fotogramas</span>
                  </label>
                </div>
              </div>

              {/* Vídeo */}
              <div className="grid grid-cols-[160px_1fr] items-start gap-3">
                <span className="text-right text-[12px] pt-1" style={{ color: THEME.TEXT }}>
                  Vídeo:
                </span>
                <div className="space-y-2.5">
                  <div>
                    <select
                      value={format}
                      onChange={(e) => handleFormatChange(e.target.value as VideoFormatId)}
                      className="w-[210px] h-[24px] px-2 rounded-[5px] border text-[12px] outline-none"
                      style={selectStyle}
                    >
                      <option value="1080p HD">1080p HD</option>
                      <option value="4K">4K</option>
                      <option value="Vertical">Vertical</option>
                      <option value="720p HD">720p HD</option>
                      <option value="Cuadrado">Cuadrado</option>
                      <option value="Personalizado">Personalizado</option>
                    </select>
                    <div className="text-[10.5px] mt-0.5" style={{ color: THEME.TEXT_DIM }}>
                      Formato
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      {format === 'Personalizado' ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={160}
                            max={7680}
                            value={width}
                            onChange={(e) => setWidth(parseInt(e.target.value, 10) || 1920)}
                            className="w-full h-[24px] px-1.5 rounded-[4px] border text-[12px] outline-none"
                            style={{ backgroundColor: THEME.INPUT, borderColor: THEME.INPUT_BORDER, color: THEME.TEXT }}
                          />
                          <span className="text-[11px]" style={{ color: THEME.TEXT_DIM }}>×</span>
                          <input
                            type="number"
                            min={160}
                            max={4320}
                            value={height}
                            onChange={(e) => setHeight(parseInt(e.target.value, 10) || 1080)}
                            className="w-full h-[24px] px-1.5 rounded-[4px] border text-[12px] outline-none"
                            style={{ backgroundColor: THEME.INPUT, borderColor: THEME.INPUT_BORDER, color: THEME.TEXT }}
                          />
                        </div>
                      ) : (
                        <select
                          value={`${width}x${height}`}
                          onChange={(e) => {
                            const [w, h] = e.target.value.split('x').map(Number);
                            setWidth(w);
                            setHeight(h);
                          }}
                          className="w-full h-[24px] px-2 rounded-[5px] border text-[12px] outline-none"
                          style={selectStyle}
                        >
                          {FORMAT_PRESETS[format].map((res) => (
                            <option key={`${res.w}x${res.h}`} value={`${res.w}x${res.h}`}>
                              {res.w}×{res.h}
                            </option>
                          ))}
                        </select>
                      )}
                      <div className="text-[10.5px] mt-0.5" style={{ color: THEME.TEXT_DIM }}>
                        Resolución
                      </div>
                    </div>

                    <div>
                      <select
                        value={fps}
                        onChange={(e) => setFps(parseFloat(e.target.value))}
                        className="w-full h-[24px] px-2 rounded-[5px] border text-[12px] outline-none"
                        style={selectStyle}
                      >
                        {FPS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <div className="text-[10.5px] mt-0.5" style={{ color: THEME.TEXT_DIM }}>
                        Velocidad
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Renderización */}
              <div className="grid grid-cols-[160px_1fr] items-start gap-3">
                <span className="text-right text-[12px] pt-1" style={{ color: THEME.TEXT }}>
                  Renderización:
                </span>
                <div className="space-y-2.5">
                  <div>
                    <select
                      value={renderCodec}
                      onChange={(e) => setRenderCodec(e.target.value)}
                      className="w-full h-[24px] px-2 rounded-[5px] border text-[12px] outline-none"
                      style={selectStyle}
                    >
                      {WINDOWS_CODECS.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <div className="text-[10.5px] mt-0.5" style={{ color: THEME.TEXT_DIM }}>
                      Códec de renderización (Windows)
                    </div>
                  </div>
                  <div>
                    <select
                      value={colorSpace}
                      onChange={(e) => setColorSpace(e.target.value)}
                      className="w-full h-[24px] px-2 rounded-[5px] border text-[12px] outline-none"
                      style={selectStyle}
                    >
                      <option value="sRGB / Rec. 709 (Estándar Windows)">sRGB / Rec. 709 (Estándar Windows)</option>
                      <option value="Rec. 2020 HLG (HDR Windows 11)">Rec. 2020 HLG (HDR Windows 11)</option>
                      <option value="Rec. 2020 PQ (HDR10 Windows 11)">Rec. 2020 PQ (HDR10 Windows 11)</option>
                    </select>
                    <div className="text-[10.5px] mt-0.5" style={{ color: THEME.TEXT_DIM }}>
                      Espacio de color
                    </div>
                  </div>
                </div>
              </div>

              {/* Audio */}
              <div className="grid grid-cols-[160px_1fr] items-start gap-3">
                <span className="text-right text-[12px] pt-1" style={{ color: THEME.TEXT }}>
                  Audio:
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <select
                      value={audioChannels}
                      onChange={(e) => setAudioChannels(e.target.value)}
                      className="w-full h-[24px] px-2 rounded-[5px] border text-[12px] outline-none"
                      style={selectStyle}
                    >
                      <option value="Estéreo">Estéreo</option>
                      <option value="Mono">Mono</option>
                    </select>
                    <div className="text-[10.5px] mt-0.5" style={{ color: THEME.TEXT_DIM }}>
                      Canales
                    </div>
                  </div>
                  <div>
                    <select
                      value={audioSampleRate}
                      onChange={(e) => setAudioSampleRate(parseInt(e.target.value, 10))}
                      className="w-full h-[24px] px-2 rounded-[5px] border text-[12px] outline-none"
                      style={selectStyle}
                    >
                      <option value={44100}>44,1 kHz</option>
                      <option value={48000}>48 kHz</option>
                      <option value={96000}>96 kHz</option>
                    </select>
                    <div className="text-[10.5px] mt-0.5" style={{ color: THEME.TEXT_DIM }}>
                      Frecuencia de muestreo de audio
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="h-px my-1" style={{ backgroundColor: THEME.HAIRLINE }} />

          {/* Bottom action bar */}
          <div className="flex items-center justify-between pt-0.5 gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCustom((c) => !c)}
                className="px-3 py-1 rounded-[5px] border text-[12px] cursor-default hover:brightness-110"
                style={{
                  backgroundColor: THEME.SURFACE,
                  borderColor: THEME.SURFACE_BORDER,
                  color: THEME.TEXT,
                }}
              >
                {custom ? 'Usar ajustes automáticos' : 'Usar ajustes personalizados'}
              </button>
              {onOpenTemplates && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenTemplates();
                  }}
                  className="px-2.5 py-1 rounded-[5px] border text-[12px] cursor-default hover:brightness-110"
                  style={{
                    backgroundColor: THEME.ACCENT_SOFT,
                    borderColor: THEME.ACCENT,
                    color: THEME.TEXT,
                  }}
                >
                  Desde plantilla…
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1 rounded-[5px] border text-[12px] cursor-default hover:brightness-110"
                style={{
                  backgroundColor: THEME.SURFACE,
                  borderColor: THEME.SURFACE_BORDER,
                  color: THEME.TEXT,
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleAccept}
                className="px-4 py-1 rounded-[5px] text-[12px] text-white font-medium cursor-default hover:brightness-110"
                style={{ backgroundColor: THEME.ACCENT_DIM }}
              >
                Aceptar
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const NewEventDialog: React.FC<{
  libraries: { id: string; name: string }[];
  defaultLibraryId: string;
  defaultName: string;
  onConfirm: (name: string, libraryId: string, createProject: boolean) => void;
  onClose: () => void;
}> = ({ libraries, defaultLibraryId, defaultName, onConfirm, onClose }) => {
  const [name, setName] = useState(defaultName);
  const [libraryId, setLibraryId] = useState(defaultLibraryId || libraries[0]?.id || '');
  const [createProject, setCreateProject] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const submit = () => {
    onConfirm(name.trim() || defaultName, libraryId, createProject);
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 select-none"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        else if (e.key === 'Enter' && (e.target as HTMLElement)?.tagName !== 'SELECT') {
          e.preventDefault();
          submit();
        }
      }}
    >
      <div
        className="w-[440px] rounded-[10px] border shadow-2xl overflow-hidden"
        style={{ backgroundColor: THEME.PANEL, borderColor: THEME.MENU_BORDER }}
      >
        <div
          className="h-[30px] px-3 flex items-center justify-between border-b"
          style={{ backgroundColor: THEME.HEADER, borderColor: THEME.BORDER }}
        >
          <span className="text-[12px] font-medium" style={{ color: THEME.TEXT }}>
            Nuevo evento
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] px-1 rounded hover:bg-[var(--t-surface-hover)] cursor-default"
            style={{ color: THEME.TEXT_DIM }}
          >
            ✕
          </button>
        </div>
        <div className="p-5 space-y-3.5">
          <div className="grid grid-cols-[130px_1fr] items-center gap-3">
            <label className="text-right text-[12px]" style={{ color: THEME.TEXT }}>
              Nombre del evento:
            </label>
            <input
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-[26px] px-2 rounded-[4px] border text-[12px] outline-none focus:border-[#3d8bf0]"
              style={{ backgroundColor: THEME.INPUT, borderColor: THEME.ACCENT, color: THEME.TEXT }}
            />
          </div>
          <div className="grid grid-cols-[130px_1fr] items-center gap-3">
            <label className="text-right text-[12px]" style={{ color: THEME.TEXT }}>
              En la biblioteca:
            </label>
            <select
              value={libraryId}
              onChange={(e) => setLibraryId(e.target.value)}
              className="w-full h-[24px] px-2 rounded-[5px] border text-[12px] outline-none"
              style={{ backgroundColor: THEME.SURFACE, borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT }}
            >
              {libraries.map((lib) => (
                <option key={lib.id} value={lib.id}>
                  {lib.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-[130px_1fr] items-center gap-3">
            <span />
            <label className="flex items-center gap-2 text-[12px] cursor-pointer" style={{ color: THEME.TEXT }}>
              <input
                type="checkbox"
                checked={createProject}
                onChange={(e) => setCreateProject(e.target.checked)}
              />
              <span>Crear un nuevo proyecto</span>
            </label>
          </div>
          <div className="h-px my-1" style={{ backgroundColor: THEME.HAIRLINE }} />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1 rounded-[5px] border text-[12px] cursor-default hover:brightness-110"
              style={{ backgroundColor: THEME.SURFACE, borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT }}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={submit}
              className="px-4 py-1 rounded-[5px] text-[12px] text-white font-medium cursor-default hover:brightness-110"
              style={{ backgroundColor: THEME.ACCENT_DIM }}
            >
              Aceptar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const NewLibraryDialog: React.FC<{
  onConfirm: (name: string) => void;
  onClose: () => void;
}> = ({ onConfirm, onClose }) => {
  const [name, setName] = useState('Nueva biblioteca');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const submit = () => {
    onConfirm(name.trim() || 'Nueva biblioteca');
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 select-none"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        else if (e.key === 'Enter') {
          e.preventDefault();
          submit();
        }
      }}
    >
      <div
        className="w-[420px] rounded-[10px] border shadow-2xl overflow-hidden"
        style={{ backgroundColor: THEME.PANEL, borderColor: THEME.MENU_BORDER }}
      >
        <div
          className="h-[30px] px-3 flex items-center justify-between border-b"
          style={{ backgroundColor: THEME.HEADER, borderColor: THEME.BORDER }}
        >
          <span className="text-[12px] font-medium" style={{ color: THEME.TEXT }}>
            Nueva biblioteca
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] px-1 rounded hover:bg-[var(--t-surface-hover)] cursor-default"
            style={{ color: THEME.TEXT_DIM }}
          >
            ✕
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-[135px_1fr] items-center gap-3">
            <label className="text-right text-[12px]" style={{ color: THEME.TEXT }}>
              Nombre de biblioteca:
            </label>
            <input
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-[26px] px-2 rounded-[4px] border text-[12px] outline-none focus:border-[#3d8bf0]"
              style={{ backgroundColor: THEME.INPUT, borderColor: THEME.ACCENT, color: THEME.TEXT }}
            />
          </div>
          <div className="h-px" style={{ backgroundColor: THEME.HAIRLINE }} />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1 rounded-[5px] border text-[12px] cursor-default hover:brightness-110"
              style={{ backgroundColor: THEME.SURFACE, borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT }}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={submit}
              className="px-4 py-1 rounded-[5px] text-[12px] text-white font-medium cursor-default hover:brightness-110"
              style={{ backgroundColor: THEME.ACCENT_DIM }}
            >
              Guardar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const RenameDialog: React.FC<{
  title: string;
  initialValue: string;
  onConfirm: (nextName: string) => void;
  onClose: () => void;
}> = ({ title, initialValue, onConfirm, onClose }) => {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const submit = () => {
    onConfirm(value.trim() || initialValue);
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 select-none"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        else if (e.key === 'Enter') {
          e.preventDefault();
          submit();
        }
      }}
    >
      <div
        className="w-[380px] rounded-[10px] border shadow-2xl overflow-hidden"
        style={{ backgroundColor: THEME.PANEL, borderColor: THEME.MENU_BORDER }}
      >
        <div
          className="h-[30px] px-3 flex items-center justify-between border-b"
          style={{ backgroundColor: THEME.HEADER, borderColor: THEME.BORDER }}
        >
          <span className="text-[12px] font-medium" style={{ color: THEME.TEXT }}>
            {title}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] px-1 rounded hover:bg-[var(--t-surface-hover)] cursor-default"
            style={{ color: THEME.TEXT_DIM }}
          >
            ✕
          </button>
        </div>
        <div className="p-4 space-y-3">
          <input
            ref={inputRef}
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="w-full h-[26px] px-2 rounded-[4px] border text-[12px] outline-none focus:border-[#3d8bf0]"
            style={{ backgroundColor: THEME.INPUT, borderColor: THEME.ACCENT, color: THEME.TEXT }}
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1 rounded-[5px] border text-[12px] cursor-default hover:brightness-110"
              style={{ backgroundColor: THEME.SURFACE, borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT }}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={submit}
              className="px-3.5 py-1 rounded-[5px] text-[12px] text-white font-medium cursor-default hover:brightness-110"
              style={{ backgroundColor: THEME.ACCENT_DIM }}
            >
              Aceptar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const NewCompoundClipDialog: React.FC<{
  defaultName: string;
  clipCount: number;
  onConfirm: (name: string) => void;
  onClose: () => void;
}> = ({ defaultName, clipCount, onConfirm, onClose }) => {
  const [name, setName] = useState(defaultName);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const submit = () => onConfirm(name.trim() || defaultName);

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 select-none"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        else if (e.key === 'Enter') {
          e.preventDefault();
          submit();
        }
      }}
    >
      <div
        className="w-[420px] rounded-[10px] border shadow-2xl overflow-hidden"
        style={{ backgroundColor: THEME.PANEL, borderColor: THEME.MENU_BORDER }}
      >
        <div
          className="h-[30px] px-3 flex items-center justify-between border-b"
          style={{ backgroundColor: THEME.HEADER, borderColor: THEME.BORDER }}
        >
          <span className="text-[12px] font-medium" style={{ color: THEME.TEXT }}>
            Nuevo clip compuesto
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] px-1 rounded hover:bg-[var(--t-surface-hover)] cursor-default"
            style={{ color: THEME.TEXT_DIM }}
          >
            ✕
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div className="text-[11px]" style={{ color: THEME.TEXT_DIM }}>
            Agrupa {clipCount} clip{clipCount === 1 ? '' : 's'} seleccionado{clipCount === 1 ? '' : 's'} en un único clip compuesto editable.
          </div>
          <div className="grid grid-cols-[120px_1fr] items-center gap-3">
            <label className="text-right text-[12px]" style={{ color: THEME.TEXT }}>
              Nombre:
            </label>
            <input
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-[26px] px-2 rounded-[4px] border text-[12px] outline-none focus:border-[#3d8bf0]"
              style={{ backgroundColor: THEME.INPUT, borderColor: THEME.ACCENT, color: THEME.TEXT }}
            />
          </div>
          <div className="h-px" style={{ backgroundColor: THEME.HAIRLINE }} />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1 rounded-[5px] border text-[12px] cursor-default hover:brightness-110"
              style={{ backgroundColor: THEME.SURFACE, borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT }}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={submit}
              className="px-4 py-1 rounded-[5px] text-[12px] text-white font-medium cursor-default hover:brightness-110"
              style={{ backgroundColor: THEME.ACCENT_DIM }}
            >
              Aceptar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ChangeDurationDialog: React.FC<{
  clipName: string;
  initialSeconds: number;
  maxSeconds?: number;
  fps: number;
  onConfirm: (seconds: number) => void;
  onClose: () => void;
}> = ({ clipName, initialSeconds, maxSeconds, fps, onConfirm, onClose }) => {
  const [secondsText, setSecondsText] = useState(initialSeconds.toFixed(2));
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const parsed = Math.max(1 / Math.max(1, fps), parseFloat(secondsText.replace(',', '.')) || initialSeconds);

  const submit = () => {
    onConfirm(maxSeconds ? Math.min(maxSeconds, parsed) : parsed);
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 select-none"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        else if (e.key === 'Enter') {
          e.preventDefault();
          submit();
        }
      }}
    >
      <div
        className="w-[410px] rounded-[10px] border shadow-2xl overflow-hidden"
        style={{ backgroundColor: THEME.PANEL, borderColor: THEME.MENU_BORDER }}
      >
        <div
          className="h-[30px] px-3 flex items-center justify-between border-b"
          style={{ backgroundColor: THEME.HEADER, borderColor: THEME.BORDER }}
        >
          <span className="text-[12px] font-medium" style={{ color: THEME.TEXT }}>
            Cambiar duración
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] px-1 rounded hover:bg-[var(--t-surface-hover)] cursor-default"
            style={{ color: THEME.TEXT_DIM }}
          >
            ✕
          </button>
        </div>
        <div className="p-5 space-y-3.5">
          <div className="text-[11px] truncate" style={{ color: THEME.TEXT_DIM }}>
            Clip: <span style={{ color: THEME.TEXT }}>{clipName}</span>
          </div>
          <div className="grid grid-cols-[135px_1fr] items-center gap-3">
            <label className="text-right text-[12px]" style={{ color: THEME.TEXT }}>
              Duración (seg):
            </label>
            <input
              ref={inputRef}
              type="number"
              min={0.05}
              max={maxSeconds}
              step={0.1}
              value={secondsText}
              onChange={(e) => setSecondsText(e.target.value)}
              className="w-full h-[26px] px-2 rounded-[4px] border font-mono text-[12px] outline-none focus:border-[#3d8bf0]"
              style={{ backgroundColor: THEME.INPUT, borderColor: THEME.ACCENT, color: THEME.TEXT }}
            />
          </div>
          <div className="grid grid-cols-[135px_1fr] items-center gap-3 text-[11px]">
            <span className="text-right" style={{ color: THEME.TEXT_FAINT }}>
              Código de tiempo:
            </span>
            <span className="font-mono" style={{ color: THEME.TEXT }}>
              {timecode(parsed, fps)}
              {maxSeconds ? ` (máx. ${maxSeconds.toFixed(2)} s)` : ''}
            </span>
          </div>
          <div className="h-px" style={{ backgroundColor: THEME.HAIRLINE }} />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1 rounded-[5px] border text-[12px] cursor-default hover:brightness-110"
              style={{ backgroundColor: THEME.SURFACE, borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT }}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={submit}
              className="px-4 py-1 rounded-[5px] text-[12px] text-white font-medium cursor-default hover:brightness-110"
              style={{ backgroundColor: THEME.ACCENT_DIM }}
            >
              Aceptar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const CustomSpeedDialog: React.FC<{
  clipName: string;
  initialSpeed: number;
  initialReversed: boolean;
  onConfirm: (speed: number, reversed: boolean) => void;
  onClose: () => void;
}> = ({ clipName, initialSpeed, initialReversed, onConfirm, onClose }) => {
  const [pctText, setPctText] = useState(String(Math.round(initialSpeed * 100)));
  const [reversed, setReversed] = useState(initialReversed);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const submit = () => {
    const pct = Math.max(5, Math.min(2000, parseFloat(pctText) || 100));
    onConfirm(pct / 100, reversed);
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 select-none"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        else if (e.key === 'Enter') {
          e.preventDefault();
          submit();
        }
      }}
    >
      <div
        className="w-[420px] rounded-[10px] border shadow-2xl overflow-hidden"
        style={{ backgroundColor: THEME.PANEL, borderColor: THEME.MENU_BORDER }}
      >
        <div
          className="h-[30px] px-3 flex items-center justify-between border-b"
          style={{ backgroundColor: THEME.HEADER, borderColor: THEME.BORDER }}
        >
          <span className="text-[12px] font-medium" style={{ color: THEME.TEXT }}>
            Velocidad personalizada
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] px-1 rounded hover:bg-[var(--t-surface-hover)] cursor-default"
            style={{ color: THEME.TEXT_DIM }}
          >
            ✕
          </button>
        </div>
        <div className="p-5 space-y-3.5">
          <div className="text-[11px] truncate" style={{ color: THEME.TEXT_DIM }}>
            Clip: <span style={{ color: THEME.TEXT }}>{clipName}</span>
          </div>
          <div className="grid grid-cols-[120px_1fr] items-center gap-3">
            <label className="text-right text-[12px]" style={{ color: THEME.TEXT }}>
              Velocidad (%):
            </label>
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                type="number"
                min={5}
                max={2000}
                step={5}
                value={pctText}
                onChange={(e) => setPctText(e.target.value)}
                className="w-28 h-[26px] px-2 rounded-[4px] border font-mono text-[12px] outline-none focus:border-[#3d8bf0]"
                style={{ backgroundColor: THEME.INPUT, borderColor: THEME.ACCENT, color: THEME.TEXT }}
              />
              <span className="text-[11px]" style={{ color: THEME.TEXT_DIM }}>
                % (100% = normal)
              </span>
            </div>
          </div>
          <div className="grid grid-cols-[120px_1fr] items-center gap-3">
            <span />
            <div className="flex flex-wrap gap-1.5">
              {[25, 50, 100, 200, 400].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setPctText(String(v))}
                  className="px-2 py-0.5 rounded-[4px] border text-[11px] cursor-default hover:brightness-110"
                  style={{
                    backgroundColor: Number(pctText) === v ? THEME.ACCENT_DIM : THEME.SURFACE,
                    borderColor: THEME.SURFACE_BORDER,
                    color: Number(pctText) === v ? '#ffffff' : THEME.TEXT,
                  }}
                >
                  {v}%
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-[120px_1fr] items-center gap-3">
            <span />
            <label className="flex items-center gap-2 text-[12px] cursor-pointer" style={{ color: THEME.TEXT }}>
              <input
                type="checkbox"
                checked={reversed}
                onChange={(e) => setReversed(e.target.checked)}
              />
              <span>Invertir reproducción</span>
            </label>
          </div>
          <div className="h-px" style={{ backgroundColor: THEME.HAIRLINE }} />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1 rounded-[5px] border text-[12px] cursor-default hover:brightness-110"
              style={{ backgroundColor: THEME.SURFACE, borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT }}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={submit}
              className="px-4 py-1 rounded-[5px] text-[12px] text-white font-medium cursor-default hover:brightness-110"
              style={{ backgroundColor: THEME.ACCENT_DIM }}
            >
              Aceptar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface ExportSettingsDialogProps {
  settings: ExportSettings;
  onChange: (s: ExportSettings) => void;
  onStart: () => void;
  onClose: () => void;
}

export const ExportSettingsDialog: React.FC<ExportSettingsDialogProps> = ({
  settings,
  onChange,
  onStart,
  onClose,
}) => {
  const [nativeCaps, setNativeCaps] = useState<NativeCapabilities | null>(null);
  useEffect(() => {
    if (isNativeDesktop()) {
      void getNativeCapabilities().then(setNativeCaps);
    }
  }, []);

  const resolved = resolveRecorderFormat(settings.codec, settings.includeAudio);
  const webCodecsOk = isWebCodecsAvailable();
  const nativeFfmpegOk = Boolean(nativeCaps?.ffmpegAvailable);
  const selectedDef = WINDOWS_CODECS.find((c) => c.id === settings.codec);
  const useGpu = Boolean((settings.hardwareGpu ?? true) && (nativeFfmpegOk || webCodecsOk) && resolved.mode !== 'avi');
  const sizePresets = ['1920x1080', '1280x720', '3840x2160', '1080x1920', '1080x1080', '854x480'];
  const currentSize = `${settings.w}x${settings.h}`;

  return (
    <div className="fixed inset-0 bg-black/55 flex items-center justify-center z-50">
      <div
        className="w-[500px] rounded-[8px] border shadow-2xl overflow-hidden"
        style={{ backgroundColor: THEME.PANEL_ALT, borderColor: THEME.BORDER }}
      >
        <div
          className="h-[28px] px-3 flex items-center justify-between border-b"
          style={{ backgroundColor: THEME.HEADER, borderColor: THEME.BORDER }}
        >
          <span className="text-[12px]" style={{ color: THEME.TEXT }}>
            Exportar vídeo (Windows 11)
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] cursor-default"
            style={{ color: THEME.TEXT_DIM }}
          >
            ✕
          </button>
        </div>
        <div className="p-4 space-y-3">
          {nativeFfmpegOk && nativeCaps && (
            <div
              className="px-2.5 py-1.5 rounded-[4px] border text-[10.5px]"
              style={{
                backgroundColor: THEME.ACCENT_SOFT,
                borderColor: THEME.ACCENT,
                color: THEME.TEXT,
              }}
            >
              Motor Nativo Windows activo · {nativeCaps.totalMemGB} GB RAM ·{' '}
              {[
                nativeCaps.hasNvenc.h264 || nativeCaps.hasNvenc.hevc || nativeCaps.hasNvenc.av1
                  ? 'NVIDIA NVENC'
                  : 'FFmpeg CPU',
                nativeCaps.hasProRes ? 'ProRes' : null,
                nativeCaps.hasDnxhr ? 'DNxHR' : null,
                nativeCaps.hasNvenc.av1 ? 'AV1 RTX' : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
          <div className="flex items-center gap-3">
            <span className="w-16 text-[11px]" style={{ color: THEME.TEXT_DIM }}>
              Nombre
            </span>
            <input
              type="text"
              value={settings.name}
              onChange={(e) => onChange({ ...settings, name: e.target.value })}
              className="flex-1 px-2 py-1 rounded-[4px] border text-[12px] outline-none"
              style={{
                backgroundColor: THEME.INPUT,
                borderColor: THEME.INPUT_BORDER,
                color: THEME.TEXT,
              }}
            />
          </div>
          <div className="flex items-center gap-3">
            <span className="w-16 text-[11px]" style={{ color: THEME.TEXT_DIM }}>
              Tamaño
            </span>
            <select
              value={currentSize}
              onChange={(e) => {
                const [w, h] = e.target.value.split('x').map(Number);
                onChange({ ...settings, w, h });
              }}
              className="flex-1 h-[26px] px-2 rounded-[4px] border text-[12px] outline-none"
              style={{
                backgroundColor: THEME.SURFACE,
                borderColor: THEME.SURFACE_BORDER,
                color: THEME.TEXT,
              }}
            >
              <option value="1920x1080">1920 × 1080 (1080p HD)</option>
              <option value="1280x720">1280 × 720 (720p HD)</option>
              <option value="3840x2160">3840 × 2160 (4K UHD)</option>
              <option value="1080x1920">1080 × 1920 (Vertical)</option>
              <option value="1080x1080">1080 × 1080 (Cuadrado)</option>
              <option value="854x480">854 × 480 (480p)</option>
              {!sizePresets.includes(currentSize) && (
                <option value={currentSize}>
                  {settings.w} × {settings.h} (Proyecto)
                </option>
              )}
            </select>
          </div>
          <div className="flex items-center gap-3">
            <span className="w-16 text-[11px]" style={{ color: THEME.TEXT_DIM }}>
              Códec
            </span>
            <select
              value={settings.codec}
              onChange={(e) => onChange({ ...settings, codec: e.target.value })}
              className="flex-1 h-[26px] px-2 rounded-[4px] border text-[12px] outline-none"
              style={{
                backgroundColor: THEME.SURFACE,
                borderColor: THEME.SURFACE_BORDER,
                color: THEME.TEXT,
              }}
            >
              {WINDOWS_CODECS.map((c) => {
                const ok = nativeFfmpegOk ? true : !c.desktopOnly && isCodecSupportedInBrowser(c.id);
                const suffix = c.desktopOnly
                  ? nativeFfmpegOk
                    ? ''
                    : ' (requiere .exe Windows)'
                  : ok
                    ? ''
                    : ' (alternativa WebM)';
                return (
                  <option key={c.id} value={c.id} disabled={Boolean(c.desktopOnly && !nativeFfmpegOk)}>
                    {c.label}
                    {suffix}
                  </option>
                );
              })}
            </select>
          </div>
          <label className="flex items-center gap-2 text-[11.5px] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.includeAudio}
              onChange={(e) => onChange({ ...settings, includeAudio: e.target.checked })}
            />
            <span>Incluir audio dentro del vídeo exportado (y copia .wav)</span>
          </label>
          {(nativeFfmpegOk || webCodecsOk) && resolved.mode !== 'avi' && !selectedDef?.desktopOnly && (
            <label className="flex items-center gap-2 text-[11.5px] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.hardwareGpu ?? true}
                onChange={(e) => onChange({ ...settings, hardwareGpu: e.target.checked })}
              />
              <span>
                {nativeFfmpegOk
                  ? 'Usar motor nativo FFmpeg RTX NVENC (MP4/MOV acelerado por hardware)'
                  : 'Usar aceleración por hardware GPU (WebCodecs MP4/WebM)'}
              </span>
            </label>
          )}
          <div className="h-px" style={{ backgroundColor: THEME.HAIRLINE }} />
          <p className="text-[10.5px]" style={{ color: THEME.TEXT_FAINT }}>
            {resolved.mode === 'avi'
              ? 'Exportación AVI MJPEG + PCM sin pérdida temporal con audio WAV integrado.'
              : nativeFfmpegOk
                ? `Exportación directa a disco mediante FFmpeg nativo (${settings.codec}) con soporte ProRes, DNxHR, 10-bit HEVC y NVIDIA NVENC.`
                : useGpu
                  ? `Motor rápido WebCodecs GPU (${settings.codec}) más rápido que el tiempo real con audio sincronizado (con respaldo automático MediaRecorder).`
                  : `Salida para Windows en .${resolved.ext} (${resolved.usedCodec})${
                      resolved.fallback
                        ? ' — este navegador usará alternativa compatible con Windows 11/VLC.'
                        : ' compatible con Windows y editores de vídeo.'
                    }`}{' '}
            Opcionalmente genera audio WAV PCM sin compresión.
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1 rounded-[4px] border text-[12px] cursor-default"
              style={{
                backgroundColor: THEME.SURFACE,
                borderColor: THEME.SURFACE_BORDER,
                color: THEME.TEXT,
              }}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={onStart}
              className="px-3 py-1 rounded-[4px] text-[12px] text-white cursor-default hover:brightness-110"
              style={{ backgroundColor: THEME.ACCENT_DIM }}
            >
              Exportar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ExportProgressDialog: React.FC<{
  job: ExportJob;
  onClose: () => void;
}> = ({ job, onClose }) => {
  const pct = Math.min(100, Math.round((job.frame / Math.max(1, job.total)) * 100));
  const videoExt = job.videoFilename?.endsWith('.avi')
    ? '.avi'
    : job.videoFilename?.endsWith('.mov')
      ? '.mov'
      : job.videoFilename?.endsWith('.mp4')
        ? '.mp4'
        : '.webm';
  return (
    <div className="fixed inset-0 bg-black/55 flex items-center justify-center z-50">
      <div
        className="w-[440px] rounded-[8px] border shadow-2xl overflow-hidden"
        style={{ backgroundColor: THEME.PANEL_ALT, borderColor: THEME.BORDER }}
      >
        <div
          className="h-[28px] px-3 flex items-center border-b"
          style={{ backgroundColor: THEME.HEADER, borderColor: THEME.BORDER }}
        >
          <span className="text-[12px]" style={{ color: THEME.TEXT }}>
            Exportar
          </span>
        </div>
        <div className="p-4 space-y-3">
          <div
            className="w-full h-3 rounded-[3px] overflow-hidden border"
            style={{ backgroundColor: THEME.INPUT, borderColor: THEME.INPUT_BORDER }}
          >
            <div
              className="h-full transition-all"
              style={{ width: `${pct}%`, backgroundColor: THEME.ACCENT }}
            />
          </div>
          <div className="flex items-center justify-between text-[11]" style={{ color: THEME.TEXT_DIM }}>
            <span>{job.status}</span>
            <span className="font-mono">{pct}%</span>
          </div>
          {job.error && (
            <div className="text-[10.5px]" style={{ color: THEME.MARK }}>
              {job.error}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {job.nativePath && (
              <>
                <button
                  type="button"
                  onClick={() => void revealNativeFile(job.nativePath!)}
                  className="px-3 py-1 rounded-[4px] text-[11.5px] text-white cursor-default hover:brightness-110"
                  style={{ backgroundColor: THEME.ACCENT_DIM }}
                >
                  Abrir carpeta ({videoExt})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void saveNativeFileAs(job.nativePath!, job.videoFilename || `exportacion${videoExt}`)
                  }
                  className="px-3 py-1 rounded-[4px] border text-[11.5px] cursor-default hover:brightness-110"
                  style={{
                    backgroundColor: THEME.SURFACE,
                    borderColor: THEME.SURFACE_BORDER,
                    color: THEME.TEXT,
                  }}
                >
                  Guardar copia en…
                </button>
              </>
            )}
            {job.videoUrl && (
              <a
                href={job.videoUrl}
                download={job.videoFilename || `exportacion${videoExt}`}
                className="px-3 py-1 rounded-[4px] text-[11.5px] text-white inline-block"
                style={{ backgroundColor: THEME.ACCENT_DIM }}
              >
                Descargar vídeo ({videoExt})
              </a>
            )}
            {job.wavUrl && (
              <a
                href={job.wavUrl}
                download={job.wavFilename || 'mezcla.wav'}
                className="px-3 py-1 rounded-[4px] border text-[11.5px] inline-block"
                style={{
                  backgroundColor: THEME.SURFACE,
                  borderColor: THEME.SURFACE_BORDER,
                  color: THEME.TEXT,
                }}
              >
                Descargar audio (.wav)
              </a>
            )}
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1 rounded-[4px] border text-[12px] cursor-default"
              style={{
                backgroundColor: THEME.SURFACE,
                borderColor: THEME.SURFACE_BORDER,
                color: THEME.TEXT,
              }}
            >
              {job.finished ? 'Listo' : 'Cancelar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const HelpDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const rows: [string, string][] = [
    ['Reproducir / pausar', 'Espacio'],
    ['Atrás / adelante (J, L)', 'J / L'],
    ['Pausar', 'K'],
    ['1 fotograma atrás / adelante', '← / →'],
    ['10 fotogramas atrás / adelante', 'Shift + ← / →'],
    ['Herramienta Seleccionar', 'A'],
    ['Herramienta Cuchilla', 'B'],
    ['Herramienta Recortar', 'T'],
    ['Herramienta Rango', 'R'],
    ['Herramienta Mano', 'H'],
    ['Herramienta Posición', 'P'],
    ['Cortar en el cabezal', 'Ctrl + B'],
    ['Congelar fotograma', 'Shift + H'],
    ['Reencuadre 16:9 ↔ 9:16', 'Alt + R'],
    ['Nuevo clip compuesto', 'Alt + G'],
    ['Cambiar duración del clip', 'Ctrl + D'],
    ['Añadir al final', 'E'],
    ['Insertar (rizo)', 'W'],
    ['Sobrescribir', 'D'],
    ['Conectar a la línea principal', 'Q'],
    ['Disolución cruzada en corte', 'Ctrl + T'],
    ['Añadir título', 'Ctrl + Shift + T'],
    ['Eliminar (rizo)', 'Supr / Retroceso'],
    ['Ajuste magnético', 'N'],
    ['Exploración (Skimming)', 'S'],
    ['Activar / desactivar clip', 'V'],
    ['Marcador', 'M'],
    ['Entrada / Salida', 'I / O'],
    ['Corte anterior / siguiente', 'Ctrl + ← / →'],
    ['Deshacer / Rehacer', 'Ctrl + Z / Ctrl + Shift + Z'],
    ['Nuevo proyecto', 'Ctrl + N'],
    ['Nuevo evento', 'Alt + N'],
    ['Importar multimedia', 'Ctrl + I'],
    ['Exportar vídeo', 'Ctrl + E'],
    ['Inspector', 'Ctrl + 4'],
    ['Zoom línea de tiempo', 'Ctrl + + / Ctrl + -'],
    ['Ajustar línea de tiempo', 'Shift + Z'],
  ];

  return (
    <div className="fixed inset-0 bg-black/55 flex items-center justify-center z-50">
      <div
        className="w-[520px] max-h-[80vh] flex flex-col rounded-[8px] border shadow-2xl overflow-hidden"
        style={{ backgroundColor: THEME.PANEL_ALT, borderColor: THEME.BORDER }}
      >
        <div
          className="h-[28px] px-3 flex items-center justify-between border-b shrink-0"
          style={{ backgroundColor: THEME.HEADER, borderColor: THEME.BORDER }}
        >
          <span className="text-[12px]" style={{ color: THEME.TEXT }}>
            Atajos de teclado
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] cursor-default"
            style={{ color: THEME.TEXT_DIM }}
          >
            ✕
          </button>
        </div>
        <div className="p-4 overflow-y-auto grid grid-cols-2 gap-x-6 gap-y-1 text-[11px]">
          {rows.map(([action, key]) => (
            <React.Fragment key={action}>
              <div style={{ color: THEME.TEXT }}>{action}</div>
              <div className="font-mono" style={{ color: THEME.TEXT_DIM }}>
                {key}
              </div>
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  );
};

export const AboutDialog: React.FC<{ onClose: () => void; onShowSplash?: () => void }> = ({
  onClose,
  onShowSplash,
}) => (
  <div className="fixed inset-0 bg-black/55 flex items-center justify-center z-50">
    <div
      className="w-[460px] rounded-[8px] border shadow-2xl overflow-hidden"
      style={{ backgroundColor: THEME.PANEL_ALT, borderColor: THEME.MENU_BORDER }}
    >
      <div
        className="h-[28px] px-3 flex items-center justify-between border-b"
        style={{ backgroundColor: THEME.HEADER, borderColor: THEME.BORDER }}
      >
        <span className="text-[12px]" style={{ color: THEME.TEXT }}>
          Acerca de First Cut Pro
        </span>
        <button
          type="button"
          onClick={onClose}
          className="text-[11px] cursor-default"
          style={{ color: THEME.TEXT_DIM }}
        >
          ✕
        </button>
      </div>
      <div className="p-4 space-y-3">
        <div className="flex items-center gap-3.5">
          <img
            src="/first-cut-pro-icon.png"
            alt="First Cut Pro"
            className="w-14 h-14 object-contain shrink-0 drop-shadow-md"
            draggable={false}
          />
          <div>
            <div className="text-[18px] font-semibold leading-tight" style={{ color: THEME.TEXT }}>
              First Cut Pro
            </div>
            <div className="text-[11.5px] font-medium mt-0.5" style={{ color: THEME.ACCENT }}>
              Versión 2026
            </div>
            <div className="text-[11px] mt-0.5" style={{ color: THEME.TEXT_DIM }}>
              Editor de vídeo con línea de tiempo magnética
            </div>
          </div>
        </div>
        <div className="text-[10.5px]" style={{ color: THEME.TEXT }}>
          Línea de tiempo magnética · cuchilla · recorte · transiciones · títulos · audio · exportación
        </div>
        <div className="text-[10px]" style={{ color: THEME.TEXT_FAINT }}>
          © 2026 Windows Inc. Todos los derechos reservados. Compatible con archivos de proyecto .fdpro, generadores procedurales, efectos GPU, superposiciones de títulos e importación multimedia desde el navegador.
        </div>
        <div className="h-px my-2" style={{ backgroundColor: THEME.HAIRLINE }} />
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[10.5px]" style={{ color: THEME.TEXT_DIM }}>
              Entorno de ejecución
            </div>
            <div className="text-[10px] font-mono" style={{ color: THEME.TEXT_FAINT }}>
              {typeof window !== 'undefined' ? window.location.origin : 'Aplicación web'}
            </div>
          </div>
          {onShowSplash && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onShowSplash();
              }}
              className="px-2.5 py-1 rounded-[4px] border text-[11px] cursor-default hover:brightness-110"
              style={{
                backgroundColor: THEME.SURFACE,
                borderColor: THEME.SURFACE_BORDER,
                color: THEME.TEXT,
              }}
            >
              Ver pantalla de carga
            </button>
          )}
        </div>
      </div>
    </div>
  </div>
);

