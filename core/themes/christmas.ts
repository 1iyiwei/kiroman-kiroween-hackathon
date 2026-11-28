/**
 * Christmas theme — complete stub with placeholder asset paths.
 *
 * All ThemeAssets fields are populated so Property 15 (every registered theme
 * has all required asset slots) passes without further changes.
 *
 * Requirements: 5.4
 */

import type { Theme, ThemeAssets } from './ThemeRegistry.js';
import type { ThemeRegistry } from './ThemeRegistry.js';

// ---------------------------------------------------------------------------
// Assets
// ---------------------------------------------------------------------------

const assets: ThemeAssets = {
  kiroSpriteSheet: 'assets/christmas/kiro.svg',

  enemySpriteSheets: {
    normal: {
      blinky: 'assets/christmas/enemy-blinky.svg',
      pinky: 'assets/christmas/enemy-pinky.svg',
      inky: 'assets/christmas/enemy-inky.svg',
      clyde: 'assets/christmas/enemy-clyde.svg',
    },
    // Frightened enemies display as melting snowmen in this theme.
    frightened: 'assets/christmas/enemy-frightened.svg',
  },

  mazeTileSet: 'assets/christmas/maze-tiles.svg',
  dotSprite: 'assets/christmas/dot.svg',
  powerPelletSprite: 'assets/christmas/power-pellet.svg',
  ghostPelletSprite: 'assets/christmas/ghost-pellet.svg',

  // Food items: candy cane, ornament, gingerbread man, snowflake.
  foodItemSprites: [
    'assets/christmas/food-candy-cane.svg',
    'assets/christmas/food-ornament.svg',
    'assets/christmas/food-gingerbread-man.svg',
    'assets/christmas/food-snowflake.svg',
  ],

  // Festive dark green and red color scheme.
  backgroundColor: '#0a1a0a',
  wallColor: '#cc0000',
};

// ---------------------------------------------------------------------------
// Theme definition
// ---------------------------------------------------------------------------

const christmasTheme: Theme = {
  id: 'christmas',
  displayName: 'Christmas',
  assets,
};

// ---------------------------------------------------------------------------
// Registration helper
// ---------------------------------------------------------------------------

/**
 * Registers the Christmas theme in the given `ThemeRegistry`.
 * Call this once during application initialisation before `setTheme('christmas')`.
 */
export function registerChristmasTheme(registry: ThemeRegistry): void {
  registry.register(christmasTheme);
}
