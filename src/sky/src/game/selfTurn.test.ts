import { describe, expect, it } from 'vitest';
import { CameraRig, type Orbit } from './camera';
import { EASE_SECONDS, QUIET_SECONDS, SelfTurn, TURN_SPEED } from './selfTurn';

const start: Orbit = { target: [10, 5, -3], distance: 100, yaw: 0, pitch: 0.3 };
const run = (rig: CameraRig, seconds: number): void => {
  for (let t = 0; t < seconds; t += 0.05) rig.update(0.05);
};
const yawOf = (rig: CameraRig): number => rig.orbit().yaw;

describe('SelfTurn', () => {
  it('stays still for 20 seconds of quiet, then starts', () => {
    const turn = new SelfTurn();
    expect(turn.advance(QUIET_SECONDS - 0.5, false)).toBe(0);
    expect(turn.speed).toBe(0);
    turn.advance(1, false);
    expect(turn.advance(0.1, false)).toBeGreaterThan(0);
  });

  it('eases in to 2π/240 rad/s and no further', () => {
    const turn = new SelfTurn();
    turn.advance(QUIET_SECONDS, false);
    const speeds: number[] = [];
    for (let t = 0; t < EASE_SECONDS + 1; t += 0.1) {
      turn.advance(0.1, false);
      speeds.push(turn.speed);
    }
    for (let i = 1; i < speeds.length; i++) expect(speeds[i] ?? 0).toBeGreaterThanOrEqual(speeds[i - 1] ?? 0);
    expect(speeds[0] ?? 1).toBeLessThan(TURN_SPEED * 0.1);
    expect(speeds.at(-1)).toBeCloseTo(TURN_SPEED, 12);
  });

  it('stops at once on a touch and counts the quiet anew', () => {
    const turn = new SelfTurn();
    turn.advance(QUIET_SECONDS + 5, false);
    expect(turn.speed).toBeCloseTo(TURN_SPEED, 12);
    turn.disturb();
    expect(turn.speed).toBe(0);
    expect(turn.advance(1, false)).toBe(0);
    expect(turn.quietSeconds).toBe(1);
  });

  it('does not count a busy time as quiet', () => {
    const turn = new SelfTurn();
    expect(turn.advance(100, true)).toBe(0);
    expect(turn.quietSeconds).toBe(0);
  });
});

describe('the camera with self-turn', () => {
  it('turns after 20 seconds of quiet, one turn in four minutes, keeping its distance to the point', () => {
    const rig = new CameraRig(start);
    run(rig, QUIET_SECONDS - 1);
    expect(yawOf(rig)).toBe(0);
    run(rig, 60);
    const before = yawOf(rig);
    expect(before).toBeGreaterThan(0);
    run(rig, 10);
    expect((yawOf(rig) - before) / 10).toBeCloseTo(TURN_SPEED, 4);
    const { eye, target } = rig;
    expect(Math.hypot(eye.x - target.x, eye.y - target.y, eye.z - target.z)).toBeCloseTo(100, 6);
    expect(target).toEqual({ x: 10, y: 5, z: -3 });
  });

  it.each([
    [
      'a touch',
      (rig: CameraRig): void => {
        rig.hold(true);
        rig.hold(false);
      },
    ],
    [
      'the wheel',
      (rig: CameraRig): void => {
        rig.dolly(0.5);
      },
    ],
    [
      'a move of the point',
      (rig: CameraRig): void => {
        rig.pan(3, 0);
      },
    ],
  ])('%s stops it at once', (_name, act) => {
    const rig = new CameraRig(start);
    run(rig, 40);
    act(rig);
    rig.update(0.05);
    const before = yawOf(rig);
    run(rig, 15);
    // Left alone, the sky would have turned 15 s at full speed (about 0.39 rad).
    expect(Math.abs(yawOf(rig) - before)).toBeLessThan(0.01);
  });

  it('a flight stops it and its goal is not pulled by the turn', () => {
    const rig = new CameraRig(start);
    run(rig, 40);
    rig.flyTo({ ...start, yaw: 0.5 });
    run(rig, 10);
    expect(yawOf(rig)).toBeCloseTo(0.5, 3);
    expect(rig.gliding).toBe(false);
  });

  it('does not turn while a hand holds the sky or a flight is on', () => {
    const rig = new CameraRig(start);
    run(rig, 40);
    rig.hold(true);
    const before = yawOf(rig);
    run(rig, 30);
    expect(yawOf(rig)).toBe(before);
    rig.hold(false);
    rig.flyTo({ ...start, yaw: 1 });
    run(rig, 1);
    expect(rig.gliding).toBe(true);
  });
});
