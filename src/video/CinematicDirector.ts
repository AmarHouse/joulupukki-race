import * as THREE from 'three';
import {
  DeliveryRecord,
  FlightEvent,
  FlightKeyframe,
  HouseTarget,
  VideoDurationPreset,
  VideoFormat,
} from '../types/game';

export interface ReplaySegment {
  videoStart: number;
  videoEnd: number;
  flightStart: number;
  flightEnd: number;
  kind: 'opening' | 'delivery' | 'maneuver' | 'cruise' | 'finale';
}

export interface DeliveryAudioCue {
  launchVideoT: number;
  landVideoT: number;
  isPerfect: boolean;
}

export interface ReplayTimeline {
  preset: VideoDurationPreset;
  keyframes: FlightKeyframe[];
  deliveries: DeliveryRecord[];
  events: FlightEvent[];
  segments: ReplaySegment[];
  deliveryVideoCues: DeliveryAudioCue[];
  flightDuration: number;
  videoDuration: number;
  mapVideoToFlightTime: (videoTime: number) => number;
  getSegmentIndexAt: (videoTime: number) => number;
}

export interface DirectorFrame {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
  fov: number;
  shotLabel: string;
  activeDelivery: DeliveryRecord | null;
}

const MAX_REPLAY_SPEEDUP = 1.45;

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

interface HighlightCandidate {
  flightStart: number;
  flightEnd: number;
  priority: number;
  rate: number;
  kind: 'delivery' | 'maneuver' | 'cruise';
  delivery?: DeliveryRecord;
}

function findBestManeuverPeakTime(
  keyframes: FlightKeyframe[],
  tStart: number,
  tEnd: number
): number {
  let bestT = (tStart + tEnd) * 0.5;
  let bestScore = -1;
  for (const kf of keyframes) {
    if (kf.t < tStart || kf.t > tEnd) continue;
    const score =
      Math.abs(kf.steer) * 1.3 +
      Math.abs(kf.bank) * 1.6 +
      Math.abs(kf.pitchIn) * 1.1 +
      (kf.isBoosting ? 0.6 : 0) +
      (kf.rollAngle > 0.05 ? 2.5 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestT = kf.t;
    }
  }
  return bestT;
}

