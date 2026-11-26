import * as THREE from 'three';
import { BOARD_HALF, TILE_TOP_Y } from '../config/BoardConfig';
import { createDiceFaceTexture } from '../materials/ProceduralTextures';
import { CollisionSystem, DiceCollisionImpact } from '../systems/CollisionSystem';

const DIE_SIZE = 0.86;
const DIE_RADIUS = DIE_SIZE * 0.5;
const GRAVITY = 26.5;

/**
 * BoxGeometry face material order in Three.js:
 * 0: +X (Right)  -> 3
 * 1: -X (Left)   -> 4
 * 2: +Y (Top)    -> 1
 * 3: -Y (Bottom) -> 6
 * 4: +Z (Front)  -> 2
 * 5: -Z (Back)   -> 5
 * (Opposite faces sum to 7: 1+6, 2+5, 3+4)
 */
const FACE_VALUES = [3, 4, 1, 6, 2, 5] as const;

/**
 * Target Euler rotations that place the desired pip value (1..6) face-up (+Y).
 */
const TARGET_EULERS: Record<number, THREE.Euler> = {
  1: new THREE.Euler(0, 0, 0),
  2: new THREE.Euler(-Math.PI / 2, 0, 0),
  3: new THREE.Euler(0, 0, Math.PI / 2),
  4: new THREE.Euler(0, 0, -Math.PI / 2),
  5: new THREE.Euler(Math.PI / 2, 0, 0),
  6: new THREE.Euler(Math.PI, 0, 0),
};

const _targetQuat = new THREE.Quaternion();
const _yawQuat = new THREE.Quaternion();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _deltaQuat = new THREE.Quaternion();
const _rotAxis = new THREE.Vector3();

/**
 * Multi-part beveled 3D physical die with real gravity, wall/floor collision bounces,
 * charge-up anticipation hover, and deterministic final quaternion alignment.
 */
export class DicePhysicsController {
  public readonly group: THREE.Group;
  private readonly meshGroup: THREE.Group;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private readonly velocity = new THREE.Vector3();
  private readonly angularVelocity = new THREE.Vector3();

  private state: 'idle' | 'charging' | 'rolling' | 'settling' = 'idle';
  private rolledValue = 6;
  private rollElapsed = 0;
  private settleElapsed = 0;
  private finalYaw = 0;
  private chargeLevel = 0;
  private onRollSettled: ((value: number) => void) | null = null;
  private onCollisionImpact: ((impact: DiceCollisionImpact) => void) | null = null;

  constructor(maxAnisotropy: number) {
    this.group = new THREE.Group();
    this.meshGroup = new THREE.Group();
    this.group.add(this.meshGroup);

    const track = <T extends { dispose: () => void }>(d: T): T => {
      this.disposables.push(d);
      return d;
    };

    // Core textured ivory die cube
    const boxGeo = track(new THREE.BoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE));
    const faceMaterials = FACE_VALUES.map((val) => {
      const tex = track(createDiceFaceTexture(val, maxAnisotropy));
      return track(
        new THREE.MeshPhysicalMaterial({
          map: tex,
          roughness: 0.24,
          metalness: 0.05,
          clearcoat: 0.72,
          clearcoatRoughness: 0.14,
        }),
      );
    });
    const dieCube = new THREE.Mesh(boxGeo, faceMaterials);
    dieCube.castShadow = true;
    dieCube.receiveShadow = true;
    this.meshGroup.add(dieCube);

