# Design Document

## Overview

Kiroman is a holiday-themed, role-reversed Pac-Man game implemented in TypeScript. The core game logic is fully platform-agnostic and separated from all rendering and input concerns. A Web Frontend (HTML5 Canvas) is the primary surface; an Android Frontend will consume the same core later. A holiday theming system (starting with Halloween) replaces all visual assets without touching game logic.

The design follows a strict two-layer architecture:

```
┌─────────────────────────────────────────────────────────┐
│                      Platform Layer                     │
│   Web Frontend (Canvas/DOM)  │  Android Frontend (future)│
│   Input adapter              │  Input adapter            │
│   Renderer                   │  Renderer                 │
└──────────────┬───────────────┴─────────────┬────────────┘
               │  Platform-agnostic API       │
               ▼                              ▼
┌─────────────────────────────────────────────────────────┐
│                       Game Core                         │
│  State machine · Entity management · AI · Collision     │
│  Scoring · Level progression · Theming registry         │
│  Zero platform imports                                  │
└─────────────────────────────────────────────────────────┘
```

---

## Architecture

### Module Structure

```
kiroman/
├── core/                        # Game Core (zero platform deps)
│   ├── GameCore.ts              # Main entry point, public API
│   ├── GameState.ts             # State machine + snapshot types
│   ├── Maze.ts                  # Grid, tile types, tunnel mapping
│   ├── entities/
│   │   ├── Kiro.ts              # Player entity
│   │   ├── PacManEnemy.ts       # Enemy entity base
│   │   └── EnemyPersonalities.ts# Blinky/Pinky/Inky/Clyde AI
│   ├── systems/
│   │   ├── MovementSystem.ts    # Direction queuing, tile-boundary movement
│   │   ├── CollisionSystem.ts   # Tile-overlap detection
│   │   ├── ScoringSystem.ts     # Points, bonus life, combo tracking
│   │   └── FrightenedSystem.ts  # Power pellet timer, speed modifiers
│   ├── themes/
│   │   ├── ThemeRegistry.ts     # Registry + Theme interface
│   │   ├── halloween.ts         # Halloween asset set
│   │   ├── thanksgiving.ts      # Thanksgiving asset set (stub)
│   │   └── christmas.ts         # Christmas asset set (stub)
│   └── index.ts                 # Public barrel export
│
├── web/                         # Web Frontend
│   ├── index.html
│   ├── main.ts                  # Bootstrap, game loop
│   ├── Renderer.ts              # Canvas drawing
│   ├── InputAdapter.ts          # Keyboard + touch → InputEvent
│   └── HUD.ts                   # Score/lives/level/theme overlay
│
└── android/                     # Android Frontend (future)
    └── (placeholder)
```

---

## Components and Interfaces

### 1. Platform-Agnostic API (`GameCore`)

The single public surface that platform layers talk to.

```typescript
// InputEvent — produced by platform adapters
export type Direction = 'up' | 'down' | 'left' | 'right';

export interface InputEvent {
  type: 'direction';
  direction: Direction;
}

// GameSnapshot — the serializable read-only view of all state
export interface GameSnapshot {
  status: 'start' | 'playing' | 'paused' | 'dying' | 'level-transition' | 'game-over';
  level: number;
  score: number;
  lives: number;
  theme: string;
  kiro: EntitySnapshot;
  enemies: EnemySnapshot[];
  maze: MazeSnapshot;
  hud: HUDSnapshot;
}

export interface EntitySnapshot {
  tileX: number;
  tileY: number;
  pixelX: number;      // sub-tile interpolated position for smooth rendering
  pixelY: number;
  direction: Direction;
  animFrame: number;
}

export interface EnemySnapshot extends EntitySnapshot {
  id: 'blinky' | 'pinky' | 'inky' | 'clyde';
  mode: 'chase' | 'scatter' | 'frightened' | 'eaten';
  frightenedSecondsLeft: number;
}

export interface MazeSnapshot {
  width: number;        // tiles
  height: number;       // tiles
  tiles: TileState[][];
  seed: number;         // seed used to generate this layout (for reproducibility)
  kiroStart: { x: number; y: number };
  ghostHouseBounds: { x: number; y: number; width: number; height: number };
  powerPelletPositions: { x: number; y: number }[];
  tunnelPairs: [{ x: number; y: number }, { x: number; y: number }][];
}

export type TileState = 'wall' | 'dot' | 'power-pellet' | 'empty' | 'ghost-house';

export interface HUDSnapshot {
  score: number;
  lives: number;
  level: number;
  theme: string;
  overlayMessage: string | null;  // e.g. "LEVEL 2", "GAME OVER", "PRESS SPACE"
}

// Main API
export interface IGameCore {
  /** Inject a player input event. Thread-safe; queued internally. */
  sendInput(event: InputEvent): void;

  /** Advance game state by dt milliseconds. Returns the new snapshot. */
  tick(dt: number): GameSnapshot;

  /** Reset to a fresh game session. */
  reset(): void;

  /** Activate a named theme. */
  setTheme(themeId: string): void;
}
```

### 2. Game State Machine

States and legal transitions:

```
start ──(space)──► playing
playing ──(all dots cleared)──► level-transition ──(2s)──► playing
playing ──(collision, lives > 0)──► dying ──(2s)──► playing
playing ──(collision, lives = 0)──► game-over
game-over ──(restart input)──► start
```

The state machine is a discriminated union. The `tick()` function dispatches on `status` and delegates to the appropriate sub-system updaters.

### 3. Maze

The maze is a 28×31 tile grid (matching classic Pac-Man proportions), procedurally generated each session using a seeded algorithm. Tile types:

| Type | Description |
|------|-------------|
| `wall` | Impassable |
| `dot` | Collectible, 10 pts |
| `power-pellet` | Collectible, 50 pts; activates Frightened Mode |
| `empty` | Navigable, nothing to collect |
| `ghost-house` | The respawn enclosure; only enemies traverse it |

Tunnel tiles are `empty` tiles at the left and right edges (row 14, columns 0 and 27) that are paired: entering one exits the other side.

#### 3a. MazeGenerator Interface

```typescript
export interface MazeGeneratorOptions {
  seed: number;        // 32-bit integer
  cols: number;        // always 28
  rows: number;        // always 31
  complexity: number;  // 0.0–1.0
  pelletCount: number;
}

export function generateMaze(options: MazeGeneratorOptions): MazeLayout;

export interface MazeLayout {
  tiles: TileType[][];
  tunnelPairs: [{ x: number; y: number }, { x: number; y: number }][];
  kiroStart: { x: number; y: number };
  ghostHouseBounds: { x: number; y: number; width: number; height: number };
  powerPelletPositions: { x: number; y: number }[];
  seed: number;
}
```

`MazeLayout` is included verbatim in every `GameSnapshot.maze`, so both the Web Frontend and the Android Frontend render from the same source of truth without independent maze state.

#### 3b. Generation Algorithm

**Algorithm**: Recursive backtracking (depth-first search) with left-right symmetry enforcement.

Only the left half of the grid (columns 0–13) is generated; the right half (columns 14–27) is mirrored horizontally. This guarantees the classic Pac-Man bilateral symmetry while keeping generation logic simple and deterministic.

**Steps**:
1. Fill the entire grid with `wall` tiles.
2. Start a DFS from the cell nearest to Kiro's start tile on the left half.
3. At each step, the DFS carves a path to a randomly chosen unvisited neighbour (using the seeded PRNG). The wall-density probability at each carve decision is `1.0 - complexity`, so at `complexity = 0.0` almost every carve succeeds (open maze) and at `complexity = 1.0` carving is suppressed more aggressively (dense walls).
4. After DFS completes, mirror the left half to the right half.
5. Stamp the fixed anchors (see §3c) over the generated grid, overwriting whatever the DFS produced in those cells.
6. Run the connectivity check (see §3d). If it fails, derive a new seed (`seed = seed ^ 0xDEADBEEF + attempt`) and restart from step 1. At most 10 attempts are made before falling back to `complexity = 0.0`.

**Seeding**: The seed is a 32-bit unsigned integer. At game start it is derived from `Date.now() & 0xFFFFFFFF`. For testing, any integer seed can be injected via `MazeGeneratorOptions`. The seed is stored in `MazeLayout.seed` and echoed in `GameSnapshot` for full reproducibility.

