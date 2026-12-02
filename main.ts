// Nonogram solver — make.fun nonogram-solver-01-run-20261202, entry v1.
//
// Method (from the brief + the named public tools' published techniques):
//   1. Exact line solving — every row/column solved by a forward/backward DP
//      over its clue, to a fixed point (the standard line solver; cf.
//      pbnsolve / nonosolve / LalaFrogKK, all named in the brief).
//   2. Probing — each unknown cell tried both ways; a value that contradicts
//      is ruled out, cells both trials agree on are fixed. Only where it is
//      cheap (small puzzles): on 60-70 random dense puzzles line solving
//      settles ~0 cells, so probing there burns the whole budget for nothing.
//   3. Depth-first search — branch on the first unknown cell of the most
//      constrained line (fewest unknowns), FILLED first, line solving (and
//      probing at nodes on small puzzles) at every node.
//   4. Work budgeting — everything is counted in line solves, never the
//      clock: one fixed total budget across the set, split per instance by
//      size. No Date.now, no Math.random, no environment read as a source
//      of variation, so two executions write byte-identical outputs.
//
// v1 scope: the small/medium instances (tiers 1-2, 15-30 a side) are solved
// by stages 1-3; the 60-70 instances get a bounded attempt and a valid
// partial grid. A stochastic stage for the big instances is the v2 step.
//
// Node 22 runs this as `node main.ts` (erasable TypeScript syntax only);
// Node built-ins only, no network, no installs.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

// Fixed work budget for the whole set, in line solves. Locally (Node 24 on
// this VM) ~25k line solves run in ~1s; the sandbox is Node 22 on 1 CPU, so
// 400k is ~16s local / ~30s worst-case sandbox — inside the 60s wall with
// margin. The budget, not the clock, is what stops the search.
const TOTAL_WORK_BUDGET = 400000;
const SMALL_MAX_CELLS = 2500; // tiers 1-2 (up to 30x30) and tier 3 (up to 50x50)
const SMALL_WORK_CAP = 150000;
const BIG_WORK_CAP = 25000;
const MAX_DFS_DEPTH = 400;

interface Puzzle {
  width: number;
  height: number;
  rows: number[][];
  cols: number[][];
}

function readPuzzle(text: string): Puzzle {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0].split(' ').map(Number);
  const clue = (l: string): number[] =>
    l.trim() === '0' ? [] : l.trim().split(/\s+/).map(Number);
  const rows = lines.slice(1, 1 + height).map(clue);
  const cols = lines.slice(1 + height, 1 + height + width).map(clue);
  return { width, height, rows, cols };
}

function gridText(puzzle: Puzzle, grid: Int8Array): string {
  const out: string[] = [];
  for (let y = 0; y < puzzle.height; y++) {
    let row = '';
    for (let x = 0; x < puzzle.width; x++) {
      row += grid[y * puzzle.width + x] === FILLED ? '#' : '.';
    }
    out.push(row);
  }
  return out.join('\n') + '\n';
}

// ---------------------------------------------------------------- line DP
// Scratch buffers, allocated once per solver and reused by every line solve:
//   fwd[j * W + i]: blocks 0..j-1 fit in the prefix [0, i)
//   bwd[j * W + i]: blocks j..k-1 fit in the suffix [i, L)
//   preEmpty/preFilled: prefix counts for O(1) range queries.
class LineSolver {
  private fwd: Uint8Array;
  private bwd: Uint8Array;
  private preEmpty: Int32Array;
  private preFilled: Int32Array;
  private fillDiff: Int32Array;

  constructor(maxLen: number, maxBlocks: number) {
    const w = maxLen + 1;
    this.fwd = new Uint8Array((maxBlocks + 1) * w);
    this.bwd = new Uint8Array((maxBlocks + 1) * w);
    this.preEmpty = new Int32Array(w);
    this.preFilled = new Int32Array(w);
    this.fillDiff = new Int32Array(w + 1);
  }

