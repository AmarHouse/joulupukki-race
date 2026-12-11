import * as THREE from 'three';
import {
  DeliveryRecord,
  FlightEvent,
  FlightKeyframe,
  HouseTarget,
  StarRing,
  VideoDurationPreset,
  VideoFormat,
  WorldLandmark,
} from '../types/game';

/**
 * Deterministic edit plan for the HD studio export.
 *
 * Invariants:
 *  - `videoDuration` is exactly the selected preset (15/30/45/60) or the full
 *    flight + 2.2s end card.
 *  - Every gameplay segment maps 1:1 in time (`videoSpan === flightSpan`).
 *    The export never speeds up, slows down or freezes gameplay.
 *  - Segments are contiguous, chronological and cover the whole output.
 *  - Cuts land on a musical grid (1.875s per bar: 16 bars = 30s exactly).
 */

export type ShotType =
  | 'opening-crane'
  | 'establishing-peak'
  | 'establishing-river'
  | 'ground-pass'
  | 'ground-sky'
  | 'ridge-tele'
  | 'river-skim'
  | 'forest-corridor'
  | 'chase'
  | 'front'
  | 'side-dolly'
  | 'wing-mount'
  | 'pov'
  | 'drone-orbit'
  | 'drone-reveal'
  | 'top-down'
  | 'delivery-approach'
  | 'delivery-drop'
  | 'delivery-kid'
  | 'portal-flythrough'
  | 'roll-arc'
  | 'finale-orbit'
  | 'broll-peak'
  | 'broll-river'
  | 'broll-houses'
  | 'broll-village';

export type ShotKind = 'opening' | 'action' | 'delivery' | 'broll' | 'finale';

export type Landmark = WorldLandmark;

export interface WorldCues {
  terrainHeight: (x: number, z: number) => number;
  riverDistance: (x: number, z: number) => number;
  houses: HouseTarget[];
  rings: StarRing[];
  landmarks: Landmark[];
}

export interface ShotSpec {
  id: string;
  type: ShotType;
  kind: ShotKind;
  seed: number;
  side: 1 | -1;
  distance: number;
  height: number;
  fov: number;
  lead: number;
  rollMix: number;
  noise: number;
  anchor?: THREE.Vector3;
  lookTarget?: THREE.Vector3;
  houseId?: number;
  ringId?: number;
  delivery?: DeliveryRecord;
  landmarkId?: string;
}

export interface EditSegment {
  videoStart: number;
  videoEnd: number;
  flightStart: number;
  flightEnd: number;
  shot: ShotSpec;
  /** Constant flight time for b-roll/finale segments (no gameplay mapping). */
  freezeFlightTime?: number;
}

export interface DeliveryAudioCue {
  launchVideoT: number;
  landVideoT: number;
  isPerfect: boolean;
}

export interface EditPlan {
  preset: VideoDurationPreset;
  keyframes: FlightKeyframe[];
  deliveries: DeliveryRecord[];
  events: FlightEvent[];
  segments: EditSegment[];
  deliveryVideoCues: DeliveryAudioCue[];
  flightDuration: number;
  videoDuration: number;
  barDuration: number;
  mapVideoToFlightTime: (videoTime: number) => number;
  getSegmentIndexAt: (videoTime: number) => number;
  getSegmentAt: (videoTime: number) => EditSegment;
}

const MUSIC_BAR = 1.875;
const MIN_SEGMENT = 0.45;

export function presetSeconds(preset: VideoDurationPreset): number {
  switch (preset) {
    case '15s':
      return 15;
    case '30s':
      return 30;
    case '45s':
      return 45;
    case '60s':
      return 60;
    default:
      return 0;
  }
}

