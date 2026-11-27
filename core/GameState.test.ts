/**
 * Tests for GameState.ts — state machine transitions, timers, and overlay messages.
 *
 * Requirements: 6.1, 6.2, 6.3, 7.3
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialGameState,
  transitionToPlaying,
  transitionToDying,
  transitionToLevelTransition,
  transitionToGameOver,
  updateGameState,
  getOverlayMessage,
  DYING_DURATION,
  LEVEL_TRANSITION_DURATION,
} from './GameState.js';
import type { GameStateData } from './GameState.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const NO_EVENTS = { kiroHit: false, allDotsCleared: false };

function makeState(overrides: Partial<GameStateData> = {}): GameStateData {
  return { ...createInitialGameState(), ...overrides };
}

// ---------------------------------------------------------------------------
// createInitialGameState
// ---------------------------------------------------------------------------

describe('createInitialGameState', () => {
  it('starts in the start state', () => {
    const state = createInitialGameState();
    expect(state.status).toBe('start');
  });

  it('initializes both timers to 0', () => {
    const state = createInitialGameState();
    expect(state.dyingTimer).toBe(0);
    expect(state.levelTransitionTimer).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Discrete transition helpers
// ---------------------------------------------------------------------------

describe('transitionToPlaying', () => {
  it('transitions from start to playing', () => {
    const result = transitionToPlaying(makeState({ status: 'start' }));
    expect(result.status).toBe('playing');
  });

  it('transitions from dying to playing', () => {
    const result = transitionToPlaying(makeState({ status: 'dying', dyingTimer: 1.0 }));
    expect(result.status).toBe('playing');
    expect(result.dyingTimer).toBe(0);
  });

  it('transitions from level-transition to playing', () => {
    const result = transitionToPlaying(makeState({ status: 'level-transition', levelTransitionTimer: 0.5 }));
    expect(result.status).toBe('playing');
    expect(result.levelTransitionTimer).toBe(0);
  });

  it('is a no-op from playing', () => {
    const state = makeState({ status: 'playing' });
    expect(transitionToPlaying(state)).toBe(state);
  });

  it('is a no-op from game-over', () => {
    const state = makeState({ status: 'game-over' });
    expect(transitionToPlaying(state)).toBe(state);
  });

  it('is a no-op from paused', () => {
    const state = makeState({ status: 'paused' });
    expect(transitionToPlaying(state)).toBe(state);
  });
});

describe('transitionToDying', () => {
  it('transitions from playing to dying', () => {
    const result = transitionToDying(makeState({ status: 'playing' }));
    expect(result.status).toBe('dying');
  });

  it('sets dyingTimer to DYING_DURATION', () => {
    const result = transitionToDying(makeState({ status: 'playing' }));
    expect(result.dyingTimer).toBe(DYING_DURATION);
  });

  it('is a no-op from start', () => {
    const state = makeState({ status: 'start' });
    expect(transitionToDying(state)).toBe(state);
  });

  it('is a no-op from dying', () => {
    const state = makeState({ status: 'dying', dyingTimer: 1.5 });
    expect(transitionToDying(state)).toBe(state);
  });
});

describe('transitionToLevelTransition', () => {
  it('transitions from playing to level-transition', () => {
    const result = transitionToLevelTransition(makeState({ status: 'playing' }));
    expect(result.status).toBe('level-transition');
  });

  it('sets levelTransitionTimer to LEVEL_TRANSITION_DURATION', () => {
    const result = transitionToLevelTransition(makeState({ status: 'playing' }));
    expect(result.levelTransitionTimer).toBe(LEVEL_TRANSITION_DURATION);
  });

  it('is a no-op from start', () => {
    const state = makeState({ status: 'start' });
    expect(transitionToLevelTransition(state)).toBe(state);
  });
});

describe('transitionToGameOver', () => {
  it('transitions from playing to game-over', () => {
    const result = transitionToGameOver(makeState({ status: 'playing' }));
    expect(result.status).toBe('game-over');
  });

  it('is a no-op from start', () => {
    const state = makeState({ status: 'start' });
    expect(transitionToGameOver(state)).toBe(state);
  });

  it('is a no-op from dying', () => {
    const state = makeState({ status: 'dying', dyingTimer: 1.0 });
    expect(transitionToGameOver(state)).toBe(state);
  });
});

// ---------------------------------------------------------------------------
// getOverlayMessage
// ---------------------------------------------------------------------------

describe('getOverlayMessage', () => {
  it('returns "PRESS SPACE TO START" in start state', () => {
    expect(getOverlayMessage(makeState({ status: 'start' }), 1, 0)).toBe(
      'PRESS SPACE TO START',
    );
  });

  it('returns null in playing state', () => {
    expect(getOverlayMessage(makeState({ status: 'playing' }), 1, 100)).toBeNull();
  });

  it('returns "PAUSED" in paused state', () => {
    expect(getOverlayMessage(makeState({ status: 'paused' }), 1, 0)).toBe('PAUSED');
  });

  it('returns null in dying state', () => {
    expect(getOverlayMessage(makeState({ status: 'dying', dyingTimer: 1.5 }), 1, 0)).toBeNull();
  });

  it('returns "LEVEL N" in level-transition state', () => {
    expect(
      getOverlayMessage(makeState({ status: 'level-transition', levelTransitionTimer: 1.0 }), 3, 0),
    ).toBe('LEVEL 3');
  });

  it('contains score and level in game-over message', () => {
    const msg = getOverlayMessage(makeState({ status: 'game-over' }), 5, 12345);
    expect(msg).not.toBeNull();
    expect(msg).toContain('GAME OVER');
    expect(msg).toContain('12345');
    expect(msg).toContain('5');
  });
});

// ---------------------------------------------------------------------------
// updateGameState — start-game input
// ---------------------------------------------------------------------------

describe('updateGameState — start-game input', () => {
  it('transitions from start to playing on start-game event', () => {
    const state = makeState({ status: 'start' });
    const result = updateGameState(state, 0.016, NO_EVENTS, 3, { type: 'start-game' });
    expect(result.state.status).toBe('playing');
  });

  it('ignores start-game input when not in start state', () => {
    const state = makeState({ status: 'playing' });
    const result = updateGameState(state, 0.016, NO_EVENTS, 3, { type: 'start-game' });
    expect(result.state.status).toBe('playing');
  });
});

// ---------------------------------------------------------------------------
// updateGameState — restart input
// ---------------------------------------------------------------------------

describe('updateGameState — restart input', () => {
  it('transitions from game-over to start on restart event', () => {
    const state = makeState({ status: 'game-over' });
    const result = updateGameState(state, 0.016, NO_EVENTS, 0, { type: 'restart' });
    expect(result.state.status).toBe('start');
  });

  it('ignores restart input when not in game-over state', () => {
    const state = makeState({ status: 'start' });
    const result = updateGameState(state, 0.016, NO_EVENTS, 3, { type: 'restart' });
    expect(result.state.status).toBe('start');
  });
});

// ---------------------------------------------------------------------------
// updateGameState — collision handling
// ---------------------------------------------------------------------------

describe('updateGameState — kiroHit with lives remaining', () => {
  it('transitions from playing to dying when lives > 0', () => {
    const state = makeState({ status: 'playing' });
    const result = updateGameState(state, 0.016, { kiroHit: true, allDotsCleared: false }, 2, null);
    expect(result.state.status).toBe('dying');
  });

  it('sets dyingTimer to DYING_DURATION', () => {
    const state = makeState({ status: 'playing' });
    const result = updateGameState(state, 0.016, { kiroHit: true, allDotsCleared: false }, 2, null);
    expect(result.state.dyingTimer).toBe(DYING_DURATION);
  });

  it('does not set newLevel or resetEntities immediately on hit', () => {
    const state = makeState({ status: 'playing' });
    const result = updateGameState(state, 0.016, { kiroHit: true, allDotsCleared: false }, 2, null);
    expect(result.newLevel).toBe(false);
    expect(result.resetEntities).toBe(false);
  });
});

describe('updateGameState — kiroHit with no lives remaining (Requirement 6.1)', () => {
  it('transitions from playing to game-over when lives === 0', () => {
    const state = makeState({ status: 'playing' });
    const result = updateGameState(state, 0.016, { kiroHit: true, allDotsCleared: false }, 0, null);
    expect(result.state.status).toBe('game-over');
  });

  it('kiroHit is ignored when already in dying state', () => {
    const state = makeState({ status: 'dying', dyingTimer: 1.5 });
    const result = updateGameState(state, 0.016, { kiroHit: true, allDotsCleared: false }, 2, null);
    // Should remain in dying (timer counting down), not re-enter dying or game-over
    expect(result.state.status).toBe('dying');
  });
});

// ---------------------------------------------------------------------------
// updateGameState — all dots cleared (Requirement 7.3)
// ---------------------------------------------------------------------------

describe('updateGameState — allDotsCleared', () => {
  it('transitions from playing to level-transition when all dots cleared', () => {
    const state = makeState({ status: 'playing' });
    const result = updateGameState(state, 0.016, { kiroHit: false, allDotsCleared: true }, 3, null);
    expect(result.state.status).toBe('level-transition');
  });

  it('sets levelTransitionTimer to LEVEL_TRANSITION_DURATION', () => {
    const state = makeState({ status: 'playing' });
    const result = updateGameState(state, 0.016, { kiroHit: false, allDotsCleared: true }, 3, null);
    expect(result.state.levelTransitionTimer).toBe(LEVEL_TRANSITION_DURATION);
  });

  it('allDotsCleared is ignored when not playing', () => {
    const state = makeState({ status: 'dying', dyingTimer: 1.0 });
    const result = updateGameState(state, 0.016, { kiroHit: false, allDotsCleared: true }, 3, null);
    // Should remain in dying
    expect(result.state.status).toBe('dying');
  });
});

// ---------------------------------------------------------------------------
// updateGameState — dying timer countdown and auto-transition (Requirement 6.2)
// ---------------------------------------------------------------------------

describe('updateGameState — dying timer', () => {
  it('counts down the dyingTimer', () => {
    const state = makeState({ status: 'dying', dyingTimer: 2.0 });
    const result = updateGameState(state, 0.5, NO_EVENTS, 2, null);
    expect(result.state.dyingTimer).toBeCloseTo(1.5);
    expect(result.state.status).toBe('dying');
  });

  it('transitions to playing and signals resetEntities when timer expires', () => {
    const state = makeState({ status: 'dying', dyingTimer: 0.1 });
    const result = updateGameState(state, 0.5, NO_EVENTS, 2, null);
    expect(result.state.status).toBe('playing');
    expect(result.resetEntities).toBe(true);
    expect(result.newLevel).toBe(false);
  });

  it('resetEntities is false when timer has not expired', () => {
    const state = makeState({ status: 'dying', dyingTimer: 1.5 });
    const result = updateGameState(state, 0.016, NO_EVENTS, 2, null);
    expect(result.resetEntities).toBe(false);
  });

  it('simulates full 2-second death sequence', () => {
    // Start from playing, get hit
    let state = makeState({ status: 'playing' });
    let result = updateGameState(state, 0.016, { kiroHit: true, allDotsCleared: false }, 2, null);
    expect(result.state.status).toBe('dying');

    // Tick through almost the full duration
    state = result.state;
    result = updateGameState(state, 1.9, NO_EVENTS, 2, null);
    expect(result.state.status).toBe('dying');
    expect(result.resetEntities).toBe(false);

    // Final tick pushes it over 2 s total
    state = result.state;
    result = updateGameState(state, 0.2, NO_EVENTS, 2, null);
    expect(result.state.status).toBe('playing');
    expect(result.resetEntities).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// updateGameState — level-transition timer countdown and auto-transition (Req. 7.3)
// ---------------------------------------------------------------------------

describe('updateGameState — level-transition timer', () => {
  it('counts down the levelTransitionTimer', () => {
    const state = makeState({ status: 'level-transition', levelTransitionTimer: 2.0 });
    const result = updateGameState(state, 0.5, NO_EVENTS, 3, null);
    expect(result.state.levelTransitionTimer).toBeCloseTo(1.5);
    expect(result.state.status).toBe('level-transition');
  });

  it('transitions to playing and signals newLevel when timer expires', () => {
    const state = makeState({ status: 'level-transition', levelTransitionTimer: 0.1 });
    const result = updateGameState(state, 0.5, NO_EVENTS, 3, null);
    expect(result.state.status).toBe('playing');
    expect(result.newLevel).toBe(true);
    expect(result.resetEntities).toBe(false);
  });

  it('newLevel is false when timer has not expired', () => {
    const state = makeState({ status: 'level-transition', levelTransitionTimer: 1.5 });
    const result = updateGameState(state, 0.016, NO_EVENTS, 3, null);
    expect(result.newLevel).toBe(false);
  });

  it('simulates full 2-second level-transition sequence', () => {
    // Trigger level-transition from playing
    let state = makeState({ status: 'playing' });
    let result = updateGameState(state, 0.016, { kiroHit: false, allDotsCleared: true }, 3, null);
    expect(result.state.status).toBe('level-transition');

    // Tick through most of the duration
    state = result.state;
    result = updateGameState(state, 1.9, NO_EVENTS, 3, null);
    expect(result.state.status).toBe('level-transition');
    expect(result.newLevel).toBe(false);

    // Final tick completes the transition
    state = result.state;
    result = updateGameState(state, 0.2, NO_EVENTS, 3, null);
    expect(result.state.status).toBe('playing');
    expect(result.newLevel).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// updateGameState — no-op when dt = 0 in timer states
// ---------------------------------------------------------------------------

describe('updateGameState — no-op for zero dt', () => {
  it('does not change dying state with dt = 0', () => {
    const state = makeState({ status: 'dying', dyingTimer: 1.5 });
    const result = updateGameState(state, 0, NO_EVENTS, 2, null);
    expect(result.state.dyingTimer).toBe(1.5);
    expect(result.state.status).toBe('dying');
    expect(result.resetEntities).toBe(false);
  });

  it('does not change level-transition state with dt = 0', () => {
    const state = makeState({ status: 'level-transition', levelTransitionTimer: 1.0 });
    const result = updateGameState(state, 0, NO_EVENTS, 3, null);
    expect(result.state.levelTransitionTimer).toBe(1.0);
    expect(result.state.status).toBe('level-transition');
    expect(result.newLevel).toBe(false);
  });
});
