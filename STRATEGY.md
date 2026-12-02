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
| practice | **600,000 (6/10)** | 200,000 (2/10) |
| fresh #1 (seed 71e1…) | **500,000 (5/10)** | 400,000 (4/10) |
| fresh #1b (seed 657a…) | **600,000 (6/10)** | 400,000 (4/10) |
| fresh #2 (seed 1fb4…) | **500,000 (5/10)** | 300,000 (3/10) |

v1 scores 5–6/10 on every measured draw and beats the baseline on every
set (margins +100k to +400k). The variance is tier 3 (40–50 a side):
each tier-3 puzzle is roughly a coin flip for probe+DFS — one of the two
usually solves, sometimes both, sometimes neither of the pair is the
difference between 5/10 and 6/10. The 4 big instances (60–70) never
solve in v1. The thinnest observed margin is +100k (5/10 vs baseline
4/10); a scored draw where v1 drops to 4/10 and the baseline rises to
4/10 would tie (no reward), so the edge is real but not comfortable.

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

## v2 (tried, did NOT crack the big puzzles — recorded for the next attempt)

- **Row-satisfying simulated annealing** (energy = sum of column
  min-flip distances; swaps inside rows keep rows satisfied; focused
  WalkSAT-style moves; reheating cycles; fixed-seed PRNG): plateaus at
  energy ~66–78 on i007 after 500k iterations (initial ~1,068) and never
  reaches 0. Too slow (~30 µs/iteration → 15 s per 500k) and stuck in
  local minima that single swaps cannot escape.
- **Randomized line-placement DFS** (branch on the most constrained
  line, sample one consistent placement from the DP, backtrack over
  placements): 5,000 nodes (~30 s) without solving i007. The sampled
  placements are usually wrong in ways propagation only detects many
  lines later.
- **Not yet tried (next attempt): beam search over row placements**
  (build row by row, keep the best B partial states by exact column
  partial distance — the distance DP with a don't-care suffix) and
  **marginal-guided DFS** (branch on the cell whose placement marginal
  is closest to 0/1, likeliest value first). Both attack the same root
  cause — weak propagation — from the global-consistency side rather
  than the local-search side.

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

- Checker (official scorer + official baseline, two runs for
  determinism, 60 s wall, 1 MiB size gate) — 3 Dec 2026:
  `CHECK: score 600000 (baseline 200000 on practice+fresh-1) — PASS`;
  `CHECK: score 600000 (baseline 400000 on fresh-1+fresh-2) — PASS`.
  Per-set: practice 600k/200k, fresh-1 500k/400k, fresh-1b 600k/400k,
  fresh-2 500k/300k. Runs:
  `~/workspace/tools/makefun/checker/runs/nonogram-solver-01-run-20261202-20261202-185710/`
  and `...-20261202-190141/`.
- Kit check (kit CLI, 3 Dec 2026): `"ok": true`, `"failed": []`.
  The four `submission`-status items (repo_owner, repo_created_after_open,
  commit_in_repo, duplicate_snapshot) are the expected not-yet-submitted
  state: no GitHub repo exists yet, nothing is pushed. README with the
  three live badges + repo About are still to be done at submit time
  (badges need the real repo name).
- `node tests/line-solver.test.mjs` — differential test of the line
  solver vs the kit's (3,000 random lines).
