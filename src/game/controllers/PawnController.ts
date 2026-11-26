import * as THREE from 'three';
import { getTileSlotOffset, TILE_TOP_Y, tileToWorldPos } from '../config/BoardConfig';
import { PlayerPalette } from '../types';

const _targetPos = new THREE.Vector3();
const _slotOffset = new THREE.Vector3();
const _curvePt = new THREE.Vector3();
const _curveNext = new THREE.Vector3();

/**
 * Represents a single 5-part turned luxury chess-style pawn with:
 * - Weighted brushed-brass pedestal base & felt cushion rim
 * - Turned fluted lacquered body (LatheGeometry)
 * - Brass collar ring & spherical crown finial
 * - Ground contact shadow & turn-selection ring
 * - Smooth parabolic hops, squash-and-stretch, ladder climbs, snake slides, and collision separation
 */
export class PawnController {
  public readonly id: number;
  public readonly group: THREE.Group;
  public readonly bodyPivot: THREE.Group;
  public readonly palette: PlayerPalette;
  public tile = 0;

  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly turnHalo: THREE.Mesh;
  private readonly haloMat: THREE.MeshBasicMaterial;
  private readonly baseRestPos = new THREE.Vector3();
  private readonly slotTargetOffset = new THREE.Vector3();
  private readonly slotCurrentOffset = new THREE.Vector3();

  // Hop / Climb / Slide animation state
  private hopActive = false;
  private hopStart = new THREE.Vector3();
  private hopEnd = new THREE.Vector3();
  private hopElapsed = 0;
  private hopDuration = 0.26;
  private hopHeight = 0.62;
  private onHopComplete: (() => void) | null = null;

  private pathActive = false;
  private pathCurve: THREE.CatmullRomCurve3 | null = null;
  private pathElapsed = 0;
  private pathDuration = 1.0;
  private pathMode: 'ladder' | 'snake' = 'ladder';
  private onPathComplete: (() => void) | null = null;

  // Squash & stretch + collision bump recoil
  private squashTimer = 0;
  private bumpTimer = 0;
  private bumpDir = new THREE.Vector3();
  private isActiveTurn = false;

