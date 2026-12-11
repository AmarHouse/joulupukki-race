import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  DeliveryRecord,
  FlightEvent,
  FlightKeyframe,
  HouseTarget,
  StarRing,
  WorldLandmark,
} from '../types/game';
import { buildEditPlan, presetSeconds, sampleKeyframeAt, type WorldCues } from './EditPlan';

const ROUTE_RADIUS = 320;
const OMEGA = (Math.PI * 2) / 60;

function makeKeyframes(duration: number, step = 0.05): FlightKeyframe[] {
  const out: FlightKeyframe[] = [];
  for (let t = 0; t <= duration + 1e-9; t += step) {
    const angle = OMEGA * t;
    const x = Math.cos(angle) * ROUTE_RADIUS;
    const z = Math.sin(angle) * ROUTE_RADIUS;
    const y = 58 + Math.sin(t * 0.18) * 22 + Math.cos(t * 0.07) * 8;
    const dx = -Math.sin(angle) * ROUTE_RADIUS * OMEGA;
    const dz = Math.cos(angle) * ROUTE_RADIUS * OMEGA;
    const yaw = Math.atan2(-dx, -dz);
    out.push({
      t: Number(t.toFixed(3)),
      x,
      y,
      z,
      yaw,
      pitch: Math.sin(t * 0.27) * 0.12,
      bank: Math.sin(t * 0.45) * 0.35,
      rollAngle: Math.sin(t * 0.5) * 0.1,
      speedNorm: 0.55 + Math.sin(t * 0.2) * 0.15,
      isBoosting: Math.sin(t * 0.11) > 0.6,
      steer: Math.sin(t * 0.4) * 0.4,
      pitchIn: Math.sin(t * 0.3) * 0.3,
    });
  }
  return out;
}

function makeHouses(keyframes: FlightKeyframe[], count: number): HouseTarget[] {
  return Array.from({ length: count }, (_, i) => {
    const kf = sampleKeyframeAt(keyframes, 8 + i * 11);
    const position = new THREE.Vector3(kf.x, kf.y - 30, kf.z);
    return {
      id: i,
      kidName: `Criança ${i}`,
      neighborhood: `Bairro ${i}`,
      sector: 'Serra',
      wish: 'Presente',
      wishType: 'ball',
      reactionLine: 'Obrigado!',
      position,
      rooftopY: position.y + 6,
      yardCenter: position.clone().add(new THREE.Vector3(4, 0, 0)),
      frontDir: new THREE.Vector3(1, 0, 0),
      delivered: false,
      perfectDrop: false,
      joyTimer: 0,
      beaconGroup: new THREE.Group(),
      dropRingMesh: new THREE.Mesh(),
      giftSpotGroup: new THREE.Group(),
      toyMesh: new THREE.Group(),
      kidGroup: new THREE.Group(),
      roofLights: [],
    } as unknown as HouseTarget;
  });
}

function makeDeliveries(keyframes: FlightKeyframe[], houses: HouseTarget[]): DeliveryRecord[] {
  return houses.map((house, i) => {
    const t = 8 + i * 11;
    const launchTime = t - 2.4;
    const kf = sampleKeyframeAt(keyframes, launchTime);
    return {
      t,
      launchTime,
      startX: kf.x,
      startY: kf.y,
      startZ: kf.z,
      houseId: house.id,
      kidName: house.kidName,
      neighborhood: house.neighborhood,
      wish: house.wish,
      isPerfect: i % 3 === 0,
    };
  });
}

function makeWorld(keyframes: FlightKeyframe[]): WorldCues {
  const houses = makeHouses(keyframes, 14);
  const rings: StarRing[] = [1, 2, 3].map((id) => {
    const kf = sampleKeyframeAt(keyframes, 30 + id * 20);
    return {
      id,
      position: new THREE.Vector3(kf.x, kf.y, kf.z),
      tangent: new THREE.Vector3(1, 0, 0),
      mesh: new THREE.Group(),
      cooldown: 0,
    } as unknown as StarRing;
  });
  const landmarks: WorldLandmark[] = [
    { id: 'peak', kind: 'peak', position: new THREE.Vector3(-95, 120, -150), radius: 160 },
    { id: 'bridge', kind: 'bridge', position: new THREE.Vector3(110, 9, 95), radius: 80 },
    { id: 'lake', kind: 'lake', position: new THREE.Vector3(110, 5, 95), radius: 90 },
    { id: 'village', kind: 'village', position: new THREE.Vector3(0, 12, 0), radius: 340 },
  ];
  return {
    terrainHeight: () => 0,
    riverDistance: (x, z) => Math.hypot(x - 110, z - 95),
    houses,
    rings,
    landmarks,
  };
}

function makeEvents(): FlightEvent[] {
  return [
    { t: 20, type: 'roll' },
    { t: 70, type: 'roll' },
    { t: 130, type: 'roll' },
    { t: 30, type: 'ring', targetId: 1 },
    { t: 90, type: 'ring', targetId: 2 },
    { t: 150, type: 'ring', targetId: 3 },
    { t: 45, type: 'star', targetId: 10 },
    { t: 110, type: 'star', targetId: 11 },
  ];
}

