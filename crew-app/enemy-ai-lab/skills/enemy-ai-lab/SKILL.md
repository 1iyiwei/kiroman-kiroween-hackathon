---
description: Procedure for an enemy-AI improvement pass on a grid game with a platform-free core: scenarios, a shortest-path oracle, a fix, and matching docs. Use when enemies chase badly or when enemy movement code changes.
always: false
---

# Enemy AI Lab

Use this when game enemies do not chase the player well, or after any change to enemy movement.

## Layout it expects

- `core/`: game logic with no DOM or platform imports. Enemy movement lives in `core/systems/` and `core/entities/`.
- `tools/enemy-ai/`: `quizer.ts`, `solver.ts`, `evaluate.ts`, `FINDINGS.md`.
- Evaluator command: `env ENEMY_AI_EVAL=1 VITEST=1 npx vite-node tools/enemy-ai/evaluate.ts 7 3300`

## Order of work

1. **Quizer and Solver in parallel.** They own different files. Agree the scenario shape first: maze, Kiro (tile, heading, ghost mode), one enemy (personality, tile, heading, mode), other enemies, tags.
2. **Read `FINDINGS.md`.** Causes are ranked by count of moves away from the player. Expect these: the no-reverse rule, straight-line distance instead of path distance, a personality that retreats when close, targets that sit on walls, and ghost or tunnel tiles that the oracle and the game treat differently.
3. **Implementer.** Change `core/` only. Measure before and after. Add a test for every new rule.
4. **Re-measure yourself.** Do not trust a report. A gap between oracle and game that sits on one tile type is usually an out-of-date oracle, not a game bug: compare passability first.
5. **Documenter.** Last, with the measured numbers. Test counts must equal the last `npm test` output.

## Numbers to report

- Share of chase moves that raise the walking distance to the player (moves away).
- Share where a closer move existed (avoidable). Target: 2% or less overall.
- Scenarios are not a play session: the generator over-samples junctions and enemies facing away. Say so next to the numbers.

## Rules for every agent

- One owner per file. Never two writers on the same file.
- No commits from sub-agents. The coordinator or the user commits.
- A property that fails against the code is a finding. Report it with a counterexample; do not weaken the test.
