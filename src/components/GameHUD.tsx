import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  Compass,
  Copy,
  Download,
  Film,
  Gift,
  Heart,
  Home,
  Monitor,
  Pause,
  Play,
  QrCode,
  RotateCcw,
  RotateCw,
  Share2,
  Smartphone,
  Sparkles,
  Star,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { GameEngineHandle } from './GameCanvas';
import {
  CameraMode,
  GraphicsQuality,
  HudSnapshot,
  VideoDurationPreset,
  VideoFormat,
} from '../types/game';
import { buildPixPayload, PIX_CONFIG, PIX_PRESET_VALUES } from '../utils/pix';

interface GameHUDProps {
  hud: HudSnapshot;
  engine: GameEngineHandle | null;
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'Trenó',
  pov: 'Meus olhos',
  panoramic: 'Vista aérea',
};

const DURATION_OPTIONS: Array<{ value: VideoDurationPreset; label: string }> = [
  { value: '15s', label: '15s' },
  { value: '30s', label: '30s' },
  { value: '45s', label: '45s' },
  { value: '60s', label: '1 min' },
  { value: 'full', label: 'Completo' },
];

const QUALITY_OPTIONS: Array<{ value: GraphicsQuality; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'high', label: 'Nítida' },
  { value: 'medium', label: 'Equilibrada' },
  { value: 'low', label: 'Fluida' },
];

