# Implementation Plan: Kiroman Game

## Overview

Implement Kiroman as a TypeScript monorepo with a platform-agnostic Game Core and a Web Frontend (HTML5 Canvas). The core handles all game logic, state machine, AI, scoring, and theming with zero platform dependencies. The web layer handles rendering, input, and the game loop. Build incrementally: types and interfaces first, then core systems, then enemies, then web rendering, and finally wiring everything together.

## Tasks

- [x] 1. Initialize project structure, tooling, and core type definitions
  - Create the monorepo directory layout: `core/`, `web/`, `android/` (placeholder)
  - Initialize `package.json` with TypeScript, Vite (or esbuild), and fast-check as dependencies
  - Configure `tsconfig.json` with strict mode and path aliases for `@core`
  - Define all shared TypeScript types and interfaces: `Direction`, `InputEvent`, `GameSnapshot`, `EntitySnapshot`, `EnemySnapshot`, `MazeSnapshot`, `TileState`, `HUDSnapshot`, `ScoreEvent`, and `IGameCore` as specified in the design
  - Define `GameConfig` constants (`TILE_SIZE`, `MAZE_COLS`, `MAZE_ROWS`, all speed/score/timing constants)
  - _Requirements: 9.1, 9.2, 9.5_

- [x] 2. Implement the Maze Generator module
  - [x] 2.1 Implement `MazeGenerator.ts` with procedural generation
    - Define `MazeGeneratorOptions` interface (`seed`, `cols`, `rows`, `complexity`, `pelletCount`) and `MazeLayout` interface (`tiles`, `tunnelPairs`, `kiroStart`, `ghostHouseBounds`, `powerPelletPositions`, `seed`) as specified in the design
    - Implement `generateMaze(options: MazeGeneratorOptions): MazeLayout` using recursive backtracking DFS on the left half (columns 0–13) of a 28×31 grid, then mirror to the right half (columns 14–27) for bilateral symmetry
    - Seed the PRNG with the provided 32-bit integer; at game start derive the seed from `Date.now() & 0xFFFFFFFF`; accept any injected integer seed for deterministic testing
    - Apply wall-density probability `1.0 - complexity` at each DFS carve decision; compute complexity per level as `min(1.0, (level - 1) / 9)`
    - After DFS and mirroring, stamp fixed anchors unconditionally: Ghost House (`ghost-house` interior + `wall` border) at columns 12–15 rows 13–14; left tunnel exit (`empty`) at row 14 col 0; right tunnel exit (`empty`) at row 14 col 27; Kiro start (`empty`) at column 13 row 23
    - Select `pelletCount` power pellet positions from navigable tiles in the four quadrant corners, ranked by isolation (distance from nearest wall intersection); record positions in `powerPelletPositions`
    - Run post-generation flood-fill from `kiroStart`; convert any navigable tile not reached to `wall` (do not re-run DFS — single-pass correction only)
    - If flood-fill still finds isolated tiles after correction, derive a new seed (`seed ^ 0xDEADBEEF + attempt`) and retry up to 10 times before falling back to `complexity = 0.0`
    - Implement tunnel pair mapping (row-14 left-edge ↔ right-edge)
    - Implement `getMazeSnapshot()` to produce `MazeSnapshot` extended with `seed`, `kiroStart`, `ghostHouseBounds`, `powerPelletPositions`, and `tunnelPairs`
    - _Requirements: 11.1, 11.2, 11.3, 3.1, 4.1, 1.4_

  - [ ]* 2.2 Write property test for initial dot coverage (Property 6)
    - **Property 6: Initial dot coverage**
    - **Validates: Requirements 3.1**

  - [ ]* 2.3 Write unit tests for the Maze Generator
    - Verify calling `generateMaze` twice with the same seed and options produces byte-identical `tiles` arrays (seed reproducibility)
    - Verify exactly `pelletCount` power pellets exist in a freshly generated maze
    - Verify all tunnel exit tiles have a valid paired entry tile
    - Verify `getMazeSnapshot()` returns a `MazeSnapshot` with non-null `seed`, `kiroStart`, `ghostHouseBounds`, `tunnelPairs`, and `powerPelletPositions`
    - _Requirements: 11.1, 11.2, 3.1, 4.1, 1.4_

  - [ ]* 2.4 Write property test for maze connectivity (Property 22)
    - **Property 22: Maze connectivity**
    - For any valid seed and complexity in `[0.0, 1.0]`, run `generateMaze` and perform a flood-fill from `kiroStart`; assert every navigable tile (`dot`, `power-pellet`, `empty`) is reached
    - **Validates: Requirements 11.3**

  - [ ]* 2.5 Write property test for theme-geometry independence (Property 23)
    - **Property 23: Theme-geometry independence**
    - For any two distinct themes applied to the same `MazeLayout`, assert the `tiles` array is identical for both; only rendering assets differ
    - **Validates: Requirements 11.4**

- [x] 3. Implement the Kiro entity and MovementSystem
  - [x] 3.1 Implement `Kiro.ts` with `KiroState` and initialization logic
    - Initialize with 3 lives, speed from `BASE_KIRO_SPEED`, at the designated start tile
    - Implement animation frame cycling at ≥ 12 FPS equivalent timer
    - Implement `getEntitySnapshot()` to produce `EntitySnapshot` with interpolated pixel positions
    - _Requirements: 1.1, 1.3, 1.5_

  - [x] 3.2 Implement `MovementSystem.ts` for Kiro movement
    - Implement direction queuing (bounded queue of 2; newest overwrites oldest)
    - Implement tile-boundary movement with sub-tile pixel interpolation
    - Apply queued direction at tile center if the target tile is passable; otherwise continue current direction
    - Stop movement if the next tile in the current direction is a wall
    - Implement tunnel wraparound by swapping to the paired tunnel tile
    - _Requirements: 1.2, 1.4_

  - [ ]* 3.3 Write property test for direction at tile boundary (Property 1)
    - **Property 1: Direction is applied at the next tile boundary**
    - **Validates: Requirements 1.2**

  - [ ]* 3.4 Write property test for tunnel wraparound (Property 2)
    - **Property 2: Tunnel wraparound is symmetric**
    - **Validates: Requirements 1.4**

  - [ ]* 3.5 Write property tests for Kiro speed formula (Property 18)
    - **Property 18: Kiro speed coefficient follows the level formula**
    - **Validates: Requirements 7.2**