**Complexity formula**: `mazeComplexity = min(1.0, (level - 1) / 9)`. This maps level 1 → 0.0 (most open) and level 10+ → 1.0 (densest walls).

#### 3c. Fixed Anchors

The generator stamps these cells unconditionally after the DFS pass, regardless of `complexity`:

| Anchor | Tiles | Position |
|--------|-------|----------|
| Ghost House enclosure | `ghost-house` interior + `wall` border | Columns 12–15, rows 13–14 |
| Left tunnel exit | `empty` | Row 14, column 0 |
| Right tunnel exit | `empty` | Row 14, column 27 |
| Kiro start | `empty` | Column 13, row 23 |
| Power pellet candidates | `empty` (positions recorded in `powerPelletPositions`) | Four quadrant corners of the navigable area |

Power pellet positions are selected from navigable tiles within the four quadrant corners of the generated open area. `pelletCount` determines how many are chosen; tiles are ranked by isolation (distance from the nearest wall intersection) and the top `pelletCount` candidates are used.

#### 3d. Connectivity Guarantee

After generation and anchor stamping, `generateMaze` runs a flood-fill starting from `kiroStart`. Any navigable tile (`dot`, `power-pellet`, `empty`) not reached by the flood-fill is converted to `wall`. This eliminates isolated pockets and guarantees every navigable tile is reachable from Kiro's starting position.

### 4. Kiro Entity

```typescript
interface KiroState {
  tileX: number;
  tileY: number;
  pixelOffsetX: number;   // 0–TILE_SIZE, for sub-tile interpolation
  pixelOffsetY: number;
  currentDirection: Direction;
  queuedDirection: Direction | null;
  speedTilesPerSecond: number;
  animTimer: number;
  animFrame: number;
}
```

Movement is tile-based with sub-tile interpolation. When Kiro reaches a tile center, the `queuedDirection` is applied if the target tile is passable; otherwise the `currentDirection` continues. This matches the classic Pac-Man "turn buffering" feel.

### 5. PacMan Enemy Entity

```typescript
interface EnemyState {
  id: EnemyId;
  tileX: number;
  tileY: number;
  pixelOffsetX: number;
  pixelOffsetY: number;
  currentDirection: Direction;
  mode: EnemyMode;
  priorMode: 'chase' | 'scatter';  // restored after frightened
  frightenedTimer: number;          // seconds remaining
  speedMultiplier: number;
  releaseTimer: number;             // counts down before exiting ghost house
  personality: EnemyPersonality;
  animFrame: number;
}

type EnemyMode = 'chase' | 'scatter' | 'frightened' | 'eaten';
```

Each enemy has a `personality` object (strategy pattern) that implements one method:

```typescript
interface EnemyPersonality {
  getTargetTile(enemy: EnemyState, kiro: KiroState, allEnemies: EnemyState[]): { x: number; y: number };
}
```

#### AI Personalities

| ID | Archetype | Target Tile Logic |
|----|-----------|-------------------|
| `blinky` | Direct chase | Kiro's current tile |
| `pinky` | Ambush | 4 tiles ahead of Kiro's direction |
| `inky` | Flanking | Reflect Blinky's position through a point 2 tiles ahead of Kiro |
| `clyde` | Chaser | Kiro's tile in chase mode; own scatter corner only in scatter mode |

Pinky and Inky use their offset targets only while Kiro is more than 10 path steps away; closer than that they target Kiro's tile. The target is snapped to the nearest enemy-passable tile, which also covers Kiro in ghost mode inside a wall.

Pathfinding is a tile-by-tile decision: at each intersection, the enemy picks the move with the shortest walking distance to its target tile (breadth-first search that follows the no-reversal rule and treats the tunnel pair as an edge; ties go to the smaller straight-line distance). A reversal is allowed only at a dead end or when the best forward path is at least 4 steps longer than the path back. On a chase/scatter flip, an enemy within 10 path steps of Kiro keeps its heading instead of reversing. Enemies treat `ghost-pellet` tiles as passable.

#### Mode Timing Table (seconds, Level 1)

| Phase | Mode | Duration |
|-------|------|----------|
| 1 | Scatter | 7 |
| 2 | Chase | 20 |
| 3 | Scatter | 7 |
| 4 | Chase | 20 |
| 5 | Scatter | 5 |
| 6 | Chase | 20 |
| 7 | Scatter | 5 |
| 8+ | Chase | ∞ |

At higher levels the scatter durations shorten and chase durations lengthen, matching classic Pac-Man tuning.

### 6. Systems

#### MovementSystem

Advances each entity's pixel offset along its current direction by `speed × dt`. When the offset reaches a tile center:

1. Check the queued direction (if any) for passability; apply if clear.
2. Otherwise continue in the current direction; stop if the next tile is a wall.
3. Handle tunnel wraparound by swapping to the paired tile.

#### CollisionSystem

After every `tick()`:

1. For each enemy: if `enemy.tileX === kiro.tileX && enemy.tileY === kiro.tileY`:
   - If enemy is `frightened` → trigger eat sequence.
   - If enemy is `chase` or `scatter` → trigger death sequence.
2. Check the tile under Kiro against the maze tile array:
   - `dot` → remove, +10 score.
   - `power-pellet` → remove, +50 score, trigger Frightened Mode.

#### ScoringSystem

Maintains the score, bonus life flag, and frightened combo counter. The combo counter resets on each new power pellet activation.

```typescript
const COMBO_POINTS = [200, 400, 800, 1600];
```

#### FrightenedSystem

On power pellet collection: sets all non-eaten enemies to `frightened`, resets `frightenedTimer` to the level-appropriate duration. On each `tick()`: decrements all frightened timers; when a timer reaches 0, restores `priorMode`.

### 7. Theme Registry

```typescript
export interface Theme {
  id: string;
  displayName: string;
  assets: ThemeAssets;
}

export interface ThemeAssets {
  kiroSpriteSheet: string;          // URL or asset key
  enemySpriteSheets: {
    normal: Record<EnemyId, string>;
    frightened: string;             // shared food-item sheet
  };
  mazeTileSet: string;
  dotSprite: string;
  powerPelletSprite: string;
  foodItemSprites: [string, string, string, string]; // one per enemy slot
  backgroundColor: string;          // CSS hex color
  wallColor: string;
}

export class ThemeRegistry {
  private themes = new Map<string, Theme>();
  private activeId = 'halloween';

  register(theme: Theme): void { ... }
  getActive(): Theme { ... }
  setActive(id: string): void { ... }
  list(): string[] { ... }
}
```

The Halloween theme registers food items as: candy corn, ghost-shaped cookie, pumpkin candy, spider candy. The Thanksgiving and Christmas stubs pre-declare all required keys; filling in the asset URLs is the only change required to activate them.

---

## Data Models

### GameConfig (immutable constants)

```typescript
export const TILE_SIZE = 16;        // pixels
export const MAZE_COLS = 28;
export const MAZE_ROWS = 31;
export const BASE_KIRO_SPEED = 1.5; // tiles/second at Level 1 (was 7.5; Requirement 21.1)
export const BASE_ENEMY_SPEED = 1.5;
export const BASE_FRIGHTENED_DURATION = 7.0;   // seconds
export const FRIGHTENED_STEP = 0.5;             // seconds per level
export const MIN_FRIGHTENED_DURATION = 2.0;
export const DOT_POINTS = 10;
export const PELLET_POINTS = 50;
export const BONUS_LIFE_THRESHOLD = 10_000;
export const INITIAL_LIVES = 3;
export const KIRO_SPEED_INCREMENT = 0.02;
export const KIRO_MAX_SPEED_MULT = 1.20;
export const ENEMY_SPEED_INCREMENT = 0.05;
export const ENEMY_MAX_SPEED_MULT = 1.50;
```

### Score Events (emitted for external consumption)

```typescript
export type ScoreEvent =
  | { type: 'dot'; points: 10 }
  | { type: 'pellet'; points: 50 }
  | { type: 'eat-enemy'; points: 200 | 400 | 800 | 1600; comboIndex: number }
  | { type: 'bonus-life' };
```

