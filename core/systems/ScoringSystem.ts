/**
 * ScoringSystem — manages cumulative score, lives, combo tracking, and bonus life.
 *
 * Responsibilities:
 *  - Accumulate score from ScoreEvent arrays produced by CollisionSystem.
 *  - Track the combo counter (number of enemies eaten per power-pellet activation).
 *  - Award a bonus life the first time the score crosses BONUS_LIFE_THRESHOLD.
 *  - Expose `pendingEvents` for the current tick (cleared after each GameSnapshot is built).
 *  - Provide reset/decrement/resetCombo operations for GameCore to call at the right moments.
 *
 * Zero platform imports. Stateful class — one instance per game session.
 *
 * Requirements: 3.2, 3.3, 3.5, 4.5
 */

import { BONUS_LIFE_THRESHOLD, COMBO_POINTS, INITIAL_LIVES } from '../config.js';
import type { ScoreEvent } from '../types.js';

// ---------------------------------------------------------------------------
// State shape
// ---------------------------------------------------------------------------

export interface ScoringState {
  /** Current cumulative score. */
  score: number;

  /** Current life count. */
  lives: number;

  /**
   * Index into COMBO_POINTS for the next enemy eat in the current power-pellet
   * activation. 0 = first eat (200 pts), 1 = second (400 pts), etc.
   * Resets to 0 on each new power-pellet activation.
   */
  comboIndex: number;

  /**
   * One-time flag per session. Set to true after the bonus life is awarded;
   * prevents any further bonus lives even if the score drops and climbs again
   * (which cannot happen in normal play, but the flag makes the invariant explicit).
   */
  bonusLifeAwarded: boolean;

  /**
   * Score events accumulated during the current tick.
   * GameCore reads these when building the GameSnapshot and then calls
   * `clearPendingEvents()` to reset the array.
   */
  pendingEvents: ScoreEvent[];
}

// ---------------------------------------------------------------------------
// ScoringSystem class
// ---------------------------------------------------------------------------

export class ScoringSystem {
  private state: ScoringState;

  constructor() {
    this.state = ScoringSystem.initialState();
  }

  // -------------------------------------------------------------------------
  // Static helpers
  // -------------------------------------------------------------------------

  private static initialState(): ScoringState {
    return {
      score: 0,
      lives: INITIAL_LIVES,
      comboIndex: 0,
      bonusLifeAwarded: false,
      pendingEvents: [],
    };
  }

  // -------------------------------------------------------------------------
  // Read accessors
  // -------------------------------------------------------------------------

  get score(): number {
    return this.state.score;
  }

  get lives(): number {
    return this.state.lives;
  }

  get comboIndex(): number {
    return this.state.comboIndex;
  }

  get bonusLifeAwarded(): boolean {
    return this.state.bonusLifeAwarded;
  }

  /** Events accumulated so far this tick. Read-only view for the caller. */
  get pendingEvents(): readonly ScoreEvent[] {
    return this.state.pendingEvents;
  }

  // -------------------------------------------------------------------------
  // Core mutation — apply a batch of ScoreEvents from CollisionSystem
  // -------------------------------------------------------------------------