    // Brass chamfer edge trim frames (composite multi-part craft detail)
    const brassMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xd6b056,
        roughness: 0.22,
        metalness: 0.9,
      }),
    );
    const cornerGeo = track(new THREE.SphereGeometry(0.062, 10, 10));
    const c = DIE_SIZE * 0.47;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const bead = new THREE.Mesh(cornerGeo, brassMat);
          bead.position.set(sx * c, sy * c, sz * c);
          this.meshGroup.add(bead);
        }
      }
    }

    // Rest neatly on the walnut staging corner initially
    this.group.position.set(BOARD_HALF - 1.1, TILE_TOP_Y + DIE_RADIUS, BOARD_HALF - 1.1);
    this.meshGroup.quaternion.setFromEuler(TARGET_EULERS[6]);
  }

  public setCollisionCallback(cb: (impact: DiceCollisionImpact) => void): void {
    this.onCollisionImpact = cb;
  }

  public getPosition(out: THREE.Vector3 = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.group.position);
  }

  public isBusy(): boolean {
    return this.state === 'rolling' || this.state === 'settling';
  }

  public startCharging(anchorX = 0, anchorZ = BOARD_HALF - 1.6): void {
    this.state = 'charging';
    this.chargeLevel = 0;
    this.group.position.set(anchorX, TILE_TOP_Y + 2.35, anchorZ);
  }

  public setChargeLevel(level: number): void {
    this.chargeLevel = Math.max(0, Math.min(1, level));
  }

  /**
   * Launches the 3D die across the board with physical velocity and spin scaled by charge power.
   * When throwSeed is provided (online multiplayer), every connected device sees the exact same tumble.
   */
  public throwDice(
    power: number,
    speedMultiplier: number,
    onSettled: (value: number) => void,
    forcedValue?: number,
    throwSeed?: number,
  ): number {
    let seedState = throwSeed ? (throwSeed >>> 0) : (Math.floor(Math.random() * 0xffffffff) >>> 0);
    const nextRand = (): number => {
      seedState = (1664525 * seedState + 1013904223) >>> 0;
      return seedState / 0xffffffff;
    };

    const value = forcedValue ?? (Math.floor(nextRand() * 6) + 1);
    this.rolledValue = value;
    this.onRollSettled = onSettled;
    this.state = 'rolling';
    this.rollElapsed = 0;
    this.settleElapsed = 0;
    this.finalYaw = nextRand() * Math.PI * 2;

    const p = 0.35 + Math.max(0, Math.min(1, power)) * 0.65;
    const sideStart = (nextRand() - 0.5) * 3.6;

    // Launch from near front rim toward the center of the board
    this.group.position.set(sideStart, TILE_TOP_Y + 2.6 + p * 0.8, BOARD_HALF - 1.4);
    this.velocity.set(
      (-sideStart * 0.65 + (nextRand() - 0.5) * 3.8) * (0.85 + p * 0.45),
      2.6 + p * 2.2,
      -(5.2 + p * 5.8),
    );
    this.velocity.multiplyScalar(speedMultiplier === 2 ? 1.2 : 1.0);

    this.angularVelocity.set(
      (nextRand() > 0.5 ? 1 : -1) * (10 + p * 12),
      (nextRand() - 0.5) * 14,
      (nextRand() > 0.5 ? 1 : -1) * (9 + p * 11),
    );

    return value;
  }

  public update(
    dt: number,
    elapsed: number,
    collisionSystem: CollisionSystem,
    speedMultiplier: number,
  ): void {
    const stepDt = dt * (speedMultiplier === 2 ? 1.45 : 1.0);

    if (this.state === 'charging') {
      const jitter = 0.03 + this.chargeLevel * 0.09;
      this.meshGroup.position.set(
        Math.sin(elapsed * 44) * jitter,
        Math.sin(elapsed * 8) * 0.08 + this.chargeLevel * 0.35,
        Math.cos(elapsed * 39) * jitter,
      );
      this.meshGroup.rotation.x += dt * (2.5 + this.chargeLevel * 9.5);
      this.meshGroup.rotation.y += dt * (3.1 + this.chargeLevel * 8.0);
      return;
    }

    // Reset local hover jitter when not charging
    this.meshGroup.position.set(0, 0, 0);

    if (this.state === 'rolling') {
      this.rollElapsed += stepDt;

      // Integrate gravity & linear position
      this.velocity.y -= GRAVITY * stepDt;
      this.group.position.addScaledVector(this.velocity, stepDt);

      // Integrate angular rotation via axis-angle quaternion step
      const angSpeed = this.angularVelocity.length();
      if (angSpeed > 0.001) {
        _rotAxis.copy(this.angularVelocity).divideScalar(angSpeed);
        _deltaQuat.setFromAxisAngle(_rotAxis, angSpeed * stepDt);
        this.meshGroup.quaternion.premultiply(_deltaQuat);
        this.meshGroup.quaternion.normalize();
      }

      // Resolve collisions with board tiles and raised walnut walls
      const impacts = collisionSystem.resolveDiceCollisions(
        this.group.position,
        this.velocity,
        this.angularVelocity,
        DIE_RADIUS,
      );
      for (let i = 0; i < impacts.length; i++) {
        this.onCollisionImpact?.(impacts[i]);
      }

      // Check settle criteria (low speed on floor or max roll window)
      const speedSq = this.velocity.lengthSq();
      const onFloor = this.group.position.y <= TILE_TOP_Y + DIE_RADIUS + 0.03;
      if ((onFloor && speedSq < 0.42 && this.rollElapsed > 0.55) || this.rollElapsed > 1.75) {
        this.state = 'settling';
        this.settleElapsed = 0;
        this.velocity.set(0, 0, 0);
        this.angularVelocity.set(0, 0, 0);
        this.group.position.y = TILE_TOP_Y + DIE_RADIUS;
      }
      return;
    }

    if (this.state === 'settling') {
      this.settleElapsed += stepDt;
      const settleDuration = 0.24;
      const t = Math.min(1, this.settleElapsed / settleDuration);

      // Compose exact face-up orientation with preserved random yaw
      _targetQuat.setFromEuler(TARGET_EULERS[this.rolledValue]);
      _yawQuat.setFromAxisAngle(_upAxis, this.finalYaw);
      _targetQuat.premultiply(_yawQuat);

      this.meshGroup.quaternion.slerp(_targetQuat, 1 - Math.exp(-18 * stepDt));
      this.group.position.y = TILE_TOP_Y + DIE_RADIUS;

      if (t >= 1) {
        this.meshGroup.quaternion.copy(_targetQuat);
        this.state = 'idle';
        const cb = this.onRollSettled;
        this.onRollSettled = null;
        cb?.(this.rolledValue);
      }
    }
  }

  public dispose(): void {
    this.disposables.forEach((d) => d.dispose());
  }
}