Score events are included in the `GameSnapshot` as a `pendingEvents` array so the Web Frontend can trigger sound effects and floating score animations without polling.

---

## Error Handling

### Invalid Input Events

`sendInput()` ignores any event with an unrecognized direction string. The queue is bounded at 2 entries; subsequent inputs overwrite the oldest queued entry to prevent stale buffering.

### Theme Not Found

`setTheme()` logs a warning and falls back to the currently active theme if the requested ID is not registered.

### Maze Parse Errors

The maze layout string is validated at startup. If any unexpected characters are detected, an `Error` is thrown with a descriptive message. This is a programmer error (not a runtime condition) and is caught during development.

### Tick with Zero Delta

`tick(0)` is a no-op; the snapshot is returned unchanged. `tick()` with negative dt throws an `Error`.

### Entity Out-of-Bounds

If movement logic ever produces a tile coordinate outside `[0, MAZE_COLS) × [0, MAZE_ROWS)`, the entity is clamped to the nearest valid tile and the anomaly is recorded in a debug log array on the snapshot. This prevents crashes from propagating to the renderer.

---

## Web Frontend Details

### Game Loop

```typescript
let lastTime = 0;

function loop(timestamp: number) {
  const dt = Math.min(timestamp - lastTime, 100); // cap at 100ms to prevent spiral of death
  lastTime = timestamp;
  const snapshot = core.tick(dt);
  renderer.draw(snapshot, themeRegistry.getActive());
  hud.update(snapshot.hud);
  requestAnimationFrame(loop);
}
```

### Renderer

The Canvas renderer maps snapshot data to draw calls in a fixed order: background → maze tiles → dots → power pellets → enemies → Kiro → HUD. Sprite sheets are pre-loaded before the loop starts; each frame performs no asset loading.

### Input Adapter

```typescript
// Keyboard
document.addEventListener('keydown', (e) => {
  const dir = KEY_MAP[e.key];
  if (dir) core.sendInput({ type: 'direction', direction: dir });
});

// Touch
let touchStart: { x: number; y: number } | null = null;
canvas.addEventListener('touchstart', (e) => {
  touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
});
canvas.addEventListener('touchend', (e) => {
  if (!touchStart) return;
  const dx = e.changedTouches[0].clientX - touchStart.x;
  const dy = e.changedTouches[0].clientY - touchStart.y;
  if (Math.hypot(dx, dy) >= MIN_SWIPE_PX) {
    const dir = Math.abs(dx) > Math.abs(dy)
      ? (dx > 0 ? 'right' : 'left')
      : (dy > 0 ? 'down' : 'up');
    core.sendInput({ type: 'direction', direction: dir });
  }
  touchStart = null;
});
```

### Canvas Scaling

```typescript
function resize() {
  const scale = Math.min(
    window.innerWidth  / (MAZE_COLS * TILE_SIZE),
    window.innerHeight / (MAZE_ROWS * TILE_SIZE + HUD_HEIGHT)
  );
  canvas.style.width  = `${MAZE_COLS * TILE_SIZE * scale}px`;
  canvas.style.height = `${(MAZE_ROWS * TILE_SIZE + HUD_HEIGHT) * scale}px`;
}
window.addEventListener('resize', resize);
```

---

## Ghost Pellets Extension (Requirement 12)

This section extends the implemented base game with ghost pellets. All changes are incremental edits to existing modules. Research was not required; the design reuses the existing tunnel wraparound, frightened-duration formula, and level-complete check.

### Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Tile representation | Add `'ghost-pellet'` to `TileState` | Mirrors `power-pellet`; the live grid in `GameCore` already removes collected tiles by overwriting with `empty`. |
| Ghost mode state location | `KiroState.ghostModeTimer` (seconds, 0 = inactive) plus derived `ghostMode` boolean in snapshot | Ghost mode is a Kiro property, and a timer of 0 avoids a second source of truth. |
| Duration | Reuse the function that computes frightened duration (`max(2.0, 7.0 - 0.5 × (L-1))`) via a shared helper `getPowerDuration(level)` exported from `FrightenedSystem` | Guarantees both durations stay equal if the formula changes. |
| Enemy interaction | `CollisionSystem` skips enemy overlap handling entirely when `ghostModeActive` is true | Satisfies both "no death" and "no eat" with one guard, including when frightened mode is also active. |
| Collectibles in ghost mode | `CollisionSystem` also skips the tile-under-Kiro check when `ghostModeActive` is true | Ghost-mode Kiro is intangible: dots and pellets pass through it like walls and enemies. A tile Kiro is still on when ghost mode ends is collected on the next tick. |
| Wall passage | `MovementSystem` receives a `ghostMode` flag; `isPassable` returns true for any in-bounds tile except it still treats out-of-bounds as wrap | Keeps existing passability logic for normal play. |
| Boundary wrap | In ghost mode, tile coordinates are wrapped with modulo on `MAZE_COLS` and `MAZE_ROWS` | Same behavior as tunnel wraparound, generalized to all edges. |
| Push-out | Breadth-first search outward from Kiro's tile over the 4-neighborhood (with boundary wrap) to the nearest non-wall, non-ghost-house tile; ties resolved in order up, down, left, right | Deterministic and testable. |
| Placement | New `placeGhostPellets` step in `MazeGenerator` run after power pellet placement, using the same seeded PRNG stream | Keeps determinism given a seed. |
| Level completion | `CollisionSystem` `levelComplete` check also scans for `ghost-pellet` | Consistent with existing logic that counts dots and power pellets. |
| Ghost pellet points | 50 (`GHOST_PELLET_POINTS`) | Assumption stated in requirements. |

### Module Changes

| Module | Change |
|--------|--------|
| `core/config.ts` | Add `GHOST_PELLET_POINTS = 50`, `GHOST_PELLET_COUNT = 2`, `GHOST_PELLET_MIN_SPACING = 8`, `GHOST_MODE_ALPHA = 0.5`. |
| `core/types.ts` | Add `'ghost-pellet'` to `TileState`; add `ghostMode: boolean` and `ghostModeSecondsLeft: number` to `EntitySnapshot` consumers via a new `KiroSnapshot extends EntitySnapshot`; add `ghostPelletPositions` to `MazeSnapshot`; add `{ type: 'ghost-pellet'; points: 50 }` to `ScoreEvent`; add `ghostModeSecondsLeft` to `HUDSnapshot`. |
| `core/MazeGenerator.ts` | Add `ghostPelletCount?: number` to `MazeGeneratorOptions` (default 2); add `ghostPelletPositions` to `MazeLayout`; add `placeGhostPellets`; extend `isNavigable`; extend `getMazeSnapshot`. |
| `core/entities/Kiro.ts` | Add `ghostModeTimer: number` to `KiroState`; reset it in the death and level reset paths; expose in snapshot. |
| `core/systems/FrightenedSystem.ts` | Export `getPowerDuration(level)` and use it internally. |
| `core/systems/MovementSystem.ts` | Accept ghost mode for Kiro movement: wall passage, full-boundary wrap, and `pushOutOfWall(maze, tileX, tileY)`. |
| `core/systems/CollisionSystem.ts` | Collect `ghost-pellet` (`ghostPelletCollected`, score event); skip enemy overlap when `ghostModeActive`; include `ghost-pellet` in level-complete scan. |
| `core/GameCore.ts` | Remove collected ghost pellet tile; call `activateGhostMode`; decrement timer each tick; on expiry call push-out; clear ghost mode on death reset, level change, and `reset()`; add ghost pellet data to snapshot. |
| `core/themes/*` | Add `ghostPelletSprite` to `ThemeAssets` and to Halloween, Thanksgiving, and Christmas themes. |
| `web/Renderer.ts` | Draw ghost pellets (sprite, placeholder circle with ghost-shaped outline on load failure); draw Kiro with `globalAlpha = GHOST_MODE_ALPHA` in ghost mode. |
| `web/HUD.ts` | Show a ghost mode countdown while `ghostModeSecondsLeft > 0`. |

### Interfaces