function buildHighlightTimeline(
  preset: VideoDurationPreset,
  targetSeconds: number,
  keyframes: FlightKeyframe[],
  deliveries: DeliveryRecord[],
  events: FlightEvent[],
  flightDuration: number
): ReplayTimeline {
  const openingDur = Math.min(2.1, Math.max(1.1, flightDuration * 0.14));
  const finaleDur = 2.2;
  const availableForClips = Math.max(4, targetSeconds - openingDur - finaleDur);

  const sortedDeliveries = [...deliveries].sort((a, b) => a.t - b.t);
  const sortedEvents = [...events].sort((a, b) => a.t - b.t);
  const segments: ReplaySegment[] = [];
  const cues: DeliveryAudioCue[] = [];

  // Opening segment at natural 1.0x speed
  let vCursor = 0;
  segments.push({
    videoStart: 0,
    videoEnd: openingDur,
    flightStart: 0,
    flightEnd: Math.min(flightDuration, openingDur),
    kind: 'opening',
  });
  vCursor = openingDur;

  const bodyStart = Math.min(flightDuration, openingDur);
  const bodyEnd = Math.max(bodyStart + 0.5, flightDuration - 1.0);
  const bodySpan = Math.max(0.5, bodyEnd - bodyStart);

  // Build bucketed highlight montage spanning the whole route at <= 1.4x speed
  const avgClipVideo = preset === '15s' ? 2.4 : 2.9;
  const maxBuckets = Math.max(1, Math.round(availableForClips / avgClipVideo));
  const bucketCount = Math.min(maxBuckets, Math.max(1, Math.floor(bodySpan / 1.8)));
  const perClipVideo = availableForClips / bucketCount;

  const chosen: HighlightCandidate[] = [];
  let minAllowedFlight = bodyStart;

  for (let b = 0; b < bucketCount; b++) {
    const bStart = Math.max(minAllowedFlight, bodyStart + (b * bodySpan) / bucketCount);
    const bEnd = Math.max(bStart + 0.6, bodyStart + ((b + 1) * bodySpan) / bucketCount);

    // 1. Prefer deliveries in this time bucket (1.0x - 1.15x)
    const bucketDeliveries = sortedDeliveries.filter(
      (d) => d.t >= bStart && d.t <= bEnd
    );
    if (bucketDeliveries.length > 0) {
      const bestDel =
        bucketDeliveries.find((d) => d.isPerfect) ?? bucketDeliveries[0];
      const rate = 1.08;
      const flightSpan = Math.min(bEnd - bStart + 1.2, perClipVideo * rate);
      let fStart = Math.max(minAllowedFlight, bestDel.launchTime - Math.max(0.45, flightSpan * 0.35));
      let fEnd = Math.min(flightDuration, fStart + flightSpan);
      if (fEnd < bestDel.t + 0.6 && flightDuration >= bestDel.t + 0.6) {
        fEnd = Math.min(flightDuration, bestDel.t + 0.8);
        fStart = Math.max(minAllowedFlight, fEnd - flightSpan);
      }
      if (fEnd > fStart + 0.4) {
        chosen.push({
          flightStart: fStart,
          flightEnd: fEnd,
          priority: 100,
          rate,
          kind: 'delivery',
          delivery: bestDel,
        });
        minAllowedFlight = fEnd;
        continue;
      }
    }

    // 2. Otherwise prefer barrel rolls or star ring passes (1.25x - 1.35x)
    const bucketEvent =
      sortedEvents.find((ev) => ev.type === 'roll' && ev.t >= bStart && ev.t <= bEnd) ??
      sortedEvents.find((ev) => ev.type === 'ring' && ev.t >= bStart && ev.t <= bEnd);

    const rate = 1.28;
    const flightSpan = Math.min(Math.max(1.0, bEnd - bStart), perClipVideo * rate);
    const centerT = bucketEvent
      ? bucketEvent.t
      : findBestManeuverPeakTime(keyframes, bStart, bEnd);
    let fStart = Math.max(minAllowedFlight, centerT - flightSpan * 0.45);
    let fEnd = Math.min(flightDuration, fStart + flightSpan);
    if (fEnd - fStart < 0.6) {
      fStart = Math.max(0, Math.min(minAllowedFlight, flightDuration - 0.8));
      fEnd = Math.min(flightDuration, fStart + 0.8);
    }

    chosen.push({
      flightStart: fStart,
      flightEnd: fEnd,
      priority: bucketEvent ? 75 : 45,
      rate,
      kind: bucketEvent ? 'maneuver' : 'cruise',
    });
    minAllowedFlight = fEnd;
  }

  for (const item of chosen) {
    const rawDur = Math.max(0.3, item.flightEnd - item.flightStart);
    const clipVideoDur = Math.max(0.5, rawDur / Math.min(MAX_REPLAY_SPEEDUP, item.rate));

    segments.push({
      videoStart: vCursor,
      videoEnd: vCursor + clipVideoDur,
      flightStart: item.flightStart,
      flightEnd: item.flightEnd,
      kind: item.kind,
    });

    if (item.delivery) {
      const spanF = Math.max(0.01, item.flightEnd - item.flightStart);
      const launchAlpha = THREE.MathUtils.clamp((item.delivery.launchTime - item.flightStart) / spanF, 0, 1);
      const landAlpha = THREE.MathUtils.clamp((item.delivery.t - item.flightStart) / spanF, 0, 1);
      cues.push({
        launchVideoT: vCursor + launchAlpha * clipVideoDur,
        landVideoT: vCursor + landAlpha * clipVideoDur,
        isPerfect: item.delivery.isPerfect,
      });
    }

    vCursor += clipVideoDur;
  }

  // Finale orbit at end of flight
  const finaleFlightStart = Math.max(0, flightDuration - 1.1);
  segments.push({
    videoStart: vCursor,
    videoEnd: vCursor + finaleDur,
    flightStart: finaleFlightStart,
    flightEnd: flightDuration,
    kind: 'finale',
  });
  const videoDuration = vCursor + finaleDur;

  const getSegmentIndexAt = (vt: number): number => {
    for (let i = 0; i < segments.length; i++) {
      if (vt <= segments[i].videoEnd || i === segments.length - 1) return i;
    }
    return segments.length - 1;
  };

  const mapVideoToFlightTime = (vt: number): number => {
    if (vt <= 0) return 0;
    const seg = segments[getSegmentIndexAt(vt)];
    const spanV = Math.max(0.0001, seg.videoEnd - seg.videoStart);
    const alpha = THREE.MathUtils.clamp((vt - seg.videoStart) / spanV, 0, 1);
    return THREE.MathUtils.lerp(seg.flightStart, seg.flightEnd, alpha);
  };

  return {
    preset,
    keyframes,
    deliveries: sortedDeliveries,
    events: sortedEvents,
    segments,
    deliveryVideoCues: cues,
    flightDuration,
    videoDuration,
    mapVideoToFlightTime,
    getSegmentIndexAt,
  };
}

