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
  kiroSpriteSheet: 'assets/christmas/kiro.png',

  enemySpriteSheets: {
    normal: {
      blinky: 'assets/christmas/enemy-blinky.png',
      pinky: 'assets/christmas/enemy-pinky.png',
      inky: 'assets/christmas/enemy-inky.png',
      clyde: 'assets/christmas/enemy-clyde.png',
    },
    // Frightened enemies display as melting snowmen in this theme.
    frightened: 'assets/christmas/enemy-frightened.png',
  },

  mazeTileSet: 'assets/christmas/maze-tiles.png',
  dotSprite: 'assets/christmas/dot.png',
  powerPelletSprite: 'assets/christmas/power-pellet.png',
  ghostPelletSprite: 'assets/christmas/ghost-pellet.png',

  // Food items: candy cane, ornament, gingerbread man, snowflake.
  foodItemSprites: [
    'assets/christmas/food-candy-cane.png',
    'assets/christmas/food-ornament.png',
    'assets/christmas/food-gingerbread-man.png',
    'assets/christmas/food-snowflake.png',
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