```typescript
// config.ts
export const GHOST_PELLET_POINTS = 50;
export const GHOST_PELLET_COUNT = 2;
export const GHOST_PELLET_MIN_SPACING = 8;   // Manhattan distance in tiles
export const GHOST_MODE_ALPHA = 0.5;

// FrightenedSystem.ts
export function getPowerDuration(level: number): number; // max(2.0, 7.0 - 0.5 * (level - 1))

// MazeGenerator.ts
export interface MazeGeneratorOptions { /* existing */ ghostPelletCount?: number; }
export interface MazeLayout { /* existing */ ghostPelletPositions: { x: number; y: number }[]; }

// MovementSystem.ts
export function pushOutOfWall(maze: MazeLayout, tileX: number, tileY: number): { x: number; y: number };

// types.ts
export type TileState = 'wall' | 'dot' | 'power-pellet' | 'ghost-pellet' | 'empty' | 'ghost-house';
export interface KiroSnapshot extends EntitySnapshot {
  ghostMode: boolean;
  ghostModeSecondsLeft: number;
}
```

### Ghost Pellet Placement Algorithm

1. After power pellets are placed, collect candidate tiles: navigable tiles with tile type `dot` (so they are not pellets, Kiro start, tunnel exits, or ghost house).
2. Shuffle the candidates with the seeded PRNG.
3. Iterate and accept a candidate if its Manhattan distance to every accepted ghost pellet is at least `GHOST_PELLET_MIN_SPACING`.
4. Stop when `ghostPelletCount` positions are accepted. If the candidates are exhausted first, halve the required spacing and repeat; this fallback is not expected on a 28×31 maze.
5. Overwrite accepted tiles with `ghost-pellet` and record positions in `ghostPelletPositions`.

### Ghost Mode Flow

```mermaid
stateDiagram-v2
    [*] --> Normal
    Normal --> Ghost : ghost pellet eaten (timer = duration)
    Ghost --> Ghost : ghost pellet eaten (timer reset)
    Ghost --> Normal : timer = 0, Kiro on open tile
    Ghost --> PushOut : timer = 0, Kiro in wall
    PushOut --> Normal : Kiro moved to nearest open tile
    Ghost --> Normal : death reset / new level / reset()
```

Frightened mode runs independently. While `ghostModeTimer > 0`, `CollisionSystem` ignores enemy overlap, so enemies are neither eaten nor lethal.

### Error Handling

- If `ghostPelletCount` is 0 or negative, no ghost pellets are placed.
- If no non-wall tile is found during push-out (not expected, since the maze is connected), Kiro is moved to `kiroStart`.
- Ghost mode movement uses modulo wrapping, so no out-of-bounds clamping is triggered for Kiro in ghost mode.

---

## Theme Skins and Crisp Rendering Extension (Requirement 13)

This section changes only the Web Frontend (`web/`), the three theme files (asset path extensions), and adds static assets under `web/public/assets/`. The Game Core logic is untouched. No external research was required; the approach uses standard Canvas 2D APIs (`setTransform`, `imageSmoothingQuality`) and `window.devicePixelRatio`.

### Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Backing store sizing | `round(cssSize × devicePixelRatio)` per axis | Gives one backing pixel per physical pixel, so strokes and SVG rasters are not upscaled by CSS (Req 13.1). |
| Drawing coordinates | Keep drawing in the 448-wide Logical_Canvas; call `ctx.setTransform(s, 0, 0, s, 0, 0)` with `s = backingWidth / 448` at the start of each frame | Renderer and HUD code keep their current coordinates (Req 13.2). |
| Smoothing | `imageSmoothingEnabled = true`, `imageSmoothingQuality = 'high'`; remove `image-rendering` CSS | Pixel-art nearest-neighbor filtering causes the blocky look for vector art (Req 13.3, 13.4). |
| Resize and DPR change | `resize` listener plus a `matchMedia('(resolution: <dpr>dppx)')` listener re-armed after each change; both call one `applyCanvasSize()` | `resize` does not fire on every DPR change (for example, moving the window between monitors), and the media query does (Req 13.5, 13.6). |
| Sprite convention | Every sprite is one SVG Sprite_Strip: height = frame size, width = frame count × height, frames left to right | This is what `Renderer.drawFrame` already assumes, so single-frame (count 1) and multi-frame sprites share one code path and no new Theme fields are needed (Req 13.7–13.9). |
| Authoring resolution | Frame size 64 units (`width="N*64" height="64"`), `viewBox="0 0 N*64 64"` | `drawImage` rasterizes an SVG at its natural size. A 64-unit frame drawn into 16 logical units stays sharp up to a scale factor of 4 (for example, DPR 2 with a 2× CSS scale). |
| Wall rendering | Procedural, theme-colored neon walls drawn by a `WallRenderer` helper. `mazeTileSet` stays a required slot and holds a single-frame SVG that is used only as an optional texture drawn inside wall cells. | Procedural walls join into continuous rounded outlines that a per-tile sprite cannot achieve without a 16-piece autotile set, and geometry stays theme independent (Req 13.18, 13.19, 11.4). |
| Frightened sprite order | Food item sprite first, then the `frightened` sheet, then the placeholder rectangle | The current code tries the `frightened` sheet first, so the per-enemy food items required by Requirement 4.3 would never show once that sheet exists (Req 13.20). |
| Asset file naming | Keep the existing names and only change `.png` to `.svg` | Smallest change to theme files; names differ between themes (`enemy-blinky.svg` vs `blinky.svg`) and the README table lists them (Req 13.10). |
| Theme switching | Add a `T` key that cycles the registered themes; switching preloads the Theme (cached per theme path), then calls `renderer.setAssets` and the theme-aware HUD callbacks | `main.ts` currently preloads only the active theme, so a switch needs preload plus an asset swap (Req 13.21, 13.23). |

### Module Changes

| Module | Change |
|---|---|
| `web/canvasSizing.ts` (new) | Pure helpers: `computeBackingSize(cssWidth, cssHeight, dpr)` and `computeFitSize(viewportW, viewportH, logicalW, logicalH)`; no DOM access. |
| `web/main.ts` | Use `applyCanvasSize()` on load, `resize`, and DPR change; remove `imageSmoothingEnabled = false`; make `preloadTheme` cache results per theme id; add theme cycling on `T`; keep per-asset fallback on load error. |
| `web/index.html` | Remove `image-rendering` declarations from `#game-canvas`. |
| `web/Renderer.ts` | Constructor takes the logical size; `draw()` calls `ctx.setTransform` from the current backing width; smoothing enabled; `drawFrame` uses `naturalWidth`/`naturalHeight` and a pure `selectFrame(index, width, height)`; frightened order change implemented as the pure helper `chooseFrightenedSprite(theme, enemyId, assets)`; maze walls drawn through `WallRenderer`. |
| `web/WallRenderer.ts` (new) | Draws wall outlines and glow for a `MazeSnapshot` and a `wallColor`; optionally tiles the `mazeTileSet` texture inside walls. |
| `web/HUD.ts` | Read the frame size from the sprite image at draw time instead of the constructor option, so a theme switch needs no HUD rebuild. |
| `core/themes/halloween.ts`, `thanksgiving.ts`, `christmas.ts` | Change every asset path from `.png` to `.svg`. |
| `web/public/assets/<theme>/*.svg` (new) | Hand-authored vector Skin for each theme. |
| `README.md` | Add the "Adding or replacing a skin" section. |

### Sprite Convention

```
Sprite_Strip file (SVG)
  width  = frames × 64
  height = 64
  viewBox = "0 0 (frames × 64) 64"
  frame i occupies x ∈ [i × 64, (i + 1) × 64)
```

| Slot | Frames | Content |
|---|---|---|
| `kiroSpriteSheet` | 4 | Mouth closed, half open, open, half open; facing right (Renderer rotates and mirrors for other directions). |
| `enemySpriteSheets.normal.*` | 4 | Chomp cycle (open, half, nearly closed, half), drawn facing right (revised by Requirement 19). |
| `enemySpriteSheets.frightened` | 2 | Generic scared food blob; fallback for food item sprites. |
| `mazeTileSet` | 1 | Optional wall texture, transparent where no texture is wanted. |
| `dotSprite`, `powerPelletSprite`, `ghostPelletSprite` | 1 | Item centered in the frame with transparent margin. |
| `foodItemSprites[0..3]` | 1 | One food item per enemy slot. |