  // Solve one line exactly: write the cells every consistent arrangement
  // agrees on into `out`, return false when no arrangement fits.
  solveLine(line: Int8Array, clue: number[], out: Int8Array): boolean {
    const L = line.length;
    const k = clue.length;
    const W = L + 1;
    const { fwd, bwd, preEmpty, preFilled, fillDiff } = this;
    for (let i = 0; i < L; i++) {
      preEmpty[i + 1] = preEmpty[i] + (line[i] === EMPTY ? 1 : 0);
      preFilled[i + 1] = preFilled[i] + (line[i] === FILLED ? 1 : 0);
    }
    const noEmpty = (a: number, b: number): boolean => preEmpty[b] - preEmpty[a] === 0;
    const noFilled = (a: number, b: number): boolean => preFilled[b] - preFilled[a] === 0;

    for (let i = 0; i <= L; i++) fwd[i] = noFilled(0, i) ? 1 : 0;
    // Boundary cells the recurrences never write: fwd[j][0] is 0 for j >= 1
    // (blocks cannot fit in an empty prefix). They MUST be reset every call
    // — the scratch tables are reused across lines, and a stale 1 here
    // makes cells look empty-able that are not.
    for (let j = 1; j <= k; j++) fwd[j * W] = 0;
    for (let j = 1; j <= k; j++) {
      const len = clue[j - 1];
      const base = j * W;
      const prev = (j - 1) * W;
      for (let i = 1; i <= L; i++) {
        let ok = fwd[base + i - 1] === 1 && line[i - 1] !== FILLED;
        const s = i - len;
        if (!ok && s >= 0 && noEmpty(s, i)) {
          if (j === 1) ok = fwd[s] === 1;
          else ok = s >= 1 && line[s - 1] !== FILLED && fwd[prev + s - 1] === 1;
        }
        fwd[base + i] = ok ? 1 : 0;
      }
    }
    if (fwd[k * W + L] !== 1) return false;

    for (let i = 0; i <= L; i++) bwd[k * W + i] = noFilled(i, L) ? 1 : 0;
    // Same staleness rule for the other end: bwd[j][L] is 0 for j < k
    // (blocks remain but no cells are left).
    for (let j = 0; j < k; j++) bwd[j * W + L] = 0;
    for (let j = k - 1; j >= 0; j--) {
      const len = clue[j];
      const base = j * W;
      const next = (j + 1) * W;
      for (let i = L - 1; i >= 0; i--) {
        let ok = line[i] !== FILLED && bwd[base + i + 1] === 1;
        const e = i + len;
        if (!ok && e <= L && noEmpty(i, e)) {
          if (j === k - 1) ok = bwd[k * W + e] === 1;
          else ok = e < L && line[e] !== FILLED && bwd[next + e + 1] === 1;
        }
        bwd[base + i] = ok ? 1 : 0;
      }
    }

    // A cell can be empty iff some split (first j blocks before it, the rest
    // after it) is consistent; it can be filled iff some block placement
    // covering it is consistent. Placements are marked via a difference
    // array so each cell is touched once.
    fillDiff.fill(0, 0, L + 1);
    for (let j = 0; j < k; j++) {
      const len = clue[j];
      for (let s = 0; s + len <= L; s++) {
        if (!noEmpty(s, s + len)) continue;
        const left =
          j === 0 ? fwd[s] === 1 : s >= 1 && line[s - 1] !== FILLED && fwd[j * W + s - 1] === 1;
        if (!left) continue;
        const e = s + len;
        const right =
          j === k - 1
            ? bwd[k * W + e] === 1
            : e < L && line[e] !== FILLED && bwd[(j + 1) * W + e + 1] === 1;
        if (!right) continue;
        fillDiff[s]++;
        fillDiff[e]--;
      }
    }
    let run = 0;
    for (let c = 0; c < L; c++) {
      // The difference array must be accumulated at EVERY cell, including
      // ones already filled — skipping the accumulation desyncs `run` for
      // every cell after a filled one.
      run += fillDiff[c];
      const canFill = run > 0;
      if (line[c] === FILLED) {
        // A filled cell no consistent placement covers is a contradiction.
        if (!canFill) return false;
        out[c] = FILLED;
        continue;
      }
      let canEmpty = false;
      for (let j = 0; j <= k; j++) {
        if (fwd[j * W + c] === 1 && bwd[j * W + c + 1] === 1) {
          canEmpty = true;
          break;
        }
      }
      if (!canFill && !canEmpty) return false;
      out[c] = canFill && canEmpty ? UNKNOWN : canFill ? FILLED : EMPTY;
    }
    return true;
  }
}

