import * as THREE from 'three';
import { DeliveryRecord, VideoFormat } from '../types/game';
import {
  EditPlan,
  ShotType,
  WorldCues,
  keyframeForward,
  sampleKeyframeAt,
} from './EditPlan';
import { evaluateRig } from './CameraRigs';
import { ensureCameraSafe } from './CameraSafety';

export interface DirectorFrame {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
  fov: number;
  roll: number;
  shotLabel: string;
  activeDelivery: DeliveryRecord | null;
  isBroll: boolean;
}

const SHOT_LABELS: Record<ShotType, string> = {
  'opening-crane': 'Abertura · Serra da Mantiqueira',
  'establishing-peak': 'Agulhas Negras · Establishing',
  'establishing-river': 'Rio das Pedras · Establishing',
  'ground-pass': 'Nível do Chão · Passagem',
  'ground-sky': 'Chão · Céu Estrelado',
  'ridge-tele': 'Teleobjetiva · Agulhas Negras',
  'river-skim': 'Rasante · Rio das Pedras',
  'forest-corridor': 'Corredor da Mata Atlântica',
  chase: 'Perseguição Aérea',
  front: 'Frontal · Renas',
  'side-dolly': 'Travelling Lateral',
  'wing-mount': 'Câmera na Asa',
  pov: '1ª Pessoa',
  'drone-orbit': 'Drone · Órbita',
  'drone-reveal': 'Drone · Revelação',
  'top-down': 'Voo Zenital',
  'delivery-approach': 'Entrega · Aproximação',
  'delivery-drop': 'Entrega · Paraquedas',
  'delivery-kid': 'Entrega · Varanda',
  'portal-flythrough': 'Portal Estelar',
  'roll-arc': 'Manobra · Giro 360°',
  'finale-orbit': 'Grande Finale',
  'broll-peak': 'Agulhas Negras',
  'broll-river': 'Rio das Pedras',
  'broll-houses': 'Casinhas Iluminadas',
  'broll-village': 'Vale da Mantiqueira',
};

function dampingFor(type: ShotType): number {
  if (type === 'ground-pass' || type === 'ground-sky' || type === 'ridge-tele' || type === 'river-skim' || type === 'forest-corridor' || type === 'delivery-kid') {
    return 22;
  }
  if (type === 'wing-mount' || type === 'pov') return 14;
  if (type === 'delivery-drop' || type === 'delivery-approach') return 10;
  if (type === 'chase' || type === 'front' || type === 'side-dolly') return 7;
  if (type === 'drone-orbit' || type === 'drone-reveal' || type === 'broll-peak' || type === 'broll-river' || type === 'broll-houses' || type === 'broll-village') {
    return 3.2;
  }
  if (type === 'finale-orbit') return 3.6;
  return 6;
}

export class CinematicDirector {
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camFov = 58;
  private camRoll = 0;
  private initialized = false;
  private lastSegmentIndex = -1;

  public reset(): void {
    this.initialized = false;
    this.lastSegmentIndex = -1;
    this.camRoll = 0;
  }

  public evaluateCamera(
    videoTime: number,
    plan: EditPlan,
    world: WorldCues,
    format: VideoFormat,
    dtVideo: number,
    forceCut = false
  ): DirectorFrame {
    const segmentIndex = plan.getSegmentIndexAt(videoTime);
    const segment = plan.segments[segmentIndex] ?? plan.segments[plan.segments.length - 1];
    const flightTime = plan.mapVideoToFlightTime(videoTime);
    const kf = sampleKeyframeAt(plan.keyframes, flightTime);
    const progress = THREE.MathUtils.clamp(
      (videoTime - segment.videoStart) /
        Math.max(0.0001, segment.videoEnd - segment.videoStart),
      0,
      1
    );

    const pose = evaluateRig({
      shot: segment.shot,
      segment,
      videoTime,
      progress,
      flightTime,
      kf,
      plan,
      world,
      format,
    });

    // Safe chase fallback if a scenic position is blocked by terrain/houses.
    const forward = keyframeForward(kf);
    const fallbackPos = new THREE.Vector3(kf.x, kf.y + 5, kf.z)
      .addScaledVector(forward, -14)
      .addScaledVector(new THREE.Vector3(-forward.z, 0, forward.x), 4);
    const fallbackLook = new THREE.Vector3(kf.x, kf.y + 0.8, kf.z);
    const safe = ensureCameraSafe(
      pose.position,
      pose.lookAt,
      world,
      fallbackPos,
      fallbackLook,
      {
        checkLineOfSight:
          !segment.shot.type.startsWith('broll-') &&
          !segment.shot.type.startsWith('establishing-'),
      }
    );

    const isCut = forceCut || !this.initialized || segmentIndex !== this.lastSegmentIndex;

    if (isCut) {
      this.camPos.copy(safe.position);
      this.camLook.copy(safe.lookAt);
      this.camFov = pose.fov;
      this.camRoll = pose.roll;
    } else {
      const lambda = dampingFor(segment.shot.type);
      this.camPos.x = THREE.MathUtils.damp(this.camPos.x, safe.position.x, lambda, dtVideo);
      this.camPos.y = THREE.MathUtils.damp(this.camPos.y, safe.position.y, lambda, dtVideo);
      this.camPos.z = THREE.MathUtils.damp(this.camPos.z, safe.position.z, lambda, dtVideo);
      this.camLook.x = THREE.MathUtils.damp(this.camLook.x, safe.lookAt.x, lambda + 1.5, dtVideo);
      this.camLook.y = THREE.MathUtils.damp(this.camLook.y, safe.lookAt.y, lambda + 1.5, dtVideo);
      this.camLook.z = THREE.MathUtils.damp(this.camLook.z, safe.lookAt.z, lambda + 1.5, dtVideo);
      this.camFov = THREE.MathUtils.damp(this.camFov, pose.fov, 7, dtVideo);
      this.camRoll = THREE.MathUtils.damp(this.camRoll, pose.roll, 9, dtVideo);
    }

    this.initialized = true;
    this.lastSegmentIndex = segmentIndex;

    let activeDelivery: DeliveryRecord | null = null;
    for (let i = plan.deliveries.length - 1; i >= 0; i--) {
      const d = plan.deliveries[i];
      if (flightTime >= d.launchTime && flightTime <= d.t + 2.1) {
        activeDelivery = d;
        break;
      }
    }

    const baseLabel = SHOT_LABELS[segment.shot.type] ?? 'Câmera Cinematográfica';
    const shotLabel =
      activeDelivery && segment.shot.kind === 'delivery'
        ? `${baseLabel} · ${activeDelivery.neighborhood}`
        : baseLabel;

    return {
      position: this.camPos,
      lookAt: this.camLook,
      fov: this.camFov,
      roll: this.camRoll,
      shotLabel,
      activeDelivery,
      isBroll: segment.shot.kind === 'broll',
    };
  }
}
