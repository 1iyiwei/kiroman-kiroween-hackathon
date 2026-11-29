/**
 * GameState.ts — Game state machine for Kiroman.
 *
 * Implements a discriminated union of game states and all legal transitions
 * between them. Tracks dying and level-transition timers and provides the
 * overlay message for the HUD.
 *
 * Zero platform imports — no browser, DOM, or Android APIs.
 *
 * State machine transitions (from design §2):
 *   start ──(space)──► playing
 *   playing ──(all dots cleared)──► level-transition ──(2s)──► playing
 *   playing ──(collision, lives > 0)──► dying ──(2s)──► playing
 *   playing ──(collision, lives = 0)──► game-over
 *   game-over ──(restart input)──► start
 *   playing | dying | level-transition ──(pause)──► paused ──(resume)──► previous state
 *
 * Requirements: 6.1, 6.2, 6.3, 7.3
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type GameStatus =
  | 'start'
  | 'playing'
  | 'paused'
  | 'dying'
  | 'level-transition'
  | 'game-over';

/**
 * All mutable game-state-machine data.
 * Owned by GameCore; never exposed directly — callers receive snapshots.
 */
export interface GameStateData {
  status: GameStatus;
  /**
   * Counts down from DYING_DURATION (2 s) while in `dying` state.
   * Automatically transitions to `playing` when it reaches 0.
   */
  dyingTimer: number;
  /**
   * Counts down from LEVEL_TRANSITION_DURATION (2 s) while in
   * `level-transition` state. Automatically transitions to `playing` when
   * it reaches 0.
   */
  levelTransitionTimer: number;
  /**
   * While `paused`, the state to return to on resume. The dying and
   * level-transition timers are kept unchanged, so resuming continues exactly
   * where the game stopped.
   */
  resumeStatus?: PausableStatus;
}

/** States that can be paused. */
export type PausableStatus = 'playing' | 'dying' | 'level-transition';

/** True when `status` can be paused. */
export function isPausable(status: GameStatus): status is PausableStatus {
  return status === 'playing' || status === 'dying' || status === 'level-transition';
}

/**
 * Pauses a `playing`, `dying`, or `level-transition` game. Any other state is
 * returned unchanged.
 */
export function transitionToPaused(state: GameStateData): GameStateData {
  if (!isPausable(state.status)) return state;
  return { ...state, status: 'paused', resumeStatus: state.status };
}