  constructor(
    id: number,
    palette: PlayerPalette,
    contactShadowTex: THREE.CanvasTexture,
    stagingIndex: number,
  ) {
    this.id = id;
    this.palette = palette;
    this.group = new THREE.Group();
    this.bodyPivot = new THREE.Group();
    this.group.add(this.bodyPivot);

    const track = <T extends { dispose: () => void }>(d: T): T => {
      this.disposables.push(d);
      return d;
    };

    // High-contrast PBR materials (roughness delta >= 0.30 between lacquer, brass, and felt)
    const lacquerMat = track(
      new THREE.MeshPhysicalMaterial({
        color: palette.primaryColor,
        roughness: 0.2,
        metalness: 0.12,
        clearcoat: 0.85,
        clearcoatRoughness: 0.12,
      }),
    );

    const brassMat = track(
      new THREE.MeshStandardMaterial({
        color: palette.accentColor,
        roughness: 0.24,
        metalness: 0.88,
      }),
    );

    const feltMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x1b1a18,
        roughness: 0.92,
        metalness: 0.0,
      }),
    );

    // Part 1: Grounded felt pad (bottom-center pivot at y = 0)
    const feltGeo = track(new THREE.CylinderGeometry(0.28, 0.29, 0.03, 24));
    const feltPad = new THREE.Mesh(feltGeo, feltMat);
    feltPad.position.y = 0.015;
    this.bodyPivot.add(feltPad);

    // Part 2: Weighted turned brass plinth base
    const baseGeo = track(new THREE.CylinderGeometry(0.25, 0.28, 0.1, 24));
    const baseMesh = new THREE.Mesh(baseGeo, brassMat);
    baseMesh.position.y = 0.08;
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    this.bodyPivot.add(baseMesh);

    // Part 3: Turned LatheGeometry lacquered chess torso
    const lathePoints = [
      new THREE.Vector2(0.01, 0.13),
      new THREE.Vector2(0.23, 0.13),
      new THREE.Vector2(0.22, 0.2),
      new THREE.Vector2(0.15, 0.34),
      new THREE.Vector2(0.11, 0.56),
      new THREE.Vector2(0.15, 0.66),
      new THREE.Vector2(0.1, 0.72),
      new THREE.Vector2(0.01, 0.74),
    ];
    const bodyGeo = track(new THREE.LatheGeometry(lathePoints, 28));
    const bodyMesh = new THREE.Mesh(bodyGeo, lacquerMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    this.bodyPivot.add(bodyMesh);

    // Part 4: Brass neck collar torus
    const collarGeo = track(new THREE.TorusGeometry(0.135, 0.026, 10, 24));
    collarGeo.rotateX(Math.PI / 2);
    const collar = new THREE.Mesh(collarGeo, brassMat);
    collar.position.y = 0.67;
    collar.castShadow = true;
    this.bodyPivot.add(collar);

    // Part 5: Crown finial sphere + tiny brass cap
    const finialGeo = track(new THREE.SphereGeometry(0.155, 22, 18));
    const finial = new THREE.Mesh(finialGeo, lacquerMat);
    finial.position.y = 0.86;
    finial.castShadow = true;
    this.bodyPivot.add(finial);

    const pipGeo = track(new THREE.SphereGeometry(0.052, 14, 12));
    const pip = new THREE.Mesh(pipGeo, brassMat);
    pip.position.y = 1.03;
    this.bodyPivot.add(pip);

    // Ground contact shadow plane (offset Y = 0.008)
    const shadowGeo = track(new THREE.PlaneGeometry(0.84, 0.84));
    const shadowMat = track(
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      }),
    );
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.008;
    this.group.add(shadowPlane);

    // Subtle ground selection ring shown on the active player's pawn
    const haloGeo = track(new THREE.RingGeometry(0.32, 0.39, 28));
    haloGeo.rotateX(-Math.PI / 2);
    this.haloMat = track(
      new THREE.MeshBasicMaterial({
        color: palette.accentColor,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    this.turnHalo = new THREE.Mesh(haloGeo, this.haloMat);
    this.turnHalo.position.y = 0.022;
    this.turnHalo.visible = false;
    this.group.add(this.turnHalo);

    // Place initially in staging zone outside Tile 1
    tileToWorldPos(0, this.baseRestPos, stagingIndex);
    this.group.position.copy(this.baseRestPos);
  }

  public setActiveTurn(active: boolean): void {
    this.isActiveTurn = active;
    this.turnHalo.visible = active;
  }

  public setSlotLayout(slotIndex: number, totalOnTile: number): void {
    getTileSlotOffset(slotIndex, totalOnTile, _slotOffset);
    this.slotTargetOffset.copy(_slotOffset);
  }

  public snapToTile(tile: number, slotIndex = 0, totalOnTile = 1): void {
    this.hopActive = false;
    this.pathActive = false;
    this.pathCurve = null;
    this.onHopComplete = null;
    this.onPathComplete = null;
    this.tile = tile;
    this.bodyPivot.rotation.set(0, 0, 0);
    this.bodyPivot.scale.set(1, 1, 1);

    tileToWorldPos(tile, this.baseRestPos, this.id);
    if (tile > 0) {
      getTileSlotOffset(slotIndex, totalOnTile, _slotOffset);
    } else {
      _slotOffset.set(0, 0, 0);
    }
    this.slotTargetOffset.copy(_slotOffset);
    this.slotCurrentOffset.copy(_slotOffset);
    this.group.position.copy(this.baseRestPos).add(_slotOffset);
  }

  public triggerBumpRecoil(awayFrom: THREE.Vector3): void {
    this.bumpDir.subVectors(this.group.position, awayFrom);
    this.bumpDir.y = 0;
    if (this.bumpDir.lengthSq() < 0.001) {
      this.bumpDir.set(Math.random() - 0.5, 0, Math.random() - 0.5);
    }
    this.bumpDir.normalize();
    this.bumpTimer = 0.28;
    this.squashTimer = 0.22;
  }

  public hopToTile(
    nextTile: number,
    speedMultiplier: number,
    onComplete: () => void,
    slotIndex = 0,
    totalOnTile = 1,
  ): void {
    this.tile = nextTile;
    this.hopStart.copy(this.group.position);
    tileToWorldPos(nextTile, _targetPos, this.id);
    getTileSlotOffset(slotIndex, totalOnTile, _slotOffset);
    this.slotTargetOffset.copy(_slotOffset);
    this.slotCurrentOffset.copy(_slotOffset);
    this.baseRestPos.copy(_targetPos);

    this.hopEnd.copy(_targetPos).add(_slotOffset);
    this.hopElapsed = 0;
    this.hopDuration = 0.26 / speedMultiplier;
    this.hopHeight = 0.58;
    this.hopActive = true;
    this.onHopComplete = onComplete;
  }

  public traversePath(
    targetTile: number,
    curve: THREE.CatmullRomCurve3,
    mode: 'ladder' | 'snake',
    speedMultiplier: number,
    onComplete: () => void,
  ): void {
    this.tile = targetTile;
    this.pathCurve = curve;
    this.pathMode = mode;
    this.pathElapsed = 0;
    this.pathDuration = (mode === 'ladder' ? 1.15 : 1.25) / speedMultiplier;
    this.pathActive = true;
    this.onPathComplete = onComplete;
    tileToWorldPos(targetTile, this.baseRestPos, this.id);
    this.slotTargetOffset.set(0, 0, 0);
    this.slotCurrentOffset.set(0, 0, 0);
  }

  public getWorldPosition(out: THREE.Vector3 = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.group.position);
  }

  public isAnimating(): boolean {
    return this.hopActive || this.pathActive;
  }

  public update(dt: number, elapsed: number): void {
    if (this.hopActive) {
      this.hopElapsed += dt;
      const t = Math.min(1, this.hopElapsed / this.hopDuration);
      // Smooth horizontal ease + crisp parabolic arc
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      this.group.position.lerpVectors(this.hopStart, this.hopEnd, ease);
      this.group.position.y =
        THREE.MathUtils.lerp(this.hopStart.y, this.hopEnd.y, t) +
        Math.sin(t * Math.PI) * this.hopHeight;

      // Subtle stretch while airborne
      const stretch = 1 + Math.sin(t * Math.PI) * 0.16;
      const invSqrt = 1 / Math.sqrt(stretch);
      this.bodyPivot.scale.set(invSqrt, stretch, invSqrt);

      if (t >= 1) {
        this.hopActive = false;
        this.group.position.copy(this.hopEnd);
        this.squashTimer = 0.22; // Trigger landing squash
        const cb = this.onHopComplete;
        this.onHopComplete = null;
        cb?.();
      }
      return;
    }

    if (this.pathActive && this.pathCurve) {
      this.pathElapsed += dt;
      const rawT = Math.min(1, this.pathElapsed / this.pathDuration);
      const t =
        this.pathMode === 'ladder'
          ? rawT
          : rawT < 0.5
            ? 2 * rawT * rawT
            : 1 - Math.pow(-2 * rawT + 2, 2) / 2;

      this.pathCurve.getPointAt(t, _curvePt);
      this.pathCurve.getPointAt(Math.min(1, t + 0.02), _curveNext);

      // Ladder climb has rhythmic rung-step hops; snake slide glides & tilts with curve
      const rungBounce =
        this.pathMode === 'ladder' ? Math.abs(Math.sin(t * Math.PI * 8)) * 0.12 : 0;
      this.group.position.set(_curvePt.x, _curvePt.y + rungBounce, _curvePt.z);

      const dx = _curveNext.x - _curvePt.x;
      const dz = _curveNext.z - _curvePt.z;
      if (dx * dx + dz * dz > 0.0001) {
        const yaw = Math.atan2(dx, dz);
        this.bodyPivot.rotation.y = yaw;
        this.bodyPivot.rotation.x = this.pathMode === 'ladder' ? -0.18 : 0.28;
        this.bodyPivot.rotation.z =
          this.pathMode === 'snake' ? Math.sin(t * Math.PI * 6) * 0.24 : 0;
      }

      if (rawT >= 1) {
        this.pathActive = false;
        this.pathCurve = null;
        this.bodyPivot.rotation.set(0, 0, 0);
        this.group.position.set(this.baseRestPos.x, TILE_TOP_Y, this.baseRestPos.z);
        this.squashTimer = 0.26;
        const cb = this.onPathComplete;
        this.onPathComplete = null;
        cb?.();
      }
      return;
    }

    // Idle damping toward collision-separated tile slot offset
    this.slotCurrentOffset.x = THREE.MathUtils.damp(
      this.slotCurrentOffset.x,
      this.slotTargetOffset.x,
      10,
      dt,
    );
    this.slotCurrentOffset.z = THREE.MathUtils.damp(
      this.slotCurrentOffset.z,
      this.slotTargetOffset.z,
      10,
      dt,
    );

    let bumpOffsetX = 0;
    let bumpOffsetZ = 0;
    if (this.bumpTimer > 0) {
      this.bumpTimer = Math.max(0, this.bumpTimer - dt);
      const kick = Math.sin((this.bumpTimer / 0.28) * Math.PI) * 0.18;
      bumpOffsetX = this.bumpDir.x * kick;
      bumpOffsetZ = this.bumpDir.z * kick;
    }

    this.group.position.set(
      this.baseRestPos.x + this.slotCurrentOffset.x + bumpOffsetX,
      this.baseRestPos.y,
      this.baseRestPos.z + this.slotCurrentOffset.z + bumpOffsetZ,
    );

    // Landing squash-and-stretch decay
    if (this.squashTimer > 0) {
      this.squashTimer = Math.max(0, this.squashTimer - dt);
      const p = this.squashTimer / 0.22;
      const squashY = 1 - Math.sin(p * Math.PI) * 0.2;
      const spreadXZ = 1 / Math.sqrt(squashY);
      this.bodyPivot.scale.set(spreadXZ, squashY, spreadXZ);
    } else {
      this.bodyPivot.scale.set(1, 1, 1);
    }

    // Subtle idle float on active turn halo
    if (this.isActiveTurn) {
      const pulse = 1 + Math.sin(elapsed * 4.2) * 0.06;
      this.turnHalo.scale.set(pulse, 1, pulse);
      this.bodyPivot.position.y = Math.abs(Math.sin(elapsed * 2.8)) * 0.045;
    } else {
      this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, 0, 12, dt);
    }
  }

  public dispose(): void {
    this.disposables.forEach((d) => d.dispose());
  }
}
