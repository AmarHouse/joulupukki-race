import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createProceduralTextures } from '../scene/ProceduralMaterials';
import { buildJoulupukkiSleigh } from '../scene/SleighBuilder';
import { buildBrazilChristmasWorld, getRiverDistance } from '../scene/BrazilWorldBuilder';
import { ChristmasAssetBundle, loadChristmasAssets } from '../scene/ChristmasAssetLoader';
import {
  advanceFixedTimestep,
  FlightController,
  MAX_SIMULATION_FRAME_DT,
} from '../physics/FlightController';
import { ChristmasAudio } from '../audio/ChristmasAudio';
import { CinematicDirector } from '../video/CinematicDirector';
import { buildEditPlan, sampleKeyframeAt, type WorldCues } from '../video/EditPlan';
import { encodeCanvasToMp4, pickSupportedVideoConfig } from '../video/Mp4Encoder';
import {
  CameraMode,
  FlightInput,
  GamePhase,
  GraphicsQuality,
  HudSnapshot,
  VideoDurationPreset,
  VideoExportState,
  VideoFormat,
} from '../types/game';

export interface GameEngineHandle {
  startRace: () => void;
  startFreeFlight: () => void;
  restartRace: () => void;
  enterFreeFlight: () => void;
  openStudio: () => void;
  closeStudio: () => void;
  dropGift: () => boolean;
  triggerBarrelRoll: () => boolean;
  cycleCamera: () => CameraMode;
  setCameraMode: (mode: CameraMode) => void;
  toggleMute: () => boolean;
  setTouchInput: (partial: Partial<FlightInput>) => void;
  setPaused: (paused: boolean) => void;
  setQuality: (quality: GraphicsQuality) => void;
  goToMenu: () => void;
  startVideoRecording: (format: VideoFormat, durationPreset: VideoDurationPreset) => void;
  cancelVideoRecording: () => void;
}

interface GameCanvasProps {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onEngineReady: (handle: GameEngineHandle) => void;
}

const BEST_TIME_KEY = 'joulupukki_best_time_v5';
const BEST_SCORE_KEY = 'joulupukki_best_score_v4';
const QUALITY_KEY = 'joulupukki_quality_v2';
const TARGET_FPS = 24;
const MIN_RENDER_SCALE = 0.3;
const QUALITY_SCALES: Record<Exclude<GraphicsQuality, 'auto'>, number> = {
  high: 1,
  medium: 0.75,
  low: 0.5,
};

function loadQuality(): GraphicsQuality {
  try {
    const raw = localStorage.getItem(QUALITY_KEY);
    if (raw === 'auto' || raw === 'high' || raw === 'medium' || raw === 'low') return raw;
  } catch {
    // ignore storage restrictions
  }
  return 'auto';
}

function loadBestTime(): number | null {
  try {
    const raw = localStorage.getItem(BEST_TIME_KEY);
    return raw ? parseFloat(raw) : null;
  } catch {
    return null;
  }
}

function loadBestScore(): number {
  try {
    const raw = localStorage.getItem(BEST_SCORE_KEY);
    return raw ? parseInt(raw, 10) || 0 : 0;
  } catch {
    return 0;
  }
}