export const GameHUD: React.FC<GameHUDProps> = ({ hud, engine }) => {
  const [muted, setMuted] = useState(false);
  const [videoFormat, setVideoFormat] = useState<VideoFormat>('16:9');
  const [durationPreset, setDurationPreset] = useState<VideoDurationPreset>('30s');
  const [pixAmount, setPixAmount] = useState<number | null>(null);
  const [pixCustomInput, setPixCustomInput] = useState<string>('');
  const [pixMessage, setPixMessage] = useState<string>(PIX_CONFIG.defaultMessage);
  const [pixQrDataUrl, setPixQrDataUrl] = useState<string>('');
  const [pixCopied, setPixCopied] = useState(false);
  const [joyOffset, setJoyOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const joyPointerIdRef = useRef<number | null>(null);
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const pixPayload = useMemo(
    () =>
      buildPixPayload({
        amount: pixAmount,
        message: pixMessage,
      }),
    [pixAmount, pixMessage]
  );

  useEffect(() => {
    if (hud.videoExport.status !== 'recording') return;
    let cancelled = false;
    void QRCode.toDataURL(pixPayload, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#081329',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) setPixQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPixQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [pixPayload, hud.videoExport.status]);

  const showBanner =
    hud.lastDeliveryBanner !== null && performance.now() - hud.lastDeliveryBanner.timestamp < 2800;

  useEffect(() => {
    const canvas = minimapCanvasRef.current;
    if (!canvas || hud.phase === 'welcome') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const pad = 10;
    const drawW = w - pad * 2;
    const drawH = h - pad * 2;

    if (hud.trackMinimapPath.length > 1) {
      ctx.beginPath();
      hud.trackMinimapPath.forEach((pt, idx) => {
        const px = pad + pt.x * drawW;
        const py = pad + pt.z * drawH;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    for (const house of hud.houseMinimapPoints) {
      const px = pad + house.x * drawW;
      const py = pad + house.z * drawH;
      ctx.beginPath();
      ctx.arc(px, py, house.delivered ? 2.5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = house.delivered ? '#10b981' : '#fbbf24';
      ctx.fill();
    }

    const sx = pad + hud.sleighNormX * drawW;
    const sy = pad + hud.sleighNormZ * drawH;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-hud.sleighHeading);
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fillStyle = '#ef4444';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }, [hud]);

  const updateJoystickFromEvent = useCallback(
    (clientX: number, clientY: number) => {
      const el = joyBaseRef.current;
      if (!el || !engine) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxRadius = rect.width * 0.4;

      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        dx = (dx / dist) * maxRadius;
        dy = (dy / dist) * maxRadius;
      }

      setJoyOffset({ x: dx, y: dy });
      engine.setTouchInput({
        steer: dx / maxRadius,
        pitch: -dy / maxRadius,
      });
    },
    [engine]
  );

  const handleJoyPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerIdRef.current = e.pointerId;
    updateJoystickFromEvent(e.clientX, e.clientY);
  };

  const handleJoyPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    updateJoystickFromEvent(e.clientX, e.clientY);
  };

  const handleJoyPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    joyPointerIdRef.current = null;
    setJoyOffset({ x: 0, y: 0 });
    engine?.setTouchInput({ steer: 0, pitch: 0 });
  };

  const handleToggleMute = () => {
    if (!engine) return;
    const next = engine.toggleMute();
    setMuted(next);
  };

  const handleCopyPix = async () => {
    try {
      await navigator.clipboard.writeText(pixPayload);
      setPixCopied(true);
      window.setTimeout(() => setPixCopied(false), 2600);
    } catch {
      // ignore if clipboard blocked
    }
  };

  const handleShareVideo = async () => {
    const url = hud.videoExport.videoUrl;
    if (!url) return;
    try {
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], hud.videoExport.fileName, {
        type: blob.type || 'video/mp4',
      });
      if (navigator.share) {
        try {
          await navigator.share({
            files: [file],
            title: 'Meu voo com o Papai Noel',
            text: 'Entreguei os presentes com o Papai Noel na Serra da Mantiqueira 🎄',
          });
          return;
        } catch (err) {
          if ((err as Error).name === 'AbortError') return;
          // Unsupported file share: fall through to download.
        }
      }
    } catch {
      // Fetch/share failed: fall back to download.
    }
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = hud.videoExport.fileName;
    anchor.click();
  };

  const starRating =
    hud.perfectCount >= 9 || hud.score >= 7000
      ? 3
      : hud.perfectCount >= 4 || hud.score >= 4400
        ? 2
        : 1;

  const rollReady = hud.rollReadyRatio >= 0.99;
  const showDiagnostics =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).has('diag');

  const audioBadge = (() => {
    if (hud.videoExport.status === 'ready') {
      if (hud.videoExport.audioStatus === 'unavailable') {
        return {
          label: 'Sem som',
          cls: 'border-rose-400/40 bg-rose-950/60 text-rose-200',
        };
      }
      return {
        label: 'Com trilha sonora',
        cls: 'border-emerald-400/40 bg-emerald-950/50 text-emerald-200',
      };
    }
    return { label: 'Com trilha sonora', cls: 'border-white/15 bg-white/5 text-slate-300' };
  })();

  const renderVideoStudioBlock = () => (
    <div className="mt-4 rounded-xl border border-amber-300/25 bg-[#050d1d] p-3.5 text-left">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-amber-300 sm:text-sm">
          <Film className="h-4 w-4 shrink-0" />
          <span>Seu presente</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${audioBadge.cls}`}
          >
            {audioBadge.label}
          </span>
          <span className="text-[11px] font-medium text-slate-400">
            Direção de cinema
          </span>
        </div>
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-1.5 rounded-xl bg-[#09152d] p-1">
        <button
          type="button"
          disabled={hud.videoExport.status === 'recording'}
          onClick={() => setVideoFormat('16:9')}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-2 text-xs font-bold transition-colors disabled:opacity-50 ${
            videoFormat === '16:9'
              ? 'bg-amber-400 text-slate-950'
              : 'text-slate-300 hover:bg-white/5 hover:text-white'
          }`}
        >
          <Monitor className="h-3.5 w-3.5 shrink-0" />
          <span>Para YouTube</span>
        </button>
        <button
          type="button"
          disabled={hud.videoExport.status === 'recording'}
          onClick={() => setVideoFormat('9:16')}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-2 text-xs font-bold transition-colors disabled:opacity-50 ${
            videoFormat === '9:16'
              ? 'bg-amber-400 text-slate-950'
              : 'text-slate-300 hover:bg-white/5 hover:text-white'
          }`}
        >
          <Smartphone className="h-3.5 w-3.5 shrink-0" />
          <span>Para Instagram/TikTok</span>
        </button>
      </div>

      <div className="mt-2 grid grid-cols-5 gap-1 rounded-xl bg-[#09152d] p-1">
        {DURATION_OPTIONS.map((opt) => {
          const active = durationPreset === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              disabled={hud.videoExport.status === 'recording'}
              onClick={() => setDurationPreset(opt.value)}
              className={`min-h-[44px] whitespace-nowrap rounded-lg px-1.5 py-2 text-xs font-bold transition-colors disabled:opacity-50 ${
                active
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {(hud.videoExport.status === 'idle' || hud.videoExport.status === 'error') && (
        <div className="mt-3">
          {hud.videoExport.status === 'error' && hud.videoExport.errorMessage && (
            <div className="mb-2.5 rounded-lg border border-rose-400/35 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
              {hud.videoExport.errorMessage}
            </div>
          )}
          <button
            type="button"
            onClick={() => engine?.startVideoRecording(videoFormat, durationPreset)}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-extrabold text-slate-950 transition-transform hover:bg-emerald-400 active:scale-95"
          >
            <Film className="h-4 w-4 shrink-0" />
            <span>QUERO MEU FILME</span>
          </button>
        </div>
      )}

      {hud.videoExport.status === 'recording' && (
        <div className="mt-3 space-y-3 rounded-xl border border-amber-300/25 bg-[#081329] p-3.5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-emerald-300">
                Papai Noel está montando seu filme...
              </span>
              <span className="font-mono-num shrink-0 font-bold text-amber-300">
                {Math.round(hud.videoExport.progress * 100)}%
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-amber-400 transition-all duration-150"
                style={{ width: `${Math.round(hud.videoExport.progress * 100)}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
              <span className="truncate font-medium text-amber-100">
                {hud.videoExport.shotLabel || 'Escolhendo os melhores momentos...'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => engine?.cancelVideoRecording()}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-white/15 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 transition-transform active:scale-95"
            >
              <X className="h-4 w-4 shrink-0" />
              <span>Deixar para depois</span>
            </button>
          </div>

          {/* Painel integrado de apoio opcional via Pix durante a renderização */}
          <div className="border-t border-white/10 pt-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                <QrCode className="h-4 w-4 shrink-0" />
                <span>Quer retribuir a magia?</span>
              </div>
              <span className="text-[10px] font-semibold text-emerald-300">Se quiser</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
              Este presente é gratuito. Se quiser ajudar a manter o trenó voando e novas noites
              como esta, qualquer valor é bem-vindo.
            </p>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setPixAmount(null);
                  setPixCustomInput('');
                }}
                className={`min-h-[38px] rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                  pixAmount === null
                    ? 'bg-emerald-500 text-slate-950'
                    : 'border border-white/10 bg-[#0d1d3d] text-slate-200 hover:bg-[#132955]'
                }`}
              >
                O que quiser
              </button>
              {PIX_PRESET_VALUES.map((val) => {
                const active = pixAmount === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setPixAmount(val);
                      setPixCustomInput(String(val));
                    }}
                    className={`min-h-[38px] rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                      active
                        ? 'bg-amber-400 text-slate-950'
                        : 'border border-white/10 bg-[#0d1d3d] text-slate-200 hover:bg-[#132955]'
                    }`}
                  >
                    R$ {val}
                  </button>
                );
              })}
            </div>

            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="block text-[11px] text-slate-300">
                <span className="mb-1 block font-semibold text-slate-400">Valor (R$)</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  placeholder="Livre no app do banco"
                  value={pixCustomInput}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setPixCustomInput(raw);
                    const parsed = parseFloat(raw.replace(',', '.'));
                    setPixAmount(Number.isFinite(parsed) && parsed > 0 ? parsed : null);
                  }}
                  className="w-full rounded-lg border border-white/15 bg-[#050d1d] px-2.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-300 focus:outline-none"
                />
              </label>
              <label className="block text-[11px] text-slate-300">
                <span className="mb-1 block font-semibold text-slate-400">Deixe um recado (opcional)</span>
                <input
                  type="text"
                  maxLength={32}
                  value={pixMessage}
                  onChange={(e) => setPixMessage(e.target.value)}
                  placeholder={PIX_CONFIG.defaultMessage}
                  className="w-full rounded-lg border border-white/15 bg-[#050d1d] px-2.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-300 focus:outline-none"
                />
              </label>
            </div>

            <div className="mt-2.5 flex flex-col items-center gap-3 rounded-xl border border-white/10 bg-[#050d1d] p-2.5 sm:flex-row sm:items-start">
              {pixQrDataUrl && (
                <div className="shrink-0 rounded-lg bg-white p-1.5 shadow">
                  <img
                    src={pixQrDataUrl}
                    alt="QR Code para retribuir a magia do Natal"
                    className="h-28 w-28 object-contain"
                  />
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-2 text-center sm:text-left">
                <div className="text-[11px] text-slate-300">
                  <div className="font-semibold text-amber-200">
                    {pixAmount ? `Valor selecionado: R$ ${pixAmount.toFixed(2).replace('.', ',')}` : 'Você escolhe o valor no seu banco'}
                  </div>
                  <div className="truncate font-mono text-[10px] text-slate-400">
                    Chave Pix: {PIX_CONFIG.key}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyPix}
                  className={`flex min-h-[44px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-extrabold transition-colors ${
                    pixCopied
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                  }`}
                >
                  {pixCopied ? (
                    <>
                      <Check className="h-4 w-4 shrink-0" />
                      <span>Código Pix Copiado!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 shrink-0" />
                      <span>Copiar código Pix</span>
                    </>
                  )}
                </button>
                <div className="select-all truncate rounded border border-white/10 bg-[#081329] px-2 py-1 font-mono text-[10px] text-slate-400">
                  {pixPayload}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {hud.videoExport.status === 'ready' && hud.videoExport.videoUrl && (
        <div className="mt-3 space-y-2.5">
          {hud.videoExport.audioTracks === 0 && (
            <div className="rounded-lg border border-rose-400/35 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
              Desta vez o filme saiu <strong>sem som</strong>. Tente de novo ou use outro
              navegador.
            </div>
          )}
          <video
            key={hud.videoExport.videoUrl}
            src={hud.videoExport.videoUrl}
            controls
            playsInline
            className="mx-auto max-h-60 w-auto rounded-lg border border-amber-300/30 bg-black"
          />
          <p className="text-center text-xs leading-relaxed text-slate-300">
            Seu filme está pronto. Mostre para o mundo a noite que você viveu.
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <a
              href={hud.videoExport.videoUrl}
              download={hud.videoExport.fileName}
              className="flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-emerald-300/40 bg-emerald-950/50 px-4 py-2.5 text-xs font-bold text-emerald-200 transition-transform hover:bg-emerald-900/60 active:scale-95 sm:text-sm"
            >
              <Download className="h-4 w-4 shrink-0" />
              <span>Guardar meu filme</span>
            </a>
            {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
              <button
                type="button"
                onClick={handleShareVideo}
                className="flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition-transform hover:bg-emerald-400 active:scale-95 sm:text-sm"
              >
                <Share2 className="h-4 w-4 shrink-0" />
                <span>Publicar nas redes</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => engine?.startVideoRecording(videoFormat, durationPreset)}
              className="flex min-h-[46px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-300/40 bg-[#0d1d3d] px-4 py-2.5 text-xs font-bold text-amber-200 transition-transform hover:bg-[#132955] active:scale-95"
            >
              <Film className="h-4 w-4 shrink-0" />
              <span>Fazer outro filme</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* 1. COMPACT TOP HUD BAR */}
      <header className="safe-top safe-x pointer-events-none flex items-center justify-between gap-2 px-3 py-2 sm:px-6 sm:py-3">
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (hud.phase === 'playing') engine?.setPaused(true);
              else if (hud.phase === 'paused') engine?.setPaused(false);
            }}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-[#071126]/88 px-3 py-2 text-left text-sm font-bold text-slate-50 transition-transform active:scale-95"
            aria-label={hud.phase === 'paused' ? 'Voltar ao voo' : 'Pausar a noite'}
          >
            <span className="font-display whitespace-nowrap text-sm tracking-tight text-amber-300 sm:text-base">
              Joulupukki Race
            </span>
            {hud.phase === 'playing' && <Pause className="h-3.5 w-3.5 text-slate-300" />}
            {hud.phase === 'paused' && <Play className="h-3.5 w-3.5 text-emerald-400" />}
          </button>

          {hud.phase === 'playing' && (
            <button
              type="button"
              onClick={() => engine?.cycleCamera()}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#071126]/88 px-2.5 py-2 text-xs font-semibold text-slate-100 transition-transform active:scale-95"
              title="Mudar o olhar (C)"
              aria-label="Mudar o olhar"
            >
              <Camera className="h-4 w-4 text-sky-300" />
              <span className="hidden whitespace-nowrap sm:inline">
                {CAMERA_LABELS[hud.cameraMode]}
              </span>
            </button>
          )}

          {hud.phase === 'playing' && hud.recordedSeconds >= 1.5 && (
            <button
              type="button"
              onClick={() => engine?.openStudio()}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-amber-300/45 bg-[#071126]/92 px-2.5 py-2 text-xs font-bold text-amber-300 transition-transform hover:bg-[#0d1f42] active:scale-95"
              title="Abrir o filme do seu voo"
              aria-label="Abrir o filme do seu voo"
            >
              <Film className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap">Meu filme</span>
            </button>
          )}

          {hud.phase === 'playing' && (
            <div className="hidden items-center gap-1.5 rounded-xl border border-white/15 bg-[#071126]/84 px-3 py-2 text-xs font-medium text-emerald-200 lg:flex">
              <Compass className="h-3.5 w-3.5 text-emerald-400" />
              <span className="whitespace-nowrap">
                {hud.freeFlightMode ? 'Voando livre pela serra' : hud.currentSector}
              </span>
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <div className="flex min-h-[44px] items-center gap-2.5 rounded-xl border border-white/15 bg-[#071126]/88 px-3 py-1.5 text-xs sm:gap-3 sm:text-sm">
            {hud.freeFlightMode ? (
              <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
                <Star className="h-4 w-4 shrink-0 fill-amber-300 text-amber-300" />
                <span className="font-mono-num whitespace-nowrap">
                  {hud.starsCollected}/{hud.totalStars}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                <Gift className="h-4 w-4 shrink-0" />
                <span className="font-mono-num whitespace-nowrap">
                  {hud.deliveredCount}/{hud.totalKids}
                </span>
              </div>
            )}
            <span className="hidden text-white/25 sm:inline" aria-hidden="true">
              |
            </span>
            <div className="hidden items-center gap-1 font-semibold text-rose-300 sm:flex">
              <Heart className="h-3.5 w-3.5 fill-rose-400 text-rose-400" />
              <span className="font-mono-num">{hud.score}</span>
            </div>
            {hud.combo > 1 && !hud.freeFlightMode && (
              <>
                <span className="hidden text-white/25 sm:inline" aria-hidden="true">
                  |
                </span>
                <span className="font-mono-num whitespace-nowrap font-extrabold text-amber-300">
                  {hud.combo}x
                </span>
              </>
            )}
            <span className="text-white/25" aria-hidden="true">
              |
            </span>
            <div className="font-mono-num whitespace-nowrap font-bold text-slate-100">
              {formatTimer(hud.elapsedSeconds)}
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleMute}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/15 bg-[#071126]/88 text-slate-100 transition-transform active:scale-95"
            aria-label={muted ? 'Ativar som' : 'Silenciar som'}
            title={muted ? 'Ativar som (M)' : 'Silenciar som (M)'}
          >
            {muted ? (
              <VolumeX className="h-4 w-4 text-rose-400" />
            ) : (
              <Volume2 className="h-4 w-4 text-emerald-400" />
            )}
          </button>
        </div>
      </header>

      {/* 2. TARGET LETTER, COMBO/FLIGHT CUES, 3D RETICLE & LIVE JOY CAM */}
      {hud.phase === 'playing' && (
        <div className="pointer-events-none relative flex-1">
          {/* Next Child's Wish Letter Guidance Card */}
          {hud.nearestTarget && (
            <div className="mx-auto mt-1 flex w-fit max-w-[92vw] flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-xl border border-amber-300/30 bg-[#071126]/88 px-3 py-1.5 text-xs text-slate-100">
              <span className="font-bold text-amber-300">
                {hud.nearestTarget.kidName}
              </span>
              <span className="text-slate-300">({hud.nearestTarget.neighborhood})</span>
              <span className="text-white/25" aria-hidden="true">
                ·
              </span>
              <span className="text-rose-200">
                Pediu: <strong className="font-semibold text-white">{hud.nearestTarget.wish}</strong>
              </span>
              <span className="text-white/25" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-num font-bold text-emerald-300">
                {hud.nearestTarget.distance}m
              </span>
              {hud.altitudeHint !== 'ok' && (
                <span className="ml-1 inline-flex items-center gap-0.5 rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                  {hud.altitudeHint === 'dive' ? (
                    <>
                      <ArrowDown className="h-3 w-3" /> Desça
                    </>
                  ) : (
                    <>
                      <ArrowUp className="h-3 w-3" /> Suba
                    </>
                  )}
                </span>
              )}
            </div>
          )}

          {/* Active Combo Decay + Ring Chain Strip */}
          {(hud.combo > 1 || hud.ringChain > 1) && (
            <div className="mx-auto mt-1.5 flex w-fit max-w-[90vw] items-center gap-2.5 rounded-lg border border-white/12 bg-[#071126]/86 px-3 py-1 text-[11px] font-semibold text-slate-100">
              {hud.combo > 1 && (
                <div className="flex items-center gap-1.5">
                  <span className="font-mono-num font-extrabold text-amber-300">
                    Combo {hud.combo}x
                  </span>
                  <div className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full bg-amber-400 transition-all duration-100"
                      style={{ width: `${Math.round(hud.comboTimerRatio * 100)}%` }}
                    />
                  </div>
                </div>
              )}
              {hud.ringChain > 1 && (
                <>
                  {hud.combo > 1 && <span className="text-white/25">·</span>}
                  <span className="font-mono-num text-emerald-300">
                    Sequência {hud.ringChain}x
                  </span>
                </>
              )}
            </div>
          )}

          {/* 3D Projected Target Reticle OR Directional Edge Hint */}
          {hud.nearestTarget &&
            (hud.nearestTarget.inFront &&
            Math.abs(hud.nearestTarget.screenX) < 0.9 &&
            Math.abs(hud.nearestTarget.screenY) < 0.84 ? (
              <div
                className="absolute -translate-x-1/2 -translate-y-1/2 transition-transform duration-75"
                style={{
                  left: `${(hud.nearestTarget.screenX * 0.5 + 0.5) * 100}%`,
                  top: `${(-hud.nearestTarget.screenY * 0.5 + 0.5) * 100}%`,
                }}
              >
                <div
                  className={`relative flex h-12 w-12 items-center justify-center rounded-full border-2 shadow-lg ${
                    hud.deliveryPrecision === 'perfect'
                      ? 'border-emerald-200 bg-emerald-500/45'
                      : hud.canDropNow
                        ? 'border-amber-200 bg-amber-400/35'
                        : 'border-amber-300/75 bg-[#071126]/65'
                  }`}
                >
                  <Gift
                    className={`h-5 w-5 ${
                      hud.deliveryPrecision === 'perfect'
                        ? 'text-emerald-200'
                        : hud.canDropNow
                          ? 'text-amber-200'
                          : 'text-amber-300'
                    }`}
                  />
                  {hud.canDropNow && (
                    <span
                      className={`absolute -bottom-5 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950 ${
                        hud.deliveryPrecision === 'perfect' ? 'bg-emerald-400' : 'bg-amber-300'
                      }`}
                    >
                      {hud.deliveryPrecision === 'perfect' ? 'LANÇAR!' : 'PREPARE O PRESENTE'}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="mx-auto mt-1.5 flex w-fit items-center gap-1.5 rounded-lg bg-[#071126]/84 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
                <span>
                  {(!hud.nearestTarget.inFront ? -hud.nearestTarget.screenX : hud.nearestTarget.screenX) < 0
                    ? '◀ Vire à esquerda'
                    : 'Vire à direita ▶'}
                </span>
              </div>
            ))}

          {/* Compact Delivery Celebration Toast (no quote wall) */}
          {showBanner && hud.lastDeliveryBanner && (
            <div className="mx-auto mt-2.5 flex w-fit items-center gap-2 rounded-xl border border-emerald-400/45 bg-[#06241b]/92 px-3.5 py-1.5 text-xs font-semibold text-emerald-100 shadow-lg sm:text-sm">
              <Heart className="h-4 w-4 shrink-0 fill-rose-400 text-rose-400" />
              <span>
                {hud.lastDeliveryBanner.isPerfect ? 'Na mosca! Presente entregue.' : 'Presente entregue!'}
              </span>
              {hud.lastDeliveryBanner.combo > 1 && (
                <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950">
                  {hud.lastDeliveryBanner.combo}x
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3. PLAYING BOTTOM CONTROLS */}
      {hud.phase === 'playing' && (
        <footer className="safe-bottom safe-x pointer-events-none flex items-end justify-between gap-2 px-3 pb-3 sm:px-6 sm:pb-5">
          {/* Bottom-Left: Virtual Analog Joystick + Minimap */}
          <div className="pointer-events-auto flex items-end gap-3">
            <div
              ref={joyBaseRef}
              onPointerDown={handleJoyPointerDown}
              onPointerMove={handleJoyPointerMove}
              onPointerUp={handleJoyPointerUp}
              onPointerCancel={handleJoyPointerUp}
              className="relative flex h-28 w-28 touch-none items-center justify-center rounded-full border-2 border-white/20 bg-[#071126]/72 sm:h-32 sm:w-32"
              role="slider"
              aria-label="Guiar o trenó"
              aria-valuetext="Controle direcional"
            >
              <div className="pointer-events-none absolute inset-3 rounded-full border border-white/10" />
              <span className="pointer-events-none absolute top-1.5 text-[10px] font-semibold text-slate-400">
                SUBIR
              </span>
              <span className="pointer-events-none absolute bottom-1.5 text-[10px] font-semibold text-slate-400">
                DESCER
              </span>
              <div
                className="pointer-events-none h-12 w-12 rounded-full border-2 border-amber-300 bg-amber-400/85 shadow-md"
                style={{
                  transform: `translate3d(${joyOffset.x}px, ${joyOffset.y}px, 0)`,
                }}
              />
            </div>

            <div className="hidden rounded-xl border border-white/15 bg-[#071126]/82 p-1.5 md:block">
              <canvas ref={minimapCanvasRef} width={116} height={116} className="block" />
            </div>
          </div>

          {/* Bottom-Center: Desktop Speed + Turbo + Giro + Stars */}
          <div className="pointer-events-none hidden flex-col items-center gap-1.5 sm:flex">
            <div className="flex items-center gap-3 rounded-xl border border-white/15 bg-[#071126]/88 px-4 py-2 text-xs">
              <span className="font-mono-num whitespace-nowrap font-bold text-slate-100">
                {hud.speedKmh} km/h
              </span>
              <span className="text-white/25" aria-hidden="true">
                ·
              </span>
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-emerald-300">Turbo</span>
                <div className="h-2 w-16 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-100"
                    style={{ width: `${Math.round(hud.turboCharge * 100)}%` }}
                  />
                </div>
              </div>
              <span className="text-white/25" aria-hidden="true">
                ·
              </span>
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-amber-200">Giro</span>
                <div className="h-2 w-12 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full transition-all duration-100 ${
                      rollReady ? 'bg-amber-300' : 'bg-amber-500/60'
                    }`}
                    style={{ width: `${Math.round(hud.rollReadyRatio * 100)}%` }}
                  />
                </div>
              </div>
              <span className="text-white/25" aria-hidden="true">
                ·
              </span>
              <div className="flex items-center gap-1 font-semibold text-amber-300">
                <Star className="h-3.5 w-3.5 fill-amber-300 text-amber-300" />
                <span className="font-mono-num">
                  {hud.starsCollected}/{hud.totalStars}
                </span>
              </div>
            </div>
            <div className="text-[11px] text-slate-300/85">
              WASD/setas voam · B freia · Espaço entrega · Shift acelera · E gira · C muda o olhar
            </div>
          </div>

          {/* Bottom-Right: GIRAR + FREAR + TURBO + ENTREGAR PRESENTE */}
          <div className="pointer-events-auto flex items-end gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                engine?.triggerBarrelRoll();
              }}
              className={`relative flex h-13 w-13 flex-col items-center justify-center overflow-hidden rounded-2xl border-2 text-[10px] font-bold transition-transform active:scale-95 sm:h-15 sm:w-15 ${
                hud.isRolling
                  ? 'border-amber-200 bg-amber-300 text-slate-950'
                  : rollReady
                    ? 'border-amber-300/80 bg-[#071126]/88 text-amber-200'
                    : 'border-white/15 bg-[#071126]/75 text-slate-400'
              }`}
              aria-label="Girar 360 graus (E)"
              title="Giro 360° (E)"
            >
              <RotateCw className={`h-4 w-4 ${hud.isRolling ? 'animate-spin' : ''}`} />
              <span className="whitespace-nowrap">GIRAR</span>
              {!rollReady && !hud.isRolling && (
                <div className="absolute bottom-0 left-0 right-0 h-1 bg-slate-800">
                  <div
                    className="h-full bg-amber-400"
                    style={{ width: `${Math.round(hud.rollReadyRatio * 100)}%` }}
                  />
                </div>
              )}
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                engine?.setTouchInput({ brake: true });
              }}
              onPointerUp={() => engine?.setTouchInput({ brake: false })}
              onPointerLeave={() => engine?.setTouchInput({ brake: false })}
              onPointerCancel={() => engine?.setTouchInput({ brake: false })}
              className={`flex h-13 w-13 flex-col items-center justify-center rounded-2xl border-2 text-[10px] font-bold transition-transform active:scale-95 sm:h-15 sm:w-15 ${
                hud.isBraking
                  ? 'border-sky-300 bg-sky-400 text-slate-950'
                  : 'border-sky-400/50 bg-[#071126]/88 text-sky-300'
              }`}
              aria-label="Frear para mirar"
            >
              <ArrowDown className="h-4 w-4" />
              <span className="whitespace-nowrap">FREAR</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                engine?.setTouchInput({ boost: true });
              }}
              onPointerUp={() => engine?.setTouchInput({ boost: false })}
              onPointerLeave={() => engine?.setTouchInput({ boost: false })}
              onPointerCancel={() => engine?.setTouchInput({ boost: false })}
              className={`flex h-13 w-13 flex-col items-center justify-center rounded-2xl border-2 text-[10px] font-bold transition-transform active:scale-95 sm:h-15 sm:w-15 ${
                hud.isBoosting
                  ? 'border-emerald-300 bg-emerald-500 text-slate-950'
                  : 'border-emerald-400/50 bg-[#071126]/88 text-emerald-300'
              }`}
              aria-label="Turbo"
            >
              <Zap className="h-4 w-4" />
              <span className="whitespace-nowrap">TURBO</span>
            </button>

            {!hud.freeFlightMode && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  engine?.dropGift();
                }}
                className={`flex h-20 w-20 flex-col items-center justify-center rounded-full border-2 text-xs font-extrabold shadow-lg transition-transform active:scale-90 sm:h-24 sm:w-24 ${
                  hud.deliveryPrecision === 'perfect'
                    ? 'border-emerald-100 bg-emerald-500 text-slate-950'
                    : hud.canDropNow
                      ? 'border-amber-100 bg-amber-400 text-slate-950'
                      : 'border-amber-400/60 bg-rose-600/90 text-white'
                }`}
                aria-label={
                  hud.deliveryPrecision === 'perfect'
                    ? 'Lançar o presente'
                    : hud.canDropNow
                      ? 'Preparar o presente'
                      : 'Chegue perto da casa'
                }
              >
                <Gift className="h-7 w-7 sm:h-8 sm:w-8" />
                <span className="mt-0.5 whitespace-nowrap text-[10px] tracking-wide sm:text-xs">
                  {hud.deliveryPrecision === 'perfect'
                    ? 'LANÇAR!'
                    : hud.canDropNow
                      ? 'PREPARAR'
                      : 'CHEGUE PERTO'}
                </span>
              </button>
            )}
          </div>
        </footer>
      )}

      {/* 4. WELCOME SCREEN OVERLAY */}
      {hud.phase === 'welcome' && (
        <div className="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-[#040918]/78 p-3 sm:p-6">
          <div className="grid max-h-[92dvh] w-full max-w-3xl grid-cols-1 overflow-y-auto rounded-2xl border border-amber-300/25 bg-[#081329]/95 text-slate-100 shadow-2xl md:grid-cols-2 md:items-stretch md:overflow-hidden">
            <div className="relative flex items-center justify-center bg-gradient-to-br from-[#0c1f45] via-[#081329] to-[#1a1635] p-3 pb-0 md:p-4">
              <img
                src="/assets/aistudio/Joulupukki_Race__Christmas_Mountain_Flight_e0bc528f.png"
                alt="Joulupukki Race - Voo de Natal na Serra da Mantiqueira"
                referrerPolicy="no-referrer"
                className="aspect-square max-h-56 w-auto rounded-xl object-cover shadow-lg sm:max-h-64 md:h-full md:max-h-none md:w-full"
              />
            </div>

            <div className="flex flex-col justify-between p-5 sm:p-6">
              <div>
                <div className="text-[11px] font-semibold tracking-wider text-amber-300">
                  SERRA DA MANTIQUEIRA · NOITE DE NATAL · 14 PRESENTES
                </div>
                <h1 className="font-display mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                  Joulupukki Race
                </h1>
                <p className="mt-2 text-xs leading-relaxed text-slate-300 sm:text-sm">
                  Esta noite eu preciso de você. São 14 crianças entre Penedo, Itatiaia e
                  Visconde de Mauá esperando o primeiro presente de Natal. Voe comigo sobre a
                  Mantiqueira, encontre as casinhas iluminadas e entregue cada presente. No fim
                  da noite, eu te dou o seu: um filme do seu voo sob as Agulhas Negras, para você
                  mostrar a quem quiser.
                </p>

                <div className="mt-3 grid grid-cols-1 gap-2 border-t border-white/10 pt-3 text-xs sm:grid-cols-2">
                  <div>
                    <div className="font-bold text-emerald-300">No celular</div>
                    <p className="mt-0.5 text-slate-300">
                      O direcional guia o trenó. Chegue perto da casa, toque em{' '}
                      <strong>PREPARAR</strong> e lance quando a mira ficar verde.
                    </p>
                  </div>
                  <div>
                    <div className="font-bold text-amber-300">No computador</div>
                    <p className="mt-0.5 text-slate-300">
                      <strong>WASD</strong> ou setas voam; <strong>E</strong> gira,{' '}
                      <strong>B</strong> freia, <strong>Espaço</strong> entrega e{' '}
                      <strong>Shift</strong> acelera.
                    </p>
                  </div>
                </div>

                {(hud.bestTimeSeconds !== null || hud.bestScore > 0) && (
                  <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-white/10 pt-3 text-xs text-amber-200">
                    <Trophy className="h-4 w-4 shrink-0 text-amber-300" />
                    {hud.bestTimeSeconds !== null && (
                      <span>
                        Melhor tempo:{' '}
                        <strong className="font-mono-num text-white">
                          {formatTimer(hud.bestTimeSeconds)}
                        </strong>
                      </span>
                    )}
                    {hud.bestTimeSeconds !== null && hud.bestScore > 0 && (
                      <span className="text-white/25" aria-hidden="true">
                        ·
                      </span>
                    )}
                    {hud.bestScore > 0 && (
                      <span>
                        Sua melhor pontuação:{' '}
                        <strong className="font-mono-num text-emerald-300">
                          {hud.bestScore} pontos
                        </strong>
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-4 space-y-2">
                <button
                  type="button"
                  onClick={() => engine?.startRace()}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-amber-400 px-6 py-3 font-display text-base font-extrabold text-slate-950 transition-transform hover:bg-amber-300 active:scale-95"
                >
                  <Play className="h-5 w-5 fill-current" />
                  <span>ACEITAR O CONVITE · 14 PRESENTES</span>
                </button>

                <button
                  type="button"
                  onClick={() => engine?.startFreeFlight()}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-5 py-2.5 text-sm font-bold text-emerald-200 transition-transform hover:bg-emerald-500/25 active:scale-95"
                >
                  <Compass className="h-4 w-4 shrink-0" />
                  <span>SÓ QUERO VOAR PELA SERRA</span>
                </button>

                <div className="mt-3 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-white/10 pt-2.5 text-xs text-slate-400">
                  <span>
                    Criado por <strong className="font-semibold text-slate-200">Pedro Luz</strong>
                  </span>
                  <span className="text-white/25" aria-hidden="true">
                    ·
                  </span>
                  <a
                    href="https://penedotrip.com.br"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-amber-300 underline decoration-amber-300/40 underline-offset-2 transition-colors hover:text-amber-200"
                  >
                    Penedotrip.com.br
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. PAUSE OVERLAY */}
      {hud.phase === 'paused' && (
        <div className="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-[#040918]/74 p-4">
          <div className="max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-2xl border border-white/15 bg-[#081329]/95 p-6 text-center shadow-2xl">
            <div className="text-[11px] font-semibold tracking-wider text-amber-300">
              {hud.freeFlightMode ? 'VOO LIVRE PELA SERRA' : 'UMA PAUSA NA NOITE'}
            </div>
            <h2 className="font-display mt-1 text-2xl font-bold text-white">Um instante no céu</h2>
            <p className="mt-1 text-sm text-slate-300">
              {hud.freeFlightMode
                ? `${formatTimer(hud.elapsedSeconds)} de voo · ${hud.score} pontos`
                : `${hud.deliveredCount} de ${hud.totalKids} presentes entregues · ${hud.score} pontos`}
            </p>

            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => engine?.setPaused(false)}
                className="flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-emerald-500 px-5 py-2.5 font-bold text-slate-950 transition-transform active:scale-95"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Voltar ao trenó</span>
              </button>
              {hud.recordedSeconds >= 1.5 && (
                <button
                  type="button"
                  onClick={() => engine?.openStudio()}
                  className="flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-amber-400 px-5 py-2.5 font-bold text-slate-950 transition-transform active:scale-95"
                >
                  <Film className="h-4 w-4" />
                  <span>Preparar meu filme</span>
                </button>
              )}
              {!hud.freeFlightMode && (
                <button
                  type="button"
                  onClick={() => engine?.startFreeFlight()}
                  className="flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-5 py-2.5 text-sm font-bold text-emerald-200 transition-transform active:scale-95"
                >
                  <Compass className="h-4 w-4" />
                  <span>Só voar pela serra</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => engine?.restartRace()}
                className="flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/15 bg-slate-800 px-5 py-2.5 font-semibold text-slate-100 transition-transform active:scale-95"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Começar a noite de novo</span>
              </button>
              <button
                type="button"
                onClick={() => engine?.goToMenu()}
                className="flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-amber-300/35 bg-amber-400/10 px-5 py-2.5 text-sm font-bold text-amber-200 transition-transform hover:bg-amber-400/20 active:scale-95"
              >
                <Home className="h-4 w-4" />
                <span>Voltar ao convite</span>
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-white/10 bg-[#050d1d] p-3 text-left">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-slate-200">Como quer ver a Mantiqueira?</span>
                {showDiagnostics && (
                  <span className="font-mono-num shrink-0 font-bold text-emerald-300">
                    {hud.fps} FPS · {Math.round(hud.renderScale * 100)}% · meta 24
                  </span>
                )}
              </div>
              <div className="mt-2 grid grid-cols-4 gap-1 rounded-lg bg-[#09152d] p-1">
                {QUALITY_OPTIONS.map((opt) => {
                  const active = hud.quality === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => engine?.setQuality(opt.value)}
                      className={`min-h-[38px] rounded-md px-1 py-1.5 text-[11px] font-bold transition-colors ${
                        active
                          ? 'bg-emerald-500 text-slate-950'
                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[10px] leading-relaxed text-slate-400">
                No automático, a imagem se ajusta sozinha para o trenó voar leve. Escolha{' '}
                <strong className="text-slate-200">Nítida</strong> para ver cada detalhe da serra.
              </p>
              {showDiagnostics && hud.softwareRenderer && (
                <p className="mt-1.5 rounded-md border border-amber-300/25 bg-amber-400/10 px-2 py-1.5 text-[10px] leading-relaxed text-amber-200">
                  O Chrome está usando <strong>renderização por software</strong> (sem GPU).
                  É normal o processo usar muita CPU; o modo Fluida reduz o custo e limita a
                  renderização a 24 FPS.
                </p>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-white/10 pt-3 text-xs text-slate-400">
              <span>
                Criado por <strong className="font-semibold text-slate-200">Pedro Luz</strong>
              </span>
              <span className="text-white/25" aria-hidden="true">
                ·
              </span>
              <a
                href="https://penedotrip.com.br"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-amber-300 underline decoration-amber-300/40 underline-offset-2 transition-colors hover:text-amber-200"
              >
                Penedotrip.com.br
              </a>
            </div>
          </div>
        </div>
      )}

      {/* 5B. ON-DEMAND VIDEO STUDIO OVERLAY (ANYTIME DURING FREE FLIGHT OR MISSION) */}
      {hud.phase === 'studio' && (
        <div className="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-[#040918]/80 p-3 sm:p-5">
          <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-amber-300/35 bg-[#081329]/95 p-5 text-center shadow-2xl sm:p-6">
            <div className="text-xs font-semibold tracking-wider text-amber-300">
              {hud.freeFlightMode ? 'VOO LIVRE PELA SERRA' : 'SEU PRESENTE DE NATAL'}
            </div>
            <h2 className="font-display mt-1 text-2xl font-extrabold text-white sm:text-3xl">
              O filme do seu voo
            </h2>
            <p className="mt-1 text-xs text-slate-300 sm:text-sm">
              Papai Noel guardou cada segundo desta noite. Escolha como quer receber o seu filme
              e mostre para quem você quiser.
            </p>

            {renderVideoStudioBlock()}

            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                disabled={hud.videoExport.status === 'recording'}
                onClick={() => engine?.closeStudio()}
                className="flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-extrabold text-slate-950 transition-transform hover:bg-amber-300 active:scale-95 disabled:opacity-50"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Voltar ao céu</span>
              </button>
              <button
                type="button"
                disabled={hud.videoExport.status === 'recording'}
                onClick={() => engine?.restartRace()}
                className="flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/15 bg-slate-800 px-5 py-2.5 text-sm font-semibold text-slate-100 transition-transform active:scale-95 disabled:opacity-50"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Começar outra noite</span>
              </button>
              <button
                type="button"
                disabled={hud.videoExport.status === 'recording'}
                onClick={() => engine?.goToMenu()}
                className="flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-amber-300/30 bg-amber-400/10 px-5 py-2.5 text-sm font-bold text-amber-200 transition-transform hover:bg-amber-400/20 active:scale-95 disabled:opacity-50"
              >
                <Home className="h-4 w-4" />
                <span>Voltar ao convite</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. VICTORY HAPPINESS SUMMARY + ALBUM OF DELIVERED LETTERS */}
      {hud.phase === 'finished' && (
        <div className="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-[#040918]/78 p-3 sm:p-5">
          <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-amber-300/35 bg-[#081329]/95 p-5 text-center shadow-2xl sm:p-6">
            <div className="text-xs font-semibold tracking-wider text-emerald-300">
              A NOITE TERMINOU · 14 PRESENTES ENTREGUES
            </div>
            <h2 className="font-display mt-1 text-3xl font-extrabold text-white">
              Feliz Natal!
            </h2>
            <p className="mt-1 text-xs text-slate-300 sm:text-sm">
              As crianças de Penedo a Visconde de Mauá estão dormindo com os presentes que você
              entregou. A Mantiqueira inteira brilhou com você.
            </p>
            <p className="mt-1.5 text-xs text-amber-200 sm:text-sm">
              Agora é a sua vez de receber: o filme do seu voo está logo abaixo. Assista, guarde e
              mostre para quem você quiser.
            </p>

            <div className="mt-3 flex justify-center gap-2 text-amber-300">
              {[1, 2, 3].map((star) => (
                <Sparkles
                  key={star}
                  className={`h-7 w-7 ${
                    star <= starRating ? 'text-amber-300' : 'text-slate-700'
                  }`}
                />
              ))}
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2 border-t border-white/10 pt-3.5 text-sm sm:grid-cols-4">
              <div className="rounded-xl bg-[#0d1d3d] p-2.5">
                <div className="text-[11px] text-slate-400">Sua pontuação</div>
                <div className="font-mono-num text-base font-bold text-amber-300 sm:text-lg">
                  {hud.score}
                </div>
              </div>
              <div className="rounded-xl bg-[#0d1d3d] p-2.5">
                <div className="text-[11px] text-slate-400">Entregas perfeitas</div>
                <div className="font-mono-num text-base font-bold text-emerald-300 sm:text-lg">
                  {hud.perfectCount}/{hud.totalKids}
                </div>
              </div>
              <div className="rounded-xl bg-[#0d1d3d] p-2.5">
                <div className="text-[11px] text-slate-400">Sua noite</div>
                <div className="font-mono-num text-base font-bold text-white sm:text-lg">
                  {formatTimer(hud.elapsedSeconds)}
                </div>
              </div>
              <div className="rounded-xl bg-[#0d1d3d] p-2.5">
                <div className="text-[11px] text-slate-400">Estrelas</div>
                <div className="font-mono-num text-base font-bold text-sky-300 sm:text-lg">
                  {hud.starsCollected}/{hud.totalStars}
                </div>
              </div>
            </div>

            {renderVideoStudioBlock()}

            {/* Álbum das 14 Cartinhas Realizadas */}
            {hud.memories.length > 0 && (
              <div className="mt-4 text-left">
                <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-amber-200">
                  <span className="flex items-center gap-1.5">
                    <Heart className="h-3.5 w-3.5 fill-rose-400 text-rose-400" />
                    As cartinhas que você realizou
                  </span>
                  <span className="font-mono-num text-[11px] text-slate-400">
                    {hud.memories.length}/{hud.totalKids}
                  </span>
                </div>
                <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-xl border border-white/10 bg-[#050d1d] p-2">
                  {hud.memories.map((mem) => (
                    <div
                      key={mem.id}
                      className="flex items-start justify-between gap-2 rounded-lg border border-white/5 bg-[#0a1732] px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-1.5 text-slate-100">
                          <strong className="text-amber-300">{mem.kidName}</strong>
                          <span className="text-slate-400">· {mem.neighborhood}</span>
                          <span className="text-white/25">·</span>
                          <span className="text-slate-200">{mem.wish}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-emerald-200">
                          &ldquo;{mem.reactionLine}&rdquo;
                        </div>
                      </div>
                      <span
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                          mem.isPerfect
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                        title={mem.isPerfect ? 'Na mosca! Entrega perfeita' : 'Presente entregue'}
                      >
                        {mem.isPerfect ? (
                          <Star className="h-3 w-3 fill-current" />
                        ) : (
                          <Check className="h-3 w-3" />
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => engine?.restartRace()}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-amber-400 px-6 py-3 font-display text-base font-extrabold text-slate-950 transition-transform hover:bg-amber-300 active:scale-95"
              >
                <RotateCcw className="h-5 w-5" />
                <span>VIVER OUTRA NOITE</span>
              </button>

              <button
                type="button"
                onClick={() => engine?.enterFreeFlight()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-5 py-2.5 text-sm font-bold text-emerald-200 transition-transform hover:bg-emerald-500/25 active:scale-95"
              >
                <Compass className="h-4 w-4" />
                <span>Só voar pela serra</span>
              </button>

              <button
                type="button"
                onClick={() => engine?.goToMenu()}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-amber-300/30 bg-amber-400/10 px-5 py-2.5 text-sm font-bold text-amber-200 transition-transform hover:bg-amber-400/20 active:scale-95"
              >
                <Home className="h-4 w-4" />
                <span>VOLTAR AO CONVITE</span>
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-white/10 pt-3 text-xs text-slate-400">
              <span>
                Criado por <strong className="font-semibold text-slate-200">Pedro Luz</strong>
              </span>
              <span className="text-white/25" aria-hidden="true">
                ·
              </span>
              <a
                href="https://penedotrip.com.br"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-amber-300 underline decoration-amber-300/40 underline-offset-2 transition-colors hover:text-amber-200"
              >
                Penedotrip.com.br
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
