# Enemy AI findings (Solver)

Reproduce: `VITEST=1 ENEMY_AI_EVAL=1 npx vite-node tools/enemy-ai/evaluate.ts <seed> <count>`
(`VITEST=1` stops quizer.ts from rewriting scenarios.json on import.)

Method: `evaluate.ts` drives the real `updateEnemyMovement` (core unmodified) so that the
enemy arrives at the scenario tile and the game's own `chooseDirection` /
`computeTargetTile` pick the next direction. "Moves away" = BFS walking distance to Kiro
(tunnels included) is larger after that move. "Avoidable" = moves away although the
shortest-path move (under the same no-reverse rule) would have closed in.
Numbers: seed 7, 3300 scenarios, 2143 measurable chase-mode, Kiro-tangible cases
(seed 1/1100 gives the same picture: 47.0% / 21.9%). 105 tunnel-tile scenarios and 10 on
ghost-pellet tiles are not measurable with this driver.

## Headline

| | share of chase moves |
|---|---|
| game moves away from Kiro | **45.3%** |
| ...of which avoidable | **19.1%** |
| ...of which forced by no-reverse (oracle also moves away) | 26.2% |

Per personality (moves away / avoidable): blinky 45.0/14.1, pinky 47.7/19.4,
inky 46.0/18.7, clyde 44.2/21.3. By tag: junction 52.6/30.9, facing-away 98.7/0.0,
wrap 76/67 (seed 1), dist-far 47.8/36.3, corridor-chase 17.2/17.2.
Caveat: Quizer deliberately over-samples `facing-away` and `junction`, so the absolute
rates overstate a typical play session; the ranking of causes is what matters.

## Root causes, ranked (counts of away-moves, seed 7)

1. **No-reverse rule, 557 (26.0% of all chase moves; 57% of away-moves).** An enemy
   facing away from Kiro must keep going until it finds a loop. Extra path cost vs. an
   unconstrained walk: mean 1.85 steps overall, **8.2 steps (max 28)** in `facing-away`
   cases. The only reversal is on chase/scatter mode change (`updateChaseScatterPhase`),
   so a facing-away enemy looks like it "runs away". Not a bug against classic rules,
   but dominates what the player sees. Lever: allow a reversal when the path-distance
   gain is large (e.g. forward shortest path exceeds reverse path by >= 4), or at most
   once per N tiles.
2. **Euclidean greedy vs path distance, 144 (6.7%; 15% of away-moves).** Target is Kiro's
   tile itself yet `chooseDirection` picks the neighbour with the smallest straight-line
   distance, which walks into walls' shadow / dead ends. Ablation: forcing every
   personality to target Kiro's tile still gives 39.2% away vs 26.2% for the BFS
   oracle, so ~13 points are due to this alone. Biggest avoidable cause for Blinky and
   in `junction` (30.9% avoidable) and `dist-far` (36.3%) cases. Fix: replace the
   Euclid score in `chooseDirection` by BFS path distance from each candidate
   neighbour to the target (one BFS from the target tile per decision, 28x31 grid).
3. **Clyde retreat, 115 (5.4%; 12% of away-moves).** Inside 8 tiles (Euclidean) Clyde
   targets his bottom-left corner, i.e. by design runs away exactly when close
   (`clyde-within-8`: 50.3% away vs 37.4% beyond 8). Also uses Euclid for the threshold,
   so across a wall he "retreats" while 20 path-steps away. Fix: use path distance
   for the threshold and either drop the retreat in chase mode or retreat only for a
   short time.
4. **Target tile is a wall or off-grid, 82 (3.8%).** Pinky (Kiro + 4 ahead) and Inky
   (2*pivot - Blinky) targets are not clamped or snapped; if the tile is a wall the
   greedy rule just minimizes Euclid to a point the enemy cannot reach, often pulling
   it to the wrong side of a wall. Fix: snap to the nearest passable tile (see
   `nearestPassable`, `aheadOf` in solver.ts) before scoring.
