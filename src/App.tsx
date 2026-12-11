import { useCallback, useState } from 'react';
import { GameCanvas, GameEngineHandle } from './components/GameCanvas';
import { GameHUD } from './components/GameHUD';
import { HudSnapshot } from './types/game';

const INITIAL_HUD: HudSnapshot = {
  phase: 'welcome',
  cameraMode: 'chase',
  freeFlightMode: false,
  deliveredCount: 0,
  totalKids: 14,
  score: 0,
  bestScore: 0,
  combo: 0,
  comboTimerRatio: 0,
  ringChain: 0,
  perfectCount: 0,
  starsCollected: 0,
  totalStars: 18,
  elapsedSeconds: 0,
  recordedSeconds: 0,
  bestTimeSeconds: null,
  speedKmh: 0,
  turboCharge: 1,
  rollReadyRatio: 1,
  isRolling: false,
  isBoosting: false,
  isBraking: false,
  canDropNow: false,
  deliveryPrecision: 'none',
  altitudeHint: 'ok',
  currentSector: 'Penedo & Encosta',
  nearestTarget: null,
  sleighNormX: 0.5,
  sleighNormZ: 0.5,
  sleighHeading: 0,
  houseMinimapPoints: [],
  trackMinimapPath: [],
  lastDeliveryBanner: null,
  memories: [],
  videoExport: {
    status: 'idle',
    format: '16:9',
    durationPreset: '30s',
    progress: 0,
    currentFrame: 0,
    totalFrames: 0,
    shotLabel: '',
    videoUrl: null,
    fileName: 'meu-voo-com-papai-noel-16x9.mp4',
    mimeType: 'video/mp4',
    errorMessage: null,
    audioStatus: 'unavailable',
    audioTracks: 0,
    videoTracks: 0,
  },
  fps: 60,
  quality: 'auto',
  renderScale: 1,
  softwareRenderer: false,
};

export default function App() {
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [engine, setEngine] = useState<GameEngineHandle | null>(null);

  const handleHudUpdate = useCallback((snapshot: HudSnapshot) => {
    setHud(snapshot);
  }, []);

  const handleEngineReady = useCallback((handle: GameEngineHandle) => {
    setEngine(handle);
  }, []);

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-[#060d1f]">
      <GameCanvas onHudUpdate={handleHudUpdate} onEngineReady={handleEngineReady} />
      <GameHUD hud={hud} engine={engine} />
    </main>
  );
}