- [x] 4. Implement PacMan Enemy entities and AI personalities
  - [x] 4.1 Implement `PacManEnemy.ts` with `EnemyState` and initialization logic
    - Initialize all four enemies inside the Ghost House with their respective IDs, release timers, and mode `scatter`
    - Implement `getEnemySnapshot()` returning `EnemySnapshot` with mode and frightened timer
    - Implement the `EnemyPersonality` interface (strategy pattern with `getTargetTile`)
    - _Requirements: 2.1, 2.2_

  - [x] 4.2 Implement `EnemyPersonalities.ts` with Blinky, Pinky, Inky, and Clyde AI
    - Blinky: target = Kiro's current tile
    - Pinky: target = 4 tiles ahead of Kiro's direction
    - Inky: target = reflect Blinky's position through the point 2 tiles ahead of Kiro
    - Clyde: target = Kiro's tile in chase mode; own scatter corner only in scatter mode (updated in the enemy AI pass; originally: corner when within 8 tiles)
    - _Requirements: 2.2_

  - [x] 4.3 Extend `MovementSystem.ts` for enemy movement with greedy pathfinding
    - At each intersection, pick the move with the shortest walking (BFS) distance to the target tile; tunnels count as edges (updated in the enemy AI pass; originally Euclidean distance)
    - Exclude the tile the enemy came from, except at a dead end, when the way back is at least 4 steps shorter, or on mode change (updated; originally no reversals except on mode change)
    - Handle Ghost House exit movement along the fixed exit path
    - Implement the Chase/Scatter mode timing table (8-phase schedule from the design)
    - Implement progressive ghost release from the Ghost House per the level-dependent schedule
    - _Requirements: 2.2, 2.3, 2.4_

  - [ ]* 4.4 Write property test for exactly four enemies per level (Property 3)
    - **Property 3: Exactly four enemies per level**
    - **Validates: Requirements 2.1**

  - [ ]* 4.5 Write property test for ghost release interval non-increasing (Property 4)
    - **Property 4: Ghost release interval is non-increasing across levels**
    - **Validates: Requirements 2.3**

  - [ ]* 4.6 Write property tests for enemy speed formula (Property 17)
    - **Property 17: Enemy speed coefficient follows the level formula**
    - **Validates: Requirements 7.1**

- [x] 5. Checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Implement CollisionSystem, ScoringSystem, and FrightenedSystem
  - [x] 6.1 Implement `CollisionSystem.ts`
    - Tile-overlap detection between Kiro and each enemy after every tick
    - On overlap with frightened enemy: trigger eat sequence (award combo points, set enemy to `eaten` state)
    - On overlap with chase/scatter enemy: trigger death sequence (decrement lives, enter `dying` state, reset positions after 2 s)
    - Tile-under-Kiro detection for dot and power pellet collection
    - _Requirements: 2.5, 3.2, 3.3, 4.5_

  - [ ]* 6.2 Write property test for collision decrements lives (Property 5)
    - **Property 5: Collision with non-frightened enemy decrements lives**
    - **Validates: Requirements 2.5**

  - [ ]* 6.3 Write property test for dot collection (Property 7)
    - **Property 7: Dot collection awards correct points**
    - **Validates: Requirements 3.2**

  - [ ]* 6.4 Write property test for power pellet collection (Property 8)
    - **Property 8: Power Pellet collection awards correct points**
    - **Validates: Requirements 3.3**

  - [x] 6.5 Implement `ScoringSystem.ts`
    - Track cumulative score with combo counter reset on each new power pellet activation
    - Award combo points `[200, 400, 800, 1600]` for successive enemy eats within one activation
    - Award bonus life at first crossing of 10,000 points (flag ensures one-time award per session)
    - Emit `ScoreEvent` entries in a `pendingEvents` array on the snapshot
    - _Requirements: 3.2, 3.3, 3.5, 4.5_

  - [ ]* 6.6 Write property test for bonus life awarded exactly once (Property 9)
    - **Property 9: Bonus life is awarded exactly once per threshold crossing**
    - **Validates: Requirements 3.5**

  - [ ]* 6.7 Write property test for eat-enemy bonus doubling (Property 12)
    - **Property 12: Eat-enemy bonus points follow the doubling sequence**
    - **Validates: Requirements 4.5**

  - [x] 6.8 Implement `FrightenedSystem.ts`
    - On power pellet: set all non-eaten enemies to `frightened`, reset `frightenedTimer` to level-appropriate duration `max(2.0, 7.0 - 0.5 × (L-1))`
    - On second power pellet while active: reset all frightened timers to full duration
    - Each tick: decrement frightened timers; restore `priorMode` when timer reaches 0
    - Set speed multiplier to 0.5 on frightened entry; restore on exit
    - _Requirements: 4.2, 4.4, 4.6, 4.7_

  - [ ]* 6.9 Write property test for frightened duration formula (Property 10)
    - **Property 10: Frightened Mode duration follows the level formula**
    - **Validates: Requirements 4.2**

  - [ ]* 6.10 Write property test for frightened speed (Property 11)
    - **Property 11: Frightened enemy speed is 50% of normal**
    - **Validates: Requirements 4.4**

  - [ ]* 6.11 Write property test for prior mode restored after frightened (Property 13)
    - **Property 13: Prior mode is restored after Frightened Mode expires**
    - **Validates: Requirements 4.6**

  - [ ]* 6.12 Write property test for second pellet resetting the timer (Property 14)
    - **Property 14: Second Power Pellet resets frightened timer to full duration**
    - **Validates: Requirements 4.7**

