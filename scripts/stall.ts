// P0 investigation: does the hero lose speed while running straight across platform seams?
import { LEVELS } from '../src/levels/index';
import { LevelSim } from '../src/sim/LevelSim';
import { initPhysics } from '../src/sim/physics';
import { emptyInput } from '../src/sim/motor';
await initPhysics();
const def = await LEVELS[0]!.load();
const sim = new LevelSim(def);
let minSpeed = 99,
  dips = 0,
  prevZ = sim.player.pos.z;
const log: string[] = [];
for (let i = 0; i < 120 * 2.6; i++) {
  if (i % 1 === 0 && process.env.V)
    console.log(i, sim.player.pos.z.toFixed(3), (sim.player.pos.y - 0.72).toFixed(3), sim.motor.grounded);
  sim.step({ ...emptyInput(), moveZ: 1 });
  const sp = (sim.player.pos.z - prevZ) * 120;
  prevZ = sim.player.pos.z;
  if (i > 60 && sim.motor.grounded) {
    if (sp < 7.0) {
      dips++;
      log.push(
        `step ${i} z=${sim.player.pos.z.toFixed(2)} speed=${sp.toFixed(2)} vel=${sim.motor.vel.z.toFixed(2)}`,
      );
    }
    minSpeed = Math.min(minSpeed, sp);
  }
}
console.log(`grounded run: min speed ${minSpeed.toFixed(2)} m/s, dips below 7: ${dips}`);
console.log(
  log
    .filter((l) => /speed=[0-2]\./.test(l))
    .slice(0, 15)
    .join('\n'),
);