Every SVG uses only shapes, gradients, and strokes, with no embedded raster images, no scripts, and no external references, so the file renders identically as an `Image` source in all browsers.

### Frame Selection

```typescript
/** Returns the source rectangle x offset and frame size for an animation index. */
export function selectFrame(index: number, imgWidth: number, imgHeight: number) {
  const size = imgHeight > 0 ? imgHeight : TILE_SIZE;
  const count = Math.max(1, Math.floor(imgWidth / size));
  const frame = ((Math.floor(index) % count) + count) % count;
  return { sx: frame * size, size, count };
}
```

`Renderer.drawFrame` calls `selectFrame` and then `drawImage(img, sx, 0, size, size, dx, dy, dw, dh)`. A single-frame image yields `count = 1` and `sx = 0` for every index.

### Canvas Sizing

```typescript
export function computeBackingSize(cssW: number, cssH: number, dpr: number) {
  const r = dpr > 0 ? dpr : 1;
  return { width: Math.max(1, Math.round(cssW * r)), height: Math.max(1, Math.round(cssH * r)) };
}
```

`applyCanvasSize()` computes the CSS size with the existing fit logic (viewport fill at the Logical_Canvas aspect ratio), sets `canvas.style.width/height`, sets `canvas.width/height` from `computeBackingSize`, and stores the resulting scale `canvas.width / 448`. Setting `canvas.width` resets the context state, so `applyCanvasSize()` also re-enables smoothing. The Renderer calls `ctx.setTransform(scale, 0, 0, scale, 0, 0)` at the start of every `draw()`, which makes the transform independent of context resets.

```mermaid
flowchart LR
  A[load / resize / DPR media query] --> B[applyCanvasSize]
  B --> C[CSS size fit to viewport]
  B --> D[backing store = css x dpr]
  D --> E[renderer.draw: setTransform scale]
  E --> F[draw in 448-wide logical units]
```

### Wall Rendering

`WallRenderer` converts the `wall` tiles into rounded neon segments:

1. For each wall tile, draw a rounded rectangle inset by 2 logical units.
2. For each wall neighbor (right, down), draw a bridging rectangle between the two insets so adjacent tiles merge without seams.
3. Fill with `wallColor` at 25% alpha and stroke with `wallColor` at 2 logical units, with `shadowColor = wallColor` and `shadowBlur = 6` for the glow. Reset the shadow after drawing walls so other layers are not affected.
4. When the `mazeTileSet` image is loaded, draw it clipped to the wall cells at 30% alpha.

The geometry step is a pure function, `computeWallOutline(tiles)`, that returns the inset wall edges in logical units and takes no color; the draw step applies `wallColor` to its output. Only `tiles` and `wallColor` are inputs, so two Themes produce identical wall positions (Requirement 13.19). The Ghost House border tiles are `wall` tiles and use the same style.

### Halloween Skin

| Slot | Art |
|---|---|
| Kiro | Round orange pumpkin with a carved smile, a small green stem, and a ghost-hunter scarf; the mouth cycle drives frames 0–3. |
| Blinky (red) | Red pumpkin-faced ghost with a jagged grin. |
| Pinky (pink) | Pink bat with spread wings; wings flap between the two frames. |
| Inky (cyan) | Cyan sheet ghost with a wavy hem. |
| Clyde (orange) | Orange spider with legs that shift between frames. |
| Frightened | Pale blue-and-white blob with a wavy mouth. |
| Walls (`wallColor` `#ff6600`) | Orange neon glow; the maze tile texture adds faint purple (`#6a1b9a`) cobweb lines. |
| Dot | Small warm-white candy crumb. |
| Power pellet | Large glowing orange candy orb. |
| Ghost pellet | Cyan ghost silhouette with a white glow. |
| Food items | Candy corn (yellow, orange, white), ghost-shaped cookie, pumpkin candy, spider candy. |

### Thanksgiving and Christmas Skins

Both Skins use the same slot list and frame counts with simpler art built from fewer shapes.

| Slot | Thanksgiving (palette brown, orange, gold) | Christmas (palette red, green, white) |
|---|---|---|
| Kiro | Turkey with a fan tail and open beak | Snowman with a top hat and a carrot nose |
| Four enemies | Pilgrim hat figures in red, pink, teal, and orange | Elves in red, pink, blue, and orange |
| Frightened | Pale cream blob | Pale ice-blue blob |
| Walls | Orange (`#FFA500`) neon | Red (`#cc0000`) neon |
| Dot, power pellet, ghost pellet | Seed, pumpkin orb, leaf ghost | Snow dot, ornament orb, snowflake ghost |
| Food items | Turkey leg, pie slice, cornucopia, cranberry sauce | Candy cane, ornament, gingerbread man, snowflake |

### Asset Loading and Theme Switching

`preloadTheme(theme)` already resolves every path and omits failed images, which the Renderer treats as missing and replaces with a placeholder. The extension adds:

- A per-theme cache (`Map<themeId, LoadedAssets>`) so switching back to a theme does not reload.
- `switchTheme(id)`: await `preloadTheme`, then `core.setTheme(id)`, `themeRegistry.setActive(id)`, and `renderer.setAssets(assets)` in one synchronous step so the first frame after the switch uses the new Skin and the new `backgroundColor` together.
- Until the new assets resolve, the previous Theme keeps rendering, so no frame draws a partly loaded Skin.

### Error Handling

- A missing or malformed SVG triggers `img.onerror`; the path is logged once with `console.warn` and omitted from the asset map, so the Renderer draws the placeholder shape for that slot.
- An SVG with zero natural height falls back to `TILE_SIZE` as the frame size in `selectFrame`.
- A `devicePixelRatio` of 0 or a non-finite value is treated as 1 in `computeBackingSize`.
- If `matchMedia` is unavailable, only the `resize` listener runs; DPR changes are then picked up on the next resize.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Direction is applied at the next tile boundary

*For any* valid maze position and any directional input, after the next tile-center crossing occurs, Kiro's active direction equals the requested direction (provided the target tile in that direction is passable), or the prior direction continues if the target is impassable.

**Validates: Requirements 1.2**

---

### Property 2: Tunnel wraparound is symmetric

*For any* tunnel exit tile in the maze, when Kiro's tile coordinates equal that exit tile, the Game Core SHALL place Kiro at the corresponding entry tile on the opposite side.

**Validates: Requirements 1.4**

---

### Property 3: Exactly four enemies per level

*For any* level number N ≥ 1, the game state at the start of that level SHALL contain exactly four PacMan Enemy entities.

**Validates: Requirements 2.1**

---

### Property 4: Ghost release interval is non-increasing across levels

*For any* two consecutive levels L and L+1, the ghost release timing interval at level L+1 SHALL be less than or equal to that at level L.

**Validates: Requirements 2.3**

---

### Property 5: Collision with non-frightened enemy decrements lives

*For any* game state where Kiro's tile equals a non-frightened enemy's tile, applying one `tick()` call SHALL result in the life count decreasing by exactly 1 (or transitioning to Game Over if lives were at 1).

**Validates: Requirements 2.5**

---

### Property 6: Initial dot coverage

*For any* initial maze layout, every navigable tile that is not a Power Pellet location, Ghost House tile, or Kiro's starting tile SHALL contain exactly one Dot.

**Validates: Requirements 3.1**

---

### Property 7: Dot collection awards correct points

*For any* dot tile in the maze, when Kiro's tile equals that dot's tile, the score SHALL increase by exactly 10 points and the dot SHALL be removed from the maze.

**Validates: Requirements 3.2**

---

### Property 8: Power Pellet collection awards correct points

*For any* power pellet tile in the maze, when Kiro's tile equals that pellet's tile, the score SHALL increase by exactly 50 points and the pellet SHALL be removed from the maze.

**Validates: Requirements 3.3**

---

### Property 9: Bonus life is awarded exactly once per threshold crossing

*For any* scoring sequence that causes the score to cross 10,000 for the first time in a session, the life count SHALL increase by exactly 1, and no additional life is awarded on subsequent crossings of 10,000 (since the score only crosses the threshold once per session under normal play).

**Validates: Requirements 3.5**

---

### Property 10: Frightened Mode duration follows the level formula