- [x] 7. Implement Game State Machine and Level Progression
  - [x] 7.1 Implement `GameState.ts` state machine
    - Implement the discriminated union of states: `start`, `playing`, `paused`, `dying`, `level-transition`, `game-over`
    - Implement all legal transitions from the design (space to start, all-dots to level-transition, collision to dying/game-over, restart to start)
    - Track dying timer (2 s) and level-transition timer (2 s); emit overlay messages on `HUDSnapshot`
    - _Requirements: 6.1, 6.2, 6.3, 7.3_

  - [x] 7.2 Implement level progression and difficulty scaling in `GameCore.ts`
    - On level increment: call `generateMaze()` with a new seed (`Date.now() & 0xFFFFFFFF`) and the updated complexity value `min(1.0, (level - 1) / 9)` to produce a fresh procedural maze; do not restore a fixed dot/pellet layout
    - Increase enemy speed by 5% (capped at 150%), increase Kiro speed by 2% (capped at 120%), shorten ghost release timers
    - Preserve score and lives across level transitions
    - Apply progressive Chase/Scatter timing adjustments at higher levels
    - _Requirements: 7.1, 7.2, 7.4, 3.4, 11.2_

  - [ ]* 7.3 Write property test for score/lives preserved across levels (Property 19)
    - **Property 19: Score and lives are preserved across level transitions**
    - **Validates: Requirements 7.4**

  - [ ]* 7.4 Write property test for Game Over after N deaths (Property 16)
    - **Property 16: Game Over is reached after all lives are exhausted**
    - **Validates: Requirements 6.1**

  - [ ]* 7.5 Write unit tests for the state machine
    - Verify initial state is `start` with 3 lives, score 0, level 1
    - Verify death sequence: collision → `dying` → positions reset → `playing` after 2 s
    - Verify level clear: all dots collected → `level-transition` with overlay message → `playing`
    - Verify Game Over overlay message contains final score and level
    - _Requirements: 6.1, 6.2, 6.3, 7.3_

- [x] 8. Implement the Theme Registry and Halloween theme
  - [x] 8.1 Implement `ThemeRegistry.ts` with `Theme` and `ThemeAssets` interfaces
    - Implement `register()`, `getActive()`, `setActive()` (logs warning and falls back on unknown ID), `list()`
    - _Requirements: 5.1, 5.5_

  - [x] 8.2 Implement `halloween.ts` with the full Halloween asset set
    - Define sprite sheet paths/keys for Kiro (Halloween costume), four enemy normals, frightened food items (candy corn, ghost-shaped cookie, pumpkin candy, spider candy), maze tile set, dot, power pellet, and background color
    - Register as the default theme with id `'halloween'`
    - _Requirements: 5.2_

  - [x] 8.3 Implement `thanksgiving.ts` and `christmas.ts` as complete stubs
    - Pre-declare all required `ThemeAssets` keys with placeholder asset paths
    - Register both themes in `ThemeRegistry` so `setTheme('thanksgiving')` and `setTheme('christmas')` are valid without code changes
    - _Requirements: 5.3, 5.4_

  - [ ]* 8.4 Write property test for theme completeness (Property 15)
    - **Property 15: Every registered theme has all required asset slots populated**
    - **Validates: Requirements 5.3, 5.4**

  - [ ]* 8.5 Write unit tests for the Theme Registry
    - Verify `hud.theme` equals the active theme's `id`
    - Verify fallback to current theme on unknown `setTheme()` call
    - _Requirements: 5.6, 10.4_

- [x] 9. Assemble `GameCore.ts` — the public platform-agnostic API
  - Wire together all systems: `MovementSystem`, `CollisionSystem`, `ScoringSystem`, `FrightenedSystem`, state machine, `Maze`, `Kiro`, all enemies, and `ThemeRegistry`
  - Implement `sendInput(event)`: validate direction, enqueue (bounded queue of 2)
  - Implement `tick(dt)`: guard on negative dt (throw); guard on zero (no-op); dispatch by state; return `GameSnapshot`
  - Implement `reset()`: restore initial state for a new game session
  - Implement `setTheme(id)`: delegate to `ThemeRegistry`
  - Implement entity out-of-bounds clamping with debug log array on snapshot
  - Confirm zero imports of any browser/DOM/Android API across all core files
  - Export the public barrel from `core/index.ts`
  - _Requirements: 9.1, 9.2, 9.3, 9.5_

- [x] 10. Checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 11. Implement the Web Frontend — Renderer
  - [x] 11.1 Create `web/index.html` and `web/main.ts` bootstrap
    - Set up the HTML5 Canvas element with the correct aspect ratio
    - Implement canvas scaling via the `resize()` function from the design (fills viewport, maintains aspect ratio)
    - Pre-load all sprite sheets for the active theme before starting the game loop
    - Implement the `requestAnimationFrame` game loop with 100 ms dt cap
    - _Requirements: 8.1, 8.4, 8.5_

  - [x] 11.2 Implement `Renderer.ts` Canvas drawing
    - Draw in the fixed order: background → maze tiles → dots → power pellets → enemies → Kiro → HUD
    - Apply theme assets from the active `Theme` for all sprites (Kiro sprite with animation frame, enemy sprites switching between normal/food-item sheets based on mode, maze tile set, dot/pellet sprites)
    - Render `Eaten` state enemies as invisible floating eyes sprite
    - Render overlay messages (`overlayMessage` from `HUDSnapshot`) centered on the canvas
    - _Requirements: 8.1, 4.3, 5.5_

  - [x] 11.3 Implement `HUD.ts` score/lives/level/theme overlay
    - Render score updated within one rendered frame of any `ScoreEvent` in `pendingEvents`
    - Render remaining lives as a row of Kiro sprite icons
    - Render current level number and active theme name
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5_

- [x] 12. Implement the Web Frontend — InputAdapter
  - [x] 12.1 Implement `InputAdapter.ts` for keyboard input
    - Map `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`, `w`, `a`, `s`, `d` to `Direction`
    - On `keydown`, call `core.sendInput({ type: 'direction', direction: dir })`
    - _Requirements: 8.2_

  - [x] 12.2 Implement touch swipe input in `InputAdapter.ts`
    - Track `touchstart` position; on `touchend`, compute dx/dy
    - Emit direction input only when `Math.hypot(dx, dy) >= 20`
    - Map swipe geometry to direction (|dx| ≥ |dy| → left/right; |dy| > |dx| → up/down)
    - _Requirements: 8.3_

  - [ ]* 12.3 Write property test for touch swipe direction mapping (Property 20)
    - **Property 20: Touch swipe direction mapping is consistent with swipe geometry**
    - **Validates: Requirements 8.3**

  - [ ]* 12.4 Write unit tests for keyboard input mapping
    - Simulate `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`, `w`, `a`, `s`, `d` keydown events
    - Verify each produces the correct `Direction` in the core input queue
    - _Requirements: 8.2_

