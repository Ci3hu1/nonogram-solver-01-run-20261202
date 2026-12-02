// Experiment: tier-3 solving strategies on the hard fresh-1 i006 (50x47)
// and practice i005/i006. Uses the entry Solver (imported from main.ts).
import { readFileSync } from 'node:fs';
import { Solver, readPuzzle } from '../main.ts';

function run(path, label) {
  const p = readPuzzle(readFileSync(path, 'utf8'));
  console.log(`--- ${label} ${p.width}x${p.height}`);
  // (a) probe full -> plain DFS
  {
    const s = new Solver(p);
    const g = new Int8Array(p.width * p.height);
    const t0 = performance.now();
    const r0 = s.lineSolve(p, g, 1000000);
    const pr = s.probe(p, g, 300000);
    let line = `A probe-full->plainDFS: line=${r0.status} probe=${pr.status}/${pr.work}`;
    if (pr.status === 'stuck') {
      const sr = s.search(p, 500000, false, g);
      line += ` dfs=${sr.solution ? 'SOLVED' : 'none'}/${sr.work}`;
    } else line += ` solved=${pr.status === 'solved'}`;
    console.log(line + ` ${((performance.now() - t0) / 1000).toFixed(1)}s`);
  }
  // (b) lineSolve -> plain DFS (no probe at all)
  {
    const s = new Solver(p);
    const g = new Int8Array(p.width * p.height);
    const t0 = performance.now();
    const r0 = s.lineSolve(p, g, 1000000);
    let line = `B plainDFS-only: line=${r0.status}`;
    if (r0.status === 'stuck') {
      const sr = s.search(p, 500000, false, g);
      line += ` dfs=${sr.solution ? 'SOLVED' : 'none'}/${sr.work}`;
    }
    console.log(line + ` ${((performance.now() - t0) / 1000).toFixed(1)}s`);
  }
  // (c) probe full -> DFS with probing at nodes (kit-style)
  {
    const s = new Solver(p);
    const g = new Int8Array(p.width * p.height);
    const t0 = performance.now();
    const r0 = s.lineSolve(p, g, 1000000);
    const pr = s.probe(p, g, 300000);
    let line = `C probe-full->probeDFS: line=${r0.status} probe=${pr.status}/${pr.work}`;
    if (pr.status === 'stuck') {
      const sr = s.search(p, 500000, true, g);
      line += ` dfs=${sr.solution ? 'SOLVED' : 'none'}/${sr.work}`;
    } else line += ` solved=${pr.status === 'solved'}`;
    console.log(line + ` ${((performance.now() - t0) / 1000).toFixed(1)}s`);
  }
}

run(process.argv[2], process.argv[3] || 'puzzle');