/** Resumes a paused game to the state it was paused from. Otherwise a no-op. */
export function transitionFromPaused(state: GameStateData): GameStateData {
  if (state.status !== 'paused' || !state.resumeStatus) return state;
  const { resumeStatus, ...rest } = state;
  return { ...rest, status: resumeStatus };
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Duration of the dying state in seconds (Requirement 6.2). */
export const DYING_DURATION = 2.0;

/** Duration of the level-transition state in seconds (Requirement 7.3). */
export const LEVEL_TRANSITION_DURATION = 2.0;

// ---------------------------------------------------------------------------
// Result type returned by updateGameState
// ---------------------------------------------------------------------------

export interface UpdateGameStateResult {
  /** The new state data after applying dt and any events. */
  state: GameStateData;
  /**
   * True when the dying timer expired and the game transitioned back to
   * `playing`. GameCore should reset entity positions on this tick.
   */
  resetEntities: boolean;
  /**
   * True when the level-transition timer expired and the game transitioned
   * back to `playing`. GameCore should load the next level on this tick.
   */
  newLevel: boolean;
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

/**
 * Returns the initial `GameStateData` for a new game session.
 * The game always starts in the `start` state waiting for the first input.
 */
export function createInitialGameState(): GameStateData {
  return {
    status: 'start',
    dyingTimer: 0,
    levelTransitionTimer: 0,
  };
}

// ---------------------------------------------------------------------------
// Transition helpers
// ---------------------------------------------------------------------------

/**
 * Transitions to `playing` from `start`, `dying`, or `level-transition`.
 * Calling this from any other state is a no-op; the existing state is
 * returned unchanged (guards against accidental misuse).
 */
export function transitionToPlaying(state: GameStateData): GameStateData {
  if (
    state.status !== 'start' &&
    state.status !== 'dying' &&
    state.status !== 'level-transition'
  ) {
    return state;
  }
  return {
    status: 'playing',
    dyingTimer: 0,
    levelTransitionTimer: 0,
  };
}

/**
 * Transitions from `playing` to `dying`.
 * Starts the 2-second dying timer.
 * Calling this from any state other than `playing` is a no-op.
 */
export function transitionToDying(state: GameStateData): GameStateData {
  if (state.status !== 'playing') {
    return state;
  }
  return {
    status: 'dying',
    dyingTimer: DYING_DURATION,
    levelTransitionTimer: 0,
  };
}

/**
 * Transitions from `playing` to `level-transition`.
 * Starts the 2-second level-transition timer.
 * Calling this from any state other than `playing` is a no-op.
 */
export function transitionToLevelTransition(state: GameStateData): GameStateData {
  if (state.status !== 'playing') {
    return state;
  }
  return {
    status: 'level-transition',
    dyingTimer: 0,
    levelTransitionTimer: LEVEL_TRANSITION_DURATION,
  };
}

/**
 * Transitions from `playing` (lives === 0) to `game-over`.
 * Calling this from any state other than `playing` is a no-op.
 */
export function transitionToGameOver(state: GameStateData): GameStateData {
  if (state.status !== 'playing') {
    return state;
  }
  return {
    status: 'game-over',
    dyingTimer: 0,
    levelTransitionTimer: 0,
  };
}

// ---------------------------------------------------------------------------
// Overlay messages
// ---------------------------------------------------------------------------

/**
 * Returns the overlay message string appropriate for the current state, or
 * `null` when no overlay should be shown.
 *
 * Rules (from design §2 Overlay messages):
 *   - `start`:            "PRESS SPACE TO START"
 *   - `playing`:          null
 *   - `paused`:           "PAUSED"
 *   - `dying`:            null  (Kiro death animation plays, no text)
 *   - `level-transition`: "LEVEL {N}"   where N is the new level number
 *   - `game-over`:        "GAME OVER — Score: {score} Level: {level}"
 *
 * @param state  Current GameStateData.
 * @param level  Current level number (shown in level-transition and game-over).
 * @param score  Current score (shown in game-over message).
 */
export function getOverlayMessage(
  state: GameStateData,
  level: number,
  score: number,
): string | null {
  switch (state.status) {
    case 'start':
      return 'PRESS SPACE TO START';
    case 'playing':
      return null;
    case 'paused':
      return 'PAUSED';
    case 'dying':
      return null;
    case 'level-transition':
      return `LEVEL ${level}`;
    case 'game-over':
      return `GAME OVER — Score: ${score} Level: ${level}`;
  }
}

// ---------------------------------------------------------------------------
// Input events that the state machine handles directly
// ---------------------------------------------------------------------------

export type GameInputEvent =
  | { type: 'start-game' }   // space bar on the start screen
  | { type: 'restart' };     // any restart input on the game-over screen

// ---------------------------------------------------------------------------
// Main update function
// ---------------------------------------------------------------------------

/**
 * Advances the state machine by `dt` seconds and applies any game events.
 *
 * This is the single entry point called by GameCore on every tick. It:
 *   1. Counts down the dying / level-transition timers.
 *   2. Fires automatic transitions when timers expire.
 *   3. Processes input events (start-game, restart).
 *   4. Processes collision / level-clear events.
 *
 * Returns an `UpdateGameStateResult` with the new state and two boolean flags
 * that signal GameCore to perform side effects (reset entities / load next
 * level). These flags are set for exactly one tick — the tick on which the
 * timer expired or the event was processed.
 *
 * @param state           Current state data.
 * @param dt              Elapsed time in seconds this tick.
 * @param collisionResult Collision flags from CollisionSystem for this tick.
 * @param lives           Current lives count (drives dying vs. game-over).
 * @param inputEvent      Optional game-flow input (start / restart) this tick.
 */
export function updateGameState(
  state: GameStateData,
  dt: number,
  collisionResult: {
    kiroHit: boolean;
    allDotsCleared: boolean;
  },
  lives: number,
  inputEvent: GameInputEvent | null,
): UpdateGameStateResult {
  let current: GameStateData = { ...state };
  let resetEntities = false;
  let newLevel = false;

  // -------------------------------------------------------------------------
  // 1. Timer countdowns and automatic transitions
  // -------------------------------------------------------------------------

  if (current.status === 'dying') {
    current = { ...current, dyingTimer: current.dyingTimer - dt };

    if (current.dyingTimer <= 0) {
      // Dying timer expired — resume playing and signal entity reset.
      current = {
        status: 'playing',
        dyingTimer: 0,
        levelTransitionTimer: 0,
      };
      resetEntities = true;
    }
  } else if (current.status === 'level-transition') {
    current = { ...current, levelTransitionTimer: current.levelTransitionTimer - dt };

    if (current.levelTransitionTimer <= 0) {
      // Level-transition timer expired — resume playing and signal level load.
      current = {
        status: 'playing',
        dyingTimer: 0,
        levelTransitionTimer: 0,
      };
      newLevel = true;
    }
  }

  // -------------------------------------------------------------------------
  // 2. Input events (only relevant from certain states)
  // -------------------------------------------------------------------------

  if (inputEvent !== null) {
    if (inputEvent.type === 'start-game' && current.status === 'start') {
      // Space bar on start screen → begin playing.
      current = {
        status: 'playing',
        dyingTimer: 0,
        levelTransitionTimer: 0,
      };
    } else if (inputEvent.type === 'restart' && current.status === 'game-over') {
      // Restart input on game-over → back to start screen.
      current = {
        status: 'start',
        dyingTimer: 0,
        levelTransitionTimer: 0,
      };
    }
  }

  // -------------------------------------------------------------------------
  // 3. Collision / level-clear events (only meaningful while playing)
  // -------------------------------------------------------------------------

  if (current.status === 'playing') {
    if (collisionResult.kiroHit) {
      if (lives <= 0) {
        // Lives exhausted — game over (Requirement 6.1).
        current = {
          status: 'game-over',
          dyingTimer: 0,
          levelTransitionTimer: 0,
        };
      } else {
        // Lives remain — enter dying state (Requirement 6.2).
        current = {
          status: 'dying',
          dyingTimer: DYING_DURATION,
          levelTransitionTimer: 0,
        };
      }
    } else if (collisionResult.allDotsCleared) {
      // All dots collected — start level transition (Requirement 3.4 / 7.3).
      current = {
        status: 'level-transition',
        dyingTimer: 0,
        levelTransitionTimer: LEVEL_TRANSITION_DURATION,
      };
    }
  }

  return { state: current, resetEntities, newLevel };
}