// ------------------------------------------------------------ grid solving
type Status = 'solved' | 'stuck' | 'contradiction';

class Solver {
  private ls: LineSolver;
  private rowBuf: Int8Array;
  private rowOut: Int8Array;
  private colBuf: Int8Array;
  private colOut: Int8Array;

  constructor(puzzle: Puzzle) {
    const maxLen = Math.max(puzzle.width, puzzle.height);
    let maxBlocks = 0;
    for (const c of [...puzzle.rows, ...puzzle.cols]) maxBlocks = Math.max(maxBlocks, c.length);
    this.ls = new LineSolver(maxLen, maxBlocks);
    this.rowBuf = new Int8Array(puzzle.width);
    this.rowOut = new Int8Array(puzzle.width);
    this.colBuf = new Int8Array(puzzle.height);
    this.colOut = new Int8Array(puzzle.height);
  }

  // Line solving to a fixed point on `grid` (changed in place). Work is
  // counted in line solves; stops at `budget` with status 'stuck'.
  lineSolve(
    puzzle: Puzzle,
    grid: Int8Array,
    budget: number,
    dirtyRows: Uint8Array | null = null,
    dirtyCols: Uint8Array | null = null,
  ): { status: Status; work: number } {
    const { width: W, height: H, rows, cols } = puzzle;
    const rowDirty = dirtyRows ?? new Uint8Array(H).fill(1);
    const colDirty = dirtyCols ?? new Uint8Array(W).fill(1);
    let work = 0;
    for (let more = true; more; ) {
      more = false;
      for (let y = 0; y < H; y++) {
        if (!rowDirty[y]) continue;
        rowDirty[y] = 0;
        let unknown = 0;
        for (let x = 0; x < W; x++) {
          this.rowBuf[x] = grid[y * W + x];
          if (this.rowBuf[x] === UNKNOWN) unknown++;
        }
        if (unknown === 0) continue;
        if (++work > budget) return { status: 'stuck', work };
        if (!this.ls.solveLine(this.rowBuf, rows[y], this.rowOut)) {
          return { status: 'contradiction', work };
        }
        for (let x = 0; x < W; x++) {
          if (this.rowOut[x] !== this.rowBuf[x]) {
            grid[y * W + x] = this.rowOut[x];
            colDirty[x] = 1;
            more = true;
          }
        }
      }
      for (let x = 0; x < W; x++) {
        if (!colDirty[x]) continue;
        colDirty[x] = 0;
        let unknown = 0;
        for (let y = 0; y < H; y++) {
          this.colBuf[y] = grid[y * W + x];
          if (this.colBuf[y] === UNKNOWN) unknown++;
        }
        if (unknown === 0) continue;
        if (++work > budget) return { status: 'stuck', work };
        if (!this.ls.solveLine(this.colBuf, cols[x], this.colOut)) {
          return { status: 'contradiction', work };
        }
        for (let y = 0; y < H; y++) {
          if (this.colOut[y] !== this.colBuf[y]) {
            grid[y * W + x] = this.colOut[y];
            rowDirty[y] = 1;
            more = true;
          }
        }
      }
    }
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] === UNKNOWN) return { status: 'stuck', work };
    }
    return { status: this.verify(puzzle, grid) ? 'solved' : 'contradiction', work };
  }

  verify(puzzle: Puzzle, grid: Int8Array): boolean {
    const { width: W, height: H, rows, cols } = puzzle;
    const lineClue = (cells: Int8Array | number[]): number[] => {
      const out: number[] = [];
      let run = 0;
      for (const c of cells) {
        if (c === FILLED) run++;
        else if (run > 0) {
          out.push(run);
          run = 0;
        }
      }
      if (run > 0) out.push(run);
      return out;
    };
    const same = (a: number[], b: number[]): boolean =>
      a.length === b.length && a.every((v, i) => v === b[i]);
    for (let y = 0; y < H; y++) {
      if (!same(lineClue(grid.subarray(y * W, (y + 1) * W)), rows[y])) return false;
    }
    for (let x = 0; x < W; x++) {
      const col: number[] = [];
      for (let y = 0; y < H; y++) col.push(grid[y * W + x]);
      if (!same(lineClue(col), cols[x])) return false;
    }
    return true;
  }

  private trial(
    puzzle: Puzzle,
    grid: Int8Array,
    cell: number,
    value: number,
    budget: number,
  ): { grid: Int8Array; status: Status; work: number } {
    const g = grid.slice();
    g[cell] = value;
    const { width: W, height: H } = puzzle;
    const dr = new Uint8Array(H);
    const dc = new Uint8Array(W);
    dr[(cell / W) | 0] = 1;
    dc[cell % W] = 1;
    const r = this.lineSolve(puzzle, g, budget, dr, dc);
    return { grid: g, status: r.status, work: r.work };
  }

  // Probing on `grid` (changed in place): every unknown cell tried filled
  // and empty; a contradicting value is ruled out, cells both trials agree
  // on are fixed; repeats while a full pass moves something.
  probe(puzzle: Puzzle, grid: Int8Array, budget: number): { status: Status; work: number } {
    let work = 0;
    const r = this.lineSolve(puzzle, grid, budget);
    work += r.work;
    if (r.status !== 'stuck' || work > budget) return { status: r.status, work };
    for (let moved = true; moved; ) {
      moved = false;
      for (let cell = 0; cell < grid.length; cell++) {
        if (grid[cell] !== UNKNOWN) continue;
        const a = this.trial(puzzle, grid, cell, FILLED, budget - work);
        work += a.work;
        if (a.status === 'solved') {
          grid.set(a.grid);
          return { status: 'solved', work };
        }
        const b = this.trial(puzzle, grid, cell, EMPTY, budget - work);
        work += b.work;
        if (work > budget) return { status: 'stuck', work };
        if (b.status === 'solved' && a.status === 'contradiction') {
          grid.set(b.grid);
          return { status: 'solved', work };
        }
        if (a.status === 'contradiction' && b.status === 'contradiction') {
          return { status: 'contradiction', work };
        }
        let changed = false;
        if (a.status === 'contradiction') {
          grid.set(b.grid);
          changed = true;
        } else if (b.status === 'contradiction') {
          grid.set(a.grid);
          changed = true;
        } else {
          for (let i = 0; i < grid.length; i++) {
            if (grid[i] === UNKNOWN && a.grid[i] !== UNKNOWN && a.grid[i] === b.grid[i]) {
              grid[i] = a.grid[i];
              changed = true;
            }
          }
          if (changed) {
            const rr = this.lineSolve(puzzle, grid, budget - work);
            work += rr.work;
            if (rr.status !== 'stuck') return { status: rr.status, work };
          }
        }
        if (changed) moved = true;
      }
    }
    return { status: 'stuck', work };
  }

  private branchCell(puzzle: Puzzle, grid: Int8Array): number {
    const { width: W, height: H } = puzzle;
    let best = -1;
    let bestCount = Infinity;
    for (let y = 0; y < H; y++) {
      let n = 0;
      let first = -1;
      for (let x = 0; x < W; x++) {
        if (grid[y * W + x] === UNKNOWN) {
          n++;
          if (first < 0) first = y * W + x;
        }
      }
      if (n > 0 && n < bestCount) {
        bestCount = n;
        best = first;
      }
    }
    for (let x = 0; x < W; x++) {
      let n = 0;
      let first = -1;
      for (let y = 0; y < H; y++) {
        if (grid[y * W + x] === UNKNOWN) {
          n++;
          if (first < 0) first = y * W + x;
        }
      }
      if (n > 0 && n < bestCount) {
        bestCount = n;
        best = first;
      }
    }
    return best;
  }

  // Depth-first search for one solution. `useProbe`: probe at every node
  // (small puzzles only — on big random puzzles probing fixes ~nothing and
  // costs the whole budget). Depth is capped so the call stack cannot grow
  // without bound on the weak-propagation big puzzles.
  search(
    puzzle: Puzzle,
    budget: number,
    useProbe: boolean,
    start: Int8Array | null = null,
  ): { solution: Int8Array | null; work: number } {
    let work = 0;
    let out = false;
    let solution: Int8Array | null = null;
    const settle = (grid: Int8Array): Status => {
      const r = useProbe
        ? this.probe(puzzle, grid, budget - work)
        : this.lineSolve(puzzle, grid, budget - work);
      work += r.work;
      if (work > budget) out = true;
      return r.status;
    };
    const visit = (grid: Int8Array, depth: number): void => {
      if (out || solution !== null || depth > MAX_DFS_DEPTH) return;
      const status = settle(grid);
      if (out || status === 'contradiction') return;
      if (status === 'solved') {
        solution = grid;
        return;
      }
      const cell = this.branchCell(puzzle, grid);
      if (cell < 0) return;
      for (const v of [FILLED, EMPTY]) {
        const g = grid.slice();
        g[cell] = v;
        visit(g, depth + 1);
        if (out || solution !== null) return;
      }
    };
    visit(start ? start.slice() : new Int8Array(puzzle.width * puzzle.height), 0);
    return { solution, work };
  }
}

