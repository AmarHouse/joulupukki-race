import * as THREE from 'three';
import { BrazilWorld } from '../scene/BrazilWorldBuilder';
import { ChristmasAudio } from '../audio/ChristmasAudio';
import {
  DeliveredMemory,
  DeliveryRecord,
  FlightEvent,
  FlightInput,
  FlightKeyframe,
  HouseTarget,
} from '../types/game';

interface FallingGift {
  mesh: THREE.Group;
  startPos: THREE.Vector3;
  launchTime: number;
  targetHouse: HouseTarget;
  progress: number;
  duration: number;
  isPerfect: boolean;
}

export const FLIGHT_FIXED_DT = 1 / 60;
export const MAX_SIMULATION_FRAME_DT = 0.25;
const MAX_FIXED_STEPS_PER_FRAME = Math.ceil(MAX_SIMULATION_FRAME_DT / FLIGHT_FIXED_DT);

/**
 * Advances gameplay in fixed 60 Hz steps, independently of rendering speed.
 * Long tab suspensions are capped to avoid a huge catch-up jump on resume.
 */
export function advanceFixedTimestep(
  accumulator: number,
  frameDt: number,
  onStep: (dt: number) => void
): number {
  const safeFrameDt = Number.isFinite(frameDt)
    ? THREE.MathUtils.clamp(frameDt, 0, MAX_SIMULATION_FRAME_DT)
    : 0;
  let remaining = Math.max(0, accumulator) + safeFrameDt;
  let steps = 0;

  while (remaining + 1e-9 >= FLIGHT_FIXED_DT && steps < MAX_FIXED_STEPS_PER_FRAME) {
    onStep(FLIGHT_FIXED_DT);
    remaining -= FLIGHT_FIXED_DT;
    steps++;
  }

  return Math.max(0, remaining);
}

const FLIGHT_TUNING = {
  cruise: 18.5,
  brake: 11.5,
  turbo: 32.0,
  turnMul: 1.0,
  comboWindow: 18,
};

export class FlightController {
  public position = new THREE.Vector3();
  public yaw = 0;
  public pitch = 0;
  public bank = 0;
  public speed = 22;
  public turboCharge = 1.0; // 0..1
  public boostTimer = 0;
  public isBoosting = false;
  public isBraking = false;

  public score = 0;
  public combo = 0;
  public comboTimer = 0;
  public comboMaxTimer = FLIGHT_TUNING.comboWindow;
  public ringChain = 0;
  public ringChainTimer = 0;
  public perfectCount = 0;
  public starsCollected = 0;
  public currentSector = 'Penedo & Encosta';
  public memories: DeliveredMemory[] = [];
  public keyframes: FlightKeyframe[] = [];
  public deliveryEvents: DeliveryRecord[] = [];
  public flightEvents: FlightEvent[] = [];
  public elapsedFlightTime = 0;
  private keyframeAccum = 0;

  // Barrel Roll state
  public rollTimer = 0;
  public rollCooldown = 0;
  public rollAngle = 0;

  public forward = new THREE.Vector3(0, 0, -1);
  private fallingGifts: FallingGift[] = [];
  private giftGroupPool: THREE.Group[] = [];
  private scene: THREE.Scene;
  private world: BrazilWorld;
  private audio: ChristmasAudio;

  // Reusable scratch vectors (zero GC in loop)
  private _euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private _nearestPt = new THREE.Vector3();
  private _toTrack = new THREE.Vector3();
  private _arcPos = new THREE.Vector3();
  private _targetLanding = new THREE.Vector3();
  private _magnetPull = new THREE.Vector3();

  public onDelivery: ((house: HouseTarget, isPerfect: boolean, combo: number) => void) | null = null;
  public onStarCollected: (() => void) | null = null;
  public onRingBoost: (() => void) | null = null;
  public onAllDelivered: (() => void) | null = null;

  private parachuteTexture: THREE.Texture;