function hashString(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function sampleKeyframeAt(
  keyframes: FlightKeyframe[],
  flightTime: number
): FlightKeyframe {
  if (keyframes.length === 0) {
    return {
      t: 0,
      x: 0,
      y: 45,
      z: 0,
      yaw: 0,
      pitch: 0,
      bank: 0,
      rollAngle: 0,
      speedNorm: 0.4,
      isBoosting: false,
      steer: 0,
      pitchIn: 0,
    };
  }
  if (flightTime <= keyframes[0].t) return keyframes[0];
  const last = keyframes[keyframes.length - 1];
  if (flightTime >= last.t) return last;

  let lo = 0;
  let hi = keyframes.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (keyframes[mid].t <= flightTime) lo = mid;
    else hi = mid;
  }

  const a = keyframes[lo];
  const b = keyframes[hi];
  const span = Math.max(0.0001, b.t - a.t);
  const alpha = clamp((flightTime - a.t) / span, 0, 1);
  const lerpAngle = (from: number, to: number, t: number) => {
    let diff = to - from;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return from + diff * t;
  };

  return {
    t: flightTime,
    x: THREE.MathUtils.lerp(a.x, b.x, alpha),
    y: THREE.MathUtils.lerp(a.y, b.y, alpha),
    z: THREE.MathUtils.lerp(a.z, b.z, alpha),
    yaw: lerpAngle(a.yaw, b.yaw, alpha),
    pitch: THREE.MathUtils.lerp(a.pitch, b.pitch, alpha),
    bank: THREE.MathUtils.lerp(a.bank, b.bank, alpha),
    rollAngle: THREE.MathUtils.lerp(a.rollAngle, b.rollAngle, alpha),
    speedNorm: THREE.MathUtils.lerp(a.speedNorm, b.speedNorm, alpha),
    isBoosting: alpha < 0.5 ? a.isBoosting : b.isBoosting,
    steer: THREE.MathUtils.lerp(a.steer, b.steer, alpha),
    pitchIn: THREE.MathUtils.lerp(a.pitchIn, b.pitchIn, alpha),
  };
}

export function keyframeForward(kf: FlightKeyframe): THREE.Vector3 {
  const euler = new THREE.Euler(kf.pitch, kf.yaw, 0, 'YXZ');
  return new THREE.Vector3(0, 0, -1).applyEuler(euler).normalize();
}

export function keyframeRight(forward: THREE.Vector3): THREE.Vector3 {
  return new THREE.Vector3(-forward.z, 0, forward.x).normalize();
}

interface Beat {
  id: string;
  kind: 'delivery' | 'roll' | 'ring' | 'star' | 'landmark' | 'boost';
  center: number;
  start: number;
  end: number;
  score: number;
  delivery?: DeliveryRecord;
  event?: FlightEvent;
  landmark?: Landmark;
}

function collectBeats(
  keyframes: FlightKeyframe[],
  deliveries: DeliveryRecord[],
  events: FlightEvent[],
  world: WorldCues,
  flightDuration: number
): Beat[] {
  const beats: Beat[] = [];

  for (const d of deliveries) {
    beats.push({
      id: `delivery-${d.houseId}-${d.t.toFixed(2)}`,
      kind: 'delivery',
      center: (d.launchTime + d.t) / 2,
      start: Math.max(0, d.launchTime - 0.45),
      end: Math.min(flightDuration, d.t + 0.9),
      score: 100 + (d.isPerfect ? 25 : 0),
      delivery: d,
    });
  }

  for (const ev of events) {
    if (ev.type === 'roll') {
      beats.push({
        id: `roll-${ev.t.toFixed(2)}`,
        kind: 'roll',
        center: ev.t + 0.25,
        start: Math.max(0, ev.t - 0.35),
        end: Math.min(flightDuration, ev.t + 1.0),
        score: 82,
        event: ev,
      });
    } else if (ev.type === 'ring') {
      beats.push({
        id: `ring-${ev.targetId ?? ev.t.toFixed(2)}`,
        kind: 'ring',
        center: ev.t,
        start: Math.max(0, ev.t - 0.45),
        end: Math.min(flightDuration, ev.t + 0.7),
        score: 62,
        event: ev,
      });
    } else {
      beats.push({
        id: `star-${ev.targetId ?? ev.t.toFixed(2)}`,
        kind: 'star',
        center: ev.t,
        start: Math.max(0, ev.t - 0.3),
        end: Math.min(flightDuration, ev.t + 0.4),
        score: 34,
        event: ev,
      });
    }
  }

  // Landmark passes: schedule a scenic shot when the flight crosses a landmark.
  for (const landmark of world.landmarks) {
    let best: { t: number; dist: number } | null = null;
    for (const kf of keyframes) {
      const dx = kf.x - landmark.position.x;
      const dz = kf.z - landmark.position.z;
      const dist = Math.hypot(dx, dz);
      if (!best || dist < best.dist) best = { t: kf.t, dist };
    }
    if (best && best.dist < landmark.radius) {
      const score = landmark.kind === 'peak' ? 70 : 58;
      beats.push({
        id: `landmark-${landmark.id}`,
        kind: 'landmark',
        center: best.t,
        start: Math.max(0, best.t - 1.1),
        end: Math.min(flightDuration, best.t + 1.1),
        score,
        landmark,
      });
    }
  }

  for (let i = 1; i < keyframes.length; i++) {
    const prev = keyframes[i - 1];
    const cur = keyframes[i];
    if (!prev.isBoosting && cur.isBoosting) {
      beats.push({
        id: `boost-${cur.t.toFixed(2)}`,
        kind: 'boost',
        center: cur.t + 0.3,
        start: Math.max(0, cur.t - 0.2),
        end: Math.min(flightDuration, cur.t + 0.8),
        score: 24,
      });
    }
  }

  beats.sort((a, b) => a.center - b.center);

  // Merge beats that are too close: one shot, keep the strongest.
  const merged: Beat[] = [];
  for (const beat of beats) {
    const prev = merged[merged.length - 1];
    if (prev && beat.center - prev.center < 1.15) {
      if (beat.score > prev.score) {
        merged[merged.length - 1] = {
          ...beat,
          start: Math.min(prev.start, beat.start),
          end: Math.max(prev.end, beat.end),
        };
      } else {
        prev.start = Math.min(prev.start, beat.start);
        prev.end = Math.max(prev.end, beat.end);
      }
      continue;
    }
    merged.push({ ...beat });
  }

  return merged;
}

