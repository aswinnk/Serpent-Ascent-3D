import * as THREE from 'three';
import { BOARD_HALF, BOARD_LINKS, TILE_TOP_Y, tileToWorldPos } from '../config/BoardConfig';
import { BoardLink } from '../types';

export interface DiceCollisionImpact {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  intensity: number;
  isWall: boolean;
}

export interface TriggerVolume {
  link: BoardLink;
  center: THREE.Vector3;
  radius: number;
}

export interface PawnCollisionQuery {
  id: number;
  tile: number;
  position: THREE.Vector3;
}

/**
 * Spatial collision engine handling:
 * 1. Rigid-body die collisions against board floor and raised walnut rim walls
 * 2. Spherical trigger volumes for snake heads and ladder bases
 * 3. Pawn-to-pawn proximity collision detection on shared squares
 */
export class CollisionSystem {
  public readonly triggerVolumes: TriggerVolume[];
  private readonly innerHalfBound: number;

  constructor() {
    this.innerHalfBound = BOARD_HALF - 0.12;
    this.triggerVolumes = BOARD_LINKS.map((link) => ({
      link,
      center: tileToWorldPos(link.from, new THREE.Vector3()),
      radius: 0.68,
    }));
  }

  /**
   * Resolves 3D sphere-plane and sphere-AABB wall collisions for the physical die.
   * Mutates position, velocity, and angularVelocity in place to avoid GC churn.
   */
  public resolveDiceCollisions(
    position: THREE.Vector3,
    velocity: THREE.Vector3,
    angularVelocity: THREE.Vector3,
    radius: number,
  ): DiceCollisionImpact[] {
    const impacts: DiceCollisionImpact[] = [];
    const floorLevel = TILE_TOP_Y + radius;
    const wallBound = this.innerHalfBound - radius;

    // 1. Board tile floor collision
    if (position.y < floorLevel) {
      position.y = floorLevel;
      const impactSpeed = -velocity.y;
      if (impactSpeed > 0.35) {
        const restitution = impactSpeed > 2.0 ? 0.52 : 0.32;
        velocity.y = impactSpeed * restitution;
        // Surface friction slows horizontal velocity and couples to spin
        velocity.x *= 0.82;
        velocity.z *= 0.82;
        angularVelocity.x += velocity.z * 0.45;
        angularVelocity.z -= velocity.x * 0.45;
        angularVelocity.multiplyScalar(0.84);

        impacts.push({
          point: new THREE.Vector3(position.x, TILE_TOP_Y, position.z),
          normal: new THREE.Vector3(0, 1, 0),
          intensity: Math.min(1, impactSpeed / 9.5),
          isWall: false,
        });
      } else {
        velocity.y = 0;
        velocity.x *= 0.9;
        velocity.z *= 0.9;
        angularVelocity.multiplyScalar(0.82);
      }
    }

    // 2. Walnut perimeter rim collisions (+/- X walls)
    if (position.x > wallBound) {
      position.x = wallBound;
      const speed = Math.abs(velocity.x);
      velocity.x = -speed * 0.64;
      angularVelocity.z += speed * 0.8;
      if (speed > 0.4) {
        impacts.push({
          point: new THREE.Vector3(this.innerHalfBound, position.y, position.z),
          normal: new THREE.Vector3(-1, 0, 0),
          intensity: Math.min(1, speed / 8.5),
          isWall: true,
        });
      }
    } else if (position.x < -wallBound) {
      position.x = -wallBound;
      const speed = Math.abs(velocity.x);
      velocity.x = speed * 0.64;
      angularVelocity.z -= speed * 0.8;
      if (speed > 0.4) {
        impacts.push({
          point: new THREE.Vector3(-this.innerHalfBound, position.y, position.z),
          normal: new THREE.Vector3(1, 0, 0),
          intensity: Math.min(1, speed / 8.5),
          isWall: true,
        });
      }
    }

    // 3. Walnut perimeter rim collisions (+/- Z walls)
    if (position.z > wallBound) {
      position.z = wallBound;
      const speed = Math.abs(velocity.z);
      velocity.z = -speed * 0.64;
      angularVelocity.x -= speed * 0.8;
      if (speed > 0.4) {
        impacts.push({
          point: new THREE.Vector3(position.x, position.y, this.innerHalfBound),
          normal: new THREE.Vector3(0, 0, -1),
          intensity: Math.min(1, speed / 8.5),
          isWall: true,
        });
      }
    } else if (position.z < -wallBound) {
      position.z = -wallBound;
      const speed = Math.abs(velocity.z);
      velocity.z = speed * 0.64;
      angularVelocity.x += speed * 0.8;
      if (speed > 0.4) {
        impacts.push({
          point: new THREE.Vector3(position.x, position.y, -this.innerHalfBound),
          normal: new THREE.Vector3(0, 0, 1),
          intensity: Math.min(1, speed / 8.5),
          isWall: true,
        });
      }
    }

    return impacts;
  }

  /**
   * Checks whether a pawn's world position intersects a snake head or ladder base trigger volume.
   */
  public checkTriggerVolume(tile: number, pawnPosition: THREE.Vector3): BoardLink | null {
    for (let i = 0; i < this.triggerVolumes.length; i++) {
      const vol = this.triggerVolumes[i];
      if (vol.link.from !== tile) continue;
      const dx = pawnPosition.x - vol.center.x;
      const dz = pawnPosition.z - vol.center.z;
      if (dx * dx + dz * dz <= vol.radius * vol.radius) {
        return vol.link;
      }
    }
    return null;
  }

  /**
   * Detects pawn-to-pawn collision when the active pawn lands on an occupied tile.
   * Returns IDs of other pawns bumped on that square.
   */
  public detectPawnBumps(activePawnId: number, pawns: PawnCollisionQuery[]): number[] {
    const active = pawns.find((p) => p.id === activePawnId);
    if (!active || active.tile <= 0) return [];
    const bumpedIds: number[] = [];
    for (let i = 0; i < pawns.length; i++) {
      const other = pawns[i];
      if (other.id === activePawnId) continue;
      if (other.tile === active.tile) {
        bumpedIds.push(other.id);
      }
    }
    return bumpedIds;
  }
}