describe('buildEditPlan', () => {
  const keyframes = makeKeyframes(180);
  const world = makeWorld(keyframes);
  const deliveries = makeDeliveries(keyframes, world.houses);
  const events = makeEvents();

  it.each(['15s', '30s', '45s', '60s'] as const)(
    'honours the exact %s duration and 1.0x mapping',
    (preset) => {
      const plan = buildEditPlan(keyframes, deliveries, events, preset, world, '16:9');
      const expected = presetSeconds(preset);

      expect(plan.videoDuration).toBe(expected);
      expect(plan.segments[0].videoStart).toBe(0);
      expect(plan.segments[plan.segments.length - 1].videoEnd).toBeCloseTo(expected, 6);

      for (let i = 1; i < plan.segments.length; i++) {
        expect(plan.segments[i].videoStart).toBeCloseTo(plan.segments[i - 1].videoEnd, 6);
      }

      for (const segment of plan.segments) {
        const videoSpan = segment.videoEnd - segment.videoStart;
        const flightSpan = segment.flightEnd - segment.flightStart;
        expect(videoSpan).toBeGreaterThan(0.02);
        if (segment.freezeFlightTime === undefined) {
          expect(Math.abs(videoSpan - flightSpan)).toBeLessThan(1e-6);
        }
      }
    }
  );

  it('spreads the montage across the whole long flight', () => {
    const plan = buildEditPlan(keyframes, deliveries, events, '30s', world, '16:9');
    const gameplay = plan.segments.filter((s) => s.freezeFlightTime === undefined);

    expect(gameplay.length).toBeGreaterThan(7);
    expect(gameplay[0].flightStart).toBeLessThan(6);
    expect(gameplay[gameplay.length - 1].flightEnd).toBeGreaterThan(160);

    for (let i = 1; i < gameplay.length; i++) {
      expect(gameplay[i].flightStart).toBeGreaterThanOrEqual(
        gameplay[i - 1].flightEnd - 1e-6
      );
    }
  });

  it('fills a short flight with b-roll to reach the exact preset', () => {
    const short = makeKeyframes(8);
    const plan = buildEditPlan(short, [], [], '30s', world, '16:9');
    const gameplay = plan.segments.filter((s) => s.freezeFlightTime === undefined);
    const broll = plan.segments.filter((s) => s.shot.kind === 'broll');

    expect(plan.videoDuration).toBe(30);
    expect(gameplay.length).toBeGreaterThan(0);
    expect(broll.length).toBeGreaterThan(2);
    expect(plan.segments[plan.segments.length - 1].shot.kind).toBe('finale');
  });

  it('drops the opening card for flights that almost fill the preset', () => {
    const long = makeKeyframes(28);
    const plan = buildEditPlan(long, [], [], '30s', world, '16:9');

    expect(plan.videoDuration).toBe(30);
    expect(plan.segments[0].shot.kind).not.toBe('opening');
    expect(plan.segments[plan.segments.length - 1].shot.kind).toBe('finale');
  });

  it('keeps full mode as the real flight plus the end card', () => {
    const fullFrames = makeKeyframes(20);
    const plan = buildEditPlan(fullFrames, [], [], 'full', world, '16:9');

    expect(plan.videoDuration).toBeCloseTo(22.2, 6);
    expect(plan.segments[plan.segments.length - 1].freezeFlightTime).toBeCloseTo(20, 6);
  });

  it('honours the exact duration and 1.0x mapping in portrait (9:16)', () => {
    const plan = buildEditPlan(keyframes, deliveries, events, '15s', world, '9:16');

    expect(plan.videoDuration).toBe(15);
    for (const segment of plan.segments) {
      const videoSpan = segment.videoEnd - segment.videoStart;
      const flightSpan = segment.flightEnd - segment.flightStart;
      if (segment.freezeFlightTime === undefined) {
        expect(Math.abs(videoSpan - flightSpan)).toBeLessThan(1e-6);
      }
    }
  });

  it('is deterministic for the same replay', () => {
    const a = buildEditPlan(keyframes, deliveries, events, '30s', world, '16:9');
    const b = buildEditPlan(keyframes, deliveries, events, '30s', world, '16:9');
    const signature = (p: typeof a) =>
      p.segments.map((s) => `${s.shot.type}:${s.videoStart.toFixed(3)}:${s.videoEnd.toFixed(3)}`);

    expect(signature(a)).toEqual(signature(b));
  });

  it('includes ground coverage and never repeats a shot type back to back', () => {
    const plan = buildEditPlan(keyframes, deliveries, events, '30s', world, '16:9');
    const types = plan.segments.map((s) => s.shot.type);
    const ground = [
      'ground-pass',
      'ground-sky',
      'ridge-tele',
      'river-skim',
      'forest-corridor',
      'delivery-kid',
      'broll-river',
      'broll-houses',
    ];

    expect(types.some((t) => ground.includes(t))).toBe(true);
    expect(types.some((t) => t.startsWith('drone-'))).toBe(true);
    for (let i = 1; i < types.length; i++) {
      expect(types[i]).not.toBe(types[i - 1]);
    }
  });

  it('maps delivery cues inside the video duration', () => {
    const plan = buildEditPlan(keyframes, deliveries, events, '30s', world, '16:9');
    expect(plan.deliveryVideoCues.length).toBeGreaterThan(0);
    for (const cue of plan.deliveryVideoCues) {
      expect(cue.launchVideoT).toBeGreaterThanOrEqual(0);
      expect(cue.landVideoT).toBeLessThanOrEqual(plan.videoDuration + 1e-6);
      expect(cue.landVideoT).toBeGreaterThanOrEqual(cue.launchVideoT);
    }
  });
});