  constructor(
    scene: THREE.Scene,
    world: BrazilWorld,
    audio: ChristmasAudio,
    parachuteTexture: THREE.Texture
  ) {
    this.scene = scene;
    this.world = world;
    this.audio = audio;
    this.parachuteTexture = parachuteTexture;
    this.resetToStart();
  }

  public resetToStart() {
    const startPt = this.world.circuitCurve.getPointAt(0);
    const startTangent = this.world.circuitCurve.getTangentAt(0).normalize();
    this.position.copy(startPt);
    this.yaw = Math.atan2(-startTangent.x, -startTangent.z);
    this.pitch = 0;
    this.bank = 0;
    this.speed = FLIGHT_TUNING.cruise;
    this.turboCharge = 1.0;
    this.boostTimer = 0;
    this.isBoosting = false;
    this.isBraking = false;

    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.comboMaxTimer = FLIGHT_TUNING.comboWindow;
    this.ringChain = 0;
    this.ringChainTimer = 0;
    this.perfectCount = 0;
    this.starsCollected = 0;
    this.memories = [];
    this.keyframes = [];
    this.deliveryEvents = [];
    this.flightEvents = [];
    this.elapsedFlightTime = 0;
    this.keyframeAccum = 0;
    this.rollTimer = 0;
    this.rollCooldown = 0;
    this.rollAngle = 0;
    this.currentSector = this.world.houses[0]?.sector ?? 'Penedo & Encosta';

    for (const fg of this.fallingGifts) {
      fg.mesh.visible = false;
    }
    this.fallingGifts = [];
    this.updateForwardVector();
  }

  private updateForwardVector() {
    this._euler.set(this.pitch, this.yaw, 0, 'YXZ');
    this.forward.set(0, 0, -1).applyEuler(this._euler).normalize();
  }

