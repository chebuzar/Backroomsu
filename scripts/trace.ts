import { LEVELS } from '../src/levels/index';
import { LevelSim } from '../src/sim/LevelSim';
import { initPhysics } from '../src/sim/physics';
import { Autopilot } from '../src/sim/bot';
await initPhysics();
const [id, from, to] = process.argv.slice(2);
const def = await LEVELS.find((l) => l.id === id)!.load();
console.log(
  def
    .route!.map(
      (n, i) =>
        `${i}:${n.kind}@${n.top.x.toFixed(1)},${n.top.y.toFixed(1)},${n.top.z.toFixed(1)} ${n.w}x${n.d}`,
    )
    .join('\n'),
);
const sim = new LevelSim(def);
const bot = new Autopilot();
for (let s = 0; s < 120 * Number(to); s++) {
  const inp = bot.next(sim);
  sim.step(inp);
  const ev = sim
    .drainEvents()
    .map((e) => e.type)
    .join(',');
  if (s >= 120 * Number(from) && (s % 6 === 0 || ev)) {
    const p = sim.player.pos;
    console.log(
      `${(s / 120).toFixed(2)} p=${p.x.toFixed(2)},${(p.y - 0.72).toFixed(2)},${p.z.toFixed(2)} v=${sim.motor.vel.y.toFixed(1)} g=${sim.motor.grounded} in=${inp.moveX.toFixed(1)},${inp.moveZ.toFixed(1)} j=${inp.jumpPressed ? 'J' : inp.jumpHeld ? 'h' : '-'}${inp.dashPressed ? 'D' : ''} node=${bot.maxNode} ${ev}`,
    );
  }
}