export function buildReplayTimeline(
  keyframes: FlightKeyframe[],
  deliveries: DeliveryRecord[],
  events: FlightEvent[] = [],
  preset: VideoDurationPreset = '30s'
): ReplayTimeline {
  const flightDuration = keyframes.length > 0 ? keyframes[keyframes.length - 1].t : 1;
  const sortedDeliveries = [...deliveries].sort((a, b) => a.t - b.t);
  const sortedEvents = [...events].sort((a, b) => a.t - b.t);

  const targetSec =
    preset === '15s'
      ? 15
      : preset === '30s'
        ? 30
        : preset === '45s'
          ? 45
          : preset === '60s'
            ? 60
            : flightDuration + 2.2;
  const padTail = 2.2;

  // Full mode OR recorded flight fits inside targetSec at 1.0x -> faithful 1.0x real-time replay!
  if (preset === 'full' || flightDuration + padTail <= targetSec || keyframes.length < 2) {
    const videoDuration = Math.max(4.5, flightDuration + padTail);
    const cues: DeliveryAudioCue[] = sortedDeliveries.map((d) => ({
      launchVideoT: d.launchTime,
      landVideoT: d.t,
      isPerfect: d.isPerfect,
    }));
    const segments: ReplaySegment[] = [
      {
        videoStart: 0,
        videoEnd: flightDuration,
        flightStart: 0,
        flightEnd: flightDuration,
        kind: 'cruise',
      },
      {
        videoStart: flightDuration,
        videoEnd: videoDuration,
        flightStart: flightDuration,
        flightEnd: flightDuration,
        kind: 'finale',
      },
    ];
    return {
      preset,
      keyframes,
      deliveries: sortedDeliveries,
      events: sortedEvents,
      segments,
      deliveryVideoCues: cues,
      flightDuration,
      videoDuration,
      mapVideoToFlightTime: (vt: number) => Math.min(flightDuration, Math.max(0, vt)),
      getSegmentIndexAt: (vt: number) => (vt >= flightDuration ? 1 : 0),
    };
  }

  // If flight fits in targetSec with ONLY a gentle speedup (<= 1.45x max, keeping deliveries/rolls 1.0x),
  // use smooth continuous time-warp. Otherwise, switch to highlight montage at 1.1x-1.35x so it NEVER looks 4x fast!
  const availableBody = Math.max(4, targetSec - padTail);
  if (flightDuration / availableBody > MAX_REPLAY_SPEEDUP) {
    return buildHighlightTimeline(
      preset,
      targetSec,
      keyframes,
      sortedDeliveries,
      sortedEvents,
      flightDuration
    );
  }

  const samples = 360;
  const dtSample = flightDuration / samples;
  const videoTimes: number[] = [0];
  let accVideo = 0;

  let protectedWindowTime = 0;
  for (let i = 1; i <= samples; i++) {
    const ft = (i - 0.5) * dtSample;
    const nearAction =
      sortedDeliveries.some((d) => ft >= d.launchTime - 0.65 && ft <= d.t + 1.55) ||
      sortedEvents.some((ev) => ev.type === 'roll' && ft >= ev.t - 0.4 && ft <= ev.t + 1.1);
    if (nearAction) protectedWindowTime += dtSample;
  }

  const cruiseFlight = Math.max(1, flightDuration - protectedWindowTime);
  const desiredCruiseVideo = Math.max(2, availableBody - protectedWindowTime);
  const cruiseSpeedup = THREE.MathUtils.clamp(
    cruiseFlight / desiredCruiseVideo,
    1.1,
    MAX_REPLAY_SPEEDUP
  );

  for (let i = 1; i <= samples; i++) {
    const ft = (i - 0.5) * dtSample;
    const nearAction =
      sortedDeliveries.some((d) => ft >= d.launchTime - 0.65 && ft <= d.t + 1.55) ||
      sortedEvents.some((ev) => ev.type === 'roll' && ft >= ev.t - 0.4 && ft <= ev.t + 1.1);
    const rate = nearAction ? 1.0 : cruiseSpeedup;
    accVideo += dtSample / rate;
    videoTimes.push(accVideo);
  }

  const totalWarped = accVideo;
  const videoDuration = totalWarped + padTail;

  const mapFlightToVideoTime = (ft: number): number => {
    if (ft <= 0) return 0;
    if (ft >= flightDuration) return totalWarped;
    const exactIdx = (ft / flightDuration) * samples;
    const idx0 = Math.min(samples - 1, Math.floor(exactIdx));
    const alpha = exactIdx - idx0;
    return THREE.MathUtils.lerp(videoTimes[idx0], videoTimes[idx0 + 1], alpha);
  };

  const mapVideoToFlightTime = (vt: number): number => {
    if (vt <= 0) return 0;
    if (vt >= totalWarped) return flightDuration;
    let lo = 0;
    let hi = samples;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (videoTimes[mid] <= vt) lo = mid;
      else hi = mid;
    }
    const v0 = videoTimes[lo];
    const v1 = videoTimes[lo + 1];
    const alpha = v1 > v0 ? (vt - v0) / (v1 - v0) : 0;
    return (lo + alpha) * dtSample;
  };

  const cues: DeliveryAudioCue[] = sortedDeliveries.map((d) => ({
    launchVideoT: mapFlightToVideoTime(d.launchTime),
    landVideoT: mapFlightToVideoTime(d.t),
    isPerfect: d.isPerfect,
  }));

  return {
    preset,
    keyframes,
    deliveries: sortedDeliveries,
    events: sortedEvents,
    segments: [
      {
        videoStart: 0,
        videoEnd: totalWarped,
        flightStart: 0,
        flightEnd: flightDuration,
        kind: 'cruise',
      },
      {
        videoStart: totalWarped,
        videoEnd: videoDuration,
        flightStart: flightDuration,
        flightEnd: flightDuration,
        kind: 'finale',
      },
    ],
    deliveryVideoCues: cues,
    flightDuration,
    videoDuration,
    mapVideoToFlightTime,
    getSegmentIndexAt: (vt: number) => (vt >= totalWarped ? 1 : 0),
  };
}