function solveInstance(puzzle: Puzzle, budget: number): { grid: Int8Array; solved: boolean; work: number } {
  const solver = new Solver(puzzle);
  const small = puzzle.width * puzzle.height <= SMALL_MAX_CELLS;
  const grid = new Int8Array(puzzle.width * puzzle.height);
  const r = solver.lineSolve(puzzle, grid, budget);
  let work = r.work;
  if (r.status === 'solved') return { grid, solved: true, work };
  if (r.status === 'contradiction') return { grid, solved: false, work };
  if (small) {
    const pr = solver.probe(puzzle, grid, budget - work);
    work += pr.work;
    if (pr.status === 'solved') return { grid, solved: true, work };
    if (pr.status === 'contradiction') return { grid, solved: false, work };
  }
  const sr = solver.search(puzzle, budget - work, small, grid);
  work += sr.work;
  if (sr.solution !== null) return { grid: sr.solution, solved: true, work };
  return { grid, solved: false, work };
}

function main(): void {
  const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const ids = readdirSync(inputDir).sort();
  let remaining = TOTAL_WORK_BUDGET;
  for (const id of ids) {
    const puzzle = readPuzzle(readFileSync(join(inputDir, id, 'puzzle.txt'), 'utf8'));
    const cells = puzzle.width * puzzle.height;
    const cap = Math.min(cells <= SMALL_MAX_CELLS ? SMALL_WORK_CAP : BIG_WORK_CAP, remaining);
    const { grid, work } = solveInstance(puzzle, Math.max(cap, 0));
    remaining = Math.max(0, remaining - work);
    mkdirSync(join(outputDir, id), { recursive: true });
    writeFileSync(join(outputDir, id, 'solution.txt'), gridText(puzzle, grid));
  }
}

export { LineSolver, Solver, readPuzzle, UNKNOWN, FILLED, EMPTY };

// Run only when invoked as the entry point (`node main.ts`); importing
// this module (tests) must not run the solver.
if (process.argv[1] !== undefined && process.argv[1].endsWith('main.ts')) {
  main();
}
