// The critically damped spring the camera follows its goal with (semi-implicit Euler, per part of the pose).

/** The largest w·dt of one step; semi-implicit Euler is stable below about 0.83. */
export const SPRING_STEP = 0.5;

/** One step of `seconds`: the parts of `pose` move toward `goal`; whether every part is within `gap` and `speed`. */
export function stepSpring(
  pose: Float64Array,
  velocity: Float64Array,
  goal: Float64Array,
  w: number,
  seconds: number,
  limits: { readonly gap: number; readonly speed: number },
): boolean {
  let settled = true;
  for (let i = 0; i < pose.length; i++) {
    const gap = (pose[i] ?? 0) - (goal[i] ?? 0);
    const v = (velocity[i] ?? 0) + (-w * w * gap - 2 * w * (velocity[i] ?? 0)) * seconds;
    velocity[i] = v;
    pose[i] = (pose[i] ?? 0) + v * seconds;
    if (Math.abs(gap) > limits.gap || Math.abs(v) > limits.speed) settled = false;
  }
  return settled;
}