export function sampleKeyframeAt(keyframes: FlightKeyframe[], flightTime: number): FlightKeyframe {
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
  const alpha = THREE.MathUtils.clamp((flightTime - a.t) / span, 0, 1);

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

export class CinematicDirector {
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camFov = 58;
  private initialized = false;
  private lastShotKey = '';

  private _euler = new THREE.Euler();
  private _forward = new THREE.Vector3();
  private _right = new THREE.Vector3();
  private _sleighPos = new THREE.Vector3();
  private _desiredPos = new THREE.Vector3();
  private _desiredLook = new THREE.Vector3();
  private _sideVec = new THREE.Vector3();

  public reset() {
    this.initialized = false;
    this.lastShotKey = '';
  }

  public evaluateCamera(
    videoTime: number,
    flightTime: number,
    kf: FlightKeyframe,
    timeline: ReplayTimeline,
    houses: HouseTarget[],
    format: VideoFormat,
    dtVideo: number,
    forceCut = false
  ): DirectorFrame {
    const isPortrait = format === '9:16';
    const fovBoost = isPortrait ? 9 : 0;

    this._euler.set(kf.pitch, kf.yaw, 0, 'YXZ');
    this._forward.set(0, 0, -1).applyEuler(this._euler).normalize();
    this._right.set(-this._forward.z, 0, this._forward.x).normalize();
    this._sleighPos.set(kf.x, kf.y, kf.z);

    const openingEnd = timeline.segments[0]?.kind === 'opening' ? timeline.segments[0].videoEnd : 2.3;
    const finaleStart = timeline.videoDuration - 2.3;
    const inOpening = videoTime < openingEnd;
    const inFinale = videoTime >= finaleStart;

    let focusDelivery: DeliveryRecord | null = null;
    for (const d of timeline.deliveries) {
      if (flightTime >= d.launchTime - 0.55 && flightTime <= d.t + 1.65) {
        focusDelivery = d;
        break;
      }
    }

    let activeCaption: DeliveryRecord | null = null;
    for (let i = timeline.deliveries.length - 1; i >= 0; i--) {
      const d = timeline.deliveries[i];
      if (flightTime >= d.launchTime && flightTime <= d.t + 2.1) {
        activeCaption = d;
        break;
      }
    }

    const activeRoll = timeline.events.find(
      (ev) => ev.type === 'roll' && flightTime >= ev.t - 0.4 && flightTime <= ev.t + 1.25
    );
    const activeRing = !activeRoll
      ? timeline.events.find(
          (ev) => ev.type === 'ring' && flightTime >= ev.t - 0.6 && flightTime <= ev.t + 0.85
        )
      : undefined;

    let shotKey = '';
    let shotLabel = '';
    let targetFov = 58 + fovBoost;
    let instantCut = forceCut;

    if (inOpening) {
      shotKey = 'opening_drone';
      shotLabel = 'Abertura · Serra da Mantiqueira';
      const p = THREE.MathUtils.clamp(videoTime / Math.max(0.5, openingEnd), 0, 1);
      const dist = THREE.MathUtils.lerp(isPortrait ? 32 : 26, isPortrait ? 17 : 13, p);
      this._desiredPos
        .copy(this._sleighPos)
        .addScaledVector(this._forward, -dist)
        .addScaledVector(this._right, THREE.MathUtils.lerp(16, 5.5, p));
      this._desiredPos.y += THREE.MathUtils.lerp(14, 5.2, p);
      this._desiredLook.copy(this._sleighPos).addScaledVector(this._forward, 8);
      targetFov = 54 + fovBoost;
    } else if (inFinale) {
      shotKey = 'finale_orbit';
      shotLabel = 'Grande Finale · Agulhas Negras';
      const orbitAng = (videoTime - finaleStart) * 0.9;
      const r = isPortrait ? 20 : 15;
      this._desiredPos.set(
        this._sleighPos.x + Math.cos(orbitAng) * r,
        this._sleighPos.y + 6.5,
        this._sleighPos.z + Math.sin(orbitAng) * r
      );
      this._desiredLook.copy(this._sleighPos);
      this._desiredLook.y += 1.2;
      targetFov = 56 + fovBoost;
    } else if (focusDelivery) {
      const house = houses.find((h) => h.id === focusDelivery!.houseId);
      shotKey = `delivery_${focusDelivery.houseId}`;
      shotLabel = `Entrega · ${focusDelivery.neighborhood}`;
      if (house) {
        const winStart = focusDelivery.launchTime - 0.55;
        const winSpan = Math.max(1.2, focusDelivery.t + 1.65 - winStart);
        const dp = THREE.MathUtils.clamp((flightTime - winStart) / winSpan, 0, 1);
        if (dp < 0.44) {
          const sub = dp / 0.44;
          this._desiredPos
            .copy(this._sleighPos)
            .addScaledVector(this._forward, -10.5)
            .addScaledVector(this._right, 7.5);
          this._desiredPos.y += 5.5;
          this._desiredLook.lerpVectors(this._sleighPos, house.yardCenter, sub * 0.88);
          targetFov = 56 + fovBoost;
        } else {
          const sub = (dp - 0.44) / 0.56;
          this._sideVec.set(-house.frontDir.z, 0, house.frontDir.x);
          const dist = THREE.MathUtils.lerp(isPortrait ? 10.5 : 8.5, isPortrait ? 6.4 : 4.8, sub);
          const sway = Math.sin(sub * Math.PI) * 2.2;
          this._desiredPos
            .copy(house.yardCenter)
            .addScaledVector(house.frontDir, dist)
            .addScaledVector(this._sideVec, sway);
          this._desiredPos.y = house.position.y + THREE.MathUtils.lerp(4.2, 2.8, sub);
          this._desiredLook.copy(house.yardCenter);
          this._desiredLook.y = house.position.y + 2.35;
          targetFov = 46 + (isPortrait ? 6 : 0);
        }
      }
    } else if (activeRoll) {
      shotKey = `roll_${Math.round(activeRoll.t * 10)}`;
      shotLabel = 'Manobra · Giro 360°';
      const prog = THREE.MathUtils.clamp((flightTime - (activeRoll.t - 0.4)) / 1.65, 0, 1);
      this._desiredPos
        .copy(this._sleighPos)
        .addScaledVector(this._forward, THREE.MathUtils.lerp(8.5, -9.5, prog))
        .addScaledVector(this._right, isPortrait ? 8.2 : 6.8);
      this._desiredPos.y += 2.2;
      this._desiredLook.copy(this._sleighPos).addScaledVector(this._forward, -1.0);
      targetFov = 55 + fovBoost;
    } else if (activeRing) {
      shotKey = `ring_${activeRing.targetId ?? Math.round(activeRing.t)}`;
      shotLabel = 'Portal Estelar';
      this._desiredPos
        .copy(this._sleighPos)
        .addScaledVector(this._forward, isPortrait ? -13.0 : -10.5)
        .addScaledVector(this._right, 4.5);
      this._desiredPos.y += 3.2;
      this._desiredLook.copy(this._sleighPos).addScaledVector(this._forward, 12);
      targetFov = 64 + fovBoost;
    } else {
      const angleSlot = Math.floor((videoTime - openingEnd) / 3.6) % 4;
      const slotProg = ((videoTime - openingEnd) % 3.6) / 3.6;

      if (angleSlot === 0) {
        shotKey = `chase_${Math.floor(videoTime / 3.6)}`;
        shotLabel = 'Perseguição Aérea';
        const side = Math.sin(videoTime * 0.4) * 3.5;
        this._desiredPos
          .copy(this._sleighPos)
          .addScaledVector(this._forward, isPortrait ? -14.5 : -11.5)
          .addScaledVector(this._right, side);
        this._desiredPos.y += isPortrait ? 4.8 : 3.8;
        this._desiredLook.copy(this._sleighPos).addScaledVector(this._forward, 10);
        targetFov = (kf.isBoosting ? 68 : 60) + fovBoost;
      } else if (angleSlot === 1) {
        shotKey = `front_${Math.floor(videoTime / 3.6)}`;
        shotLabel = 'Ângulo das Renas';
        const lateral = isPortrait ? 4.8 : 5.5;
        this._desiredPos
          .copy(this._sleighPos)
          .addScaledVector(this._forward, isPortrait ? 13.5 : 11.5)
          .addScaledVector(this._right, THREE.MathUtils.lerp(-lateral, lateral, slotProg));
        this._desiredPos.y += 2.6;
        this._desiredLook.copy(this._sleighPos).addScaledVector(this._forward, -2.5);
        targetFov = 52 + fovBoost;
        instantCut = true;
      } else if (angleSlot === 2) {
        shotKey = `wing_${Math.floor(videoTime / 3.6)}`;
        shotLabel = 'Rasante na Serra';
        const sideDir = Math.floor(videoTime / 7.2) % 2 === 0 ? 1 : -1;
        this._desiredPos
          .copy(this._sleighPos)
          .addScaledVector(this._forward, THREE.MathUtils.lerp(-6, 4, slotProg))
          .addScaledVector(this._right, sideDir * (isPortrait ? 11.5 : 9.5));
        this._desiredPos.y += 2.4 + Math.sin(slotProg * Math.PI) * 2.5;
        this._desiredLook.copy(this._sleighPos).addScaledVector(this._forward, -1.5);
        targetFov = 56 + fovBoost;
        instantCut = true;
      } else {
        shotKey = `high_${Math.floor(videoTime / 3.6)}`;
        shotLabel = 'Voo Panorâmico';
        this._desiredPos
          .copy(this._sleighPos)
          .addScaledVector(this._forward, isPortrait ? -19 : -16)
          .addScaledVector(this._right, -8.5);
        this._desiredPos.y += 9.5;
        this._desiredLook.copy(this._sleighPos).addScaledVector(this._forward, 9);
        targetFov = 58 + fovBoost;
        instantCut = true;
      }
    }

    const shotChanged = shotKey !== this.lastShotKey;
    if (!this.initialized || forceCut || (shotChanged && instantCut)) {
      this.camPos.copy(this._desiredPos);
      this.camLook.copy(this._desiredLook);
      this.camFov = targetFov;
      this.initialized = true;
    } else {
      const damp = focusDelivery ? 7.5 : 6.2;
      this.camPos.x = THREE.MathUtils.damp(this.camPos.x, this._desiredPos.x, damp, dtVideo);
      this.camPos.y = THREE.MathUtils.damp(this.camPos.y, this._desiredPos.y, damp, dtVideo);
      this.camPos.z = THREE.MathUtils.damp(this.camPos.z, this._desiredPos.z, damp, dtVideo);
      this.camLook.x = THREE.MathUtils.damp(this.camLook.x, this._desiredLook.x, damp + 2, dtVideo);
      this.camLook.y = THREE.MathUtils.damp(this.camLook.y, this._desiredLook.y, damp + 2, dtVideo);
      this.camLook.z = THREE.MathUtils.damp(this.camLook.z, this._desiredLook.z, damp + 2, dtVideo);
      this.camFov = THREE.MathUtils.damp(this.camFov, targetFov, 5.5, dtVideo);
    }
    this.lastShotKey = shotKey;

    return {
      position: this.camPos,
      lookAt: this.camLook,
      fov: this.camFov,
      shotLabel,
      activeDelivery: activeCaption,
    };
  }
}
