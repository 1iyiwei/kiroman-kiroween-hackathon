/**
 * ThemeRegistry — manages pluggable visual themes for Kiroman.
 *
 * Zero platform imports — no browser, DOM, or Android APIs.
 * console.warn is a standard JS API and is intentionally used here.
 */

import type { EnemyId } from '../entities/PacManEnemy.js';

// ---------------------------------------------------------------------------
// Interfaces
// ---------------------------------------------------------------------------

export interface ThemeAssets {
  kiroSpriteSheet: string;
  enemySpriteSheets: {
    normal: Record<EnemyId, string>;
    /** Shared sprite sheet used for all enemies in frightened mode. */
    frightened: string;
  };
  mazeTileSet: string;
  dotSprite: string;
  powerPelletSprite: string;
  ghostPelletSprite: string;
  /** One sprite per enemy slot: [blinky, pinky, inky, clyde]. */
  foodItemSprites: [string, string, string, string];
  /** CSS hex color, e.g. "#000000". */
  backgroundColor: string;
  /** CSS hex color, e.g. "#2121de". */
  wallColor: string;
}

export interface Theme {
  id: string;
  displayName: string;
  assets: ThemeAssets;
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

export class ThemeRegistry {
  private themes = new Map<string, Theme>();
  private activeId = 'halloween';

  /**
   * Adds a theme to the registry, keyed by its `id`.
   * Registering a theme with a duplicate ID overwrites the previous entry.
   */
  register(theme: Theme): void {
    this.themes.set(theme.id, theme);
  }

  /**
   * Returns the currently active theme.
   * Throws if no theme matching the active ID is registered — this should not
   * happen in a correctly initialised application.
   */
  getActive(): Theme {
    const theme = this.themes.get(this.activeId);
    if (!theme) {
      throw new Error(
        `ThemeRegistry: active theme "${this.activeId}" is not registered. ` +
          `Call register() with this ID before calling getActive().`
      );
    }
    return theme;
  }

  /**
   * Switches the active theme to the given `id`.
   * Logs a warning and keeps the current theme unchanged if `id` is unknown.
   */
  setActive(id: string): void {
    if (!this.themes.has(id)) {
      console.warn(
        `ThemeRegistry: unknown theme ID "${id}" — keeping current theme "${this.activeId}".`
      );
      return;
    }
    this.activeId = id;
  }

  /**
   * Returns the IDs of all registered themes in insertion order.
   */
  list(): string[] {
    return Array.from(this.themes.keys());
  }
}
