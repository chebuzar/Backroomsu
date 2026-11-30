import { LEVELS } from '../src/levels/index';
import { initPhysics } from '../src/sim/physics';
import { checkSeams } from '../src/sim/seams';
await initPhysics();
let total = 0,
  bad = 0,
  worst = 1;
for (const l of LEVELS) {
  const r = checkSeams(await l.load());
  total += r.length;
  const b = r.filter((x) => x.minSpeedRatio < 0.9);
  bad += b.length;
  for (const x of r) worst = Math.min(worst, x.minSpeedRatio);
}
console.log(
  `NUDGE=${process.env.NUDGE ?? 'default'} seam runs: ${total}, stalls(<90% speed): ${bad}, worst ratio ${worst.toFixed(2)}`,
);