- [x] 13. Wire the Web Frontend to the Game Core and validate HUD
  - [x] 13.1 Connect all web modules in `main.ts`
    - Connect `InputAdapter`, `Renderer`, and `HUD` to the `GameCore` instance
    - Confirm the game loop calls `core.tick(dt)` → `renderer.draw(snapshot, theme)` → `hud.update(snapshot.hud)` each frame
    - Verify `hud.overlayMessage` renders correctly for `start`, `level-transition`, and `game-over` states
    - Verify the start-screen and game-over screen display state name and required input to proceed
    - _Requirements: 8.1, 8.5, 10.5_

  - [ ]* 13.2 Write property test for HUD snapshot reflects same-tick updates (Property 21)
    - **Property 21: HUD snapshot reflects state changes within the same tick**
    - **Validates: Requirements 10.1, 10.2, 10.3**

- [x] 14. Final Checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 15. Add ghost pellet types and configuration
  - [x] 15.1 Extend `config.ts` and `types.ts`
    - Add `GHOST_PELLET_POINTS = 50`, `GHOST_PELLET_COUNT = 2`, `GHOST_PELLET_MIN_SPACING = 8`, `GHOST_MODE_ALPHA = 0.5` to `core/config.ts`
    - Add `'ghost-pellet'` to `TileState`; add `ghostPelletPositions` to `MazeSnapshot`; add `KiroSnapshot` with `ghostMode` and `ghostModeSecondsLeft`; add `{ type: 'ghost-pellet'; points: 50 }` to `ScoreEvent`; add `ghostModeSecondsLeft` to `HUDSnapshot`
    - Update `core/index.ts` exports and any exhaustive switches on `TileState` or `ScoreEvent` so the project still compiles
    - _Requirements: 12.1, 12.5, 12.17_

  - [ ]* 15.2 Write unit tests for the new config constants
    - Extend `core/config.test.ts` to assert the ghost pellet constants and that `GHOST_PELLET_POINTS` equals `PELLET_POINTS`
    - _Requirements: 12.1, 12.5_

- [x] 16. Generate ghost pellets in the Maze Generator
  - [x] 16.1 Extend `MazeGenerator.ts`
    - Add optional `ghostPelletCount` (default `GHOST_PELLET_COUNT`) to `MazeGeneratorOptions` and `ghostPelletPositions` to `MazeLayout`
    - Implement `placeGhostPellets` after power pellet placement: seeded shuffle of `dot` tiles, accept candidates with Manhattan distance ≥ `GHOST_PELLET_MIN_SPACING` from accepted pellets, halve spacing if candidates run out, overwrite accepted tiles with `ghost-pellet`
    - Extend `isNavigable` and the flood-fill connectivity check to treat `ghost-pellet` as navigable
    - Extend `getMazeSnapshot()` with `ghostPelletPositions`
    - _Requirements: 12.1, 12.2, 12.3, 12.4_

  - [ ]* 16.2 Write property test for ghost pellet count and placement validity (Property 24)
    - **Property 24: Ghost pellet count and placement validity**
    - **Validates: Requirements 12.1, 12.2**

  - [ ]* 16.3 Write property test for ghost pellet spacing (Property 25)
    - **Property 25: Ghost pellet minimum spacing**
    - **Validates: Requirements 12.3**

  - [ ]* 16.4 Write property test for ghost pellet determinism (Property 26)
    - **Property 26: Ghost pellet placement is deterministic**
    - **Validates: Requirements 12.4**

  - [ ]* 16.5 Update existing maze unit tests
    - Update `MazeGenerator.smoke.test.ts` so dot coverage (Property 6) and connectivity (Property 22) checks account for `ghost-pellet` tiles
    - _Requirements: 12.1, 12.2_

- [x] 17. Implement ghost mode in Kiro and MovementSystem
  - [x] 17.1 Add ghost mode state to `Kiro.ts` and the shared duration helper
    - Add `ghostModeTimer` to `KiroState` (initial 0) and expose `ghostMode` and `ghostModeSecondsLeft` in the Kiro snapshot
    - Export `getPowerDuration(level)` from `FrightenedSystem.ts` and make the existing frightened activation use it
    - Add `activateGhostMode(kiro, level)` and `tickGhostMode(kiro, dt)` helpers
    - _Requirements: 12.5, 12.6, 12.7_

  - [x] 17.2 Extend `MovementSystem.ts` for ghost mode movement
    - When ghost mode is active, treat wall tiles as passable for Kiro and wrap tile coordinates with modulo on `MAZE_COLS` and `MAZE_ROWS` at all four boundaries
    - Implement `pushOutOfWall(maze, tileX, tileY)` using breadth-first search with boundary wrap, tie order up, down, left, right; fall back to `kiroStart`
    - Keep non-ghost movement unchanged
    - _Requirements: 12.8, 12.9, 12.13, 12.14_

  - [ ]* 17.3 Write property test for ghost mode duration (Property 28)
    - **Property 28: Ghost mode duration equals frightened duration; nothing is collected in ghost mode**
    - **Validates: Requirements 12.6, 12.7**

  - [ ]* 17.4 Write property test for wall movement (Property 31)
    - **Property 31: Ghost mode permits wall movement**
    - **Validates: Requirements 12.8**

  - [ ]* 17.5 Write property test for boundary wrap (Property 32)
    - **Property 32: Ghost mode boundary wrap**
    - **Validates: Requirements 12.9**

  - [ ]* 17.6 Write property test for push-out (Property 33)
    - **Property 33: Push-out lands on the nearest non-wall tile**
    - **Validates: Requirements 12.13, 12.14**