interface ShotChoice {
  type: ShotType;
  kind: ShotKind;
  beat?: Beat;
}

const GROUND_TYPES: ShotType[] = [
  'ground-pass',
  'ground-sky',
  'ridge-tele',
  'river-skim',
  'forest-corridor',
  'delivery-kid',
];

const AIR_TYPES: ShotType[] = [
  'chase',
  'front',
  'side-dolly',
  'wing-mount',
  'drone-orbit',
  'top-down',
];

function isGroundShot(type: ShotType): boolean {
  return GROUND_TYPES.includes(type);
}

type SlotKind = 'reveal' | 'delivery' | 'action' | 'scenic' | 'ground';

/**
 * Shot grammar: a deliberate mix of reveal, delivery, action, scenic and
 * ground-level shots. Deliveries never take more than ~40% of the edit, so the
 * video does not become "14 approaches in a row".
 */
function slotKindAt(index: number, total: number): SlotKind {
  if (index === 0) return 'reveal';
  if (index === total - 1) return 'scenic';
  if (index % 6 === 5) return 'ground';
  if (index % 5 === 4) return 'scenic';
  if (index % 4 === 2) return 'delivery';
  return 'action';
}

function pickBeatOfKind(
  beats: Beat[],
  kind: SlotKind,
  start: number,
  end: number
): Beat | undefined {
  const inWindow = beats.filter((b) => b.center >= start && b.center <= end);
  const byScore = (a: Beat, z: Beat) => z.score - a.score;

  if (kind === 'delivery') {
    return inWindow.filter((b) => Boolean(b.delivery)).sort(byScore)[0];
  }
  if (kind === 'action') {
    return (
      inWindow.filter((b) => b.kind === 'roll' || b.kind === 'ring').sort(byScore)[0] ??
      inWindow.filter((b) => b.kind === 'boost').sort(byScore)[0]
    );
  }
  if (kind === 'scenic') {
    return inWindow.filter((b) => b.kind === 'landmark').sort(byScore)[0];
  }
  return undefined;
}

function pickShotChoice(
  beat: Beat | undefined,
  variant: number,
  lastType: ShotType | null,
  lastWasGround: boolean,
  forcedKind: SlotKind
): ShotChoice {
  const rotate = (pool: ShotType[]): ShotType => {
    let type = pool[variant % pool.length];
    if (type === lastType && pool.length > 1) type = pool[(variant + 1) % pool.length];
    return type;
  };

  if (forcedKind === 'reveal') {
    return { type: 'drone-reveal', kind: 'action', beat };
  }
  if (forcedKind === 'ground') {
    return {
      type: rotate(['ground-pass', 'river-skim', 'forest-corridor', 'ground-sky']),
      kind: 'action',
      beat,
    };
  }
  if (forcedKind === 'delivery' && beat?.delivery) {
    return {
      type: rotate(['delivery-approach', 'delivery-drop', 'delivery-kid']),
      kind: 'delivery',
      beat,
    };
  }
  if (forcedKind === 'scenic') {
    if (beat?.landmark?.kind === 'peak') {
      return {
        type: rotate(['ridge-tele', 'drone-reveal', 'establishing-peak']),
        kind: 'action',
        beat,
      };
    }
    if (beat?.landmark) {
      return {
        type: rotate(['river-skim', 'establishing-river', 'broll-river']),
        kind: 'action',
        beat,
      };
    }
    return {
      type: rotate(['drone-orbit', 'ridge-tele', 'establishing-peak']),
      kind: 'action',
      beat,
    };
  }
  if (beat?.kind === 'roll') {
    return { type: rotate(['roll-arc', 'pov', 'wing-mount']), kind: 'action', beat };
  }
  if (beat?.kind === 'ring') {
    return { type: rotate(['portal-flythrough', 'front', 'side-dolly']), kind: 'action', beat };
  }
  if (!lastWasGround && variant % 5 === 0) {
    return { type: rotate(['ground-pass', 'ridge-tele', 'river-skim']), kind: 'action', beat };
  }
  return { type: rotate(AIR_TYPES), kind: 'action', beat };
}