5. **Target displaced by personality, 66 (3.1%).** Pinky/Inky intentionally aim ahead of
   or beside Kiro; when they are close, aiming ahead means moving away. Fix: below
   about 6 path-steps from Kiro switch to a direct chase (`intendedGoal` in solver.ts
   does this; `near` rule).
6. **Scatter phases (no per-move rate; time-based).** Level 1 table is scatter 7s,
   chase 20s, scatter 7s, chase 20s, scatter 5s, chase 20s, scatter 5s, chase forever:
   24s of the first 84s are scatter, during which enemies go to fixed corners.
   The oracle matches the game's scatter move 77-80% of the time (Euclid again).
   Each switch flips the direction (`reverseDirection`), producing a visible U-turn
   that looks like running away. Suggest shortening scatter (e.g. 3-4s) or scaling it
   down with level (already -0.5s/level, floored at 2s).
7. **Kiro ghost mode ignored (172 / 562 cases).** Game keeps targeting Kiro's tile
   although Kiro is intangible and collisions are off (`CollisionSystem` returns early);
   its moves raise distance 40% of the time, and Kiro may sit inside a wall tile, so
   the target is a wall (cause 4). Fix: while `ghostModeTimer > 0` target the nearest
   enemy-passable tile to Kiro (wrapping, like Kiro's push-out) or hold position.
8. **`isPassableForEnemy` omits `ghost-pellet`.** Enemies treat ghost-pellet tiles as
   walls (only 2 per maze), though Kiro can walk on them. Kiro standing on one gives an
   unreachable target (7 of 2143 away-moves); a pellet in a corridor makes a dead end
   for enemies. Add `ghost-pellet` to the passable set.
9. **Tunnel.** Stepping onto an endpoint teleports without re-choosing a direction and
   `chooseDirection` ignores the tunnel link, so an enemy never routes through the
   tunnel to reach Kiro (BFS does). `wrap` scenarios: 76% away (seed 1), 67% avoidable.
   Fix: in the path-distance search treat the tunnel pair as an edge.

## Recommended change list for the Implementer

1. In `chooseDirection`, replace `euclideanDistSq(neighbour, target)` with BFS path
   distance (from the target outward, tunnel pair as an edge, `ghost-pellet`
   passable). Keep the no-reverse rule but allow a reversal when the best forward
   path is >= 4 steps longer than the reverse path. Expect: avoidable 19% -> ~0 for
   direct targets.
2. Snap every personality target (Pinky, Inky, Clyde corner) to the nearest passable
   tile before scoring; clamp to the grid.
3. Pinky and Inky: direct chase when path distance to Kiro <= 6.
4. Clyde: use path distance for the 8-tile test, no retreat while chasing (or short
   retreat).
5. Ghost mode: retarget to the nearest enemy-passable tile to Kiro, or hold.
6. Add `ghost-pellet` to `isPassableForEnemy`.
7. Shorten scatter phases / do not reverse on every phase flip when the enemy is within
   about 10 path-steps of Kiro.
8. Acceptance check after the change: rerun `evaluate.ts`; target "avoidable" <= 2%
   overall and `moves away` close to the forced rate (~26% on this scenario mix).

## Tool notes

- `solver.ts`: `optimalDirection(scenario)`, `directChaseDirection`, `shortestPath`
  (state BFS over tile+direction with the game's no-reverse rule), `intendedGoal`.
  Policy: blinky direct; pinky 4 tiles ahead (clamped to walkable) unless <= 10 steps away;
  inky reflect-through-pivot snapped to a passable tile, same near rule; clyde direct
  (the oracle ignores his retreat); scatter = nearest passable tile to the corner;
  ghost mode = nearest enemy-passable tile to Kiro (wrapping), "wait" = keep heading.
- Limits: tunnel-endpoint scenarios are skipped by the evaluator (the game does not
  choose a direction on teleport); the oracle assumes Kiro stands still (static
  snapshot) and ignores speed differences.
- quizer.ts side effect: importing it under `vite-node` rewrites scenarios.json
  (its CLI guard matches any vite-node run). I restored it with `42 200` after my runs.
