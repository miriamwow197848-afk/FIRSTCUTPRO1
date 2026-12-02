import React, { useEffect, useState } from 'react';

interface SplashScreenProps {
  onFinish: () => void;
}

const LOADING_STEPS = [
  'Iniciando First Cut Pro (Versión 2026)…',
  'Cargando línea de tiempo magnética y motor de composición…',
  'Preparando efectos GPU, títulos y generadores…',
  'Listo para editar',
];

export const SplashScreen: React.FC<SplashScreenProps> = ({ onFinish }) => {
  const [progress, setProgress] = useState(6);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const start = performance.now();
    const totalMs = 2100;
    let raf = 0;
    let closeTimer = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / totalMs);
      // Smooth ease-out progress
      const eased = 1 - Math.pow(1 - t, 2.2);
      setProgress(Math.round(6 + eased * 94));
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        setFading(true);
        closeTimer = window.setTimeout(onFinish, 320);
      }
    };

    raf = requestAnimationFrame(tick);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        setFading(true);
        window.setTimeout(onFinish, 180);
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(closeTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [onFinish]);

  const stepIndex = Math.min(
    LOADING_STEPS.length - 1,
    Math.floor((progress / 101) * LOADING_STEPS.length),
  );

  const dismissNow = () => {
    if (fading) return;
    setFading(true);
    window.setTimeout(onFinish, 200);
  };

  return (
    <div
      onClick={dismissNow}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center select-none cursor-pointer transition-opacity duration-300 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background:
          'radial-gradient(ellipse at 70% 25%, #1685ff 0%, #005ae0 45%, #003494 100%)',
      }}
      title="Haz clic para continuar"
    >
      <div className="relative w-full max-w-[920px] px-6 flex flex-col items-center">
        <div className="relative w-full rounded-[12px] overflow-hidden shadow-[0_24px_80px_rgba(0,12,48,0.65)] border border-white/20 bg-[#004bc4]">
          <img
            src="/assets/aistudio/207f9ca0-7418-4ad3-956d-60ec3c542c02_fbe19f76.png"
            alt="First Cut Pro — Versión 2026"
            className="w-full h-auto max-h-[76vh] object-contain block"
            draggable={false}
          />
          <div
            className="px-6 py-3.5 flex flex-col gap-2 border-t border-white/20"
            style={{
              background: 'linear-gradient(180deg, rgba(0,44,128,0.86) 0%, rgba(0,28,92,0.96) 100%)',
            }}
          >
            <div className="flex items-center justify-between text-[12px] text-white/95">
              <span className="font-medium tracking-wide">{LOADING_STEPS[stepIndex]}</span>
              <span className="font-mono text-[11px] text-sky-200 tnum">{progress}%</span>
            </div>
            <div className="h-[5px] w-full rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-75"
                style={{
                  width: `${progress}%`,
                  background: 'linear-gradient(90deg, #52c8ff 0%, #ffffff 100%)',
                  boxShadow: '0 0 10px rgba(125, 215, 255, 0.8)',
                }}
              />
            </div>
          </div>
        </div>
        <div className="mt-3 text-[11px] text-white/75 tracking-wide">
          Haz clic en cualquier lugar para omitir
        </div>
      </div>
    </div>
  );
};
