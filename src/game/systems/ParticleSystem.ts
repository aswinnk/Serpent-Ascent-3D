import * as THREE from 'three';

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotVel: THREE.Vector3;
  scale: number;
  age: number;
  life: number;
  gravity: number;
}

const MAX_PARTICLES = 240;
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

/**
 * Zero-GC pooled InstancedMesh particle system for impact dust,
 * golden ladder sparkles, serpent descent mist, and victory confetti.
 */
export class ParticleSystem {
  public readonly mesh: THREE.InstancedMesh;
  private readonly particles: Particle[] = [];
  private cursor = 0;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.OctahedronGeometry(0.11, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.45,
      emissive: 0x221a08,
      emissiveIntensity: 0.35,
    });

    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(0, -100, 0),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        rotVel: new THREE.Vector3(),
        scale: 0,
        age: 0,
        life: 1,
        gravity: 9.8,
      });
      _dummy.position.set(0, -100, 0);
      _dummy.scale.setScalar(0.0001);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
      this.mesh.setColorAt(i, _color.setHex(0xffffff));
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    scene.add(this.mesh);
  }

  public burst(
    origin: THREE.Vector3,
    count: number,
    paletteHex: number[],
    options?: {
      speedMin?: number;
      speedMax?: number;
      upwardBias?: number;
      gravity?: number;
      scale?: number;
      life?: number;
      spreadRadius?: number;
    },
  ): void {
    const speedMin = options?.speedMin ?? 1.2;
    const speedMax = options?.speedMax ?? 3.6;
    const upwardBias = options?.upwardBias ?? 2.4;
    const gravity = options?.gravity ?? 8.5;
    const baseScale = options?.scale ?? 1.0;
    const baseLife = options?.life ?? 0.75;
    const spreadRadius = options?.spreadRadius ?? 0.12;

    for (let i = 0; i < count; i++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % MAX_PARTICLES;
      const p = this.particles[idx];

      const angle = Math.random() * Math.PI * 2;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      p.active = true;
      p.pos.set(
        origin.x + Math.cos(angle) * spreadRadius * Math.random(),
        origin.y + 0.06,
        origin.z + Math.sin(angle) * spreadRadius * Math.random(),
      );
      p.vel.set(
        Math.cos(angle) * speed,
        upwardBias + Math.random() * speed * 0.8,
        Math.sin(angle) * speed,
      );
      p.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      p.rotVel.set(
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 9,
      );
      p.scale = baseScale * (0.65 + Math.random() * 0.6);
      p.age = 0;
      p.life = baseLife * (0.75 + Math.random() * 0.5);
      p.gravity = gravity;

      const hex = paletteHex[i % paletteHex.length];
      this.mesh.setColorAt(idx, _color.setHex(hex));
    }

    if (this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
    }
  }

  public update(dt: number): void {
    let anyDirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyDirty = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0.0001);
        _dummy.updateMatrix();
        this.mesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.rot.x += p.rotVel.x * dt;
      p.rot.y += p.rotVel.y * dt;
      p.rot.z += p.rotVel.z * dt;

      const t = p.age / p.life;
      const scale = p.scale * (1 - t * t);
      _dummy.position.copy(p.pos);
      _dummy.rotation.copy(p.rot);
      _dummy.scale.setScalar(Math.max(0.001, scale));
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }

    if (anyDirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