// `pickShotChoice` only needs the beat context; the shot rig resolves geometry.

function shotSpecFor(
  choice: ShotChoice,
  index: number,
  planSeed: number,
  world: WorldCues,
  format: VideoFormat,
  keyframes: FlightKeyframe[],
  flightTime: number
): ShotSpec {
  const portrait = format === '9:16';
  const type = choice.type;
  const seed = (planSeed + hashString(`${type}-${index}`)) >>> 0;
  const rng = mulberry32(seed);
  const side: 1 | -1 = index % 2 === 0 ? 1 : -1;
  const kf = sampleKeyframeAt(keyframes, flightTime);
  const pos = new THREE.Vector3(kf.x, kf.y, kf.z);
  const forward = keyframeForward(kf);
  const right = keyframeRight(forward);

  const base: ShotSpec = {
    id: `shot-${index}-${type}`,
    type,
    kind: choice.kind,
    seed,
    side,
    distance: 12,
    height: 3,
    fov: 58,
    lead: 0.25,
    rollMix: 0.15,
    noise: isGroundShot(type) ? 0.04 : 0.012,
    delivery: choice.beat?.delivery,
    houseId: choice.beat?.delivery?.houseId,
    ringId: choice.beat?.event?.targetId,
    landmarkId: choice.beat?.landmark?.id,
  };

  if (portrait) base.fov += 8;

  if (type === 'ground-pass' || type === 'forest-corridor') {
    const lateral = (type === 'forest-corridor' ? 12 : 9) + rng() * 14;
    const ahead = 14 + rng() * 18;
    const anchor = pos.clone().addScaledVector(forward, ahead).addScaledVector(right, side * lateral);
    anchor.y = world.terrainHeight(anchor.x, anchor.z) + 1.4 + rng() * 1.2;
    base.anchor = anchor;
    base.distance = 0;
    base.height = 0;
    base.fov = 62 + rng() * 8 + (portrait ? 8 : 0);
  } else if (type === 'ground-sky') {
    const anchor = pos.clone().addScaledVector(right, side * (6 + rng() * 8));
    anchor.y = world.terrainHeight(anchor.x, anchor.z) + 1.1;
    base.anchor = anchor;
    base.fov = 74 + rng() * 8;
    base.lead = 0.15;
  } else if (type === 'ridge-tele') {
    const anchor = pos
      .clone()
      .addScaledVector(right, side * (70 + rng() * 60))
      .addScaledVector(forward, -(20 + rng() * 40));
    anchor.y = world.terrainHeight(anchor.x, anchor.z) + 2.5 + rng() * 2;
    base.anchor = anchor;
    base.fov = 30 + rng() * 8;
    base.lead = 0.35;
    base.noise = 0.02;
  } else if (type === 'river-skim') {
    const anchor = pos.clone().addScaledVector(right, side * (7 + rng() * 7));
    anchor.y = world.terrainHeight(anchor.x, anchor.z) + 0.9;
    base.anchor = anchor;
    base.fov = 66 + rng() * 6;
    base.noise = 0.03;
  } else if (type === 'chase') {
    base.distance = (9.5 + rng() * 4) * (portrait ? 1.22 : 1);
    base.height = 3.2 + rng() * 2.2;
    base.fov = 58 + (kf.isBoosting ? 8 : 0) + (portrait ? 8 : 0);
    base.lead = 0.22;
    base.rollMix = 0.2;
  } else if (type === 'front') {
    base.distance = (10.5 + rng() * 3) * (portrait ? 1.2 : 1);
    base.height = 2.1 + rng() * 1.2;
    base.fov = 50 + (portrait ? 8 : 0);
    base.lead = 0.18;
    base.rollMix = 0.1;
  } else if (type === 'side-dolly') {
    base.distance = (9 + rng() * 4) * (portrait ? 1.25 : 1);
    base.height = 1.8 + rng() * 1.6;
    base.fov = 46 + (portrait ? 8 : 0);
    base.lead = 0.25;
    base.rollMix = 0.28;
  } else if (type === 'wing-mount') {
    base.distance = 3.4;
    base.height = 1.3;
    base.fov = 70 + (portrait ? 8 : 0);
    base.rollMix = 0.45;
    base.noise = 0.035;
  } else if (type === 'pov') {
    base.distance = 0;
    base.height = 1.45;
    base.fov = 76 + (portrait ? 8 : 0);
    base.rollMix = 0.6;
    base.noise = 0.03;
  } else if (type === 'drone-orbit') {
    base.distance = (15 + rng() * 8) * (portrait ? 1.2 : 1);
    base.height = 6 + rng() * 5;
    base.fov = 52 + (portrait ? 8 : 0);
    base.lead = 0.3;
    base.rollMix = 0;
  } else if (type === 'drone-reveal') {
    base.distance = (20 + rng() * 10) * (portrait ? 1.2 : 1);
    base.height = 5 + rng() * 3;
    base.fov = 55 + (portrait ? 8 : 0);
    base.lead = 0.3;
    base.rollMix = 0;
  } else if (type === 'top-down') {
    base.distance = 4;
    base.height = (26 + rng() * 10) * (portrait ? 1.25 : 1);
    base.fov = 48 + (portrait ? 8 : 0);
    base.lead = 0.25;
    base.rollMix = 0;
  } else if (type === 'delivery-approach') {
    base.distance = (10 + rng() * 3) * (portrait ? 1.2 : 1);
    base.height = 4 + rng() * 2;
    base.fov = 54 + (portrait ? 8 : 0);
    base.lead = 0.2;
  } else if (type === 'delivery-drop') {
    base.distance = 5;
    base.height = 3.5;
    base.fov = 52 + (portrait ? 8 : 0);
    base.lead = 0;
    base.rollMix = 0;
  } else if (type === 'delivery-kid') {
    const house = choice.beat?.delivery
      ? world.houses.find((h) => h.id === choice.beat!.delivery!.houseId)
      : undefined;
    if (house) {
      const yard = house.yardCenter.clone();
      const front = house.frontDir.clone().setY(0).normalize();
      const sideVec = new THREE.Vector3(-front.z, 0, front.x);
      const anchor = yard.clone().addScaledVector(front, 6 + rng() * 2).addScaledVector(sideVec, side * 3);
      anchor.y = world.terrainHeight(anchor.x, anchor.z) + 1.7;
      base.anchor = anchor;
      base.lookTarget = yard.clone().add(new THREE.Vector3(0, 2.1, 0));
      base.fov = 46 + (portrait ? 8 : 0);
      base.noise = 0.035;
    } else {
      base.type = 'chase';
      base.distance = 11;
      base.height = 4;
      base.fov = 56;
    }
  } else if (type === 'roll-arc') {
    base.distance = (8 + rng() * 2) * (portrait ? 1.2 : 1);
    base.height = 2 + rng() * 1.5;
    base.fov = 58 + (portrait ? 8 : 0);
    base.rollMix = 0.4;
    base.noise = 0.035;
  } else if (type === 'portal-flythrough') {
    const ring = choice.beat?.event?.targetId
      ? world.rings.find((r) => r.id === choice.beat!.event!.targetId)
      : undefined;
    if (ring) {
      base.anchor = ring.position
        .clone()
        .addScaledVector(forward, 4.5)
        .addScaledVector(right, side * 1.8);
      base.anchor.y += 0.8;
      base.lookTarget = pos.clone();
      base.fov = 66 + (portrait ? 8 : 0);
      base.lead = 0;
    } else {
      base.type = 'front';
      base.distance = 11;
      base.height = 2.5;
      base.fov = 52;
    }
  } else if (type === 'opening-crane') {
    base.distance = 18;
    base.height = 3.5;
    base.fov = 56 + (portrait ? 8 : 0);
    base.lead = 0.2;
  } else if (type === 'finale-orbit') {
    base.distance = (16 + rng() * 4) * (portrait ? 1.2 : 1);
    base.height = 6 + rng() * 2;
    base.fov = 54 + (portrait ? 8 : 0);
    base.rollMix = 0.05;
  } else if (type === 'establishing-peak') {
    const peak = world.landmarks.find((l) => l.kind === 'peak');
    if (peak) {
      base.anchor = peak.position.clone().add(new THREE.Vector3(90, 45, 120));
      base.lookTarget = peak.position.clone();
      base.fov = 48;
    }
  } else if (type === 'establishing-river') {
    const bridge = world.landmarks.find((l) => l.kind === 'bridge')
      ?? world.landmarks.find((l) => l.kind === 'lake');
    if (bridge) {
      base.anchor = bridge.position.clone().add(new THREE.Vector3(-46, 24, -40));
      base.lookTarget = bridge.position.clone();
      base.fov = 52;
    }
  } else if (type === 'broll-peak') {
    const peak = world.landmarks.find((l) => l.kind === 'peak');
    base.anchor = peak ? peak.position.clone() : new THREE.Vector3(-95, 90, -150);
    base.lookTarget = base.anchor.clone();
    base.distance = 130;
    base.height = 45;
    base.fov = 44;
  } else if (type === 'broll-river') {
    const bridge = world.landmarks.find((l) => l.kind === 'bridge')
      ?? world.landmarks.find((l) => l.kind === 'lake');
    base.anchor = bridge ? bridge.position.clone() : new THREE.Vector3(110, 10, 95);
    base.lookTarget = base.anchor.clone();
    base.distance = 40;
    base.height = 14;
    base.fov = 54;
  } else if (type === 'broll-houses') {
    // Orbit a representative lit house instead of the average of the whole
    // circuit (the average falls in the empty centre of the valley).
    const representative = world.houses[Math.floor(world.houses.length / 2)];
    const center = representative
      ? representative.position.clone()
      : new THREE.Vector3(0, 12, 0);
    base.anchor = center;
    base.lookTarget = center.clone().add(new THREE.Vector3(0, 2.2, 0));
    base.distance = 34;
    base.height = 18;
    base.fov = 50;
  } else if (type === 'broll-village') {
    base.anchor = new THREE.Vector3(0, 70, 0);
    base.lookTarget = new THREE.Vector3(0, 20, 0);
    base.distance = 210;
    base.height = 40;
    base.fov = 52;
  }

  base.kind = choice.kind;
  return base;
}