- [x] 18. Integrate ghost pellets into CollisionSystem, ScoringSystem, and GameCore
  - [x] 18.1 Extend `CollisionSystem.ts` and `ScoringSystem.ts`
    - Detect `ghost-pellet` under Kiro: set `ghostPelletCollected`, emit the `ghost-pellet` score event worth 50 points
    - Add a `ghostModeActive` input and skip all enemy overlap handling (no death, no eat) when it is true
    - Include `ghost-pellet` tiles in the level-complete scan
    - Make `ScoringSystem.applyScoreEvents` handle the new event type, including the bonus life threshold check
    - _Requirements: 12.5, 12.10, 12.11, 12.16_

  - [x] 18.2 Wire ghost mode into `GameCore.ts`
    - Overwrite a collected `ghost-pellet` tile with `empty`; call `activateGhostMode` with the current level
    - Tick the ghost mode timer every `playing` tick; on expiry, if Kiro is on a wall tile, relocate with `pushOutOfWall`
    - Leave the frightened timers and combo state untouched by ghost mode
    - Clear `ghostModeTimer` on death reset, level transition, and `reset()`
    - Include `ghostPelletPositions`, `kiro.ghostMode`, `kiro.ghostModeSecondsLeft`, and `hud.ghostModeSecondsLeft` in the snapshot
    - _Requirements: 12.5, 12.6, 12.7, 12.11, 12.12, 12.13, 12.14, 12.15, 12.17_

  - [ ]* 18.3 Write property test for ghost pellet collection (Property 27)
    - **Property 27: Ghost pellet collection awards points, removes the pellet, and activates ghost mode**
    - **Validates: Requirements 12.5**

  - [ ]* 18.4 Write property test for ghost mode invulnerability (Property 29)
    - **Property 29: Ghost mode makes Kiro invulnerable**
    - **Validates: Requirements 12.10**

  - [ ]* 18.5 Write property test for disabled eating (Property 30)
    - **Property 30: Ghost mode disables eating enemies**
    - **Validates: Requirements 12.11, 12.12**

  - [ ]* 18.6 Write property test for reset paths (Property 34)
    - **Property 34: Ghost mode is cleared on reset paths**
    - **Validates: Requirements 12.15**

  - [ ]* 18.7 Write property test for level completion (Property 35)
    - **Property 35: Level completes only when ghost pellets are also consumed**
    - **Validates: Requirements 12.16**

  - [ ]* 18.8 Write property test for snapshot consistency (Property 36)
    - **Property 36: Ghost pellet snapshot round trip**
    - **Validates: Requirements 12.17**

  - [ ]* 18.9 Write unit tests for ghost mode scenarios
    - Eat a ghost pellet then a power pellet: frightened timers run, enemy overlap changes nothing
    - Ghost mode expiry inside a wall in a hand-built maze moves Kiro to the known nearest open tile
    - Eating a second ghost pellet restarts the timer
    - Extend `GameState.test.ts` and `FrightenedSystem.test.ts` as needed
    - _Requirements: 12.7, 12.11, 12.12, 12.14_

- [x] 19. Checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 20. Add ghost pellet theme assets
  - [x] 20.1 Extend `ThemeRegistry.ts` and the three theme files
    - Add `ghostPelletSprite: string` to `ThemeAssets`
    - Add placeholder paths in `halloween.ts`, `thanksgiving.ts`, and `christmas.ts` (for example `assets/halloween/ghost-pellet.png`)
    - _Requirements: 12.18_

  - [ ]* 20.2 Extend theme completeness property test (Property 15)
    - **Property 15: Every registered theme has all required asset slots populated** (now includes `ghostPelletSprite`)
    - **Validates: Requirements 12.18**

- [x] 21. Render ghost pellets, ghost mode Kiro, and HUD indicator
  - [x] 21.1 Extend `Renderer.ts`
    - Draw ghost pellets after power pellets using `ghostPelletSprite`; when the sprite is not loaded, draw a placeholder ghost-shaped glyph in a color distinct from dots and power pellets
    - Draw Kiro with `globalAlpha = GHOST_MODE_ALPHA` while `kiro.ghostMode` is true, and restore alpha afterward
    - Include the ghost pellet sprite in the pre-load list in `main.ts` with a failure fallback to the placeholder
    - _Requirements: 12.19, 12.20, 12.21_

  - [x] 21.2 Extend `HUD.ts`
    - Show the remaining ghost mode seconds (one decimal place) while `ghostModeSecondsLeft > 0`; hide it otherwise
    - _Requirements: 12.22_

  - [ ]* 21.3 Write unit tests for rendering and HUD
    - Mock canvas context: placeholder drawn when sprite missing, alpha set and restored in ghost mode
    - HUD shows the countdown only while ghost mode is active
    - _Requirements: 12.19, 12.20, 12.21, 12.22_

- [x] 22. Final checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 23. Implement crisp, DPR-aware canvas rendering
  - [x] 23.1 Add canvas sizing helpers and apply them in the web bootstrap
    - Create `web/canvasSizing.ts` with pure `computeBackingSize(cssW, cssH, dpr)` (treat non-positive or non-finite dpr as 1) and `computeFitSize`
    - In `web/main.ts`, replace the fixed `canvas.width/height` setup and the `resize()` function with `applyCanvasSize()`: set the CSS size, set the backing store to CSS size × `devicePixelRatio`, enable `imageSmoothingEnabled = true` and `imageSmoothingQuality = 'high'`; remove `ctx.imageSmoothingEnabled = false`
    - Call `applyCanvasSize()` on load, on `resize`, and on DPR change using a `matchMedia('(resolution: <dpr>dppx)')` listener that is re-armed after each change
    - Remove `image-rendering: pixelated` and `image-rendering: crisp-edges` from `web/index.html`
    - _Requirements: 13.1, 13.3, 13.4, 13.5, 13.6_

  - [ ]* 23.2 Write property test for backing store size (Property 37)
    - **Property 37: Backing store size equals CSS size times device pixel ratio**
    - **Validates: Requirements 13.1, 13.5, 13.6**

  - [x] 23.3 Update `Renderer.ts` for logical-space drawing and the sprite convention
    - Call `ctx.setTransform(s, 0, 0, s, 0, 0)` with `s = canvas.width / (MAZE_COLS × TILE_SIZE)` at the start of `draw()`; enable smoothing in the constructor
    - Add exported pure `selectFrame(index, imgWidth, imgHeight)` and use it in `drawFrame` with `naturalWidth` and `naturalHeight`
    - Add exported pure `chooseFrightenedSprite(theme, enemyId, assets)` and use the order food item sprite, frightened sheet, placeholder; keep per-slot placeholders when an asset is missing
    - Update the file header comment to describe the Sprite_Strip convention
    - Keep existing draw order and HUD overlay text coordinates in logical units
    - _Requirements: 13.2, 13.3, 13.7, 13.8, 13.9, 13.20, 13.22_

  - [ ]* 23.4 Write property test for frame selection (Property 38)
    - **Property 38: Frame selection is modular and independent of frame size**
    - **Validates: Requirements 13.7, 13.8, 13.9**

  - [ ]* 23.5 Write property test for frightened sprite precedence (Property 40)
    - **Property 40: Frightened sprite precedence**
    - **Validates: Requirements 13.20, 13.22**

