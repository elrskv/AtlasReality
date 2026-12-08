// Soft, inertial camera: orbit around a target with angular velocity and damping, smooth zoom,
// smooth flight of the target to a chosen star, and a slow drift when nobody touches it.
import * as THREE from 'three/webgpu';

export class InertialCamera {
  readonly target = new THREE.Vector3();
  private goal = new THREE.Vector3();
  private targetVel = new THREE.Vector3();
  yaw = 0.6;
  pitch = 0.18;
  distance = 70;
  private goalDistance = 70;
  private vYaw = 0;
  private vPitch = 0;
  private idle = 0;
  private drag: { id: number; x: number; y: number }[] = [];
  private pinch0 = 0;
  private moved = 0;
  drift = true;
  onTap: ((x: number, y: number) => void) | null = null;
  onHover: ((x: number, y: number) => void) | null = null;

  constructor(private camera: THREE.PerspectiveCamera, private el: HTMLElement) {
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointercancel', (e) => this.up(e));
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.goalDistance = THREE.MathUtils.clamp(this.goalDistance * Math.exp(e.deltaY * 0.0012), 14, 420);
      this.idle = 0;
    }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  flyTo(p: THREE.Vector3, distance?: number) {
    this.goal.copy(p);
    if (distance) this.goalDistance = distance;
    this.idle = 0;
  }

  private down(e: PointerEvent) {
    this.el.setPointerCapture(e.pointerId);
    this.drag.push({ id: e.pointerId, x: e.clientX, y: e.clientY });
    this.el.classList.add('dragging');
    this.moved = 0;
    if (this.drag.length === 2) this.pinch0 = this.pinchLen();
    this.idle = 0;
  }

  private move(e: PointerEvent) {
    const d = this.drag.find((p) => p.id === e.pointerId);
    if (!d) { this.onHover?.(e.clientX, e.clientY); return; }
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    d.x = e.clientX; d.y = e.clientY;
    this.moved += Math.abs(dx) + Math.abs(dy);
    if (this.drag.length === 1) {
      // Velocity, not position: the sky keeps turning after release and slows down by itself.
      this.vYaw += -dx * 0.0028;
      this.vPitch += dy * 0.0022;
    } else if (this.drag.length === 2) {
      const len = this.pinchLen();
      if (this.pinch0 > 0) this.goalDistance = THREE.MathUtils.clamp(this.goalDistance * this.pinch0 / len, 14, 420);
      this.pinch0 = len;
    }
    this.idle = 0;
  }

  private up(e: PointerEvent) {
    const wasTap = this.drag.length === 1 && this.moved < 6;
    this.drag = this.drag.filter((p) => p.id !== e.pointerId);
    if (this.drag.length === 0) this.el.classList.remove('dragging');
    this.pinch0 = this.drag.length === 2 ? this.pinchLen() : 0;
    if (wasTap) this.onTap?.(e.clientX, e.clientY);
  }

  private pinchLen() {
    const [a, b] = this.drag;
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  update(dt: number) {
    dt = Math.min(dt, 0.05);
    this.idle += dt;
    // Idle drift: after a few seconds without input the sky turns slowly by itself.
    if (this.drift && this.idle > 6 && this.drag.length === 0) this.vYaw += (0.0006 - this.vYaw) * (1 - Math.exp(-dt * 0.4));
    const damping = Math.exp(-dt * (this.drag.length ? 14 : 2.6));
    this.yaw += this.vYaw * dt * 60;
    this.pitch = THREE.MathUtils.clamp(this.pitch + this.vPitch * dt * 60, -1.2, 1.2);
    this.vYaw *= damping;
    this.vPitch *= damping;
    // Critically damped spring for the target; exponential approach for the distance.
    const k = 5.5;
    const acc = this.goal.clone().sub(this.target).multiplyScalar(k * k).sub(this.targetVel.clone().multiplyScalar(2 * k));
    this.targetVel.addScaledVector(acc, dt);
    this.target.addScaledVector(this.targetVel, dt);
    this.distance += (this.goalDistance - this.distance) * (1 - Math.exp(-dt * 4));

    const cp = Math.cos(this.pitch);
    this.camera.position.set(
      this.target.x + this.distance * cp * Math.sin(this.yaw),
      this.target.y + this.distance * Math.sin(this.pitch),
      this.target.z + this.distance * cp * Math.cos(this.yaw),
    );
    this.camera.lookAt(this.target);
  }

  /** Scripted tour for the benchmark: one full turn with a zoom in and out. */
  tour(t: number, duration: number) {
    const f = t / duration;
    this.vYaw = 0; this.vPitch = 0;
    this.yaw = 0.6 + f * Math.PI * 2;
    this.pitch = 0.18 + Math.sin(f * Math.PI * 2) * 0.25;
    this.goalDistance = 60 + Math.sin(f * Math.PI * 4) * 30;
    this.idle = 0;
  }
}
