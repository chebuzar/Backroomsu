import { describe, expect, it } from 'vitest';
import { PlayerMotor, emptyInput, type MotorInput } from '../../src/sim/motor';
import { PLAYER, SIM_DT } from '../../src/sim/constants';

const ground = { grounded: true, ice: false };
const air = { grounded: false, ice: false };
const input = (o: Partial<MotorInput> = {}): MotorInput => ({ ...emptyInput(), ...o });

/** Integrates the motor in free space starting on the ground at y=0 with a flat floor. */
function simulateJump(holdSteps: number, extra: (step: number) => Partial<MotorInput> = () => ({})) {
  const m = new PlayerMotor();
  let y = 0;
  let maxY = 0;
  let grounded = true;
  for (let i = 0; i < 400; i++) {
    const inp = input({ jumpPressed: i === 0, jumpHeld: i < holdSteps, ...extra(i) });
    m.step(SIM_DT, inp, grounded ? ground : air);
    y += m.vel.y * SIM_DT;
    if (y <= 0 && i > 2) {
      y = 0;
      grounded = true;
    } else grounded = y <= 0 && i === 0;
    maxY = Math.max(maxY, y);
  }
  return { maxY, m };
}

describe('PlayerMotor', () => {
  it('reaches the configured jump height when the button is held', () => {
    const { maxY } = simulateJump(400);
    expect(maxY).toBeGreaterThan(PLAYER.jumpHeight * 0.95);
    expect(maxY).toBeLessThan(PLAYER.jumpHeight * 1.05);
  });

  it('variable jump: a short tap jumps much lower', () => {
    const { maxY } = simulateJump(6);
    expect(maxY).toBeLessThan(PLAYER.jumpHeight * 0.6);
  });

  it('double jump adds height', () => {
    const { maxY } = simulateJump(400, (i) => (i === 40 ? { jumpPressed: true } : {}));
    expect(maxY).toBeGreaterThan(PLAYER.jumpHeight + PLAYER.doubleJumpHeight * 0.6);
  });

  it('only one double jump per air time', () => {
    const m = new PlayerMotor();
    m.step(SIM_DT, input({ jumpPressed: true, jumpHeld: true }), ground);
    for (let i = 0; i < 30; i++) m.step(SIM_DT, input({ jumpHeld: true }), air);
    const ev1 = m.step(SIM_DT, input({ jumpPressed: true, jumpHeld: true }), air);
    expect(ev1).toContain('doubleJump');
    for (let i = 0; i < 5; i++) m.step(SIM_DT, input({ jumpHeld: true }), air);
    const ev2 = m.step(SIM_DT, input({ jumpPressed: true, jumpHeld: true }), air);
    expect(ev2).not.toContain('doubleJump');
    expect(ev2).not.toContain('jump');
  });

  it('coyote time allows a jump shortly after leaving a ledge', () => {
    const m = new PlayerMotor();
    m.step(SIM_DT, input(), ground);
    for (let i = 0; i < 8; i++) m.step(SIM_DT, input(), air); // ~0.067 s
    const ev = m.step(SIM_DT, input({ jumpPressed: true, jumpHeld: true }), air);
    expect(ev).toContain('jump');
  });

  it('no coyote jump after the window expires (becomes the double jump)', () => {
    const m = new PlayerMotor();
    m.step(SIM_DT, input(), ground);
    for (let i = 0; i < 30; i++) m.step(SIM_DT, input(), air); // 0.25 s
    const ev = m.step(SIM_DT, input({ jumpPressed: true, jumpHeld: true }), air);
    expect(ev).toContain('doubleJump');
  });

  it('jump buffering: pressing just before landing still jumps', () => {
    const m = new PlayerMotor();
    m.airJumps = 0;
    m.step(SIM_DT, input({ jumpPressed: true, jumpHeld: true }), air);
    for (let i = 0; i < 6; i++) m.step(SIM_DT, input({ jumpHeld: true }), air);
    const ev = m.step(SIM_DT, input({ jumpHeld: true }), ground);
    expect(ev).toContain('jump');
  });

  it('accelerates smoothly up to run speed', () => {
    const m = new PlayerMotor();
    m.step(SIM_DT, input({ moveZ: 1 }), ground);
    expect(m.vel.z).toBeGreaterThan(0);
    expect(m.vel.z).toBeLessThan(PLAYER.runSpeed);
    for (let i = 0; i < 120; i++) m.step(SIM_DT, input({ moveZ: 1 }), ground);
    expect(m.vel.z).toBeCloseTo(PLAYER.runSpeed, 3);
  });

  it('ice is slippery: deceleration takes much longer', () => {
    const stopTime = (ice: boolean) => {
      const m = new PlayerMotor();
      for (let i = 0; i < 120; i++) m.step(SIM_DT, input({ moveZ: 1 }), { grounded: true, ice });
      let n = 0;
      while (m.vel.z > 0.05 && n < 2000) {
        m.step(SIM_DT, input(), { grounded: true, ice });
        n++;
      }
      return n;
    };
    expect(stopTime(true)).toBeGreaterThan(stopTime(false) * 4);
  });

  it('dash bursts forward without gravity and is refilled on the ground', () => {
    const m = new PlayerMotor();
    m.step(SIM_DT, input(), air);
    const ev = m.step(SIM_DT, input({ dashPressed: true, moveX: 1 }), air);
    expect(ev).toContain('dash');
    expect(m.vel.x).toBeCloseTo(PLAYER.dashSpeed);
    expect(m.vel.y).toBe(0);
    m.step(SIM_DT, input({ moveX: 1 }), air);
    expect(m.vel.y).toBe(0);
    // Second dash in the same air time is not allowed.
    for (let i = 0; i < 80; i++) m.step(SIM_DT, input(), air);
    expect(m.step(SIM_DT, input({ dashPressed: true }), air)).not.toContain('dash');
    for (let i = 0; i < 3; i++) m.step(SIM_DT, input(), ground);
    expect(m.step(SIM_DT, input({ dashPressed: true }), ground)).toContain('dash');
  });

  it('low gravity makes jumps reach the same height but float longer', () => {
    const airTime = (g: number) => {
      const m = new PlayerMotor();
      m.gravityScale = g;
      let y = 0;
      let n = 0;
      m.step(SIM_DT, input({ jumpPressed: true, jumpHeld: true }), ground);
      y += m.vel.y * SIM_DT;
      while (y > 0 && n < 2000) {
        m.step(SIM_DT, input({ jumpHeld: true }), air);
        y += m.vel.y * SIM_DT;
        n++;
      }
      return n;
    };
    expect(airTime(0.6)).toBeGreaterThan(airTime(1) * 1.2);
  });

  it('stomp bounce refreshes double jump and dash', () => {
    const m = new PlayerMotor();
    m.airJumps = 0;
    m.dashAvailable = false;
    m.bounce(12);
    expect(m.airJumps).toBe(1);
    expect(m.dashAvailable).toBe(true);
    expect(m.vel.y).toBe(12);
  });
});