*For any* level L ≥ 1, when Kiro collects a Power Pellet, the Frightened Mode duration SHALL equal `max(2.0, 7.0 - 0.5 × (L - 1))` seconds.

**Validates: Requirements 4.2**

---

### Property 11: Frightened enemy speed is 50% of normal

*For any* enemy that transitions into Frightened Mode, its effective speed multiplier SHALL equal 0.5 (50% of its current level-adjusted base speed).

**Validates: Requirements 4.4**

---

### Property 12: Eat-enemy bonus points follow the doubling sequence

*For any* Power Pellet activation and enemy eat index N (1–4), the bonus points awarded SHALL equal `200 × 2^(N-1)` (i.e., 200, 400, 800, 1600).

**Validates: Requirements 4.5**

---

### Property 13: Prior mode is restored after Frightened Mode expires

*For any* enemy in Frightened Mode, when the frightened timer reaches 0, the enemy's mode SHALL be restored to its prior mode (Chase or Scatter), not to a default or arbitrary mode.

**Validates: Requirements 4.6**

---

### Property 14: Second Power Pellet resets frightened timer to full duration

*For any* time T within an active Frightened Mode window, collecting a second Power Pellet SHALL reset the frightened timer for all frightened enemies to the full level-appropriate duration `max(2.0, 7.0 - 0.5 × (L - 1))`.

**Validates: Requirements 4.7**

---

### Property 15: Every registered theme has all required asset slots populated

*For any* theme registered in the Theme Registry, every field defined in the `ThemeAssets` interface SHALL be non-null and non-empty.

**Validates: Requirements 5.3, 5.4**

---

### Property 16: Game Over is reached after all lives are exhausted

*For any* initial lives count N ≥ 1, after exactly N collision events with non-frightened enemies (without collecting dots or pellets in between), the game state SHALL be `game-over`.

**Validates: Requirements 6.1**

---

### Property 17: Enemy speed coefficient follows the level formula

*For any* level L ≥ 1, the base speed multiplier for all enemies SHALL equal `min(1.5, 1.0 + 0.05 × (L - 1))`.

**Validates: Requirements 7.1**

---

### Property 18: Kiro speed coefficient follows the level formula

*For any* level L ≥ 1, Kiro's base speed multiplier SHALL equal `min(1.2, 1.0 + 0.02 × (L - 1))`.

**Validates: Requirements 7.2**

---

### Property 19: Score and lives are preserved across level transitions

*For any* game state at the moment all dots and pellets are cleared, the score and life count after the level transition initializes the new level SHALL equal the score and life count at the moment of clearing.

**Validates: Requirements 7.4**

---

### Property 20: Touch swipe direction mapping is consistent with swipe geometry

*For any* touch swipe event where the displacement magnitude is ≥ 20 pixels, the resulting direction input SHALL correctly map to `right` (dx > 0, |dx| ≥ |dy|), `left` (dx < 0, |dx| ≥ |dy|), `down` (dy > 0, |dy| > |dx|), or `up` (dy < 0, |dy| > |dx|). Swipes with magnitude < 20 pixels SHALL produce no direction input.

**Validates: Requirements 8.3**

---

### Property 21: HUD snapshot reflects state changes within the same tick

*For any* `tick()` call that causes a score change, life change, or level transition, the returned `GameSnapshot.hud` SHALL contain the updated value in that same tick (not deferred to a future tick).

**Validates: Requirements 10.1, 10.2, 10.3**


### Property 22: Maze connectivity

*For any* valid seed and complexity level, every navigable tile (dot, power-pellet, or empty) in the generated maze SHALL be reachable from Kiro's start tile via flood-fill through adjacent navigable tiles; no navigable tile is isolated.

**Validates: Requirements 11.3**

---

### Property 23: Theme-geometry independence

*For any* two distinct themes applied to the same `MazeLayout`, the `tiles` array (wall/path layout) SHALL be identical for both themes; only the visual assets (textures, colors, decorations) applied during rendering differ between themes.

**Validates: Requirements 11.4**

---

### Property 24: Ghost pellet count and placement validity

*For any* valid seed and complexity, a generated maze SHALL contain exactly `ghostPelletCount` (default 2) ghost pellets, every ghost pellet SHALL be on a navigable tile reachable from `kiroStart`, and no ghost pellet SHALL coincide with a power pellet, `kiroStart`, a tunnel exit, or a ghost house tile.

**Validates: Requirements 12.1, 12.2**

---

### Property 25: Ghost pellet minimum spacing

*For any* valid seed and complexity, the Manhattan distance between every pair of ghost pellets in a generated maze SHALL be at least `GHOST_PELLET_MIN_SPACING`.

**Validates: Requirements 12.3**

---

### Property 26: Ghost pellet placement is deterministic

*For any* valid seed and options, calling `generateMaze` twice SHALL produce identical `ghostPelletPositions`.

**Validates: Requirements 12.4**

---

### Property 27: Ghost pellet collection awards points, removes the pellet, and activates ghost mode

*For any* ghost pellet tile and any level, when Kiro's tile equals that tile, the score SHALL increase by exactly 50, the tile SHALL become `empty`, and Ghost Mode SHALL be active.

**Validates: Requirements 12.5**

---

### Property 28: Ghost mode duration equals frightened duration; nothing is collected in ghost mode

*For any* level L ≥ 1, activating Ghost Mode SHALL set the Ghost Mode Timer to `max(2.0, 7.0 - 0.5 × (L - 1))`, which equals the Frightened Mode duration for L. *For any* tile grid and any Kiro position, while Ghost Mode is active, the collision pass SHALL report no dot, power pellet, or ghost pellet collected and no score events, and the Ghost Mode Timer SHALL not be reset.

**Validates: Requirements 12.6, 12.7**

---

### Property 29: Ghost mode makes Kiro invulnerable

*For any* game state in which Ghost Mode is active and Kiro's tile equals the tile of a chase or scatter enemy, applying one `tick()` SHALL leave the life count unchanged and SHALL NOT enter the `dying` or `game-over` state.

**Validates: Requirements 12.10**

---

### Property 30: Ghost mode disables eating enemies

*For any* game state in which Ghost Mode is active, Frightened Mode is active, and Kiro's tile equals a frightened enemy's tile, applying one `tick()` SHALL leave the enemy's mode and the score unchanged.

**Validates: Requirements 12.11, 12.12**

---

### Property 31: Ghost mode permits wall movement

*For any* maze and any in-bounds wall tile adjacent to Kiro's tile, while Ghost Mode is active, moving Kiro toward that tile SHALL result in Kiro occupying that tile.

**Validates: Requirements 12.8**

---

### Property 32: Ghost mode boundary wrap

*For any* edge tile and any outward direction, while Ghost Mode is active, moving Kiro past the boundary SHALL place Kiro at the opposite edge in the same row (horizontal) or column (vertical).

**Validates: Requirements 12.9**

---

### Property 33: Push-out lands on the nearest non-wall tile

*For any* maze and any wall tile position where Kiro is located when Ghost Mode expires, the resulting tile SHALL be a non-wall tile, and its Manhattan distance (with boundary wrap) from the starting tile SHALL be less than or equal to the distance of every other non-wall tile.

**Validates: Requirements 12.13, 12.14**

---

### Property 34: Ghost mode is cleared on reset paths

*For any* state with Ghost Mode active, a death reset, a level transition, or `reset()` SHALL leave the Ghost Mode Timer at 0.

**Validates: Requirements 12.15**

---

### Property 35: Level completes only when ghost pellets are also consumed

*For any* maze in which all dots and power pellets are collected, the level-complete check SHALL return true if and only if no ghost pellets remain.

**Validates: Requirements 12.16**

---

### Property 36: Ghost pellet snapshot round trip

*For any* game state, the `GameSnapshot` SHALL list as `maze.ghostPelletPositions` exactly the set of tiles in `maze.tiles` equal to `ghost-pellet`, and `kiro.ghostMode` SHALL equal `kiro.ghostModeSecondsLeft > 0`.

**Validates: Requirements 12.17**

---

### Property 37: Backing store size equals CSS size times device pixel ratio

*For any* positive CSS width and height and any positive finite device pixel ratio, `computeBackingSize` SHALL return width `max(1, round(cssWidth × dpr))` and height `max(1, round(cssHeight × dpr))`.

