// Diagnostic: per-instance work breakdown for a set. Imports the entry solver.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Solver, readPuzzle } from '../main.ts';

const dir = process.argv[2];
for (const id of readdirSync(dir).sort()) {
  const p = readPuzzle(readFileSync(join(dir, id, 'puzzle.txt'), 'utf8'));
  const s = new Solver(p);
  const small = p.width * p.height <= 2500;
  const grid = new Int8Array(p.width * p.height);
  const t0 = performance.now();
  const r0 = s.lineSolve(p, grid, 1000000);
  let work = r0.work, stage = `line=${r0.status}/${r0.work}`;
  let solved = r0.status === 'solved';
  if (!solved && r0.status === 'stuck' && small) {
    const pr = s.probe(p, grid, 1000000 - work);
    work += pr.work; stage += ` probe=${pr.status}/${pr.work}`;
    solved = pr.status === 'solved';
    if (!solved && pr.status === 'stuck') {
      const sr = s.search(p, 1000000 - work, true, grid);
      work += sr.work; stage += ` search=${sr.solution ? 'SOLVED' : 'none'}/${sr.work}`;
      solved = sr.solution !== null;
    }
  }
  if (!solved && r0.status === 'stuck' && !small) {
    const sr = s.search(p, 25000 - work, false, grid);
    work += sr.work; stage += ` bigDFS=${sr.solution ? 'SOLVED' : 'none'}/${sr.work}`;
    solved = sr.solution !== null;
  }
  console.log(`${id} ${p.width}x${p.height} small=${small} solved=${solved} work=${work} ${((performance.now() - t0) / 1000).toFixed(1)}s | ${stage}`);
}
