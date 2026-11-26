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

The maze is a fixed 28×31 tile grid (matching classic Pac-Man proportions). Tile types:

| Type | Description |
|------|-------------|
| `wall` | Impassable |
| `dot` | Collectible, 10 pts |
| `power-pellet` | Collectible, 50 pts; activates Frightened Mode |
| `empty` | Navigable, nothing to collect |
| `ghost-house` | The respawn enclosure; only enemies traverse it |

Tunnel tiles are `empty` tiles at the left and right edges that are paired: entering one exits the other side.

The maze layout is defined as a compact string constant and parsed once at startup. This ensures the same layout across both frontends.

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
| `clyde` | Scatter/close | Kiro's tile if distance > 8 tiles; own scatter corner otherwise |

Pathfinding uses a greedy tile-by-tile decision: at each intersection, the enemy picks the neighbor tile that minimizes the Euclidean distance to its target tile, excluding the tile it came from (no reversals except on mode change).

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
export const BASE_KIRO_SPEED = 7.5; // tiles/second at Level 1
export const BASE_ENEMY_SPEED = 7.5;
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


---

## Testing Strategy

### Unit Tests (Example-Based)

Unit tests cover specific scenarios, initialization checks, and edge conditions that are not universal across all inputs:

- **Initial state**: Kiro starts with 3 lives, score 0, level 1, Halloween theme active.
- **Four enemy personalities**: Each of the four enemy entities has a distinct `id` and AI personality type.
- **Initial power pellet count**: Exactly 4 power pellets exist in a freshly loaded maze.
- **Chase/Scatter mode timing**: Driving the game clock forward verifies enemy mode transitions at the specified phase boundaries.
- **Death sequence**: After a collision with lives > 0, the game enters `dying` state and positions reset after 2 seconds of simulated time.
- **Level transition announcement**: After all dots are cleared, the snapshot overlay message contains the new level number.
- **Keyboard input mapping**: Simulated `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`, `w`, `a`, `s`, `d` keydown events each produce the correct direction in the input queue.
- **HUD theme name**: The `hud.theme` field in the snapshot equals the active theme's `id`.
- **Game Over overlay**: When in `game-over` state, `hud.overlayMessage` is non-null and contains the final score and level.
- **Level clear**: Collecting all dots and pellets in a minimal test maze transitions the state from `playing` to `level-transition`.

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