function buildSegments(
  preset: VideoDurationPreset,
  videoDuration: number,
  barDuration: number,
  flightDuration: number,
  beats: Beat[],
  keyframes: FlightKeyframe[],
  world: WorldCues,
  format: VideoFormat,
  planSeed: number
): EditSegment[] {
  const isFull = preset === 'full';

  // Long flights drop the opening card and shorten the finale so gameplay is
  // not chopped just to fit the title/credits.
  let openingBars = isFull ? 0 : 1;
  let finaleBars = isFull ? 0 : 2;
  let openingDur = openingBars * barDuration;
  let finaleDur = isFull ? Math.min(2.2, videoDuration * 0.35) : finaleBars * barDuration;
  let bodyDur = Math.max(MIN_SEGMENT, videoDuration - openingDur - finaleDur);

  if (!isFull && flightDuration > bodyDur + 0.25) {
    openingBars = 0;
    openingDur = 0;
    bodyDur = Math.max(MIN_SEGMENT, videoDuration - finaleDur);
  }
  if (!isFull && flightDuration > bodyDur + 0.25 && finaleBars > 1) {
    finaleBars = 1;
    finaleDur = finaleBars * barDuration;
    bodyDur = Math.max(MIN_SEGMENT, videoDuration - openingDur - finaleDur);
  }

  const bodyBars = Math.max(1, Math.round(bodyDur / barDuration));
  const flightFits = flightDuration <= bodyDur + 0.25;

  const segments: EditSegment[] = [];
  let videoCursor = 0;
  let lastType: ShotType | null = null;
  let lastWasGround = false;
  let index = 0;
  const variants: Record<SlotKind, number> = {
    reveal: 0,
    delivery: 0,
    action: 0,
    scenic: 0,
    ground: 0,
  };

  const push = (
    span: number,
    flightStart: number,
    flightEnd: number,
    choice: ShotChoice,
    freezeFlightTime?: number
  ) => {
    if (span <= 0.001) return;
    const shot = shotSpecFor(
      choice,
      index++,
      planSeed,
      world,
      format,
      keyframes,
      freezeFlightTime ?? flightStart
    );
    const segment: EditSegment = {
      videoStart: videoCursor,
      videoEnd: videoCursor + span,
      flightStart,
      flightEnd,
      shot,
      freezeFlightTime,
    };
    segments.push(segment);
    videoCursor += span;
    lastType = shot.type;
    lastWasGround = isGroundShot(shot.type);
  };

  if (openingDur > 0.05) {
    push(
      openingDur,
      0,
      Math.min(flightDuration, openingDur),
      { type: 'opening-crane', kind: 'opening' },
      0
    );
  }

  let finaleFreeze = flightDuration;

  if (flightFits) {
    // Continuous coverage: every second of gameplay is shown at 1.0x.
    const coveredFlight = Math.min(flightDuration, bodyDur);
    finaleFreeze = coveredFlight;
    const windowBars = isFull ? 3 : 1;
    const windowSpan = barDuration * windowBars;
    const totalWindows = Math.max(1, Math.ceil(coveredFlight / windowSpan));
    let windowIndex = 0;
    let flightCursor = 0;

    // Real-time scenic B-roll fills the time the flight does not cover. It is
    // split before/after the gameplay so short runs get an establishing intro
    // instead of a long landscape block at the end.
    const brollTotal = Math.max(0, bodyDur - coveredFlight);
    let brollIndex = 0;
    const brollTypes: ShotType[] = ['broll-river', 'broll-houses', 'broll-village', 'broll-peak'];
    const pushBroll = (amount: number, atEnd: boolean) => {
      let remaining = amount;
      while (remaining > 0.03) {
        const span = Math.min(barDuration, remaining);
        const type = brollTypes[brollIndex % brollTypes.length];
        push(
          span,
          coveredFlight,
          coveredFlight,
          { type, kind: 'broll' },
          atEnd ? flightDuration : 0
        );
        remaining -= span;
        brollIndex++;
      }
    };

    pushBroll(brollTotal * 0.5, false);

    while (flightCursor < coveredFlight - 0.03) {
      let span = Math.min(windowSpan, coveredFlight - flightCursor);

      // Protect deliveries: never cut between launch and landing.
      const overlappingDelivery = beats.find(
        (b) =>
          b.delivery &&
          b.start < flightCursor + span + 0.45 &&
          b.end > flightCursor + span - 0.45
      );
      if (overlappingDelivery) {
        span = Math.min(
          coveredFlight - flightCursor,
          Math.max(span, overlappingDelivery.end - flightCursor + 0.15)
        );
      }

      if (span < MIN_SEGMENT) {
        const prev = segments[segments.length - 1];
        if (prev && prev.freezeFlightTime === undefined) {
          prev.videoEnd += span;
          prev.flightEnd += span;
          videoCursor += span;
          flightCursor += span;
          continue;
        }
      }

      const kind = slotKindAt(windowIndex, totalWindows);
      const beat = pickBeatOfKind(beats, kind, flightCursor, flightCursor + span);
      const choice = pickShotChoice(beat, variants[kind]++, lastType, lastWasGround, kind);
      push(span, flightCursor, flightCursor + span, choice);
      flightCursor += span;
      windowIndex++;
    }

    pushBroll(brollTotal - brollTotal * 0.5, true);
  } else {
    // Montage: one slot per chronological bucket, spread over the whole flight.
    // The shot grammar mixes reveals, deliveries, action, scenery and ground
    // shots. Each bucket consumes exactly one bar, so the edit always reaches
    // the end of the run. Deliveries merge two buckets into a single 2-bar
    // shot, which protects the launch -> landing window.
    const slots: Array<{ kind: SlotKind; beat?: Beat; center: number; bars: number }> = [];
    let lastPushedKind: SlotKind | null = null;
    for (let b = 0; b < bodyBars; b++) {
      let kind = slotKindAt(b, bodyBars);
      if (kind === 'delivery' && lastPushedKind === 'delivery') kind = 'action';
      const bucketStart = (b / bodyBars) * flightDuration;
      const bucketEnd = ((b + 1) / bodyBars) * flightDuration;
      const beat = pickBeatOfKind(beats, kind, bucketStart, bucketEnd);
      const center = beat?.center ?? (bucketStart + bucketEnd) / 2;
      const nextKind = b + 1 < bodyBars ? slotKindAt(b + 1, bodyBars) : null;

      let bars = 1;
      if (
        kind === 'delivery' &&
        beat?.delivery &&
        beat.end - beat.start > 1.5 &&
        b + 1 < bodyBars &&
        nextKind !== 'delivery'
      ) {
        bars = 2;
      }
      slots.push({ kind, beat, center, bars });
      lastPushedKind = kind;
      if (bars === 2) b++;
    }

    let prevFlightEnd = 0;
    for (let sIdx = 0; sIdx < slots.length; sIdx++) {
      const slot = slots[sIdx];
      const span = slot.bars * barDuration;
      const latestStart = Math.max(prevFlightEnd, flightDuration - span);
      let start = clamp(slot.center - span * 0.5, prevFlightEnd, latestStart);

      if (sIdx === 0) start = 0;
      if (sIdx === slots.length - 1) start = latestStart;

      if (slot.beat?.delivery) {
        const protectedStart = Math.max(prevFlightEnd, slot.beat.start - 0.25);
        if (protectedStart + span <= flightDuration) start = Math.min(start, protectedStart);
      }

      const end = Math.min(flightDuration, Math.max(start + 0.2, start + span));
      const actualSpan = end - start;
      if (actualSpan < 0.2) continue;
      const choice = pickShotChoice(
        slot.beat,
        variants[slot.kind]++,
        lastType,
        lastWasGround,
        slot.kind
      );
      push(actualSpan, start, end, choice);
      prevFlightEnd = end;
    }

    // Any unused body time (rounding or skipped windows) becomes b-roll.
    let remainingBody = bodyDur - Math.max(0, videoCursor - openingDur);
    let brollIndex = 0;
    const brollTypes: ShotType[] = ['broll-peak', 'broll-river', 'broll-village', 'broll-houses'];
    while (remainingBody > 0.03) {
      const span = Math.min(barDuration, remainingBody);
      push(
        span,
        prevFlightEnd,
        prevFlightEnd,
        { type: brollTypes[brollIndex % brollTypes.length], kind: 'broll' },
        flightDuration * (0.4 + 0.2 * (brollIndex % 3))
      );
      remainingBody -= span;
      brollIndex++;
    }
  }

  // Finale: real-time orbit over the last moment, then the end card.
  const consumed = segments.reduce((sum, s) => sum + (s.videoEnd - s.videoStart), 0);
  const finalSpan = videoDuration - consumed;
  if (finalSpan > 0.02) {
    push(
      finalSpan,
      finaleFreeze,
      finaleFreeze,
      { type: 'finale-orbit', kind: 'finale' },
      finaleFreeze
    );
  }

  // Guarantee exact duration even after float rounding.
  if (segments.length === 0) {
    push(videoDuration, 0, flightDuration, { type: 'chase', kind: 'action' }, 0);
  }
  const total = segments.reduce((sum, s) => sum + (s.videoEnd - s.videoStart), 0);
  if (Math.abs(total - videoDuration) > 1e-6) {
    segments[segments.length - 1].videoEnd = videoDuration;
  }

  return segments;
}

