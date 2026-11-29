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
  kiroSpriteSheet: 'assets/thanksgiving/kiro.svg',

  enemySpriteSheets: {
    normal: {
      blinky: 'assets/thanksgiving/enemy-blinky.svg',
      pinky: 'assets/thanksgiving/enemy-pinky.svg',
      inky: 'assets/thanksgiving/enemy-inky.svg',
      clyde: 'assets/thanksgiving/enemy-clyde.svg',
    },
    // Frightened enemies display as corn husks in this theme.
    frightened: 'assets/thanksgiving/enemy-frightened.svg',
  },

  mazeTileSet: 'assets/thanksgiving/maze-tiles.svg',
  dotSprite: 'assets/thanksgiving/dot.svg',
  powerPelletSprite: 'assets/thanksgiving/power-pellet.svg',
  ghostPelletSprite: 'assets/thanksgiving/ghost-pellet.svg',

  // Food items: turkey leg, pie slice, cornucopia, cranberry sauce.
  foodItemSprites: [
    'assets/thanksgiving/food-turkey-leg.svg',
    'assets/thanksgiving/food-pie-slice.svg',
    'assets/thanksgiving/food-cornucopia.svg',
    'assets/thanksgiving/food-cranberry-sauce.svg',
  ],

  // Warm autumn color scheme: dark walnut background, amber walls.
  backgroundColor: '#1c0f06',
  wallColor: '#e8912d',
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
