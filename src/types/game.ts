import * as THREE from 'three';
import type { AudioTrackStatus } from '../video/AacTrackEncoder';

export type GamePhase = 'welcome' | 'playing' | 'paused' | 'studio' | 'finished';

export type GraphicsQuality = 'auto' | 'high' | 'medium' | 'low';

export type CameraMode = 'chase' | 'pov' | 'panoramic';

export type WishType = 'guitar' | 'ball' | 'bike' | 'teddy' | 'rocket' | 'paint' | 'book';

export interface HouseTarget {
  id: number;
  kidName: string;
  neighborhood: string;
  sector: string;
  wish: string;
  wishType: WishType;
  reactionLine: string;
  position: THREE.Vector3;
  rooftopY: number;
  yardCenter: THREE.Vector3;
  frontDir: THREE.Vector3;
  delivered: boolean;
  perfectDrop: boolean;
  joyTimer: number;
  beaconGroup: THREE.Group;
  dropRingMesh: THREE.Mesh;
  giftSpotGroup: THREE.Group;
  toyMesh: THREE.Group;
  kidGroup: THREE.Group;
  roofLights: THREE.Mesh[];
}

export interface StarRing {
  id: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  mesh: THREE.Group;
  cooldown: number;
}

export interface CollectibleStar {
  id: number;
  position: THREE.Vector3;
  mesh: THREE.Group;
  collected: boolean;
}

export interface DeliveredMemory {
  id: number;
  kidName: string;
  neighborhood: string;
  wish: string;
  wishType: WishType;
  reactionLine: string;
  isPerfect: boolean;
}

export interface WorldLandmark {
  id: string;
  kind: 'peak' | 'waterfall' | 'bridge' | 'lake' | 'village';
  position: THREE.Vector3;
  radius: number;
}

export interface FlightKeyframe {
  t: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  bank: number;
  rollAngle: number;
  speedNorm: number;
  isBoosting: boolean;
  steer: number;
  pitchIn: number;
}

export interface DeliveryRecord {
  t: number;
  launchTime: number;
  startX: number;
  startY: number;
  startZ: number;
  houseId: number;
  kidName: string;
  neighborhood: string;
  wish: string;
  isPerfect: boolean;
}

export interface FlightEvent {
  t: number;
  type: 'ring' | 'star' | 'roll';
  targetId?: number;
}

export type VideoFormat = '16:9' | '9:16';

export type VideoDurationPreset = '15s' | '30s' | '45s' | '60s' | 'full';

export type VideoExportStatus = 'idle' | 'recording' | 'ready' | 'error';

export interface VideoExportState {
  status: VideoExportStatus;
  format: VideoFormat;
  durationPreset: VideoDurationPreset;
  progress: number;
  currentFrame: number;
  totalFrames: number;
  shotLabel: string;
  videoUrl: string | null;
  fileName: string;
  mimeType: string;
  errorMessage: string | null;
  /** Which AAC path produced the soundtrack; 'unavailable' means the file is silent. */
  audioStatus: AudioTrackStatus;
  audioTracks: number;
  videoTracks: number;
}

export interface FlightInput {
  steer: number;      // -1 (left) to +1 (right)
  pitch: number;      // -1 (dive) to +1 (climb)
  boost: boolean;
  brake: boolean;
  autoPilot: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  cameraMode: CameraMode;
  freeFlightMode: boolean;
  deliveredCount: number;
  totalKids: number;
  score: number;
  bestScore: number;
  combo: number;
  comboTimerRatio: number;
  ringChain: number;
  perfectCount: number;
  starsCollected: number;
  totalStars: number;
  elapsedSeconds: number;
  recordedSeconds: number;
  bestTimeSeconds: number | null;
  speedKmh: number;
  turboCharge: number; // 0 to 1
  rollReadyRatio: number; // 0 to 1
  isRolling: boolean;
  isBoosting: boolean;
  isBraking: boolean;
  canDropNow: boolean;
  deliveryPrecision: 'none' | 'good' | 'perfect';
  altitudeHint: 'ok' | 'climb' | 'dive';
  currentSector: string;
  nearestTarget: {
    kidName: string;
    neighborhood: string;
    wish: string;
    distance: number;
    screenX: number; // normalized -1..1
    screenY: number; // normalized -1..1
    inFront: boolean;
  } | null;
  sleighNormX: number; // minimap coords
  sleighNormZ: number;
  sleighHeading: number;
  houseMinimapPoints: Array<{
    id: number;
    x: number;
    z: number;
    delivered: boolean;
  }>;
  trackMinimapPath: Array<{ x: number; z: number }>;
  lastDeliveryBanner: {
    kidName: string;
    neighborhood: string;
    wish: string;
    reactionLine: string;
    isPerfect: boolean;
    combo: number;
    timestamp: number;
  } | null;
  memories: DeliveredMemory[];
  videoExport: VideoExportState;
  /** Measured render rate, updated ~8-13x per second for the quality panel. */
  fps: number;
  quality: GraphicsQuality;
  /** Internal render scale (1 = full CSS resolution). */
  renderScale: number;
  /** True when Chrome is using SwiftShader/llvmpipe (no GPU acceleration). */
  softwareRenderer: boolean;
}