export function buildEditPlan(
  keyframes: FlightKeyframe[],
  deliveries: DeliveryRecord[],
  events: FlightEvent[],
  preset: VideoDurationPreset,
  world: WorldCues,
  format: VideoFormat = '16:9'
): EditPlan {
  const flightDuration = keyframes.length > 0 ? keyframes[keyframes.length - 1].t : 1;
  const target =
    preset === 'full'
      ? Math.max(4.5, flightDuration + 2.2)
      : presetSeconds(preset);
  const videoDuration = Math.max(4.5, target);
  const bars = Math.max(1, Math.round(videoDuration / MUSIC_BAR));
  const barDuration = videoDuration / bars;

  const sortedDeliveries = [...deliveries].sort((a, b) => a.t - b.t);
  const sortedEvents = [...events].sort((a, b) => a.t - b.t);
  const planSeed = hashString(
    `${preset}-${format}-${flightDuration.toFixed(2)}-${sortedDeliveries.length}-${sortedEvents.length}`
  );

  const beats = collectBeats(keyframes, sortedDeliveries, sortedEvents, world, flightDuration);
  const segments = buildSegments(
    preset,
    videoDuration,
    barDuration,
    flightDuration,
    beats,
    keyframes,
    world,
    format,
    planSeed
  );

  const getSegmentIndexAt = (videoTime: number): number => {
    for (let i = 0; i < segments.length; i++) {
      if (videoTime < segments[i].videoEnd || i === segments.length - 1) return i;
    }
    return segments.length - 1;
  };

  const getSegmentAt = (videoTime: number): EditSegment =>
    segments[getSegmentIndexAt(videoTime)];

  const mapVideoToFlightTime = (videoTime: number): number => {
    if (segments.length === 0) return 0;
    const segment = getSegmentAt(videoTime);
    if (segment.freezeFlightTime !== undefined) return segment.freezeFlightTime;
    const spanV = Math.max(0.0001, segment.videoEnd - segment.videoStart);
    const alpha = clamp((videoTime - segment.videoStart) / spanV, 0, 1);
    return THREE.MathUtils.lerp(segment.flightStart, segment.flightEnd, alpha);
  };

  // Audio cues: map delivery moments into video time.
  const deliveryVideoCues: DeliveryAudioCue[] = [];
  for (const d of sortedDeliveries) {
    let launchVideoT: number | null = null;
    let landVideoT: number | null = null;
    for (const s of segments) {
      if (s.freezeFlightTime !== undefined) continue;
      if (d.launchTime >= s.flightStart && d.launchTime <= s.flightEnd) {
        launchVideoT = s.videoStart + (d.launchTime - s.flightStart);
      }
      if (d.t >= s.flightStart && d.t <= s.flightEnd) {
        landVideoT = s.videoStart + (d.t - s.flightStart);
      }
    }
    if (launchVideoT !== null && landVideoT !== null) {
      deliveryVideoCues.push({
        launchVideoT,
        landVideoT,
        isPerfect: d.isPerfect,
      });
    }
  }

  return {
    preset,
    keyframes,
    deliveries: sortedDeliveries,
    events: sortedEvents,
    segments,
    deliveryVideoCues,
    flightDuration,
    videoDuration,
    barDuration,
    mapVideoToFlightTime,
    getSegmentIndexAt,
    getSegmentAt,
  };
}
