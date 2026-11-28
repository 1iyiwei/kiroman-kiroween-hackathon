/**
 * Halloween theme — the default theme for Kiroman.
 *
 * Defines sprite sheet paths/keys for every visual slot required by
 * ThemeAssets and registers the theme with the provided ThemeRegistry.
 *
 * Asset keys use relative paths; the actual image files are loaded by the
 * platform layer (web renderer or Android renderer) at runtime.
 *
 * Zero platform imports — no browser, DOM, or Android APIs.
 *
 * Requirements: 5.2
 */

import type { Theme } from './ThemeRegistry.js';
import { ThemeRegistry } from './ThemeRegistry.js';

// ---------------------------------------------------------------------------
// Halloween Theme definition
// ---------------------------------------------------------------------------

/**
 * Complete Halloween asset set.
 *
 * Food items in Frightened Mode (one per enemy slot):
 *   [0] candy corn        — Blinky's frightened form
 *   [1] ghost-shaped cookie — Pinky's frightened form
 *   [2] pumpkin candy     — Inky's frightened form
 *   [3] spider candy      — Clyde's frightened form
 */
export const halloweenTheme: Theme = {
  id: 'halloween',
  displayName: 'Halloween',
  assets: {
    kiroSpriteSheet: 'assets/halloween/kiro.png',
    enemySpriteSheets: {
      normal: {
        blinky: 'assets/halloween/blinky.png',
        pinky:  'assets/halloween/pinky.png',
        inky:   'assets/halloween/inky.png',
        clyde:  'assets/halloween/clyde.png',
      },
      frightened: 'assets/halloween/frightened.png',
    },
    mazeTileSet:        'assets/halloween/maze-tiles.png',
    dotSprite:          'assets/halloween/dot.png',
    powerPelletSprite:  'assets/halloween/power-pellet.png',
    ghostPelletSprite:  'assets/halloween/ghost-pellet.png',
    foodItemSprites: [
      'assets/halloween/candy-corn.png',         // Blinky → candy corn
      'assets/halloween/ghost-shaped-cookie.png', // Pinky  → ghost-shaped cookie
      'assets/halloween/pumpkin-candy.png',       // Inky   → pumpkin candy
      'assets/halloween/spider-candy.png',        // Clyde  → spider candy
    ],
    backgroundColor: '#0a0a0a',
    wallColor:       '#ff6600',
  },
};

// ---------------------------------------------------------------------------
// Registration helper
// ---------------------------------------------------------------------------

/**
 * Registers the Halloween theme with the given `ThemeRegistry`.
 *
 * Using a factory function instead of a top-level side effect avoids circular
 * dependency issues that can arise when multiple theme modules import a shared
 * registry singleton.
 *
 * Call this once during application initialisation before the first
 * `themeRegistry.getActive()` call.
 */
export function registerHalloweenTheme(registry: ThemeRegistry): void {
  registry.register(halloweenTheme);
}
