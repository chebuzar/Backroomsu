// Dev helper: runs the autopilot on levels headlessly and prints diagnostics.
import { LEVELS } from '../src/levels/index';
import { LevelSim } from '../src/sim/LevelSim';
import { initPhysics } from '../src/sim/physics';
import { Autopilot } from '../src/sim/bot';

const ids = process.argv.slice(2);
await initPhysics();
for (const meta of LEVELS.filter((l) => !ids.length || ids.includes(l.id))) {
  const def = await meta.load();
  const sim = new LevelSim(def);
  const bot = new Autopilot();
  const ev: Record<string, number> = {};
  let steps = 0;
  const max = 120 * 60 * 6;
  const t0 = performance.now();
  let lastLog = 0;
  while (!sim.finished && steps < max) {
    sim.step(bot.next(sim));
    for (const e of sim.drainEvents()) ev[e.type] = (ev[e.type] ?? 0) + 1;
    steps++;
    if (process.env.TRACE && steps - lastLog >= 120 * 5) {
      lastLog = steps;
      const p = sim.player.pos;
      console.log(
        `  t=${(steps / 120).toFixed(0)}s node=${bot.maxNode} pos=${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)} boss=${sim.boss?.hp ?? '-'}`,
      );
    }
  }
  const p = sim.player.pos;
  console.log(
    `${meta.id}: ${sim.finished ? 'FINISHED' : 'FAILED'} in ${(steps / 120).toFixed(1)}s sim (${(performance.now() - t0).toFixed(0)}ms) maxNode=${bot.maxNode}/${def.route!.length - 1} pos=${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)} deaths=${ev.death ?? 0} hurt=${ev.hurt ?? 0} crystals=${sim.crystalCount}/${def.crystals.length}`,
  );
  sim.dispose();
}