  /**
   * Process a `ScoreEvent[]` produced by CollisionSystem.
   *
   * For each event:
   *  - Add the event's points to `score`.
   *  - After adding points, check the bonus-life threshold (one-time).
   *  - Increment `comboIndex` for every `eat-enemy` event processed.
   *  - Accumulate all events (and any generated `bonus-life` event) into
   *    `pendingEvents`.
   *
   * Callers must call `resetCombo()` separately when a new power pellet is
   * collected (i.e., before the next batch of eat-enemy events is generated).
   */
  applyScoreEvents(events: ScoreEvent[]): void {
    for (const event of events) {
      // Accumulate the incoming event into pendingEvents.
      this.state.pendingEvents.push(event);

      // Add points to the score.
      if (
        event.type === 'dot' ||
        event.type === 'pellet' ||
        event.type === 'ghost-pellet' ||
        event.type === 'eat-enemy'
      ) {
        const scoreBefore = this.state.score;
        this.state.score += event.points;

        // Advance the combo counter after each enemy eat.
        if (event.type === 'eat-enemy') {
          // comboIndex already reflects the tier used for this eat; advance it
          // so the next eat in the same activation uses the next tier.
          this.state.comboIndex = Math.min(
            this.state.comboIndex + 1,
            COMBO_POINTS.length - 1,
          );
        }

        // Check bonus-life threshold crossing (one-time per session).
        this.checkBonusLife(scoreBefore);
      }
      // 'bonus-life' events coming in from outside are accepted and queued
      // but do not trigger another life award — only our internal threshold
      // check drives bonus lives.
    }
  }

  // -------------------------------------------------------------------------
  // Combo management
  // -------------------------------------------------------------------------

  /**
   * Reset the combo counter to 0.
   * Call this whenever a new Power Pellet is collected (before the next batch
   * of eat-enemy events), so the first enemy eaten in the new activation
   * awards 200 pts again.
   */
  resetCombo(): void {
    this.state.comboIndex = 0;
  }

  // -------------------------------------------------------------------------
  // Lives management
  // -------------------------------------------------------------------------

  /**
   * Decrement lives by 1.
   * GameCore calls this when Kiro touches a non-frightened enemy.
   * Does not go below 0.
   */
  decrementLives(): void {
    if (this.state.lives > 0) {
      this.state.lives -= 1;
    }
  }

  /**
   * Increment lives by 1 (used by the bonus-life award).
   * Exposed publicly so GameCore can also grant lives externally if needed.
   */
  awardLife(): void {
    this.state.lives += 1;
  }

  // -------------------------------------------------------------------------
  // Session reset
  // -------------------------------------------------------------------------

  /**
   * Reset all scoring state to its initial values.
   * Call at the start of a new game session (not between levels — the design
   * requires score and lives to be preserved across level transitions).
   */
  reset(): void {
    this.state = ScoringSystem.initialState();
  }

  // -------------------------------------------------------------------------
  // Tick boundary
  // -------------------------------------------------------------------------

  /**
   * Clear the `pendingEvents` array.
   * GameCore calls this after it has incorporated `pendingEvents` into the
   * `GameSnapshot` for the current tick, so the array starts empty next tick.
   */
  clearPendingEvents(): void {
    this.state.pendingEvents = [];
  }

  // -------------------------------------------------------------------------
  // Snapshot helper
  // -------------------------------------------------------------------------

  /**
   * Returns a plain-object snapshot of the scoring state suitable for
   * embedding in `GameSnapshot`. The `pendingEvents` reference is a copy so
   * the caller's snapshot stays stable after `clearPendingEvents()` is called.
   */
  getSnapshot(): {
    score: number;
    lives: number;
    comboIndex: number;
    bonusLifeAwarded: boolean;
    pendingEvents: ScoreEvent[];
  } {
    return {
      score: this.state.score,
      lives: this.state.lives,
      comboIndex: this.state.comboIndex,
      bonusLifeAwarded: this.state.bonusLifeAwarded,
      pendingEvents: [...this.state.pendingEvents],
    };
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  /**
   * Check whether the score just crossed BONUS_LIFE_THRESHOLD for the first time.
   * If so, award a life and emit a `bonus-life` event.
   */
  private checkBonusLife(scoreBefore: number): void {
    if (
      !this.state.bonusLifeAwarded &&
      scoreBefore < BONUS_LIFE_THRESHOLD &&
      this.state.score >= BONUS_LIFE_THRESHOLD
    ) {
      this.state.bonusLifeAwarded = true;
      this.state.lives += 1;
      this.state.pendingEvents.push({ type: 'bonus-life' });
    }
  }
}
