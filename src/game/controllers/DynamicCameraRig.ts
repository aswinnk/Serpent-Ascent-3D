import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CameraMode, GamePhase } from '../types';

const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _spherical = new THREE.Spherical();
const _offset = new THREE.Vector3();

/**
 * Dynamic camera choreography rig with:
 * - Scenic orbital pan on Title Screen
 * - Auto/Dynamic mode (Overview -> Dice Cam -> Follow Pawn -> Overview)
 * - Overview, Follow Pawn, and Free Orbit presets
 * - Keyboard (WASD/QE) & Gamepad Stick/Trigger smooth camera orbit & zoom
 * - Non-fighting OrbitControls user override
 * - Decaying impact trauma camera shake
 */
export class DynamicCameraRig {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly controls: OrbitControls;

  private mode: CameraMode = CameraMode.Dynamic;
  private isSoftwareGl: boolean;
  private userOverrideTimer = 0;
  private shakeTrauma = 0;
  private shakeOffset = new THREE.Vector3();

  private readonly targetLookAt = new THREE.Vector3(0, 0.2, 0);
  private readonly currentLookAt = new THREE.Vector3(0, 0.2, 0);
  private readonly onControlStartBound: () => void;

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    isSoftwareGl: boolean,
  ) {
    this.camera = camera;
    this.isSoftwareGl = isSoftwareGl;

    this.controls = new OrbitControls(camera, domElement);
    this.controls.enableDamping = !isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = true;
    this.controls.minDistance = 6.5;
    this.controls.maxDistance = 30;
    this.controls.minPolarAngle = 0.25;
    this.controls.maxPolarAngle = Math.PI * 0.455;
    this.controls.target.set(0, 0.2, 0);

    // Initial dramatic 3/4 view over the board
    this.camera.position.set(11.5, 13.8, 15.2);
    this.controls.update();

    this.onControlStartBound = () => {
      // Yield scripted camera tracking smoothly when user drags the viewport
      this.userOverrideTimer = 3.2;
    };
    this.controls.addEventListener('start', this.onControlStartBound);
  }

  public getMode(): CameraMode {
    return this.mode;
  }

  public setMode(mode: CameraMode): void {
    this.mode = mode;
    this.userOverrideTimer = 0;
  }

  public cycleMode(): CameraMode {
    const order = [
      CameraMode.Dynamic,
      CameraMode.Overview,
      CameraMode.Follow,
      CameraMode.Free,
    ];
    const nextIdx = (order.indexOf(this.mode) + 1) % order.length;
    this.mode = order[nextIdx];
    this.userOverrideTimer = 0;
    return this.mode;
  }

  public addShake(amount: number): void {
    this.shakeTrauma = Math.min(1, this.shakeTrauma + amount);
  }

  public update(
    dt: number,
    elapsed: number,
    gamePhase: GamePhase,
    focusKind: 'overview' | 'dice' | 'pawn' | 'victory',
    focusPoint: THREE.Vector3,
    orbitX: number,
    orbitY: number,
    zoomAxis: number,
  ): void {
    // Remove previous frame's shake offset before applying damping
    this.camera.position.sub(this.shakeOffset);
    this.shakeOffset.set(0, 0, 0);

    // Manual keyboard / gamepad stick camera orbit & zoom
    const hasManualAxis =
      Math.abs(orbitX) > 0.01 || Math.abs(orbitY) > 0.01 || Math.abs(zoomAxis) > 0.01;
    if (hasManualAxis && gamePhase === GamePhase.Playing) {
      this.userOverrideTimer = Math.max(this.userOverrideTimer, 2.2);
      _offset.copy(this.camera.position).sub(this.controls.target);
      _spherical.setFromVector3(_offset);
      _spherical.theta -= orbitX * dt * 1.85;
      _spherical.phi = THREE.MathUtils.clamp(
        _spherical.phi + orbitY * dt * 1.25,
        this.controls.minPolarAngle,
        this.controls.maxPolarAngle,
      );
      _spherical.radius = THREE.MathUtils.clamp(
        _spherical.radius - zoomAxis * dt * 11,
        this.controls.minDistance,
        this.controls.maxDistance,
      );
      _offset.setFromSpherical(_spherical);
      this.camera.position.copy(this.controls.target).add(_offset);
    }

    if (this.userOverrideTimer > 0) {
      this.userOverrideTimer = Math.max(0, this.userOverrideTimer - dt);
    }

    // Determine automated camera framing when user is not actively orbiting
    const allowAutoFrame =
      gamePhase === GamePhase.Title ||
      gamePhase === GamePhase.Victory ||
      (this.mode !== CameraMode.Free && this.userOverrideTimer <= 0);

    if (allowAutoFrame) {
      if (gamePhase === GamePhase.Title) {
        // Atmospheric sunlit scenic orbit framing the board slightly to the right of the Title lockup
        const angle = elapsed * 0.14 + 0.55;
        _desiredPos.set(Math.sin(angle) * 18.8, 12.6 + Math.sin(elapsed * 0.25) * 0.6, Math.cos(angle) * 18.8);
        _desiredTarget.set(-2.2, 0.3, 0.2);
      } else if (gamePhase === GamePhase.Victory || focusKind === 'victory') {
        const angle = elapsed * 0.45;
        _desiredTarget.set(focusPoint.x, focusPoint.y + 0.6, focusPoint.z);
        _desiredPos.set(
          focusPoint.x + Math.sin(angle) * 7.2,
          focusPoint.y + 5.6,
          focusPoint.z + Math.cos(angle) * 7.2,
        );
      } else if (this.mode === CameraMode.Overview) {
        _desiredPos.set(0, 17.5, 14.8);
        _desiredTarget.set(0, 0.2, 0.6);
      } else if (this.mode === CameraMode.Follow) {
        _desiredTarget.set(focusPoint.x * 0.85, focusPoint.y + 0.45, focusPoint.z * 0.85);
        _desiredPos.set(
          focusPoint.x * 0.82 + 4.4,
          7.8,
          focusPoint.z * 0.82 + 7.2,
        );
      } else {
        // CameraMode.Dynamic — choreographs automatically to the gameplay action!
        if (focusKind === 'dice') {
          _desiredTarget.set(focusPoint.x * 0.75, focusPoint.y + 0.2, focusPoint.z * 0.75);
          _desiredPos.set(
            focusPoint.x * 0.6 + 3.6,
            9.2,
            focusPoint.z * 0.6 + 8.4,
          );
        } else if (focusKind === 'pawn') {
          _desiredTarget.set(focusPoint.x * 0.85, focusPoint.y + 0.4, focusPoint.z * 0.85);
          _desiredPos.set(
            focusPoint.x * 0.72 + 4.2,
            9.6,
            focusPoint.z * 0.72 + 8.6,
          );
        } else {
          // Balanced tactical 3/4 overview between turns
          _desiredPos.set(0.6, 15.8, 15.6);
          _desiredTarget.set(0, 0.2, 0.5);
        }
      }

      const lambda = gamePhase === GamePhase.Title ? 2.4 : 4.2;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _desiredPos.x, lambda, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _desiredPos.y, lambda, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _desiredPos.z, lambda, dt);

      this.targetLookAt.copy(_desiredTarget);
      this.currentLookAt.x = THREE.MathUtils.damp(this.controls.target.x, this.targetLookAt.x, lambda + 1, dt);
      this.currentLookAt.y = THREE.MathUtils.damp(this.controls.target.y, this.targetLookAt.y, lambda + 1, dt);
      this.currentLookAt.z = THREE.MathUtils.damp(this.controls.target.z, this.targetLookAt.z, lambda + 1, dt);
      this.controls.target.copy(this.currentLookAt);
    }

    this.controls.enabled = gamePhase === GamePhase.Playing || gamePhase === GamePhase.Victory;
    if (!this.isSoftwareGl || !allowAutoFrame) {
      this.controls.update();
    } else {
      this.camera.lookAt(this.controls.target);
    }

    // Apply decaying trauma camera shake
    if (this.shakeTrauma > 0.002) {
      const shakePower = this.shakeTrauma * this.shakeTrauma * 0.32;
      this.shakeOffset.set(
        (Math.random() * 2 - 1) * shakePower,
        (Math.random() * 2 - 1) * shakePower * 0.7,
        (Math.random() * 2 - 1) * shakePower,
      );
      this.camera.position.add(this.shakeOffset);
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.6);
    }
  }

  public dispose(): void {
    this.controls.removeEventListener('start', this.onControlStartBound);
    this.controls.dispose();
  }
}