- [x] 24. Implement themed neon wall rendering
  - [x] 24.1 Create `web/WallRenderer.ts` and use it from `Renderer.drawMaze`
    - Implement pure `computeWallSegments(tiles)` returning inset rounded rectangles and bridges between adjacent wall tiles, with no color input
    - Draw segments with `wallColor` fill at 25% alpha, a 2-unit stroke, and `shadowBlur` glow; reset shadow state afterward
    - When the `mazeTileSet` image is loaded, draw it clipped to wall cells at 30% alpha; when missing, draw the walls without texture
    - Replace the per-tile `fillRect` wall drawing in `Renderer.ts`
    - _Requirements: 13.18, 13.19, 13.22_

  - [ ]* 24.2 Write property test for wall geometry (Property 39)
    - **Property 39: Wall geometry is independent of the theme**
    - **Validates: Requirements 13.18, 13.19**

- [x] 25. Author the vector SVG Skins
  - [x] 25.1 Switch theme asset paths to SVG
    - Change every `.png` path to `.svg` in `core/themes/halloween.ts`, `thanksgiving.ts`, and `christmas.ts`, keeping the existing file names
    - Update comments in the theme files that mention `.png` and any Property 15 test fixtures that compare paths
    - _Requirements: 13.10_

  - [x] 25.2 Create the Halloween Skin in `web/public/assets/halloween/`
    - Write `kiro.svg` (4-frame strip, pumpkin ghost-hunter), `blinky.svg`, `pinky.svg`, `inky.svg`, `clyde.svg` (2-frame strips: pumpkin ghost, bat, sheet ghost, spider), `frightened.svg` (2 frames), `maze-tiles.svg` (1-frame cobweb texture), `dot.svg`, `power-pellet.svg`, `ghost-pellet.svg`, `candy-corn.svg`, `ghost-shaped-cookie.svg`, `pumpkin-candy.svg`, `spider-candy.svg`
    - Use 64-unit frames with `width`, `height`, and `viewBox` set per the Sprite Convention; use only shapes, gradients, and strokes (no raster images, scripts, or external references)
    - _Requirements: 13.11, 13.12, 13.13, 13.14, 13.15_

  - [x] 25.3 Create the Thanksgiving Skin in `web/public/assets/thanksgiving/`
    - Write the files named in `core/themes/thanksgiving.ts`: `kiro.svg` (turkey, 4 frames), `enemy-blinky.svg`, `enemy-pinky.svg`, `enemy-inky.svg`, `enemy-clyde.svg` (pilgrim figures, 2 frames), `enemy-frightened.svg`, `maze-tiles.svg`, `dot.svg`, `power-pellet.svg`, `ghost-pellet.svg`, `food-turkey-leg.svg`, `food-pie-slice.svg`, `food-cornucopia.svg`, `food-cranberry-sauce.svg`
    - Use the autumn palette and the same frame conventions as the Halloween Skin
    - _Requirements: 13.11, 13.12, 13.13, 13.16_

  - [x] 25.4 Create the Christmas Skin in `web/public/assets/christmas/`
    - Write the files named in `core/themes/christmas.ts`: `kiro.svg` (snowman, 4 frames), `enemy-blinky.svg`, `enemy-pinky.svg`, `enemy-inky.svg`, `enemy-clyde.svg` (elves, 2 frames), `enemy-frightened.svg`, `maze-tiles.svg`, `dot.svg`, `power-pellet.svg`, `ghost-pellet.svg`, `food-candy-cane.svg`, `food-ornament.svg`, `food-gingerbread-man.svg`, `food-snowflake.svg`
    - Use the red, green, and white palette and the same frame conventions
    - _Requirements: 13.11, 13.12, 13.13, 13.17_

  - [ ]* 25.5 Write smoke tests for the Skins
    - For each registered theme and each `ThemeAssets` path: the path ends in `.svg`, the file exists under `web/public/`, the root `width` is an integer multiple of `height` and matches the expected frame count, and the file contains no `<image`, `<script`, or external `href`
    - _Requirements: 13.10, 13.11, 13.12, 13.13_

- [x] 26. Verify asset loading and per-theme switching
  - [x] 26.1 Update `web/main.ts` and `web/HUD.ts` for preloading and theme switching
    - Cache `preloadTheme` results per theme id; keep the per-asset failure fallback that omits the image and logs a warning
    - Add `switchTheme(id)` that awaits the preload, then calls `core.setTheme`, `themeRegistry.setActive`, and `renderer.setAssets` together; keep the previous Theme rendering until the preload resolves
    - Add a `T` key handler that cycles through `themeRegistry.list()` without changing game state or maze geometry
    - Make `HUD` read the Kiro frame size from the current sprite image at draw time and take the sprite lookup from the active theme, so no HUD rebuild is needed after a switch
    - _Requirements: 13.21, 13.22, 13.23_

  - [ ]* 26.2 Write unit tests for loading and switching
    - `preloadTheme` with a stubbed `Image` that errors for one path omits that path and resolves the rest
    - `switchTheme` keeps the old assets until the preload resolves, then swaps assets and background together
    - `index.html` has no `image-rendering` declaration; `draw()` with a mock context calls `setTransform` with `canvas.width / 448`
    - _Requirements: 13.2, 13.4, 13.21, 13.22, 13.23_

- [x] 27. Document skin authoring in the README
  - [x] 27.1 Add an "Adding or replacing a skin" section to `README.md`
    - Describe the Sprite_Strip convention (square frames, width = frames × height, 64-unit authoring size) and the per-slot frame counts
    - List the asset directory `web/public/assets/<theme>/`, the file name for every slot per theme, and the steps to add a new theme (create the folder, add `core/themes/<id>.ts`, register it, check with the skin smoke test)
    - Explain that missing files fall back to placeholder shapes and that wall style comes from `wallColor`
    - _Requirements: 13.24_

- [x] 28. Final checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.
- [x] 29. Redesign Kiro and enemy skins
  - [x] 29.1 Generate Kiro ghost icon and evil Pac-Man enemy sprites for all themes with `scripts/generate-character-skins.py`
    - _Requirements: 14.1, 14.3_
  - [x] 29.2 Update `Renderer.ts`: Kiro mirrors only; enemies turn to face direction; characters drawn at 1.3× tile size
    - _Requirements: 14.2, 14.4, 14.5_