export const GameCanvas: React.FC<GameCanvasProps> = ({ onHudUpdate, onEngineReady }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const hudCallbackRef = useRef(onHudUpdate);
  const engineReadyRef = useRef(onEngineReady);
  hudCallbackRef.current = onHudUpdate;
  engineReadyRef.current = onEngineReady;

  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2') || probe.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('Seu navegador não conseguiu iniciar o gráfico 3D WebGL.');
      return;
    }

    const initWidth = container.clientWidth || window.innerWidth;
    const initHeight = container.clientHeight || window.innerHeight;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = false;

    let quality: GraphicsQuality = loadQuality();
    const basePixelRatio = Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 1.25);
    let renderScale =
      quality === 'auto' ? (isSoftwareGl ? 0.5 : 1) : QUALITY_SCALES[quality];
    let fpsSmoothed = 60;
    let qualityAccum = 0;
    let qualityCooldown = 0;
    let warmup = 1.2;

    const applyRenderScale = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      renderer.setPixelRatio(Math.max(0.3, basePixelRatio * renderScale));
      renderer.setSize(w, h);
    };
    applyRenderScale();
    const wantsPerformanceMode = () =>
      quality === 'low' ||
      (quality === 'auto' && (isSoftwareGl || renderScale <= 0.5));
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    const handleContextRestored = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      renderer.setSize(w, h);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x071022);
    scene.fog = new THREE.FogExp2(0x0d1933, 0.00145);

    const camera = new THREE.PerspectiveCamera(62, initWidth / initHeight, 0.3, 1800);

    const hemiLight = new THREE.HemisphereLight(0x5b86db, 0x152f20, 0.96);
    scene.add(hemiLight);

    const moonKeyLight = new THREE.DirectionalLight(0xffe6ba, 1.85);
    moonKeyLight.position.set(220, 280, -320);
    moonKeyLight.castShadow = false;
    scene.add(moonKeyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.65);
    rimLight.position.set(-220, 110, 260);
    scene.add(rimLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const textures = createProceduralTextures(maxAniso);
    const world = buildBrazilChristmasWorld(textures);
    scene.add(world.root);
    world.setPerformanceMode(wantsPerformanceMode());

    const sleigh = buildJoulupukkiSleigh(textures.softGlow);
    sleigh.setPerformanceMode(wantsPerformanceMode());
    scene.add(sleigh.root);
    scene.add(sleigh.trailPoints);

    const audio = new ChristmasAudio();
    const flight = new FlightController(scene, world, audio, textures.parachuteStripes);
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let phase: GamePhase = 'welcome';
    let cameraMode: CameraMode = 'chase';
    let freeFlightMode = false;
    let elapsedSeconds = 0;
    let physicsAccumulator = 0;
    let sceneTime = 0;
    let lastFrameTimeMs: number | null = null;

    let externalAssets: ChristmasAssetBundle | null = null;
    let isRecordingVideo = false;
    let cancelRecordingRequested = false;
    let activeRecorder: MediaRecorder | null = null;
    let recordingTimeoutId = 0;

    const videoExportState: VideoExportState = {
      status: 'idle',
      format: '16:9',
      durationPreset: '30s',
      progress: 0,
      currentFrame: 0,
      totalFrames: 0,
      shotLabel: '',
      videoUrl: null,
      fileName: 'joulupukki-natal-16x9.mp4',
      mimeType: 'video/mp4',
      errorMessage: null,
      audioStatus: 'unavailable',
      audioTracks: 0,
      videoTracks: 0,
    };

    let bestTimeSeconds = loadBestTime();
    let bestScore = loadBestScore();

    let lastDeliveryBanner: HudSnapshot['lastDeliveryBanner'] = null;

    const keyInput: Record<string, boolean> = {};
    const touchInput: FlightInput = {
      steer: 0,
      pitch: 0,
      boost: false,
      brake: false,
      autoPilot: false,
    };

    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity;
    for (const pt of world.circuitPoints) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.z < minZ) minZ = pt.z;
      if (pt.z > maxZ) maxZ = pt.z;
    }
    const pad = 45;
    minX -= pad;
    maxX += pad;
    minZ -= pad;
    maxZ += pad;
    const span = Math.max(maxX - minX, maxZ - minZ);

    const normCoord = (x: number, z: number) => ({
      x: (x - minX) / span,
      z: (z - minZ) / span,
    });

    const trackMinimapPath = world.circuitPoints
      .filter((_, idx) => idx % 5 === 0)
      .map((p) => normCoord(p.x, p.z));

    const vibrate = (pattern: number | number[]) => {
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(pattern);
        }
      } catch {
        // ignore unsupported browsers
      }
    };

    flight.onDelivery = (house, isPerfect, combo) => {
      const deliveredCount = world.houses.filter((h) => h.delivered).length;
      sleigh.setRemainingGiftRatio(1 - deliveredCount / world.houses.length);
      vibrate(isPerfect ? [30, 35, 55] : 30);
      lastDeliveryBanner = {
        kidName: house.kidName,
        neighborhood: house.neighborhood,
        wish: house.wish,
        reactionLine: house.reactionLine,
        isPerfect,
        combo,
        timestamp: performance.now(),
      };
    };

    flight.onStarCollected = () => vibrate(15);
    flight.onRingBoost = () => vibrate(20);

    flight.onAllDelivered = () => {
      if (freeFlightMode) return;
      phase = 'finished';
      vibrate([50, 40, 80]);

      if (bestTimeSeconds === null || elapsedSeconds < bestTimeSeconds) {
        bestTimeSeconds = elapsedSeconds;
        try {
          localStorage.setItem(BEST_TIME_KEY, elapsedSeconds.toFixed(2));
        } catch {
          // ignore
        }
      }
      if (flight.score > bestScore) {
        bestScore = flight.score;
        try {
          localStorage.setItem(BEST_SCORE_KEY, String(bestScore));
        } catch {
          // ignore
        }
      }
    };

    const _camDesiredPos = new THREE.Vector3();
    const _camLookAt = new THREE.Vector3();
    const _camCurLook = new THREE.Vector3();
    const _camInitialized = { value: false };
    const _sleighEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    const _projVec = new THREE.Vector3();
    const _rightVec = new THREE.Vector3();
    const _upOffset = new THREE.Vector3();
    const _eyeOffset = new THREE.Vector3();

    const resetVideoExport = () => {
      if (videoExportState.videoUrl) {
        URL.revokeObjectURL(videoExportState.videoUrl);
        videoExportState.videoUrl = null;
      }
      videoExportState.status = 'idle';
      videoExportState.progress = 0;
      videoExportState.currentFrame = 0;
      videoExportState.totalFrames = 0;
      videoExportState.shotLabel = '';
      videoExportState.errorMessage = null;
      videoExportState.audioStatus = 'unavailable';
      videoExportState.audioTracks = 0;
      videoExportState.videoTracks = 0;
    };

    const startNewRun = (asFreeFlight = false) => {
      cancelRecordingRequested = true;
      resetVideoExport();
      audio.unlock();
      freeFlightMode = asFreeFlight;
      world.setFreeFlightVisuals(asFreeFlight);
      world.resetTargets();
      flight.resetToStart();
      sleigh.setRemainingGiftRatio(1);
      elapsedSeconds = 0;
      physicsAccumulator = 0;
      sceneTime = 0;
      lastFrameTimeMs = null;
      lastDeliveryBanner = null;
      phase = 'playing';
    };

    const pickSupportedMime = (): { mimeType: string; ext: string } => {
      if (typeof MediaRecorder === 'undefined') {
        return { mimeType: 'video/webm', ext: 'webm' };
      }
      const candidates = [
        { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
        { mimeType: 'video/mp4', ext: 'mp4' },
        { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
        { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
        { mimeType: 'video/webm', ext: 'webm' },
      ];
      for (const c of candidates) {
        if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
      }
      return { mimeType: 'video/webm', ext: 'webm' };
    };

    const pushHudNow = () => {
      const nearest = freeFlightMode ? null : flight.getNearestUndeliveredHouse();
      let nearestTarget: HudSnapshot['nearestTarget'] = null;
      if (nearest) {
        _projVec.set(nearest.house.position.x, nearest.house.rooftopY + 4, nearest.house.position.z);
        _projVec.project(camera);
        nearestTarget = {
          kidName: nearest.house.kidName,
          neighborhood: nearest.house.neighborhood,
          wish: nearest.house.wish,
          distance: Math.round(nearest.dist),
          screenX: _projVec.x,
          screenY: _projVec.y,
          inFront: _projVec.z < 1.0,
        };
      }
      const sleighNorm = normCoord(flight.position.x, flight.position.z);
      const deliveredCount = world.houses.filter((h) => h.delivered).length;
      const precision = nearest ? flight.getDeliveryPrecision(nearest.house) : 'none';
      const altitudeHint = nearest ? flight.getAltitudeHint(nearest.house) : 'ok';

      hudCallbackRef.current({
        phase,
        cameraMode,
        freeFlightMode,
        deliveredCount,
        totalKids: world.houses.length,
        score: flight.score,
        bestScore,
        combo: flight.combo,
        comboTimerRatio: flight.combo > 0 ? flight.comboTimer / flight.comboMaxTimer : 0,
        ringChain: flight.ringChain,
        perfectCount: flight.perfectCount,
        starsCollected: flight.starsCollected,
        totalStars: world.collectibleStars.length,
        elapsedSeconds,
        recordedSeconds: flight.elapsedFlightTime,
        bestTimeSeconds,
        speedKmh: Math.round(flight.speed * 3.6),
        turboCharge: flight.turboCharge,
        rollReadyRatio: 1 - Math.min(1, flight.rollCooldown / (freeFlightMode ? 1.15 : 1.75)),
        isRolling: flight.rollTimer > 0,
        isBoosting: flight.isBoosting,
        isBraking: flight.isBraking,
        canDropNow: phase === 'playing' && !freeFlightMode && flight.canDropGiftNow(),
        deliveryPrecision: precision,
        altitudeHint,
        currentSector: flight.currentSector,
        nearestTarget,
        sleighNormX: sleighNorm.x,
        sleighNormZ: sleighNorm.z,
        sleighHeading: flight.yaw,
        houseMinimapPoints: world.houses.map((h) => {
          const c = normCoord(h.position.x, h.position.z);
          return { id: h.id, x: c.x, z: c.z, delivered: h.delivered };
        }),
        trackMinimapPath,
        lastDeliveryBanner,
        memories: [...flight.memories],
        videoExport: { ...videoExportState },
        fps: Math.round(fpsSmoothed),
        quality,
        renderScale: Number(renderScale.toFixed(2)),
        softwareRenderer: isSoftwareGl,
      });
    };

    const startVideoRecording = (format: VideoFormat, durationPreset: VideoDurationPreset) => {
      if (isRecordingVideo) return;

      if (videoExportState.videoUrl) {
        URL.revokeObjectURL(videoExportState.videoUrl);
        videoExportState.videoUrl = null;
      }

      const w = format === '16:9' ? 1280 : 720;
      const h = format === '16:9' ? 720 : 1280;
      const fps = 30;
      const dtVideo = 1 / fps;

      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = w;
      exportCanvas.height = h;
      const ctx2d = exportCanvas.getContext('2d');
      if (!ctx2d) return;

      const worldCues: WorldCues = {
        terrainHeight: (x, z) => world.getTerrainHeight(x, z),
        riverDistance: getRiverDistance,
        houses: world.houses,
        rings: world.starRings,
        landmarks: world.landmarks,
      };

      const plan = buildEditPlan(
        flight.keyframes,
        flight.deliveryEvents,
        flight.flightEvents,
        durationPreset,
        worldCues,
        format
      );
      const totalFrames = Math.max(fps * 4, Math.ceil(plan.videoDuration * fps - 1e-9));
      const suffix = format === '16:9' ? '16x9-youtube' : '9x16-instagram';
      const durTag = durationPreset === 'full' ? 'completo' : durationPreset;

      isRecordingVideo = true;
      cancelRecordingRequested = false;

      videoExportState.status = 'recording';
      videoExportState.format = format;
      videoExportState.durationPreset = durationPreset;
      videoExportState.progress = 0;
      videoExportState.currentFrame = 0;
      videoExportState.totalFrames = totalFrames;
      videoExportState.shotLabel = 'Ativando Renderização Máxima HD...';
      videoExportState.errorMessage = null;
      pushHudNow();

      const prevDeliveredSnapshot = world.houses.map((hh) => ({
        id: hh.id,
        delivered: hh.delivered,
        perfect: hh.perfectDrop,
      }));
      const prevWidth = container.clientWidth || window.innerWidth;
      const prevHeight = container.clientHeight || window.innerHeight;
      const prevFov = camera.fov;

      void (async () => {
        let studioComposer: EffectComposer | null = null;

        const restoreLiveWorld = () => {
          isRecordingVideo = false;
          activeRecorder = null;
          window.clearTimeout(recordingTimeoutId);

          if (studioComposer) {
            studioComposer.dispose();
            studioComposer = null;
          }

          renderer.shadowMap.enabled = false;
          moonKeyLight.castShadow = false;
          world.setStudioShadowMode(false);
          world.setPerformanceMode(wantsPerformanceMode());
          sleigh.setStudioShadowMode(false);
          sleigh.setPerformanceMode(wantsPerformanceMode());

          applyRenderScale();
          camera.aspect = prevWidth / prevHeight;
          camera.fov = prevFov;
          camera.updateProjectionMatrix();
          sleigh.santaGroup.visible = phase !== 'playing' || cameraMode !== 'pov';
          sleigh.root.visible = true;

          world.setFreeFlightVisuals(freeFlightMode);
          world.resetTargets();
          sleigh.resetTrail();
          for (const snap of prevDeliveredSnapshot) {
            if (snap.delivered) {
              const hh = world.houses.find((item) => item.id === snap.id);
              if (hh) {
                hh.delivered = true;
                hh.perfectDrop = snap.perfect;
                hh.beaconGroup.visible = false;
                hh.dropRingMesh.visible = false;
                hh.giftSpotGroup.visible = true;
              }
            }
          }
          sleigh.setRemainingGiftRatio(0.1);
        };

        try {
          // Reset world cleanly for the cinematic replay
          sleigh.santaGroup.visible = true;
          sleigh.root.visible = true;
          world.setPerformanceMode(false);
          sleigh.setPerformanceMode(false);
          world.setFreeFlightVisuals(freeFlightMode || plan.deliveries.length === 0);
          world.resetTargets();
          sleigh.resetTrail();
          sleigh.setRemainingGiftRatio(1);

          // Enable maximum rendering quality ONLY during studio export:
          // 1) Soft directional moonlight shadows across Serra, houses & sleigh
          renderer.shadowMap.enabled = true;
          renderer.shadowMap.type = THREE.PCFSoftShadowMap;
          moonKeyLight.castShadow = true;
          const shadowRes = isSoftwareGl ? 1024 : 2048;
          moonKeyLight.shadow.mapSize.set(shadowRes, shadowRes);
          moonKeyLight.shadow.camera.left = -460;
          moonKeyLight.shadow.camera.right = 460;
          moonKeyLight.shadow.camera.top = 460;
          moonKeyLight.shadow.camera.bottom = -460;
          moonKeyLight.shadow.camera.near = 20;
          moonKeyLight.shadow.camera.far = 960;
          moonKeyLight.shadow.bias = -0.0005;
          moonKeyLight.shadow.normalBias = 0.02;
          moonKeyLight.shadow.camera.updateProjectionMatrix();
          world.setStudioShadowMode(true);
          sleigh.setStudioShadowMode(true);

          // 2) Full resolution HD + Post-processing Bloom pipeline
          renderer.setPixelRatio(1);
          renderer.setSize(w, h, false);
          camera.aspect = w / h;

          studioComposer = new EffectComposer(renderer);
          studioComposer.setPixelRatio(1);
          studioComposer.setSize(w, h);
          studioComposer.addPass(new RenderPass(scene, camera));
          studioComposer.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.34, 0.48, 0.92));
          studioComposer.addPass(new OutputPass());

          const director = new CinematicDirector();
          const titleEnd =
            plan.segments[0]?.shot.kind === 'opening'
              ? Math.min(2.1, plan.segments[0].videoEnd)
              : Math.min(1.8, plan.videoDuration * 0.15);
          let prevFlightTime = 0;
          let prevSegIdx = -1;
          const appliedDeliveries = new Set<number>();
          const _repPos = new THREE.Vector3();
          const _repFwd = new THREE.Vector3();
          const _repEuler = new THREE.Euler(0, 0, 0, 'YXZ');

          const renderStudioFrame = (frameIdx: number) => {
            const videoTime = frameIdx * dtVideo;
            const segIdx = plan.getSegmentIndexAt(videoTime);
            const segment = plan.segments[segIdx];
            const frozen = segment?.freezeFlightTime !== undefined;
            const hideSleigh = segment?.shot.kind === 'broll';
            const flightTime = plan.mapVideoToFlightTime(videoTime);
            const isJumpCut = frameIdx === 0 || segIdx !== prevSegIdx;
            const dtSim = isJumpCut
              ? dtVideo
              : Math.max(dtVideo, Math.min(0.14, flightTime - prevFlightTime));
            prevSegIdx = segIdx;
            prevFlightTime = flightTime;

            const kf = sampleKeyframeAt(plan.keyframes, flightTime);
            _repPos.set(kf.x, kf.y, kf.z);
            _repEuler.set(kf.pitch, kf.yaw, kf.bank, 'YXZ');
            sleigh.root.position.copy(_repPos);
            sleigh.root.quaternion.setFromEuler(_repEuler);
            sleigh.root.visible = !hideSleigh;

            _repEuler.set(kf.pitch, kf.yaw, 0, 'YXZ');
            _repFwd.set(0, 0, -1).applyEuler(_repEuler).normalize();

            if (isJumpCut) {
              sleigh.resetTrail();
              world.syncReplayState(flightTime, plan.deliveries, plan.events, true);
              appliedDeliveries.clear();
              for (const d of plan.deliveries) {
                if (d.t <= flightTime) appliedDeliveries.add(d.houseId);
              }
              sleigh.setRemainingGiftRatio(
                Math.max(0.08, 1 - appliedDeliveries.size / world.houses.length)
              );
            } else {
              world.syncReplayState(flightTime, plan.deliveries, plan.events, false);
              for (const d of plan.deliveries) {
                if (d.t <= flightTime && !appliedDeliveries.has(d.houseId)) {
                  appliedDeliveries.add(d.houseId);
                  world.applyReplayDelivery(d.houseId, d.isPerfect);
                  sleigh.setRemainingGiftRatio(
                    Math.max(0.08, 1 - appliedDeliveries.size / world.houses.length)
                  );
                }
              }
            }

            // B-roll/finale freeze the replay state but keep the world alive
            // (water, fireflies and lights keep animating with video time).
            world.update(frozen ? videoTime : flightTime, dtSim, _repPos, true);
            sleigh.updateAnimation(
              flightTime,
              kf.speedNorm,
              kf.steer,
              kf.pitchIn,
              kf.isBoosting,
              _repPos,
              _repFwd,
              dtSim,
              kf.rollAngle
            );

            const dir = director.evaluateCamera(
              videoTime,
              plan,
              worldCues,
              format,
              dtVideo,
              isJumpCut
            );
            camera.fov = dir.fov;
            camera.updateProjectionMatrix();
            camera.position.copy(dir.position);
            camera.lookAt(dir.lookAt);
            if (Math.abs(dir.roll) > 0.0001) camera.rotateZ(dir.roll);

            if (studioComposer) {
              studioComposer.render();
            } else {
              renderer.render(scene, camera);
            }

            // Composite WebGL render + subtle cinema framing onto exact 1280x720 or 720x1280 canvas
            ctx2d.drawImage(renderer.domElement, 0, 0, w, h);

            const topGrad = ctx2d.createLinearGradient(0, 0, 0, h * 0.14);
            topGrad.addColorStop(0, 'rgba(4, 9, 24, 0.55)');
            topGrad.addColorStop(1, 'rgba(4, 9, 24, 0)');
            ctx2d.fillStyle = topGrad;
            ctx2d.fillRect(0, 0, w, h * 0.14);

            const botGrad = ctx2d.createLinearGradient(0, h * 0.82, 0, h);
            botGrad.addColorStop(0, 'rgba(4, 9, 24, 0)');
            botGrad.addColorStop(1, 'rgba(4, 9, 24, 0.72)');
            ctx2d.fillStyle = botGrad;
            ctx2d.fillRect(0, h * 0.82, w, h * 0.18);

            // Opening title card
            if (videoTime < titleEnd) {
              const fadeOut = Math.max(0.35, titleEnd * 0.22);
              const alpha =
                videoTime < 0.35
                  ? videoTime / 0.35
                  : videoTime > titleEnd - fadeOut
                    ? (titleEnd - videoTime) / fadeOut
                    : 1;
              ctx2d.save();
              ctx2d.globalAlpha = THREE.MathUtils.clamp(alpha, 0, 1);
              ctx2d.textAlign = 'center';
              ctx2d.fillStyle = '#fde047';
              ctx2d.font = `700 ${format === '16:9' ? 22 : 18}px sans-serif`;
              ctx2d.fillText('SERRA DA MANTIQUEIRA · AGULHAS NEGRAS', w * 0.5, h * 0.12);
              ctx2d.fillStyle = '#ffffff';
              ctx2d.font = `800 ${format === '16:9' ? 48 : 38}px sans-serif`;
              ctx2d.fillText('Joulupukki Race', w * 0.5, h * 0.18);
              ctx2d.restore();
            }

            // Delivery lower-third caption
            if (dir.activeDelivery) {
              ctx2d.save();
              ctx2d.textAlign = 'left';
              const padX = format === '16:9' ? 42 : 28;
              const baseY = h - (format === '16:9' ? 42 : 52);
              ctx2d.fillStyle = '#fde047';
              ctx2d.font = `700 ${format === '16:9' ? 22 : 20}px sans-serif`;
              ctx2d.fillText(
                `${dir.activeDelivery.kidName} · ${dir.activeDelivery.neighborhood}`,
                padX,
                baseY - 26
              );
              ctx2d.fillStyle = '#e2e8f0';
              ctx2d.font = `600 ${format === '16:9' ? 18 : 16}px sans-serif`;
              ctx2d.fillText(`Presente entregue: ${dir.activeDelivery.wish}`, padX, baseY);
              ctx2d.restore();
            }

            // Finale end-card (last 2.1s)
            if (videoTime > plan.videoDuration - 2.1) {
              const pEnd = Math.min(1, (videoTime - (plan.videoDuration - 2.1)) / 0.55);
              const subTitle =
                plan.deliveries.length >= 14
                  ? '14 Cartinhas Realizadas · Penedotrip.com.br'
                  : plan.deliveries.length > 0
                    ? `${plan.deliveries.length} Presentes Entregues · Penedotrip.com.br`
                    : 'Voo Livre na Mantiqueira · Penedotrip.com.br';
              ctx2d.save();
              ctx2d.globalAlpha = pEnd;
              ctx2d.textAlign = 'center';
              ctx2d.fillStyle = '#fde047';
              ctx2d.font = `800 ${format === '16:9' ? 46 : 36}px sans-serif`;
              ctx2d.fillText(
                plan.deliveries.length > 0 ? 'Feliz Natal!' : 'Serra da Mantiqueira',
                w * 0.5,
                h * 0.84
              );
              ctx2d.fillStyle = '#f8fafc';
              ctx2d.font = `600 ${format === '16:9' ? 22 : 18}px sans-serif`;
              ctx2d.fillText(subTitle, w * 0.5, h * 0.89);
              ctx2d.restore();
            }

            if (frameIdx === 0 || (frameIdx + 1) % 2 === 0 || frameIdx + 1 >= totalFrames) {
              videoExportState.currentFrame = frameIdx + 1;
              videoExportState.totalFrames = totalFrames;
              videoExportState.progress = Math.min(0.99, (frameIdx + 1) / totalFrames);
              videoExportState.shotLabel = dir.shotLabel;
              pushHudNow();
            }
          };

          // Try exact frame-by-frame WebCodecs MP4 pipeline first (true 30.000 fps!)
          const webCodecsCfg = await pickSupportedVideoConfig(w, h, fps);
          if (webCodecsCfg && !disposed && !cancelRecordingRequested) {
            videoExportState.mimeType = 'video/mp4';
            videoExportState.fileName = `joulupukki-natal-${durTag}-${suffix}.mp4`;
            videoExportState.shotLabel = 'Preparando áudio e quadros 30fps...';
            pushHudNow();

            const audioBuffer = await audio.renderOfflineSoundtrack(
              plan.videoDuration,
              plan.deliveryVideoCues,
              plan.barDuration
            );

            const audioPreference =
              new URLSearchParams(window.location.search).get('audio') === 'wasm' ? 'wasm' : 'auto';

            const mp4 = await encodeCanvasToMp4({
              canvas: exportCanvas,
              width: w,
              height: h,
              fps,
              totalFrames,
              audioBuffer,
              onRenderFrame: renderStudioFrame,
              shouldCancel: () => disposed || cancelRecordingRequested,
              audioPreference,
              onPhase: (phase) => {
                if (phase === 'audio') {
                  videoExportState.shotLabel =
                    audioPreference === 'wasm'
                      ? 'Codificando áudio AAC (WASM)...'
                      : 'Codificando áudio AAC...';
                } else if (phase === 'finalizing') {
                  videoExportState.shotLabel = 'Finalizando MP4...';
                }
                pushHudNow();
              },
            });

            if (mp4 && !cancelRecordingRequested && !disposed) {
              videoExportState.videoUrl = URL.createObjectURL(mp4.blob);
              videoExportState.status = 'ready';
              videoExportState.progress = 1;
              videoExportState.currentFrame = totalFrames;
              videoExportState.audioStatus = mp4.audioStatus;
              videoExportState.audioTracks = mp4.audioTracks;
              videoExportState.videoTracks = mp4.videoTracks;
              videoExportState.shotLabel =
                mp4.audioTracks > 0
                  ? 'Vídeo MP4 HD 30fps com áudio pronto!'
                  : 'Vídeo MP4 HD 30fps pronto (sem áudio)!';
              if (mp4.audioTracks === 0) {
                videoExportState.errorMessage =
                  'Este navegador não conseguiu codificar o áudio AAC. O vídeo foi gerado sem som.';
              }
            } else {
              videoExportState.status = 'idle';
              videoExportState.progress = 0;
              videoExportState.currentFrame = 0;
              videoExportState.shotLabel = '';
            }
            restoreLiveWorld();
            pushHudNow();
            return;
          }

          // Fallback to MediaRecorder if WebCodecs H.264 is unavailable
          if (
            typeof MediaRecorder === 'undefined' ||
            typeof HTMLCanvasElement.prototype.captureStream !== 'function'
          ) {
            throw new Error('Seu navegador não suporta exportação de vídeo HD.');
          }

          const { mimeType, ext } = pickSupportedMime();
          videoExportState.mimeType = mimeType;
          videoExportState.fileName = `joulupukki-natal-${durTag}-${suffix}.${ext}`;
          pushHudNow();

          const stream = exportCanvas.captureStream(fps);
          const audioStream = audio.getAudioStream();
          let mergedAudioTracks = 0;
          if (audioStream) {
            audioStream.getAudioTracks().forEach((tr) => {
              if (tr.readyState === 'live') {
                stream.addTrack(tr);
                mergedAudioTracks++;
              }
            });
          }
          videoExportState.audioTracks = mergedAudioTracks;
          videoExportState.audioStatus = mergedAudioTracks > 0 ? 'native' : 'unavailable';

          const chunks: BlobPart[] = [];
          let recorder: MediaRecorder;
          try {
            recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 7_500_000 });
          } catch {
            recorder = new MediaRecorder(stream);
          }
          activeRecorder = recorder;
          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) chunks.push(ev.data);
          };

          await new Promise<void>((resolve) => {
            recorder.onstop = () => {
              if (!cancelRecordingRequested && chunks.length > 0) {
                const blob = new Blob(chunks, { type: mimeType });
                videoExportState.videoUrl = URL.createObjectURL(blob);
                videoExportState.status = 'ready';
                videoExportState.progress = 1;
                videoExportState.currentFrame = totalFrames;
                videoExportState.videoTracks = 1;
                videoExportState.shotLabel =
                  mergedAudioTracks > 0 ? 'Vídeo HD pronto!' : 'Vídeo HD pronto (sem áudio)!';
                if (mergedAudioTracks === 0) {
                  videoExportState.errorMessage =
                    'Este navegador não disponibilizou áudio para a gravação. O vídeo foi gerado sem som.';
                }
              } else {
                videoExportState.status = 'idle';
                videoExportState.progress = 0;
                videoExportState.currentFrame = 0;
                videoExportState.shotLabel = '';
              }
              resolve();
            };

            recorder.start(250);
            let frameIdx = 0;
            const stepFallback = () => {
              if (disposed || cancelRecordingRequested) {
                if (recorder.state !== 'inactive') recorder.stop();
                return;
              }
              const t0 = performance.now();
              renderStudioFrame(frameIdx);
              audio.updateFlightSound(dtVideo, 0.65, false, true);
              const vTrack = stream.getVideoTracks()[0] as { requestFrame?: () => void } | undefined;
              vTrack?.requestFrame?.();

              frameIdx++;
              if (frameIdx >= totalFrames) {
                if (recorder.state !== 'inactive') recorder.stop();
                return;
              }
              const waitMs = Math.max(4, 1000 / fps - (performance.now() - t0));
              recordingTimeoutId = window.setTimeout(stepFallback, waitMs);
            };
            stepFallback();
          });

          restoreLiveWorld();
          pushHudNow();
        } catch (err) {
          restoreLiveWorld();
          videoExportState.status = 'error';
          videoExportState.errorMessage =
            err instanceof Error ? err.message : 'Erro ao renderizar vídeo HD.';
          pushHudNow();
        }
      })();
    };

    const engineHandle: GameEngineHandle = {
      startRace: () => startNewRun(false),
      startFreeFlight: () => startNewRun(true),
      restartRace: () => startNewRun(freeFlightMode),
      enterFreeFlight: () => {
        audio.unlock();
        freeFlightMode = true;
        world.setFreeFlightVisuals(true);
        phase = 'playing';
      },
      openStudio: () => {
        if (phase === 'playing' || phase === 'paused') {
          resetVideoExport();
          phase = 'studio';
          pushHudNow();
        }
      },
      closeStudio: () => {
        cancelRecordingRequested = true;
        if (activeRecorder && activeRecorder.state !== 'inactive') {
          activeRecorder.stop();
        }
        resetVideoExport();
        if (phase === 'studio') {
          phase = 'playing';
          pushHudNow();
        }
      },
      dropGift: () => {
        audio.unlock();
        if (phase !== 'playing' || freeFlightMode) return false;
        const ok = flight.tryManualGiftDrop();
        if (ok) vibrate(20);
        return ok;
      },
      triggerBarrelRoll: () => {
        audio.unlock();
        if (phase !== 'playing') return false;
        const ok = flight.tryBarrelRoll(freeFlightMode);
        if (ok) vibrate([18, 25, 18]);
        return ok;
      },
      cycleCamera: () => {
        const order: CameraMode[] = ['chase', 'pov', 'panoramic'];
        cameraMode = order[(order.indexOf(cameraMode) + 1) % order.length];
        return cameraMode;
      },
      setCameraMode: (mode) => {
        cameraMode = mode;
      },
      toggleMute: () => {
        audio.unlock();
        const next = !audio.isMuted();
        audio.setMuted(next);
        return next;
      },
      setTouchInput: (partial) => {
        Object.assign(touchInput, partial);
      },
      setPaused: (paused) => {
        if (paused && phase === 'playing') phase = 'paused';
        else if (!paused && phase === 'paused') phase = 'playing';
      },
      setQuality: (next) => {
        quality = next;
        try {
          localStorage.setItem(QUALITY_KEY, next);
        } catch {
          // ignore storage restrictions
        }
        renderScale =
          next === 'auto' ? (isSoftwareGl ? 0.5 : 1) : QUALITY_SCALES[next];
        warmup = 0.8;
        qualityAccum = 0;
        qualityCooldown = 0.7;
        applyRenderScale();
        world.setPerformanceMode(wantsPerformanceMode());
        sleigh.setPerformanceMode(wantsPerformanceMode());
        pushHudNow();
      },
      goToMenu: () => {
        cancelRecordingRequested = true;
        if (activeRecorder && activeRecorder.state !== 'inactive') {
          activeRecorder.stop();
        }
        isRecordingVideo = false;
        resetVideoExport();
        for (const key of Object.keys(keyInput)) keyInput[key] = false;
        Object.assign(touchInput, { steer: 0, pitch: 0, boost: false, brake: false });
        freeFlightMode = false;
        world.setFreeFlightVisuals(false);
        world.resetTargets();
        flight.resetToStart();
        sleigh.setRemainingGiftRatio(1);
        elapsedSeconds = 0;
        physicsAccumulator = 0;
        sceneTime = 0;
        lastFrameTimeMs = null;
        lastDeliveryBanner = null;
        cameraMode = 'chase';
        _camInitialized.value = false;
        phase = 'welcome';
        pushHudNow();
      },
      startVideoRecording,
      cancelVideoRecording: () => {
        cancelRecordingRequested = true;
        if (activeRecorder && activeRecorder.state !== 'inactive') {
          activeRecorder.stop();
        }
      },
    };
    engineReadyRef.current(engineHandle);

    if (new URLSearchParams(window.location.search).has('diag')) {
      (window as unknown as { __joulupukki?: unknown }).__joulupukki = {
        getState: () => ({
          fps: Math.round(fpsSmoothed),
          scale: Number(renderScale.toFixed(2)),
          quality,
          phase,
          pixelRatio: Number(renderer.getPixelRatio().toFixed(2)),
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          renderMs: Math.round(renderMs),
          updateMs: Math.round(updateMs),
          hudMs: Math.round(hudMs),
        }),
        setQuality: engineHandle.setQuality,
        setScale: (s: number) => {
          renderScale = Math.max(0.2, Math.min(1, s));
          applyRenderScale();
        },
        scene,
        worldRoot: world.root,
        renderer,
        sleigh,
        getLodState: () => {
          const rows: unknown[] = [];
          sleigh.reindeers.forEach((r, i) => {
            r.group.children.forEach((c) => {
              const box = new THREE.Box3().setFromObject(c);
              const size = box.getSize(new THREE.Vector3());
              rows.push({
                i,
                type: c.type,
                name: c.name,
                visible: c.visible,
                scale: Number(c.scale.x.toFixed(3)),
                pos: c.position.toArray().map((v) => Number(v.toFixed(2))),
                size: size.toArray().map((v) => Number(v.toFixed(2))),
              });
            });
          });
          return rows;
        },
      };
    }

    void loadChristmasAssets().then((bundle) => {
      if (disposed) {
        bundle.dispose();
        return;
      }
      externalAssets = bundle;
      sleigh.attachExternalAssets(bundle);
      world.attachExternalWorldAssets(bundle);
    });

    const onKeyDown = (e: KeyboardEvent) => {
      keyInput[e.code] = true;
      if (e.code === 'Space') {
        if (phase === 'playing' && !freeFlightMode) {
          e.preventDefault();
          flight.tryManualGiftDrop();
        }
      } else if (e.code === 'KeyE') {
        if (phase === 'playing') {
          engineHandle.triggerBarrelRoll();
        }
      } else if (e.code === 'KeyC' || e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
        if (e.code === 'Digit1') cameraMode = 'chase';
        else if (e.code === 'Digit2') cameraMode = 'pov';
        else if (e.code === 'Digit3') cameraMode = 'panoramic';
        else engineHandle.cycleCamera();
      } else if (e.code === 'KeyM') {
        engineHandle.toggleMute();
      } else if (e.code === 'Enter') {
        if (phase === 'welcome' || phase === 'finished') {
          startNewRun(false);
        }
      } else if (e.code === 'Escape' || e.code === 'KeyP') {
        if (phase === 'playing') phase = 'paused';
        else if (phase === 'paused') phase = 'playing';
        else if (phase === 'studio' && !isRecordingVideo) engineHandle.closeStudio();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keyInput[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      applyRenderScale();
    };
    window.addEventListener('resize', onResize);

    let frameId = 0;
    let disposed = false;
    let lastHudPush = 0;
    let lastRenderAt = 0;
    let renderMs = 0;
    let updateMs = 0;
    let hudMs = 0;

    const updateAdaptiveQuality = (rawDt: number) => {
      if (quality !== 'auto') return;
      if (warmup > 0) {
        warmup -= rawDt;
        return;
      }
      if (rawDt <= 0.0001 || rawDt > 0.2) return;
      qualityCooldown = Math.max(0, qualityCooldown - rawDt);
      qualityAccum += rawDt;
      if (qualityAccum < 0.9 || qualityCooldown > 0) return;
      qualityAccum = 0;

      let next = renderScale;
      if (fpsSmoothed < TARGET_FPS) {
        const step = fpsSmoothed < TARGET_FPS - 6 ? 0.14 : 0.08;
        next = Math.max(MIN_RENDER_SCALE, renderScale - step);
      } else if (fpsSmoothed > 30 && renderScale < 1) {
        next = Math.min(1, renderScale + 0.05);
      }

      if (Math.abs(next - renderScale) > 0.001) {
        renderScale = next;
        applyRenderScale();
        world.setPerformanceMode(wantsPerformanceMode());
        sleigh.setPerformanceMode(wantsPerformanceMode());
        qualityCooldown = 1.4;
        pushHudNow();
      }
    };

    const tick = () => {
      if (disposed) return;
      frameId = requestAnimationFrame(tick);
      const frameNowMs = performance.now();

      if (isRecordingVideo) {
        // The studio has its own deterministic 30 fps clock; never catch it up here.
        lastFrameTimeMs = frameNowMs;
        physicsAccumulator = 0;
        return;
      }

      // Frame cap: on software rendering / low quality, aim for a steady
      // 24 FPS instead of burning 100% CPU chasing 60 FPS. When the window is
      // unfocused, drop to 10 FPS so the game does not eat the desktop alive.
      const focused = typeof document.hasFocus === 'function' ? document.hasFocus() : true;
      const targetFps = !focused
        ? 10
        : quality === 'auto'
          ? phase === 'welcome'
            ? 30
            : 60
          : quality === 'low'
            ? phase === 'welcome'
              ? 20
              : 24
            : quality === 'medium'
              ? 30
              : 60;
      if (frameNowMs - lastRenderAt < 1000 / targetFps - 1) return;
      lastRenderAt = frameNowMs;

      if (lastFrameTimeMs === null) lastFrameTimeMs = frameNowMs;
      const rawDt = (frameNowMs - lastFrameTimeMs) / 1000;
      lastFrameTimeMs = frameNowMs;
      const dt = THREE.MathUtils.clamp(rawDt, 0, MAX_SIMULATION_FRAME_DT);
      if (rawDt > 0.0001 && rawDt < 0.2) {
        fpsSmoothed = fpsSmoothed * 0.92 + (1 / rawDt) * 0.08;
      }
      updateAdaptiveQuality(rawDt);

      const updateStart = performance.now();

      if (phase === 'paused' || phase === 'studio') {
        physicsAccumulator = 0;
      } else {
        sceneTime += dt;

        const kbSteer =
          (keyInput['KeyD'] || keyInput['ArrowRight'] ? 1 : 0) -
          (keyInput['KeyA'] || keyInput['ArrowLeft'] ? 1 : 0);
        const kbPitch =
          (keyInput['KeyW'] || keyInput['ArrowUp'] ? 1 : 0) -
          (keyInput['KeyS'] || keyInput['ArrowDown'] ? 1 : 0);
        const kbBoost = Boolean(keyInput['ShiftLeft'] || keyInput['ShiftRight']);
        const kbBrake = Boolean(keyInput['KeyB'] || keyInput['KeyF']);

        const activeInput: FlightInput = {
          steer: THREE.MathUtils.clamp(kbSteer + touchInput.steer, -1, 1),
          pitch: THREE.MathUtils.clamp(kbPitch + touchInput.pitch, -1, 1),
          boost: kbBoost || touchInput.boost,
          brake: kbBrake || touchInput.brake,
          autoPilot: phase !== 'playing',
        };

        // Physics and replay time always advance at 60 Hz, even at 10/120/144 Hz rendering.
        physicsAccumulator = advanceFixedTimestep(physicsAccumulator, dt, (fixedDt) => {
          if (phase === 'playing') elapsedSeconds += fixedDt;
          flight.update(fixedDt, activeInput, phase === 'playing', freeFlightMode);
        });

        // Visual-only animation may render less often without changing gameplay speed.
        world.update(sceneTime, dt, flight.position);

        sleigh.root.position.copy(flight.position);
        _sleighEuler.set(flight.pitch, flight.yaw, flight.bank, 'YXZ');
        sleigh.root.quaternion.setFromEuler(_sleighEuler);

        const speedNorm = THREE.MathUtils.clamp((flight.speed - 14) / 30, 0, 1);
        sleigh.updateAnimation(
          sceneTime,
          speedNorm,
          activeInput.steer,
          activeInput.pitch,
          flight.isBoosting,
          flight.position,
          flight.forward,
          dt,
          flight.rollAngle
        );

        audio.updateFlightSound(dt, speedNorm, flight.isBoosting, phase === 'playing');

        const isPovActive = phase === 'playing' && cameraMode === 'pov';
        sleigh.santaGroup.visible = !isPovActive;

        const isPortrait = camera.aspect < 0.85;
        _rightVec.set(-flight.forward.z, 0, flight.forward.x).normalize();

        let targetFov = camera.fov;
        if (cameraMode === 'pov') {
          // 1ª pessoa elevada na linha dos olhos do Papai Noel: apenas uma faixa fina do trenó na base da tela
          _eyeOffset.set(0, 2.26, -0.8).applyQuaternion(sleigh.root.quaternion);
          _camDesiredPos.copy(flight.position).add(_eyeOffset);
          _upOffset.set(0, -1.5, -36).applyQuaternion(sleigh.root.quaternion);
          _camLookAt.copy(_camDesiredPos).add(_upOffset);
          targetFov = THREE.MathUtils.damp(camera.fov, flight.isBoosting ? 82 : 74, 5.5, dt);
        } else if (cameraMode === 'panoramic') {
          _upOffset.set(0, 11, 0);
          _camDesiredPos
            .copy(flight.position)
            .addScaledVector(flight.forward, -21)
            .addScaledVector(_rightVec, 15)
            .add(_upOffset);
          _camLookAt.copy(flight.position).addScaledVector(flight.forward, 8);
          targetFov = THREE.MathUtils.damp(camera.fov, 60, 4.0, dt);
        } else {
          const backDist = isPortrait ? 15.5 : 13.0;
          const upHeight = isPortrait ? 5.6 : 4.6;
          _upOffset.set(0, upHeight, 0);
          _camDesiredPos
            .copy(flight.position)
            .addScaledVector(flight.forward, -backDist)
            .add(_upOffset);
          _camLookAt.copy(flight.position).addScaledVector(flight.forward, 11);
          targetFov = THREE.MathUtils.damp(camera.fov, flight.isBoosting ? 74 : 62, 5.5, dt);
        }
        if (Math.abs(targetFov - camera.fov) > 0.01) {
          camera.fov = targetFov;
          camera.updateProjectionMatrix();
        }

        if (!_camInitialized.value || cameraMode === 'pov') {
          camera.position.copy(_camDesiredPos);
          _camCurLook.copy(_camLookAt);
          _camInitialized.value = true;
        } else {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _camDesiredPos.x, 7.5, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _camDesiredPos.y, 7.5, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _camDesiredPos.z, 7.5, dt);
          _camCurLook.x = THREE.MathUtils.damp(_camCurLook.x, _camLookAt.x, 9.5, dt);
          _camCurLook.y = THREE.MathUtils.damp(_camCurLook.y, _camLookAt.y, 9.5, dt);
          _camCurLook.z = THREE.MathUtils.damp(_camCurLook.z, _camLookAt.z, 9.5, dt);
        }
        camera.lookAt(_camCurLook);
      }

      updateMs = performance.now() - updateStart;

      const renderStart = performance.now();
      if (phase !== 'paused' && phase !== 'studio') {
        renderer.render(scene, camera);
      }
      renderMs = performance.now() - renderStart;

      const now = performance.now();
      const hudInterval = isSoftwareGl || quality === 'low' ? 120 : 78;
      if (now - lastHudPush > hudInterval) {
        lastHudPush = now;
        const hudStart = performance.now();
        pushHudNow();
        hudMs = performance.now() - hudStart;
      }
    };

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelRecordingRequested = true;
      window.clearTimeout(recordingTimeoutId);
      if (activeRecorder && activeRecorder.state !== 'inactive') {
        activeRecorder.stop();
      }
      if (videoExportState.videoUrl) {
        URL.revokeObjectURL(videoExportState.videoUrl);
      }
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      externalAssets?.dispose();
      flight.dispose();
      sleigh.dispose();
      world.dispose();
      textures.dispose();
      audio.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglError) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-[#060d1f] p-6 text-center">
        <div className="max-w-md rounded-2xl border border-white/15 bg-[#0b1630] p-6">
          <h1 className="font-display text-2xl font-bold text-amber-300">Joulupukki Race</h1>
          <p className="mt-3 text-sm text-slate-200">{webglError}</p>
        </div>
      </div>
    );
  }

  return <div ref={mountRef} className="fixed inset-0 z-0 h-full w-full overflow-hidden" />;
};