  private acquireGiftMesh(): THREE.Group {
    const reused = this.giftGroupPool.find((g) => !g.visible);
    if (reused) {
      reused.visible = true;
      return reused;
    }

    const g = new THREE.Group();
    const boxMat = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.32, metalness: 0.08 });
    const lidMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.32, metalness: 0.08 });
    const ribMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.7,
      roughness: 0.2,
      metalness: 0.85,
    });

    const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.15, 1.5), boxMat);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.3, 1.64), lidMat);
    lid.position.y = 0.65;

    const ribbonA = new THREE.Mesh(new THREE.BoxGeometry(1.68, 1.4, 0.32), ribMat);
    ribbonA.position.y = 0.1;
    const ribbonB = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.4, 1.68), ribMat);
    ribbonB.position.y = 0.1;

    const bow1 = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.08, 8, 14), ribMat);
    bow1.position.set(-0.24, 0.96, 0);
    bow1.rotation.z = 0.45;
    const bow2 = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.08, 8, 14), ribMat);
    bow2.position.set(0.24, 0.96, 0);
    bow2.rotation.z = -0.45;

    const chute = new THREE.Mesh(
      new THREE.SphereGeometry(1.65, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
      new THREE.MeshStandardMaterial({
        map: this.parachuteTexture,
        roughness: 0.55,
        side: THREE.DoubleSide,
      })
    );
    chute.position.y = 2.45;

    const cordMat = new THREE.LineBasicMaterial({ color: 0xfef08a });
    const cordGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-1.35, 2.45, 0),
      new THREE.Vector3(0, 0.85, 0),
      new THREE.Vector3(1.35, 2.45, 0),
      new THREE.Vector3(0, 2.45, -1.35),
      new THREE.Vector3(0, 0.85, 0),
      new THREE.Vector3(0, 2.45, 1.35),
    ]);
    const cords = new THREE.Line(cordGeo, cordMat);
    g.add(box, lid, ribbonA, ribbonB, bow1, bow2, chute, cords);
    this.scene.add(g);
    this.giftGroupPool.push(g);
    return g;
  }

  public tryBarrelRoll(freeFlightMode = false): boolean {
    if (this.rollCooldown > 0 || this.rollTimer > 0) return false;
    this.rollTimer = 0.72;
    this.rollCooldown = freeFlightMode ? 1.15 : 1.75;
    this.score += 120;
    this.flightEvents.push({ t: this.elapsedFlightTime, type: 'roll' });
    this.audio.playBarrelRoll();
    return true;
  }

  public getNearestUndeliveredHouse(maxDist = Infinity): { house: HouseTarget; dist: number } | null {
    let best: HouseTarget | null = null;
    let bestDist = maxDist;
    for (const h of this.world.houses) {
      if (h.delivered) continue;
      const dx = h.yardCenter.x - this.position.x;
      const dz = h.yardCenter.z - this.position.z;
      const dy = h.rooftopY - this.position.y;
      const d = Math.sqrt(dx * dx + dz * dz + dy * dy * 0.45);
      if (d < bestDist) {
        bestDist = d;
        best = h;
      }
    }
    return best ? { house: best, dist: bestDist } : null;
  }

  public getDeliveryPrecision(house: HouseTarget | null): 'none' | 'good' | 'perfect' {
    if (!house || house.delivered) return 'none';
    const horizDist = Math.hypot(house.yardCenter.x - this.position.x, house.yardCenter.z - this.position.z);
    const altAboveRoof = this.position.y - house.rooftopY;
    if (horizDist <= 30 && altAboveRoof >= 2 && altAboveRoof <= 38) return 'perfect';
    if (horizDist <= 68 && altAboveRoof <= 58) return 'good';
    return 'none';
  }

  public getAltitudeHint(house: HouseTarget | null): 'ok' | 'climb' | 'dive' {
    if (!house) return 'ok';
    const horizDist = Math.hypot(house.yardCenter.x - this.position.x, house.yardCenter.z - this.position.z);
    if (horizDist > 120) return 'ok';
    const idealY = house.rooftopY + 14;
    if (this.position.y > idealY + 14) return 'dive';
    if (this.position.y < house.rooftopY + 4) return 'climb';
    return 'ok';
  }

  public canDropGiftNow(): boolean {
    const candidate = this.getNearestUndeliveredHouse(72);
    if (!candidate) return false;
    if (this.fallingGifts.some((fg) => fg.targetHouse.id === candidate.house.id)) return false;
    return this.getDeliveryPrecision(candidate.house) !== 'none';
  }

  public tryManualGiftDrop(): boolean {
    const candidate = this.getNearestUndeliveredHouse(72);
    if (!candidate) return false;
    if (this.fallingGifts.some((fg) => fg.targetHouse.id === candidate.house.id)) return false;
    const prec = this.getDeliveryPrecision(candidate.house);
    if (prec === 'none') return false;

    this.launchGiftToHouse(candidate.house, prec === 'perfect', true);
    return true;
  }

  private launchGiftToHouse(house: HouseTarget, isPerfect: boolean, isManual: boolean) {
    const mesh = this.acquireGiftMesh();
    mesh.position.copy(this.position);
    this.audio.playGiftLaunch(isManual || isPerfect);

    this.fallingGifts.push({
      mesh,
      startPos: this.position.clone(),
      launchTime: this.elapsedFlightTime,
      targetHouse: house,
      progress: 0,
      duration: 0.9,
      isPerfect,
    });
  }

  public update(dt: number, input: FlightInput, isPlaying: boolean, freeFlightMode = false) {
    let steer = input.steer;
    let pitchIn = input.pitch;
    const tuning = FLIGHT_TUNING;

    if (!isPlaying || input.autoPilot) {
      const nearestIdx = this.findNearestCircuitIndex();
      const lookAheadIdx = (nearestIdx + 14) % this.world.circuitPoints.length;
      const target = this.world.circuitPoints[lookAheadIdx];

      const desiredYaw = Math.atan2(-(target.x - this.position.x), -(target.z - this.position.z));
      let yawDiff = desiredYaw - this.yaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

      steer = THREE.MathUtils.clamp(-yawDiff * 1.4, -1, 1);
      const altDiff = target.y - this.position.y;
      pitchIn = THREE.MathUtils.clamp(altDiff * 0.09, -0.8, 0.8);
    }

    // Combo decay timer, Ring Chain timer, & Telemetry Recording (20 Hz at fixed 60 Hz)
    if (isPlaying) {
      this.elapsedFlightTime += dt;
      this.keyframeAccum += dt;
      if (this.keyframes.length === 0 || this.keyframeAccum >= 0.04) {
        this.keyframeAccum = 0;
        this.keyframes.push({
          t: this.elapsedFlightTime,
          x: this.position.x,
          y: this.position.y,
          z: this.position.z,
          yaw: this.yaw,
          pitch: this.pitch,
          bank: this.bank,
          rollAngle: this.rollAngle,
          speedNorm: THREE.MathUtils.clamp((this.speed - 14) / 30, 0, 1),
          isBoosting: this.isBoosting,
          steer: input.steer,
          pitchIn: input.pitch,
        });
      }

      if (this.combo > 0) {
        this.comboTimer = Math.max(0, this.comboTimer - dt);
        if (this.comboTimer <= 0) {
          this.combo = 0;
        }
      }
      if (this.ringChain > 0) {
        this.ringChainTimer = Math.max(0, this.ringChainTimer - dt);
        if (this.ringChainTimer <= 0) {
          this.ringChain = 0;
          this.world.setHighlightedRingId(null);
        }
      }
    }

    // Barrel Roll update
    if (this.rollCooldown > 0) {
      this.rollCooldown = Math.max(0, this.rollCooldown - dt);
    }
    if (this.rollTimer > 0) {
      this.rollTimer = Math.max(0, this.rollTimer - dt);
      const tNorm = 1 - this.rollTimer / 0.72;
      const eased = tNorm < 0.5 ? 2 * tNorm * tNorm : 1 - Math.pow(-2 * tNorm + 2, 2) / 2;
      this.rollAngle = eased * Math.PI * 2;
    } else {
      this.rollAngle = 0;
    }

    // Speed, Brake & Turbo dynamics tuned per GameMode
    this.isBraking = isPlaying && input.brake && !input.boost;
    const wantsBoost = isPlaying && input.boost && this.turboCharge > 0.04;
    if (wantsBoost) {
      this.turboCharge = Math.max(0, this.turboCharge - dt * (freeFlightMode ? 0.24 : 0.34));
      this.isBoosting = true;
    } else {
      this.isBoosting = this.boostTimer > 0;
      this.turboCharge = Math.min(1.0, this.turboCharge + dt * (freeFlightMode ? 0.14 : 0.075));
    }
    if (this.boostTimer > 0) {
      this.boostTimer = Math.max(0, this.boostTimer - dt);
    }

    const targetSpeed =
      this.isBoosting ? tuning.turbo : this.isBraking ? tuning.brake : isPlaying ? tuning.cruise : 19;
    this.speed = THREE.MathUtils.damp(this.speed, targetSpeed, 4.5, dt);

    const turnRate = (this.isBraking ? 2.05 : 1.65) * tuning.turnMul;
    this.yaw -= steer * turnRate * dt;

    const targetPitch = THREE.MathUtils.clamp(pitchIn * 0.52, -0.55, 0.55);
    this.pitch = THREE.MathUtils.damp(this.pitch, targetPitch, 5.5, dt);

    const localGround = this.world.getTerrainHeight(this.position.x, this.position.z);
    const minSafeY = localGround + 11.5;
    const maxSafeY = freeFlightMode ? 215 : 168;
    if (this.position.y < minSafeY + 3.0 && this.pitch < 0.14) {
      this.pitch = THREE.MathUtils.damp(this.pitch, 0.22, 6.5, dt);
    } else if (this.position.y > maxSafeY - 6 && this.pitch > -0.1) {
      this.pitch = THREE.MathUtils.damp(this.pitch, -0.15, 6.0, dt);
    }

    const targetBank = -steer * 0.45;
    this.bank = THREE.MathUtils.damp(this.bank, targetBank, 6.2, dt);

    this.updateForwardVector();
    this.position.addScaledVector(this.forward, this.speed * dt);

    this.position.y = THREE.MathUtils.clamp(this.position.y, minSafeY, maxSafeY);

    // Gentle scenic corridor pull if player wanders very far from the mountain circuit
    if (isPlaying) {
      const idx = this.findNearestCircuitIndex();
      this._nearestPt.copy(this.world.circuitPoints[idx]);
      this._toTrack.subVectors(this._nearestPt, this.position);
      const horizDist = Math.hypot(this._toTrack.x, this._toTrack.z);
      const maxCorridor = freeFlightMode ? 260 : 120;
      if (horizDist > maxCorridor) {
        const pull = Math.min(1, (horizDist - maxCorridor) / 70) * 14 * dt;
        this.position.x += (this._toTrack.x / horizDist) * pull;
        this.position.z += (this._toTrack.z / horizDist) * pull;
      }

      const nearest = this.getNearestUndeliveredHouse();
      if (nearest) {
        this.currentSector = nearest.house.sector;
      }
    }

    // Star Rings Boost Chain + Collectible Sky Stars (with Barrel Roll Magnet!)
    if (isPlaying) {
      for (const sr of this.world.starRings) {
        if (sr.cooldown <= 0 && this.position.distanceToSquared(sr.position) < 12.5 * 12.5) {
          sr.cooldown = 3.2;
          this.boostTimer = 1.9;
          this.ringChain = this.ringChainTimer > 0 ? this.ringChain + 1 : 1;
          this.ringChainTimer = 9.0;
          if (this.combo > 0) {
            this.comboTimer = Math.min(this.comboMaxTimer, this.comboTimer + 3.5);
          }
          this.turboCharge = Math.min(1.0, this.turboCharge + 0.35);
          this.score += 100 * this.ringChain;
          this.world.setHighlightedRingId((sr.id + 1) % this.world.starRings.length);
          this.flightEvents.push({ t: this.elapsedFlightTime, type: 'ring', targetId: sr.id });
          this.audio.playStarRing(this.ringChain);
          this.onRingBoost?.();
        }
      }

      const magnetRadius = this.rollTimer > 0 ? 24 : 11;
      for (const cs of this.world.collectibleStars) {
        if (cs.collected) continue;
        const dSq = this.position.distanceToSquared(cs.position);
        if (this.rollTimer > 0 && dSq < magnetRadius * magnetRadius && dSq > 10.5 * 10.5) {
          this._magnetPull.subVectors(this.position, cs.position).normalize();
          cs.position.addScaledVector(this._magnetPull, 38 * dt);
          cs.mesh.position.x = cs.position.x;
          cs.mesh.position.z = cs.position.z;
        }
        if (dSq < 11 * 11) {
          cs.collected = true;
          cs.mesh.visible = false;
          this.starsCollected += 1;
          this.turboCharge = Math.min(1.0, this.turboCharge + 0.4);
          if (this.combo > 0) {
            this.comboTimer = Math.min(this.comboMaxTimer, this.comboTimer + 2.5);
          }
          this.score += 150;
          this.flightEvents.push({ t: this.elapsedFlightTime, type: 'star', targetId: cs.id });
          this.audio.playCollectStar();
          this.onStarCollected?.();
        }
      }
    }

    // Update Parachute Gift Drops
    for (let i = this.fallingGifts.length - 1; i >= 0; i--) {
      const fg = this.fallingGifts[i];
      fg.progress += dt / fg.duration;
      const p = Math.min(1, fg.progress);

      this._targetLanding.copy(fg.targetHouse.yardCenter);
      this._targetLanding.y = fg.targetHouse.position.y + 1.6;

      this._arcPos.lerpVectors(fg.startPos, this._targetLanding, p);
      this._arcPos.y += Math.sin(p * Math.PI) * 5.2;
      fg.mesh.position.copy(this._arcPos);
      fg.mesh.rotation.y += dt * 3.2;
      fg.mesh.rotation.z = Math.sin(p * Math.PI * 3) * 0.14;

      if (p >= 1) {
        fg.mesh.visible = false;
        this.fallingGifts.splice(i, 1);

        if (!fg.targetHouse.delivered) {
          fg.targetHouse.delivered = true;
          fg.targetHouse.perfectDrop = fg.isPerfect;
          fg.targetHouse.joyTimer = 4.2;
          fg.targetHouse.beaconGroup.visible = false;
          fg.targetHouse.giftSpotGroup.visible = true;

          // Combo Streak progression
          this.combo += fg.isPerfect && this.combo >= 1 ? 2 : 1;
          this.comboTimer = this.comboMaxTimer;

          if (fg.isPerfect) {
            this.perfectCount += 1;
            this.turboCharge = Math.min(1.0, this.turboCharge + 0.35);
            this.score += 500 + this.combo * 65;
          } else {
            this.score += 250 + this.combo * 30;
          }

          this.memories.push({
            id: fg.targetHouse.id,
            kidName: fg.targetHouse.kidName,
            neighborhood: fg.targetHouse.neighborhood,
            wish: fg.targetHouse.wish,
            wishType: fg.targetHouse.wishType,
            reactionLine: fg.targetHouse.reactionLine,
            isPerfect: fg.isPerfect,
          });
          this.deliveryEvents.push({
            t: this.elapsedFlightTime,
            launchTime: fg.launchTime,
            startX: fg.startPos.x,
            startY: fg.startPos.y,
            startZ: fg.startPos.z,
            houseId: fg.targetHouse.id,
            kidName: fg.targetHouse.kidName,
            neighborhood: fg.targetHouse.neighborhood,
            wish: fg.targetHouse.wish,
            isPerfect: fg.isPerfect,
          });

          this.world.spawnFirework(
            new THREE.Vector3(
              fg.targetHouse.position.x,
              fg.targetHouse.rooftopY + 14,
              fg.targetHouse.position.z
            ),
            fg.isPerfect ? 0xfbbf24 : undefined
          );
          if (fg.isPerfect) {
            this.world.spawnFirework(
              new THREE.Vector3(
                fg.targetHouse.position.x + 6,
                fg.targetHouse.rooftopY + 18,
                fg.targetHouse.position.z - 5
              ),
              0xfb7185
            );
          }

          this.audio.playGiftDelivered(fg.isPerfect);
          this.onDelivery?.(fg.targetHouse, fg.isPerfect, this.combo);

          const remaining = this.world.houses.some((h) => !h.delivered);
          if (!remaining) {
            const lastKf = this.keyframes[this.keyframes.length - 1];
            if (!lastKf || lastKf.t < this.elapsedFlightTime) {
              this.keyframes.push({
                t: this.elapsedFlightTime,
                x: this.position.x,
                y: this.position.y,
                z: this.position.z,
                yaw: this.yaw,
                pitch: this.pitch,
                bank: this.bank,
                rollAngle: this.rollAngle,
                speedNorm: THREE.MathUtils.clamp((this.speed - 14) / 30, 0, 1),
                isBoosting: this.isBoosting,
                steer: input.steer,
                pitchIn: input.pitch,
              });
            }
            this.audio.playVictoryFanfare();
            this.onAllDelivered?.();
          }
        }
      }
    }
  }

  private findNearestCircuitIndex(): number {
    const pts = this.world.circuitPoints;
    let bestIdx = 0;
    let bestD2 = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const dx = pts[i].x - this.position.x;
      const dz = pts[i].z - this.position.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  public dispose() {
    for (const g of this.giftGroupPool) {
      g.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          (c as THREE.Mesh).geometry.dispose();
          const m = (c as THREE.Mesh).material;
          if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
          else m.dispose();
        }
      });
    }
    this.giftGroupPool = [];
  }
}