- [x] 30. Configurable maze size and game speed
  - [x] 30.1 Add maze size presets, `MazeSize`, `resolveMazeSize`, `parseMazeSize`, and `core/geometry.ts`; derive anchors from dimensions
    - _Requirements: 15.1, 15.2_
  - [x] 30.2 Web: `?size=`, viewport default, M key; `?speed=` with sub-stepped loop
    - _Requirements: 15.3, 15.4_
  - [x] 30.3 Window-proportional HUD and overlay text with fit-to-width
    - _Requirements: 15.5_
  - [x] 30.4 Tests for presets and custom sizes (`core/MazeSize.test.ts`)
    - _Requirements: 15.1, 15.2_
- [x] 31. Pause and theme switching while paused
  - [x] 31.1 Add `paused` transitions to `GameState.ts` and `pause`/`resume`/`togglePause` to `GameCore`
    - _Requirements: 16.1, 16.2, 16.3_
  - [x] 31.2 Web: P/Escape keys, Pause and Theme buttons, auto-pause on hidden tab, paused overlay hints, `?theme=`
    - _Requirements: 16.4, 16.5, 16.6_
  - [x] 31.3 Tests for pause (`core/Pause.test.ts`)
    - _Requirements: 16.1, 16.2, 16.3, 16.4_
- [x] 32. Pac-Man-style maze carving and wall outlines
  - [x] 32.1 Lattice carving, dead-end removal, loops, Ghost House ring, centre crossings, component joining, corner power pellets
    - _Requirements: 17.1, 17.2, 17.3, 17.4_
  - [x] 32.2 Replace per-tile wall boxes with `computeWallOutline` and seamless fill; darker Thanksgiving palette
    - _Requirements: 17.5_
  - [x] 32.3 Tests for wall outline geometry (`web/WallRenderer.test.ts`)
    - _Requirements: 17.5_

- [x] 33. Core game events
  - [x] 33.1 Add `GameEvent` and `GameSnapshot.events`; emit events from GameCore ticks, pause and resume
    - _Requirements: 18.1, 18.2_
  - [x] 33.2 Tests: each event appears once, in the right situations
    - _Requirements: 18.1_
- [x] 34. Synthesizer and sound profiles
  - [x] 34.1 Implement `web/audio/synth.ts` instruments
    - _Requirements: 18.3_
  - [x] 34.2 Implement `web/audio/profiles.ts` for Halloween, Thanksgiving, Christmas (music, frightened loop, SFX)
    - _Requirements: 18.4, 18.5_
- [x] 35. Audio engine and integration
  - [x] 35.1 Implement `web/audio/AudioEngine.ts` (context unlock, buses, sequencer, track selection, ghost filter, pause/resume, theme switch, mute/music settings)
    - _Requirements: 18.6, 18.7, 18.8, 18.9, 18.10_
  - [x] 35.2 Wire into `web/main.ts`: collect events across sub-steps, S/B keys, Sound button, gesture unlock
    - _Requirements: 18.10, 18.11_
  - [x] 35.3 Tests for profile data (note lists well-formed, voices of equal length) and settings persistence
    - _Requirements: 18.5, 18.10_
- [x] 36. Document audio controls in the README and check the build
  - _Requirements: 18.10_

- [x] 37. Enemy chomp animation
  - [x] 37.1 Advance enemy `animFrame` in the core (`PacManEnemy.advanceAnimTimer`, called each playing tick)
    - _Requirements: 19.2, 19.3, 19.4_
  - [x] 37.2 Regenerate enemy sprites with a 4-frame chomp (`scripts/generate-character-skins.py`)
    - _Requirements: 19.1_
  - [x] 37.3 Tests for the animation cycle, eaten enemies, and pause (`core/entities/PacManEnemy.test.ts`)
    - _Requirements: 19.2, 19.3, 19.4_

- [x] 38. Rotation and screen-fill helpers
  - [x] 38.1 Implement `web/deviceRotation.ts` (`quantizeRotation`, `perceivedDirection`, `spriteAngle`, `userFrame`, `fillMazeSize`)
    - _Requirements: 20.3, 20.4, 20.5, 20.6_
  - [x] 38.2 Unit tests for the helpers
    - _Requirements: 20.3, 20.4, 20.5, 20.6_
- [x] 39. Upright rendering
  - [x] 39.1 Renderer: view rotation for characters, pellets, eyes and overlay text; touch hints
    - _Requirements: 20.5, 20.6, 20.7_
  - [x] 39.2 HUD: single-row translucent mode, drawn in the viewer frame
    - _Requirements: 20.7_
- [x] 40. Device-mode web UI
  - [x] 40.1 `?device=1`, `?rot=`, `?size=fill`; screen-filling maze; tap to start/pause; rotated pause menu; sound key N
    - _Requirements: 20.3, 20.8, 20.9, 20.13, 20.15_
  - [x] 40.2 Back button, background pause, audio suspend (`@capacitor/app`)
    - _Requirements: 20.10, 20.11_
- [x] 41. Capacitor Android project
  - [x] 41.1 Add Capacitor 8, `capacitor.config.ts`, `android/` project, npm scripts
    - _Requirements: 20.1_
  - [x] 41.2 `MainActivity`: orientation sensor bridge, immersive full screen, keep screen on; manifest orientation lock
    - _Requirements: 20.2, 20.4, 20.12_
  - [x] 41.3 App icon from the Kiro ghost
    - _Requirements: 20.14_
- [x] 42. Verify device mode in headless Chrome at all four rotations
  - _Requirements: 20.5, 20.7, 20.9_
- [x] 43. Document the Android build in README and `android/README.md`; update the submission notes
  - _Requirements: 20.1_

- [ ] 44. Build the debug APK and test on a phone (needs JDK 21 / Android Studio)
  - Done on a Moto G Stylus 5G (Android 14, WebView 158): launch, full screen, cutout spacing, screen-filling maze (20×41), swipes, tap to start and pause, pause menu (Resume, Theme, Sound, Music), Back, background pause, rotation bridge, upright rendering at a simulated 90°, 91 fps after the rendering fix
  - Also tested on an Amazon Fire tablet (KFTUWI, Android 11): 20×31 maze, all controls as on the phone, ~30 fps (WebView canvas cap)
  - Remaining: physical rotation by hand at all four orientations; sound by ear
  - Check: rotation keeps the game running and turns characters, HUD and menu upright; swipes; tap to pause; Back; background pause; audio; cutout spacing
  - _Requirements: 20.1, 20.2, 20.4, 20.5, 20.7, 20.9, 20.10, 20.11, 20.12_
