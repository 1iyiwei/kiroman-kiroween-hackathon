# Enemy AI harness

Tools for measuring how well enemies chase Kiro. They sit outside the game and do not ship with it.

- `quizer.ts`: the Quizer. Generates deterministic maze scenarios (seed and count) with an enemy, Kiro and the other enemies placed in tagged situations such as junctions or an enemy facing away. It writes `scenarios.json` when run directly.
- `solver.ts`: the Solver oracle. Computes walking distance by breadth-first search, with tunnels as edges, and the best move under the no-reversal rule.
- `evaluate.ts`: runs the game's real `updateEnemyMovement` on each scenario and compares the chosen move with the oracle. A move "away" increases the walking distance to Kiro. An "avoidable" away move is one where the oracle's move would have closed in.
- `FINDINGS.md`: the Solver's measurements on the old behavior, with ranked causes.
- `quizer.test.ts`, `solver.test.ts`: tests for the two tools.

## Run

```
env ENEMY_AI_EVAL=1 VITEST=1 npx vite-node tools/enemy-ai/evaluate.ts 7 3300
```

Arguments are the seed and the scenario count. `VITEST=1` stops `quizer.ts` from rewriting `scenarios.json` on import.

## Result (seed 7, 3300 scenarios)

| Share of chase moves | Before | After |
|---|---|---|
| Moves away from Kiro | 45.3% | 8.3% |
| Avoidable moves away | 19.1% | 0.8% |

After, per enemy (2166 measurable chase moves):

| Enemy | Moves away | Avoidable |
|---|---|---|
| Blinky | 10.5% | 0.0% |
| Pinky | 9.2% | 1.7% |
| Inky | 8.5% | 2.5% |
| Clyde | 6.9% | 0.1% |

Of the 180 moves away, 162 are forced by the no-reverse rule. In Kiro's ghost mode, 11.0% of enemy moves raise the distance to Kiro, down from 40.6%.

The Quizer over-samples junctions and enemies facing away, so absolute rates are higher than in normal play. Compare runs with each other, not with a play session.
