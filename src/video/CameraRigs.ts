import * as THREE from 'three';
import { DeliveryRecord, FlightKeyframe, VideoFormat } from '../types/game';
import {
  EditPlan,
  EditSegment,
  ShotSpec,
  WorldCues,
  keyframeForward,
  keyframeRight,
  sampleKeyframeAt,
} from './EditPlan';

export interface RigPose {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
  fov: number;
  roll: number;
}

export interface RigContext {
  shot: ShotSpec;
  segment: EditSegment;
  videoTime: number;
  progress: number;
  flightTime: number;
  kf: FlightKeyframe;
  plan: EditPlan;
  world: WorldCues;
  format: VideoFormat;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

function sleighPos(kf: FlightKeyframe): THREE.Vector3 {
  return new THREE.Vector3(kf.x, kf.y, kf.z);
}

function predictedPos(plan: EditPlan, flightTime: number): THREE.Vector3 {
  const kf = sampleKeyframeAt(plan.keyframes, flightTime);
  return sleighPos(kf);
}

function applyHandheld(vec: THREE.Vector3, shot: ShotSpec, time: number): void {
  if (shot.noise <= 0) return;
  const amount = (shot.noise * Math.PI) / 180;
  vec.x += Math.sin(time * 1.71 + shot.seed * 0.00013) * amount * 7;
  vec.y += Math.cos(time * 1.37 + shot.seed * 0.00027) * amount * 7;
  vec.z += Math.sin(time * 0.93 + shot.seed * 0.00041) * amount * 4;
}

export function deliveryGiftPosition(
  delivery: DeliveryRecord,
  flightTime: number,
  world: WorldCues
): THREE.Vector3 {
  const house = world.houses.find((h) => h.id === delivery.houseId);
  const start = new THREE.Vector3(delivery.startX, delivery.startY, delivery.startZ);
  const end = house
    ? house.yardCenter.clone().add(new THREE.Vector3(0, 1.0, 0))
    : new THREE.Vector3(delivery.startX, delivery.startY - 8, delivery.startZ);
  const span = Math.max(0.3, delivery.t - delivery.launchTime);
  const u = clamp01((flightTime - delivery.launchTime) / span);
  const smooth = u * u * (3 - 2 * u);
  const out = start.clone().lerp(end, smooth);

  if (house) {
    const front = house.frontDir.clone().setY(0).normalize();
    const side = new THREE.Vector3(-front.z, 0, front.x);
    out.addScaledVector(side, Math.sin(u * Math.PI * 3) * 1.4 * (1 - u));
    out.y += Math.sin(u * Math.PI) * 0.6;
  }
  return out;
}

export function evaluateRig(ctx: RigContext): RigPose {
  const { shot, plan, world, kf, flightTime, videoTime, progress: p, format } = ctx;
  const pos = sleighPos(kf);
  const forward = keyframeForward(kf);
  const right = keyframeRight(forward);
  const target = predictedPos(plan, Math.min(plan.flightDuration, flightTime + shot.lead));
  const portrait = format === '9:16';

  const position = new THREE.Vector3();
  const lookAt = new THREE.Vector3();
  let fov = shot.fov;
  let roll = 0;

  const side = shot.side;
  const seedAngle = ((shot.seed % 1000) / 1000) * Math.PI * 2;

  switch (shot.type) {
    case 'opening-crane': {
      const d = lerp(20, 27, smoothstep(p));
      const h = lerp(3.2, 12.5, smoothstep(p));
      position
        .copy(target)
        .addScaledVector(forward, -d)
        .addScaledVector(right, lerp(9, 2, p));
      position.y += h;
      lookAt.copy(target).addScaledVector(forward, 9);
      lookAt.y += 1.2;
      fov = lerp(52, 61, p);
      break;
    }

    case 'ground-pass':
    case 'forest-corridor': {
      position.copy(shot.anchor ?? pos);
      lookAt.copy(target);
      lookAt.y += 1.1;
      fov = shot.fov;
      break;
    }

    case 'ground-sky': {
      position.copy(shot.anchor ?? pos);
      lookAt.copy(target);
      lookAt.y += 2.5;
      fov = shot.fov;
      break;
    }

    case 'ridge-tele': {
      position.copy(shot.anchor ?? pos);
      lookAt.copy(target);
      fov = shot.fov;
      break;
    }

    case 'river-skim': {
      position.copy(shot.anchor ?? pos);
      lookAt.copy(target);
      lookAt.y += 0.4;
      fov = shot.fov;
      break;
    }

    case 'chase': {
      const d = shot.distance;
      position
        .copy(target)
        .addScaledVector(forward, -d)
        .addScaledVector(right, side * (d * 0.12))
        .addScaledVector(forward, -p * 1.5);
      position.y += shot.height;
      lookAt.copy(target).addScaledVector(forward, 7);
      lookAt.y += 0.8;
      roll = kf.bank * shot.rollMix;
      fov = shot.fov + (kf.isBoosting ? 4 : 0);
      break;
    }

    case 'front': {
      position
        .copy(target)
        .addScaledVector(forward, shot.distance)
        .addScaledVector(right, side * lerp(3.2, -1.5, p));
      position.y += shot.height;
      lookAt.copy(target).addScaledVector(forward, -1.5);
      lookAt.y += 0.6;
      roll = kf.bank * shot.rollMix;
      fov = shot.fov;
      break;
    }

    case 'side-dolly': {
      position
        .copy(target)
        .addScaledVector(right, side * shot.distance)
        .addScaledVector(forward, lerp(-3, 3, p));
      position.y += shot.height;
      lookAt.copy(target);
      lookAt.y += 0.7;
      roll = kf.bank * shot.rollMix;
      fov = shot.fov;
      break;
    }

    case 'wing-mount': {
      position
        .copy(pos)
        .addScaledVector(right, side * 3.4)
        .addScaledVector(forward, -1.2);
      position.y += 1.35;
      lookAt.copy(pos).addScaledVector(forward, 20).addScaledVector(right, side * 2.2);
      lookAt.y += 0.4;
      roll = kf.rollAngle * shot.rollMix;
      fov = shot.fov;
      break;
    }

    case 'pov': {
      position.copy(pos).addScaledVector(forward, 0.6);
      position.y += 1.45;
      lookAt.copy(pos).addScaledVector(forward, 32);
      lookAt.y += 1.0;
      roll = kf.rollAngle * shot.rollMix;
      fov = shot.fov;
      break;
    }

    case 'drone-orbit': {
      const angle = seedAngle + videoTime * 0.5 * side;
      position.set(
        target.x + Math.cos(angle) * shot.distance,
        target.y + shot.height,
        target.z + Math.sin(angle) * shot.distance
      );
      lookAt.copy(target);
      lookAt.y += 1.2;
      fov = shot.fov;
      break;
    }

    case 'drone-reveal': {
      const d = lerp(shot.distance * 0.55, shot.distance, smoothstep(p));
      const h = lerp(shot.height * 0.45, shot.height, smoothstep(p));
      position
        .copy(target)
        .addScaledVector(forward, -d)
        .addScaledVector(right, side * 4);
      position.y += h;
      lookAt.copy(target).addScaledVector(forward, 8);
      fov = lerp(55, 70, p) + (portrait ? 6 : 0);
      break;
    }

    case 'top-down': {
      position.copy(target).addScaledVector(forward, 4);
      position.y += shot.height;
      lookAt.copy(target).addScaledVector(forward, 8);
      fov = shot.fov;
      break;
    }

    case 'delivery-approach': {
      const house = shot.houseId !== undefined
        ? world.houses.find((h) => h.id === shot.houseId)
        : undefined;
      const yard = house ? house.yardCenter.clone().add(new THREE.Vector3(0, 2, 0)) : target;
      const d = shot.distance;
      position
        .copy(target)
        .addScaledVector(forward, -d)
        .addScaledVector(right, side * 4)
        .addScaledVector(forward, -p * 2);
      position.y += shot.height;
      lookAt.lerpVectors(target, yard, smoothstep(p * 1.15) * 0.85);
      lookAt.y += 1.0;
      fov = shot.fov;
      break;
    }

    case 'delivery-drop': {
      const delivery = shot.delivery;
      const gift = delivery
        ? deliveryGiftPosition(delivery, flightTime, world)
        : target;
      const house = delivery
        ? world.houses.find((h) => h.id === delivery.houseId)
        : undefined;
      const front = house ? house.frontDir.clone().setY(0).normalize() : forward;
      const sideVec = new THREE.Vector3(-front.z, 0, front.x);
      position
        .copy(gift)
        .addScaledVector(front, 4.2)
        .addScaledVector(sideVec, side * 2.2);
      position.y += 3.2;
      lookAt.copy(gift);
      lookAt.y += 0.2;
      fov = shot.fov;
      break;
    }

    case 'delivery-kid': {
      position.copy(shot.anchor ?? pos);
      lookAt.copy(shot.lookTarget ?? target);
      fov = shot.fov;
      break;
    }

    case 'roll-arc': {
      const angle = lerp(-0.95, 0.95, smoothstep(p)) * side;
      position
        .copy(target)
        .addScaledVector(right, Math.cos(angle) * shot.distance)
        .addScaledVector(forward, Math.sin(angle) * shot.distance);
      position.y += shot.height;
      lookAt.copy(target);
      lookAt.y += 0.6;
      roll = kf.rollAngle * shot.rollMix;
      fov = shot.fov;
      break;
    }

    case 'portal-flythrough': {
      position.copy(shot.anchor ?? target);
      lookAt.copy(target);
      fov = shot.fov;
      break;
    }

    case 'finale-orbit': {
      const angle = seedAngle + videoTime * 0.55;
      const d = lerp(shot.distance, shot.distance * 1.22, smoothstep(p));
      position.set(
        target.x + Math.cos(angle) * d,
        target.y + shot.height + p * 2.5,
        target.z + Math.sin(angle) * d
      );
      lookAt.copy(target);
      lookAt.y += 1.1;
      fov = shot.fov;
      break;
    }

    case 'establishing-peak':
    case 'establishing-river': {
      position.copy(shot.anchor ?? pos);
      position.x += Math.sin(videoTime * 0.22) * 7;
      position.z += Math.cos(videoTime * 0.18) * 7;
      lookAt.copy(shot.lookTarget ?? pos);
      fov = shot.fov;
      break;
    }

    case 'broll-peak': {
      const center = shot.anchor ?? new THREE.Vector3(-95, 90, -150);
      const angle = seedAngle + videoTime * 0.13;
      position.set(
        center.x + Math.cos(angle) * shot.distance,
        center.y + shot.height + Math.sin(p * Math.PI) * 8,
        center.z + Math.sin(angle) * shot.distance
      );
      lookAt.copy(center);
      lookAt.y += 8;
      fov = shot.fov;
      break;
    }

    case 'broll-river': {
      const center = shot.anchor ?? new THREE.Vector3(110, 10, 95);
      const start = center.clone().add(new THREE.Vector3(-52, 16, -38));
      const end = center.clone().add(new THREE.Vector3(52, 10, 38));
      position.lerpVectors(start, end, smoothstep(p));
      position.y += Math.sin(p * Math.PI) * 3;
      lookAt.copy(center);
      lookAt.y += 2;
      fov = shot.fov;
      break;
    }

    case 'broll-houses': {
      const center = shot.anchor ?? new THREE.Vector3(0, 20, 0);
      const angle = seedAngle + videoTime * 0.17;
      position.set(
        center.x + Math.cos(angle) * shot.distance,
        center.y + shot.height + p * 4,
        center.z + Math.sin(angle) * shot.distance
      );
      lookAt.copy(center);
      lookAt.y += 2;
      fov = shot.fov;
      break;
    }

    case 'broll-village': {
      const center = shot.anchor ?? new THREE.Vector3(0, 70, 0);
      const angle = seedAngle + videoTime * 0.1;
      position.set(
        center.x + Math.cos(angle) * shot.distance,
        center.y + shot.height + p * 18,
        center.z + Math.sin(angle) * shot.distance
      );
      lookAt.copy(shot.lookTarget ?? new THREE.Vector3(0, 20, 0));
      fov = shot.fov;
      break;
    }

    default: {
      position.copy(target).addScaledVector(forward, -12);
      position.y += 4;
      lookAt.copy(target);
      fov = shot.fov;
      break;
    }
  }

  applyHandheld(lookAt, shot, videoTime);

  return { position, lookAt, fov, roll };
}
