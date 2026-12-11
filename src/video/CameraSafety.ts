import * as THREE from 'three';
import { WorldCues } from './EditPlan';

const MIN_CLEARANCE = 1.15;
const HOUSE_RADIUS = 4.2;
const HOUSE_HEIGHT = 11;
const WATER_MIN_Y = 5.05;

export interface SafePose {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
  usedFallback: boolean;
}

function lineOfSightBlocked(
  position: THREE.Vector3,
  lookAt: THREE.Vector3,
  world: WorldCues
): boolean {
  const steps = 14;
  for (let i = 2; i <= steps; i++) {
    const t = i / steps;
    const x = position.x + (lookAt.x - position.x) * t;
    const y = position.y + (lookAt.y - position.y) * t;
    const z = position.z + (lookAt.z - position.z) * t;
    if (y < world.terrainHeight(x, z) + 0.45) return true;
  }
  return false;
}

function pushOutOfHouses(position: THREE.Vector3, world: WorldCues): void {
  for (const house of world.houses) {
    const dx = position.x - house.position.x;
    const dz = position.z - house.position.z;
    const dist = Math.hypot(dx, dz);
    const insideHeight =
      position.y > house.position.y - 1.5 && position.y < house.position.y + HOUSE_HEIGHT;
    if (dist < HOUSE_RADIUS && insideHeight) {
      const safe = dist > 0.001 ? dist : 0.001;
      position.x = house.position.x + (dx / safe) * HOUSE_RADIUS;
      position.z = house.position.z + (dz / safe) * HOUSE_RADIUS;
    }
  }
}

/**
 * Keeps the camera above the terrain, out of houses and with a clear view of
 * the action. If no safe pose is found, the caller gets a safe chase fallback.
 */
export function ensureCameraSafe(
  desiredPosition: THREE.Vector3,
  desiredLookAt: THREE.Vector3,
  world: WorldCues,
  fallbackPosition: THREE.Vector3,
  fallbackLookAt: THREE.Vector3,
  options: { checkLineOfSight?: boolean } = {}
): SafePose {
  const position = desiredPosition.clone();
  const lookAt = desiredLookAt.clone();
  const checkLineOfSight = options.checkLineOfSight !== false;

  for (let attempt = 0; attempt < 7; attempt++) {
    const terrain = world.terrainHeight(position.x, position.z);
    const nearRiver = world.riverDistance(position.x, position.z) < 11;
    const minY = Math.max(terrain + MIN_CLEARANCE, nearRiver ? WATER_MIN_Y : -Infinity);
    if (position.y < minY) position.y = minY;

    pushOutOfHouses(position, world);

    const terrainAfterPush = world.terrainHeight(position.x, position.z);
    if (position.y < terrainAfterPush + MIN_CLEARANCE) {
      position.y = terrainAfterPush + MIN_CLEARANCE;
    }

    // Establishing shots intentionally look at a mountain/river; testing the
    // line of sight against that landmark would always report an obstruction.
    if (!checkLineOfSight) {
      return { position, lookAt, usedFallback: false };
    }

    if (!lineOfSightBlocked(position, lookAt, world)) {
      return { position, lookAt, usedFallback: false };
    }

    position.y += 1.35;
  }

  return {
    position: fallbackPosition.clone(),
    lookAt: fallbackLookAt.clone(),
    usedFallback: true,
  };
}
