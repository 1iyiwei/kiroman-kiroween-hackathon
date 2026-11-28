# [Kiroween 2026](https://kiroween.devpost.com/)
## Kiroman

A holiday-themed, role-reversed Pac-Man game. The game logic lives in `core/` (platform-agnostic, no DOM). The browser frontend lives in `web/`.

### Setup and run

```sh
npm install      # first time only
npm run dev      # starts the Vite server
```

Open the URL Vite prints, usually http://localhost:5173.

### Controls

- Start: press Space, an arrow key or WASD, or swipe on a touch device.
- Move: arrow keys or WASD, or swipe.
- Restart after Game Over: Space or swipe.
- Cycle themes (Halloween, Thanksgiving, Christmas): T.

### Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite server |
| `npm test` | Run the test suite (Vitest) |
| `npm run test:watch` | Run tests in watch mode |
| `npm run typecheck` | Type-check with TypeScript |
| `npm run build` | Type-check and write the production build to `dist/` |
| `npm run preview` | Serve the production build locally |

### Adding or replacing a skin

A skin is the set of SVG sprite files for one theme. Files live in `web/public/assets/<theme>/` and are referenced by the theme's `assets` paths in `core/themes/<id>.ts`. The browser serves them from `assets/<theme>/<file>.svg`.

#### Sprite strip convention

Each file is a horizontal strip of square frames, drawn left to right.

- Frame size is 64 x 64 authoring units.
- `width` = frames x 64, `height` = 64, and `viewBox="0 0 <width> 64"`.
- Use only shapes, gradients and strokes. No embedded raster images, scripts or external references.
- Single-frame sprites are strips with one frame. Center the item and leave a transparent margin.

| Slot | Frames | Content |
| --- | --- | --- |
| `kiroSpriteSheet` | 4 | Mouth closed, half open, open, half open. Face right; the renderer rotates and mirrors for other directions. |
| `enemySpriteSheets.normal.*` | 2 | Body wobble. Face neutral. |
| `enemySpriteSheets.frightened` | 2 | Scared blob shared by all enemies. |
| `mazeTileSet` | 1 | Optional wall texture, transparent where none is wanted. |
| `dotSprite`, `powerPelletSprite`, `ghostPelletSprite` | 1 | Item centered in the frame. |
| `foodItemSprites[0..3]` | 1 | One food item per enemy (blinky, pinky, inky, clyde). |

#### File names per theme

| Slot | `halloween` | `thanksgiving` | `christmas` |
| --- | --- | --- | --- |
| Kiro | `kiro.svg` | `kiro.svg` | `kiro.svg` |
| Blinky | `blinky.svg` | `enemy-blinky.svg` | `enemy-blinky.svg` |
| Pinky | `pinky.svg` | `enemy-pinky.svg` | `enemy-pinky.svg` |
| Inky | `inky.svg` | `enemy-inky.svg` | `enemy-inky.svg` |
| Clyde | `clyde.svg` | `enemy-clyde.svg` | `enemy-clyde.svg` |
| Frightened | `frightened.svg` | `enemy-frightened.svg` | `enemy-frightened.svg` |
| Maze tiles | `maze-tiles.svg` | `maze-tiles.svg` | `maze-tiles.svg` |
| Dot | `dot.svg` | `dot.svg` | `dot.svg` |
| Power pellet | `power-pellet.svg` | `power-pellet.svg` | `power-pellet.svg` |
| Ghost pellet | `ghost-pellet.svg` | `ghost-pellet.svg` | `ghost-pellet.svg` |
| Food 1 | `candy-corn.svg` | `food-turkey-leg.svg` | `food-candy-cane.svg` |
| Food 2 | `ghost-shaped-cookie.svg` | `food-pie-slice.svg` | `food-ornament.svg` |
| Food 3 | `pumpkin-candy.svg` | `food-cornucopia.svg` | `food-gingerbread-man.svg` |
| Food 4 | `spider-candy.svg` | `food-cranberry-sauce.svg` | `food-snowflake.svg` |

#### Replace a skin

Overwrite the file with the same name and keep the frame count and 64-unit frame size. No code change is needed. Reload the page.

#### Add a new theme

1. Create `web/public/assets/<id>/` and add one SVG per slot, following the strip convention.
2. Add `core/themes/<id>.ts`, modeled on `core/themes/halloween.ts`. It exports a `register<Id>Theme(registry)` function that registers a `Theme` with `id`, `displayName` and `assets`. Set every path to `assets/<id>/<file>.svg`, plus `backgroundColor` and `wallColor`.
3. Export the new file from `core/index.ts`.
4. Call the register function next to the other three in `web/main.ts`.
5. Check the result: run `npm test` and `npm run typecheck`, start the dev server, and press T until the new theme appears. Confirm every sprite is drawn and none is a placeholder shape.

#### Fallbacks and walls

- A missing or unloadable file falls back to a placeholder shape for that slot. The game still runs.
- Walls are not sprites. They are drawn as neon outlines from the theme's `wallColor`. `mazeTileSet` only adds an optional texture over them.

### Notes

- Sprites are SVG strips of square frames. See "Adding or replacing a skin" above.
