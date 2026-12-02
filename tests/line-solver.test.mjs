// Differential test: my LineSolver vs the kit's solveLine on random lines.
// Run: node tests/line-solver.test.mjs  (from the repo dir)
import { LineSolver, UNKNOWN, FILLED, EMPTY } from '../main.ts';
import { solveLine as kitSolveLine } from '/home/hatch/workspace/tools/makefun/nonogram-kit/nonogram-solver-01-run-20261202-kit/program/generator/subject/nonogram.mjs';

// Deterministic LCG (fixed seed — the test itself must be reproducible).
let seed = 123456789;
function rnd() {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}

const ls = new LineSolver(70, 30);
let checked = 0;
let mismatches = 0;
for (let t = 0; t < 3000; t++) {
  const L = 5 + Math.floor(rnd() * 65);
  // Random clue: blocks totalling <= L.
  const clue = [];
  let used = 0;
  const k = Math.floor(rnd() * 12);
  for (let j = 0; j < k; j++) {
    const len = 1 + Math.floor(rnd() * 8);
    if (used + len + (j > 0 ? 1 : 0) > L) break;
    clue.push(len);
    used += len + (j > 0 ? 1 : 0);
  }
  // Random partial line: some cells pre-set.
  const line = new Int8Array(L);
  const outMine = new Int8Array(L);
  const outKit = new Int8Array(L);
  for (let i = 0; i < L; i++) {
    const r = rnd();
    line[i] = r < 0.15 ? FILLED : r < 0.3 ? EMPTY : UNKNOWN;
  }
  const okMine = ls.solveLine(line, clue, outMine);
  const okKit = kitSolveLine(line, clue, outKit);
  checked++;
  if (okMine !== okKit) {
    mismatches++;
    if (mismatches <= 3) {
      console.log('STATUS MISMATCH', { L, clue, line: [...line], okMine, okKit });
    }
    continue;
  }
  if (okMine) {
    for (let i = 0; i < L; i++) {
      if (outMine[i] !== outKit[i]) {
        mismatches++;
        if (mismatches <= 3) {
          console.log('CELL MISMATCH', { L, clue, line: [...line], i, outMine: [...outMine], outKit: [...outKit] });
        }
        break;
      }
    }
  }
}
console.log(`line-solver differential: ${checked} lines, ${mismatches} mismatches`);
if (mismatches > 0) process.exit(1);