**Validates: Requirements 13.1, 13.5, 13.6**

---

### Property 38: Frame selection is modular and independent of frame size

*For any* image width, positive image height, and integer animation index (including negative values), `selectFrame` SHALL return `size` equal to the image height, `count` equal to `max(1, floor(width / height))`, a source x offset equal to `size × (index mod count)` in the range `[0, size × count)`, and the offset 0 whenever `count` is 1.

**Validates: Requirements 13.7, 13.8, 13.9**

---

### Property 39: Wall geometry is independent of the theme

*For any* maze tile grid, `computeWallOutline` SHALL return the same segment list on every call. The list SHALL depend only on which tiles are `wall`: replacing every non-wall tile type with `empty` leaves it unchanged. It SHALL contain exactly one segment for each wall side that faces a non-wall tile, and none for sides between two wall tiles.

**Validates: Requirements 13.18, 13.19**

---

### Property 40: Frightened sprite precedence

*For any* enemy in Frightened Mode and any subset of loaded assets, the sprite slot chosen by the Renderer SHALL be the enemy's food item sprite when it is loaded, otherwise the frightened sheet when it is loaded, otherwise the placeholder.

**Validates: Requirements 13.20, 13.22**

---

The theme completeness test from the base game is extended: for any registered theme, `ghostPelletSprite` SHALL also be non-null and non-empty (validates Requirement 12.18).

---

## Testing Strategy

### Unit Tests (Example-Based)

Unit tests cover specific scenarios, initialization checks, and edge conditions that are not universal across all inputs:

- **Initial state**: Kiro starts with 3 lives, score 0, level 1, Halloween theme active.
- **Four enemy personalities**: Each of the four enemy entities has a distinct `id` and AI personality type.
- **Initial power pellet count**: Exactly N+L power pellets exist in a freshly generated maze at level L.
- **Chase/Scatter mode timing**: Driving the game clock forward verifies enemy mode transitions at the specified phase boundaries.
- **Death sequence**: After a collision with lives > 0, the game enters `dying` state and positions reset after 2 seconds of simulated time.
- **Level transition announcement**: After all dots are cleared, the snapshot overlay message contains the new level number.
- **Keyboard input mapping**: Simulated `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`, `w`, `a`, `s`, `d` keydown events each produce the correct direction in the input queue.
- **HUD theme name**: The `hud.theme` field in the snapshot equals the active theme's `id`.
- **Game Over overlay**: When in `game-over` state, `hud.overlayMessage` is non-null and contains the final score and level.
- **Level clear**: Collecting all dots and pellets in a minimal test maze transitions the state from `playing` to `level-transition`.
- **Maze snapshot exposed**: After `reset()` + `tick()`, the returned `GameSnapshot.maze` contains a valid `MazeLayout` with `seed`, `kiroStart`, `ghostHouseBounds`, `tunnelPairs`, and `powerPelletPositions` fields.
- **Seed reproducibility**: Calling `generateMaze` twice with the same seed and options produces byte-identical `tiles` arrays.

### Property Tests (Universal)

Property tests verify invariants that must hold for all valid inputs. Each test runs a minimum of 100 randomized iterations. Test tags follow the format: **Feature: kiroman-game, Property N: \<property title\>**.

| Property | Test focus | Key generators |
|----------|-----------|----------------|
| 1 — Direction at tile boundary | Input direction is applied when passable | Random maze tile, random direction |
| 2 — Tunnel wraparound symmetry | Exit tile maps to opposite entry | All tunnel exit coordinates |
| 3 — Four enemies per level | Enemy count invariant | Random level number 1–50 |
| 4 — Release interval non-increasing | Ghost release times are monotone | Consecutive level pairs |
| 5 — Collision decrements lives | Death on tile overlap | Random non-frightened enemy positions |
| 6 — Initial dot coverage | Every qualifying tile has a dot | Multiple maze layouts |
| 7 — Dot collection +10 | Score delta on dot overlap | Random dot positions |
| 8 — Pellet collection +50 | Score delta on pellet overlap | All 4 pellet positions |
| 9 — Bonus life once | Exactly one bonus per threshold crossing | Random scoring sequences crossing 10,000 |
| 10 — Frightened duration formula | Duration = max(2, 7 − 0.5×(L−1)) | Random levels 1–20 |
| 11 — Frightened speed 50% | Speed multiplier = 0.5 | All four enemy IDs, random levels |
| 12 — Eat bonus doubling | 200×2^(N−1) for N = 1..4 | All four combo slots |
| 13 — Prior mode restored | Mode after frightened = prior mode | Random prior modes, random levels |
| 14 — Second pellet resets timer | Timer equals full duration after second pellet | Random time-within-window |
| 15 — Theme completeness | All asset fields non-empty | All registered theme IDs |
| 16 — Game Over after N deaths | State = game-over after N collisions | Random initial live counts 1–5 |
| 17 — Enemy speed formula | min(1.5, 1+0.05×(L−1)) | Random levels 1–30 |
| 18 — Kiro speed formula | min(1.2, 1+0.02×(L−1)) | Random levels 1–30 |
| 19 — Score/lives preserved across levels | Values unchanged by level transition | Random score/lives pairs |
| 20 — Swipe direction mapping | Correct direction from swipe geometry | Random dx/dy vectors |
| 21 — HUD reflects changes in same tick | Snapshot HUD updated same tick | Random scoring/life/level events |
| 22 — Maze connectivity | Every navigable tile reachable from kiroStart | Random seeds, complexity levels 0.0–1.0 |
| 23 — Theme-geometry independence | tiles[][] identical across all themes for same MazeLayout | All theme pairs, random MazeLayouts |
| 24 — Ghost pellet count/validity | Count and tile validity | Random seeds, complexity 0.0–1.0 |
| 25 — Ghost pellet spacing | Pairwise Manhattan distance ≥ min | Random seeds, complexity 0.0–1.0 |
| 26 — Ghost pellet determinism | Same seed gives same positions | Random seeds |
| 27 — Ghost pellet collection | +50, tile removed, ghost mode on | Ghost pellet tiles, random levels |
| 28 — Ghost duration equals frightened | Timer = getPowerDuration(L); reset on re-collect | Random levels 1–20, elapsed time |
| 29 — No death in ghost mode | Lives unchanged on overlap | Random enemy modes (chase/scatter), positions |
| 30 — No eating in ghost mode | Enemy and score unchanged | Random frightened enemies, positions |
| 31 — Wall movement in ghost mode | Kiro enters adjacent wall tile | Random mazes, wall positions |
| 32 — Boundary wrap | Opposite edge placement | All edge tiles, directions |
| 33 — Push-out nearest non-wall | Result non-wall and minimal distance | Random mazes, wall positions |
| 34 — Ghost mode cleared on resets | Timer = 0 after reset paths | Random ghost timers, reset path |
| 35 — Level complete includes ghost pellets | Complete iff no ghost pellets | Random tile grids |
| 36 — Snapshot consistency | Positions match tiles; flag matches timer | Random game states |
| 37 — Backing store size | `round(css × dpr)` per axis | Random CSS sizes, dpr 0.5–4 |
| 38 — Frame selection | Modular index, offset 0 for single frame | Random widths, heights, indices (including negative) |
| 39 — Wall geometry theme independent | Segments depend only on tiles and cover exactly wall tiles | Random tile grids from seeded mazes |
| 40 — Frightened sprite precedence | Food item, then frightened sheet, then placeholder | Random subsets of loaded assets, all four enemy IDs |

Ghost pellet unit tests (example-based): default maze has 2 ghost pellets; ghost pellet and power pellet both consumed leaves frightened timers running while eating is disabled; ghost mode expiry inside a wall moves Kiro to a known nearest open tile in a hand-built maze; each of the three themes defines `ghostPelletSprite`; the Renderer draws a placeholder when the ghost pellet sprite is missing; the HUD shows the ghost mode countdown only while ghost mode is active. Property tests use fast-check with at least 100 iterations and the tag format **Feature: kiroman-game, Property N: \<title\>**.

