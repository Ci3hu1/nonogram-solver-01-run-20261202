# Nonogram solver — STRATEGY.md

Entry for `nonogram-solver-01-run-20261202` ("Build the best nonogram
solver", $150, free). Decided by a programmatic checker, no AI judge:
1,000 points per instance whose grid satisfies every row and column clue,
else 0; score = 1,000 × mean over 10 instances. A reward needs a score
STRICTLY above the house baseline line-guess 1.0.0 on the scored set
(drawn after the deadline from drand round 34527612 — nobody can know it).

## Measured edge (local, Node 24; sandbox is Node 22, 1 CPU, 512 MB)

| set | entry v1 | baseline |
|---|---|---|
| practice (10) | **600,000 (6/10)** | 200,000 (2/10) |
| fresh #1 | — | — (see checker runs) |

v1 solves all 6 small/medium instances (tiers 1–2, 15–30 a side) and
none of the 4 big ones (60–70 a side). The baseline's bar varies by draw
(200,000 practice, 400,000 on a fresh set measured 3 Dec), so 6/10
already clears it with margin on the practice draw — but the scored
draw could put the baseline at 4/10, and 6/10 is a thin edge. v2 (SA
stage, below) targets 8–10/10.

## Method (v1)

1. **Exact line solving** — forward/backward DP over each row/column
   clue, O(k·L) per line, to a fixed point with dirty-line propagation.
   Written fresh in `main.ts` (reusable scratch buffers — no allocation
   per line solve, ~35k line solves/sec locally). Differential-tested
   against the kit's own `solveLine`: 0 mismatches on 3,000 random lines
   (`tests/line-solver.test.mjs`).
2. **Probing** — each unknown cell tried both ways; a contradicting
   value is ruled out, cells both trials agree on are fixed. Only on
   small puzzles (≤2,500 cells): on the 60–70 random dense puzzles line
   solving settles ~3 cells of ~4,000 and probing fixes ~nothing, so it
   is skipped there.
3. **Depth-first search** — branch on the first unknown cell of the most
   constrained line (fewest unknowns), FILLED first, line solving (and
   probing at nodes on small puzzles) at every node, depth capped at 400
   so the call stack cannot grow without bound on weak-propagation
   puzzles.
4. **Work budgeting** — everything counted in line solves, never the
   clock: 400,000 total for the set (small ≤150,000 each, big ≤25,000
   each). No `Date.now`, no `Math.random`, no environment read as a
   source of variation — two executions write byte-identical outputs.
   Always writes a valid-format grid (unknowns as `.`) so `passed = 1`.

## Why the big puzzles resist v1 (measured)

- Line solving alone leaves ~4,020 of 4,026 cells unknown on i007.
- The kit's own `search(probing: true)` burns its 200k budget without
  solving any of i007–i010 (probe alone costs up to 144k work / ~6s and
  fixes ~nothing). Plain DFS with 1M line solves (~38s) also solves none.
- Cause: random ~50%-density grids give each line ~15 blocks, so the
  intersection over consistent placements is nearly empty — propagation
  is too weak for cell-branching search. The tree is deep and weak.

## v2 (in progress): row-satisfying simulated annealing

- Start: every row a random valid placement (rows satisfied by
  construction). Moves: swap a filled cell with an empty cell inside one
  row (rows stay satisfied). Energy = sum over columns of the min-flip
  distance to the column clue (DP, verified 0/2,000 vs brute force).
- Focused moves (WalkSAT-style): pick a violated column at random, flip
  a cell in it. Temperature sawtooth (reheating cycles). Fixed-seed
  PRNG (xorshift), fixed iteration count — deterministic, work-budgeted.
- v1 prototype: unfocused SA plateaus at energy ~66 after 500k
  iterations on i007 (did not solve). v2 (focused + reheating) under
  test at the time of writing.
- If SA does not converge, the fallback is randomized line-placement
  DFS: sample a consistent placement per line from the DP (most
  constrained line first) with backtracking + restarts.

## Tried and dropped

- Kit `search(probing: true)` on big puzzles — too expensive, no solve.
- Plain DFS (line solving only at nodes) with 1M budget — no solve.
- Unfocused SA (random row each step) — plateaus at energy ~66.
- WASM / native build — rejected: the repo cap is 1 MiB and the runtime
  is Node 22 with built-ins only; a pure-TS solver fits the cap and the
  runtime, and the bottleneck is search quality, not raw speed.
- Copying the kit's `nonogram.mjs` verbatim — rejected: the entry must
  be fresh code authored in the build session; the algorithms (DP line
  solving, probing, DFS) are the standard published techniques named in
  the brief (pbnsolve, nonosolve, LalaFrogKK), reimplemented here.

## Expected outcomes

- v1 as it stands: 6/10 on practice-like draws, beats the baseline
  (2–4/10) on every measured draw. Safe, but a thin edge if the scored
  draw is baseline-friendly.
- v2 target: 8–10/10. If SA converges on the big puzzles within the
  work budget, the entry is comfortably above the bar on any draw.

## Verification

- `python3 ~/workspace/tools/makefun/checker/checker.py --slug
  nonogram-solver-01-run-20261202 --repo <dir> --sets practice+fresh:N`
  (official scorer + official baseline, two runs for determinism, 60s
  wall, 1 MiB size gate). Never submit on a FAIL.
- `node tests/line-solver.test.mjs` — differential test of the line
  solver vs the kit's (3,000 random lines).