- [ ] 45. Publish to Google Play (release signing, store listing)
  - _Requirements: 20.1_

- [x] 46. Slower default pace, start-screen controls help, stuck-enemy fix
  - [x] 46.1 Set `BASE_KIRO_SPEED` and `BASE_ENEMY_SPEED` to 1.5 tiles/s
    - _Requirements: 21.1_
  - [x] 46.2 Start-screen movement and key hints (web and device mode)
    - _Requirements: 21.2_
  - [x] 46.3 Enemies re-choose a direction when blocked at a tile centre; stop at the centre after a reversal; regression test `core/systems/EnemyMovement.test.ts`
    - _Requirements: 21.3_

## Notes

- Tasks 15–22 extend the already implemented base game; they edit existing modules and add no new top-level modules
- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- The Game Core (`core/`) must have zero imports of browser, DOM, or Android APIs at all times — verify with a CI lint rule
- Property tests use `fast-check` and run a minimum of 100 iterations each
- The maze seed is exposed in `GameSnapshot.maze.seed` for full reproducibility; recording the seed lets any session be re-simulated from the same starting maze
- Placeholder maze layouts (simple open grids with walls only on the border) can be used in early rendering tasks (11, 12, 13) before the full DFS generator is implemented; swap in the real `MazeGenerator` when Task 2 is complete
- Sprite assets for Halloween theme should be sourced/created before task 11; placeholder colored rectangles can be used earlier for rendering verification
- Tasks 23–28 add crisp DPR-aware rendering, neon wall drawing, and SVG Skins (Requirement 13); they change only `web/`, the three theme files' asset paths, `web/public/assets/`, and `README.md`, not Game Core logic
- All sprites follow one convention: an SVG strip of square frames where frame size equals image height; single-frame sprites are strips with one frame
- The Android Frontend placeholder (`android/`) requires no code in this workflow; it is scaffolded in task 1

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "2.4", "2.5"] },
    { "id": 3, "tasks": ["3.1"] },
    { "id": 4, "tasks": ["3.2"] },
    { "id": 5, "tasks": ["3.3", "3.4", "3.5", "4.1"] },
    { "id": 6, "tasks": ["4.2"] },
    { "id": 7, "tasks": ["4.3"] },
    { "id": 8, "tasks": ["4.4", "4.5", "4.6"] },
    { "id": 9, "tasks": ["5"] },
    { "id": 10, "tasks": ["6.1"] },
    { "id": 11, "tasks": ["6.2", "6.3", "6.4", "6.5"] },
    { "id": 12, "tasks": ["6.6", "6.7", "6.8"] },
    { "id": 13, "tasks": ["6.9", "6.10", "6.11", "6.12"] },
    { "id": 14, "tasks": ["7.1"] },
    { "id": 15, "tasks": ["7.2"] },
    { "id": 16, "tasks": ["7.3", "7.4", "7.5"] },
    { "id": 17, "tasks": ["8.1"] },
    { "id": 18, "tasks": ["8.2", "8.3"] },
    { "id": 19, "tasks": ["8.4", "8.5"] },
    { "id": 20, "tasks": ["9"] },
    { "id": 21, "tasks": ["10"] },
    { "id": 22, "tasks": ["11.1"] },
    { "id": 23, "tasks": ["11.2", "11.3", "12.1"] },
    { "id": 24, "tasks": ["12.2"] },
    { "id": 25, "tasks": ["12.3", "12.4"] },
    { "id": 26, "tasks": ["13.1"] },
    { "id": 27, "tasks": ["13.2"] },
    { "id": 28, "tasks": ["14"] },
    { "id": 29, "tasks": ["15.1"] },
    { "id": 30, "tasks": ["15.2", "16.1", "17.1"] },
    { "id": 31, "tasks": ["16.2", "16.3", "16.4", "16.5", "17.2"] },
    { "id": 32, "tasks": ["17.3", "17.4", "17.5", "17.6", "18.1"] },
    { "id": 33, "tasks": ["18.2"] },
    { "id": 34, "tasks": ["18.3", "18.4", "18.5", "18.6", "18.7", "18.8", "18.9"] },
    { "id": 35, "tasks": ["19"] },
    { "id": 36, "tasks": ["20.1"] },
    { "id": 37, "tasks": ["20.2", "21.1", "21.2"] },
    { "id": 38, "tasks": ["21.3"] },
    { "id": 39, "tasks": ["22"] },
    { "id": 40, "tasks": ["23.1", "25.1"] },
    { "id": 41, "tasks": ["23.2", "23.3", "25.2", "25.3", "25.4"] },
    { "id": 42, "tasks": ["23.4", "23.5", "24.1", "25.5"] },
    { "id": 43, "tasks": ["24.2", "26.1"] },
    { "id": 44, "tasks": ["26.2", "27.1"] },
    { "id": 45, "tasks": ["28"] },
    { "id": 46, "tasks": ["29.1", "30.1", "31.1", "32.1"] },
    { "id": 47, "tasks": ["29.2", "30.2", "30.3", "30.4", "31.2", "31.3", "32.2", "32.3"] },
    { "id": 48, "tasks": ["33.1", "34.1"] },
    { "id": 49, "tasks": ["33.2", "34.2"] },
    { "id": 50, "tasks": ["35.1"] },
    { "id": 51, "tasks": ["35.2", "35.3"] },
    { "id": 52, "tasks": ["36"] },
    { "id": 53, "tasks": ["38.1", "41.1"] },
    { "id": 54, "tasks": ["38.2", "39.1", "39.2", "41.2", "41.3"] },
    { "id": 55, "tasks": ["40.1"] },
    { "id": 56, "tasks": ["40.2", "42"] },
    { "id": 57, "tasks": ["43"] },
    { "id": 58, "tasks": ["44"] },
    { "id": 59, "tasks": ["45"] },
    { "id": 60, "tasks": ["46.1", "46.2", "46.3"] }
  ]
}
```
