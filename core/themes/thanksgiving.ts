/**
 * Thanksgiving theme — complete stub with placeholder asset paths.
 *
 * All ThemeAssets fields are populated so Property 15 (every registered theme
 * has all required asset slots) passes without further changes.
 *
 * Requirements: 5.3
 */

import type { Theme, ThemeAssets } from './ThemeRegistry.js';
import type { ThemeRegistry } from './ThemeRegistry.js';

// ---------------------------------------------------------------------------
// Assets
// ---------------------------------------------------------------------------

const assets: ThemeAssets = {
  kiroSpriteSheet: 'assets/thanksgiving/kiro.png',

  enemySpriteSheets: {
    normal: {
      blinky: 'assets/thanksgiving/enemy-blinky.png',
      pinky: 'assets/thanksgiving/enemy-pinky.png',
      inky: 'assets/thanksgiving/enemy-inky.png',
      clyde: 'assets/thanksgiving/enemy-clyde.png',
    },
    // Frightened enemies display as corn husks in this theme.
    frightened: 'assets/thanksgiving/enemy-frightened.png',
  },

  mazeTileSet: 'assets/thanksgiving/maze-tiles.png',
  dotSprite: 'assets/thanksgiving/dot.png',
  powerPelletSprite: 'assets/thanksgiving/power-pellet.png',
  ghostPelletSprite: 'assets/thanksgiving/ghost-pellet.png',

  // Food items: turkey leg, pie slice, cornucopia, cranberry sauce.
  foodItemSprites: [
    'assets/thanksgiving/food-turkey-leg.png',
    'assets/thanksgiving/food-pie-slice.png',
    'assets/thanksgiving/food-cornucopia.png',
    'assets/thanksgiving/food-cranberry-sauce.png',
  ],

  // Warm autumn color scheme.
  backgroundColor: '#8B4513',
  wallColor: '#FFA500',
};

// ---------------------------------------------------------------------------
// Theme definition
// ---------------------------------------------------------------------------

const thanksgivingTheme: Theme = {
  id: 'thanksgiving',
  displayName: 'Thanksgiving',
  assets,
};

// ---------------------------------------------------------------------------
// Registration helper
// ---------------------------------------------------------------------------

/**
 * Registers the Thanksgiving theme in the given `ThemeRegistry`.
 * Call this once during application initialisation before `setTheme('thanksgiving')`.
 */
export function registerThanksgivingTheme(registry: ThemeRegistry): void {
  registry.register(thanksgivingTheme);
}
