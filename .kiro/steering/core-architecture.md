---
inclusion: fileMatch
fileMatchPattern: "core/**/*.ts"
---

# Core game logic rules

`core/` is the whole game. The web and Android frontends only draw its snapshot and send input.

- No platform imports in `core/`: no DOM, no `window`, no Capacitor, no Node-only APIs.
- All maze geometry comes from the active maze size (`getActiveGeometry()`). Never hard-code 28x31 or fixed corners, tunnels or Ghost House tiles.
- Public API stays small: `sendInput`, `tick(dt)` returning a serializable snapshot, `reset`, `pause`, `resume`, `setTheme`. Add data to the snapshot or events instead of new calls.
- Use `dt` in seconds for every timer. Do not read the wall clock. Tests pin the clock so mazes are repeatable.
- Enemy steering uses path distance (BFS), not straight-line distance. Keep the BFS at tile decisions only, never per frame.
- Every new rule goes in `.kiro/specs/kiroman-game/` first (requirement, then task), then code, then a Vitest test.
- Change enemy AI only with a run of `tools/enemy-ai/evaluate.ts` before and after. Report both numbers.