Skin and rendering tests (Requirement 13) are example-based or smoke tests where the behavior does not vary with input: every asset path of each registered theme ends in `.svg`; every referenced file exists under `web/public/assets/<theme>/`; each SVG has a root `width` and `height` with width an integer multiple of height, matching the frame counts in the Sprite Convention table (Kiro 4, normal enemies 2, all others 1); no SVG contains `<image`, `<script`, or `href` pointing to an external URL; `canvasSizing` returns the expected size for DPR 1, 1.5, and 2 on a 1280×720 viewport; with a mock canvas context, `draw()` calls `setTransform` with the scale `backingWidth / 448` and leaves `imageSmoothingEnabled` true; `index.html` contains no `image-rendering` declaration; `preloadTheme` omits a path whose image errors and still resolves the others; `switchTheme` leaves the previous assets in place until the new ones resolve. Visual quality of the artwork is checked by manual review and is outside automated tests.


---

## Later Changes (Requirements 14–17)

- **Maze carving** (`core/MazeGenerator.ts`): `carveLatticeLeft` builds spanning trees over odd-coordinate cells in the left half (centre column and the Ghost House area excluded), removes dead ends, and adds loops scaled by complexity. `openRingAndCrossings` opens the Ghost House ring and centre crossings on the first and last cell rows and Kiro's row. After mirroring and stamping, `connectComponents` carves L-shaped, house-avoiding corridors (mirrored) until one component remains. `placePowerPellets` uses quadrant corners instead of the isolation score.
- **Geometry** (`core/geometry.ts`): GameCore publishes the active maze's `cols`, `rows`, Ghost House interior, and exit tile; MovementSystem, PacManEnemy starts, scatter corners, and clamping read it instead of fixed constants. Only one GameCore is supported at a time.
- **Pause** (`core/GameState.ts`, `core/GameCore.ts`): `transitionToPaused` stores `resumeStatus`; `transitionFromPaused` restores it. `GameCore.pause()`, `resume()`, `togglePause()`; the `paused` tick does nothing. The web layer binds P/Escape, the Pause button, and `visibilitychange`.
- **Walls** (`web/WallRenderer.ts`): `computeWallOutline(tiles)` replaces `computeWallSegments`. For each wall side facing a non-wall tile it emits a segment inset by `WALL_INSET`; segment ends shrink at convex corners and extend at concave corners so outlines meet. Tiles outside the grid count as wall. Property 39 applies to `computeWallOutline`.
- **Text scale** (`web/canvasSizing.ts`): `baseFontCssPx`, `cssPxToUnits`, `fitFontSize`; HUD and Renderer convert CSS-pixel font sizes to logical units.
- **Character art**: `scripts/generate-character-skins.py` writes `kiro.svg` and the four enemy sprites for each theme.

## Audio (Requirement 18)

- **Core events** (`core/types.ts`, `core/GameCore.ts`): `GameEvent` union and `GameSnapshot.events`. GameCore appends to a private queue during a tick (collision flags, state transitions, ghost-mode expiry, frightened end detected as "some enemy frightened before, none after") and `pause()`/`resume()`; `_buildSnapshot` drains it. `pendingEvents` (score events) is unchanged.
- **Web audio** (`web/audio/`):
  - `synth.ts`: instrument voices built from oscillators, noise buffers, filters and gain envelopes: `organ` (additive sines), `theremin` (sine with vibrato), `pluck` (saw + triangle through a decaying low-pass), `bell` (inharmonic additive partials), `square`, `bass` (triangle), and percussion `sleigh`, `tick`, `kick`.
  - `profiles.ts`: one `SoundProfile` per theme: instruments, main music (melody + bass voices as note lists in beats, with tempo), frightened loop, and per-event SFX built from the profile's instruments.
  - `AudioEngine.ts`: owns the `AudioContext` (created/resumed on the first gesture), bus graph `music voices → track gain → low-pass (ghost mode) → music gain → master`, `sfx → sfx gain → master`. A look-ahead sequencer (scheduling ~0.2 s ahead from the frame loop) plays the current track. `update(snapshot, themeId, events)` plays SFX and selects the track: `main`, `frightened`, or none. Mute and music settings persist in `localStorage`.
- **Loop** (`web/main.ts`): events from all sub-steps of a frame are concatenated and passed to the engine; keyboard and pointer gestures call `unlock()`.
- Melodies are original except Jingle Bells (public domain). No sounds or music from the original Pac-Man are imitated.

## Android App (Requirement 20)

- **Packaging**: Capacitor 8 (`capacitor.config.ts`, `webDir: dist`). `npx cap sync android` copies the Vite build into `android/app/src/main/assets/public`. The Game Core runs unchanged in the Android System WebView.
- **Native shell** (`android/app/src/main/java/.../MainActivity.java`): `screenOrientation="nosensor"` and Capacitor's `configChanges` keep one activity for the whole session. An `OrientationEventListener` quantizes the sensor angle with hysteresis and dispatches `window` event `kiroman-device-rotation` (detail: 0/90/180/270) through `evaluateJavascript`. The activity hides system bars with `WindowInsetsControllerCompat` (transient on swipe) and sets `FLAG_KEEP_SCREEN_ON`.
- **Rotation math** (`web/deviceRotation.ts`, pure): `quantizeRotation(deg, current)`; `perceivedDirection(dir, rot)` rotates a maze direction clockwise by `rot`; `spriteAngle(rot) = -rot` (radians) turns a sprite upright; `userFrame(rot, W, H)` returns the affine transform from the viewer's frame (origin at the viewer's top-left) to canvas units plus the viewer-frame width and height; `fillMazeSize(viewW, viewH)` picks the screen-filling dimensions.
- **Renderer**: `setViewRotation(rot)` and `setTouchHints(on)`. Character and pellet sprites are drawn through one helper that translates to the tile centre, applies `spriteAngle`, then the facing rule using the perceived direction. Overlay text is laid out in `userFrame`.
- **HUD**: options `rows: 1 | 2` and `background`. Device mode uses one row, 1 tile tall, translucent, drawn by `main.ts` inside `userFrame` so it sits along the viewer's top edge (over the outer wall ring).
- **Input**: `InputAdapter` gains `onTap`. Swipes are unchanged because the maze is fixed to the screen.
- **Device-mode UI** (`web/main.ts`, `index.html`): enabled when `Capacitor.isNativePlatform()` or `?device=1`. Hides the desktop button bar; tap pauses and shows a DOM pause menu rotated with CSS by `-rot`; `@capacitor/app` handles the back button and `appStateChange` (pause game, `AudioEngine.setSuspended`).
- **Minimum version**: Capacitor 8 sets `minSdkVersion 24`; the Vite build targets Chrome 87+, which any Play-updated WebView on Android 7+ meets.

### Rendering performance on phones (found in device testing)

On a Moto G Stylus 5G (2023) the first build drew about 2 frames per second: the glowing walls (canvas `shadowBlur`) were redrawn every frame on a 1080×2214 canvas, and every sprite was drawn from an SVG image. Slow frames also delayed touch events past the tap limit, so taps did not pause. The Renderer now:
- draws the background and walls once per maze into an offscreen layer (keyed by maze seed, size, wall count, theme, tile texture and canvas size) and copies it each frame;
- rasterizes each SVG sprite once into a bitmap at 2× its natural size (`SPRITE_RASTER_SCALE`) and draws from that.

Result on the same phone: about 91 frames per second, 9 ms median frame time, no janky frames.

Follow-up from an Amazon Fire tablet (KFTUWI, Fire OS / Android 11, Amazon WebView 150, 800×1280 CSS px at DPR 1.5): dots and pellets are now drawn into a cached items layer (walls plus collectibles, rebuilt only when something is eaten or the view rotates), and sprites are rasterized at their exact on-screen pixel size, so each frame is one full-canvas copy plus the characters. Main-thread drawing fell from about 25% to 8%. That WebView caps any animated canvas, of any size and with or without `desynchronized`, at about 30 fps (a blank page runs at 60), so the game runs at that ceiling there; movement is time-based, so speed is unaffected. Pause-menu buttons act on `pointerup`, and the menu's `hidden` attribute is only written when it changes.

`window.__kiroman` (`status()`, `rotation()`, `taps()`) is a read-only hook for device tests over Chrome DevTools.
