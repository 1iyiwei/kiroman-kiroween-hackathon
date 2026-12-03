# [Kiroween 2026](https://kiroween.devpost.com/)
## Kiroman

A holiday-themed, role-reversed Pac-Man game. The game logic lives in `core/` (platform-agnostic, no DOM). The browser frontend lives in `web/`.

### Live demo

Play a web version [here](https://kiroman-kiroween-hackathon.onrender.com/) or watch a video [here](https://youtu.be/1kUQOZ9_2_Y).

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
- Pause / resume: P or Esc, or the **Pause** button (bottom right). The game also pauses when you switch away from the tab.
- Cycle themes (Halloween, Thanksgiving, Christmas): T, or the **Theme** button. This works while paused and doesn't change the game state, so you can pause, pick a theme, and resume.
- Start in a given theme: `?theme=thanksgiving` (or `halloween`, `christmas`).
- Sound on/off: N, or the **Sound** button. Music only on/off: B. Both settings are remembered. (Not S: S moves down with WASD.)
- Cycle maze size (small, medium, large): M. This starts a new game.

### Sound and music

All audio is synthesized in the browser with the Web Audio API; there are no audio files. Each theme has its own instruments and background music:

| Theme | Instruments | Music |
| --- | --- | --- |
| Halloween | Theremin, organ | Original melody in D minor |
| Thanksgiving | Plucked strings, woodblock | Original folk melody in G major |
| Christmas | Bells, sleigh bells | "Jingle Bells" (public domain) |

Sound effects play for starting a game, dots, power pellets, ghost pellets (and the end of ghost mode), eating enemies (pitch rises with each enemy in a combo), extra lives, dying, game over, clearing and starting a level, and pausing. While enemies are frightened a faster loop replaces the music; in ghost mode the music is muffled. Music plays only during play, fades out when paused, and continues where it stopped.

Browsers only allow sound after you interact with the page, so audio starts with your first key press, click or tap. The sounds are defined in `web/audio/profiles.ts` (melodies use a `note:beats` notation) and `web/audio/synth.ts` (instruments).

### Ghost pellets

Each maze has 2 ghost pellets. Eating one puts Kiro into ghost mode for as long as a power pellet lasts. In ghost mode Kiro is intangible: it moves through walls and across the maze edges, and evil Pac-Men and all dots and pellets pass through it. It can't die, eat enemies or collect anything until ghost mode ends. If ghost mode ends inside a wall, Kiro is pushed to the nearest open tile.

### Enemy AI

Enemies choose their route by walking distance, not straight-line distance.

- At each junction an enemy takes the move with the shortest path to its target. The path is found with a breadth-first search that follows the maze's own rules, including the tunnels.
- An enemy normally can't reverse. It may turn back when the way ahead is at least 4 steps longer than the way back.
- Pinky and Inky aim at their offset targets (ahead of Kiro, flanking) until they are within 10 steps of Kiro. Closer than that they chase Kiro's tile directly.
- Clyde chases Kiro's tile in chase mode, close or far. He goes to his bottom-left corner only in scatter mode.
- While Kiro is in ghost mode (possibly inside a wall), enemies aim at the nearest tile they can reach.
- Enemies walk over ghost pellets.
- When chase and scatter swap, an enemy within 10 steps of Kiro keeps its heading instead of making a U-turn.

The behavior was tuned with a small harness in `tools/enemy-ai/` (see its [README](tools/enemy-ai/README.md)). On 3300 generated scenarios (seed 7), the share of chase moves that go away from Kiro although a move closer existed fell from 19.1% to 0.8%. The share of all chase moves that go away fell from 45.3% to 8.3%. Tests are in `core/systems/EnemyAI.test.ts`.

### Built with Kiro

Kiroman was built with Kiro IDE and Kiro Crew. The Kiro files are in the repository.

- **Specs** (`.kiro/specs/kiroman-game/`): requirements, design with 40 correctness properties, and a task list. Every feature was added to the spec first.
- **Steering** (`.kiro/steering/`): `core-architecture.md` loads when a file in `core/` is open and keeps the core free of platform code. `testing-and-docs.md` always loads and asks for tests, a visual check, and docs that match the last run.
- **Agent hook** (`.kiro/hooks/core-change-checks.kiro.hook`): when a file in `core/` is saved, it checks for platform imports, runs the tests and typecheck, runs the enemy-AI evaluation if enemy code changed, and lists docs that went stale.
- **Property-based tests** (`core/properties/`): all 40 correctness properties from the design are fast-check tests with 100 or more random runs each. They found two generator bugs, a blocked tunnel exit and a smaller ghost-pellet spacing on small mazes. Both are fixed.
- **Kiro Crew multi-agent pass** (`tools/enemy-ai/`): a coordinator ran Quizer, Solver, Implementer and Documenter agents to find and fix enemies that ran away from Kiro.
- **Kiro Crew app** (`crew-app/enemy-ai-lab/`): the Enemy AI Lab app packages those five agents and a skill with the procedure. Install it with `kirocrew app install crew-app/enemy-ai-lab` and `kirocrew app enable enemy-ai-lab`, then press Cmd+K (Ctrl+K) and run **Enemy AI Lab: re-measure enemy AI** or **Enemy AI Lab: run a full enemy-AI pass**. Each opens a chat on the app's coordinator agent. See its [README](crew-app/enemy-ai-lab/README.md).

### Game speed

Kiro and the enemies start at 1.5 tiles per second on level 1 and speed up with each level. Add `?speed=<multiplier>` to the URL to run the whole game faster or slower, for example `?speed=0.5` (half speed) or `?speed=1.5`. Movement, timers and animations all scale together. Values are clamped to 0.25–4; anything else uses 1. Combine it with the size: `?size=10x12&speed=0.75`.

### Maze size

| Preset | Tiles (cols × rows) |
| --- | --- |
| `small` | 20 × 21 |
| `medium` | 24 × 25 |
| `large` | 28 × 31 (the original size) |

A smaller maze has fewer tiles at the same screen size, so every tile and character is drawn larger.

- Pick a preset with the URL: `http://localhost:5173/?size=small`. Pressing M also updates this parameter.
- Pick any size as `<width>x<height>` in tiles: `http://localhost:5173/?size=10x12`. Each side is clamped to 8–64 tiles, and an odd width is rounded up to the next even number (the maze is mirrored left to right). Pressing M from a custom size switches to `small`.
- Without the parameter, the maze fills the window: as many whole tiles of `TARGET_TILE_PX` (48 CSS px, set in `core/config.ts`) as fit on each side (columns even, rows odd, each 8–64). Tiles and characters therefore keep the same legible size at any window size or aspect ratio; a window too small for 8×9 tiles shrinks them instead. Override the tile size with `?tile=<px>` (16–128). The Android app keeps 20 tiles across the shorter side. A new size is picked up on the start screen after the window is resized. `?size=fill` selects this explicitly; pressing M switches to the presets.
- Presets are defined in `MAZE_SIZE_PRESETS` in `core/config.ts`. Column counts must be even, because the maze is mirrored left to right.

### Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite server |
| `npm test` | Run the test suite (Vitest) |
| `npm run test:watch` | Run tests in watch mode |
| `npm run typecheck` | Type-check with TypeScript |
| `npm run build` | Type-check and write the production build to `dist/` |
| `npm run preview` | Serve the production build locally |

### Android app

The Android app wraps the web build with [Capacitor 8](https://capacitorjs.com/docs/android) and runs the same `core/` unchanged. It supports Android 7.0 (API 24) and later.

On the phone, the maze fills the whole screen and stays fixed to it. Turning the phone doesn't move or resize the maze; Kiro, the enemies, the HUD and the pause menu turn to stay upright, and swipes still move Kiro toward the edge you swipe to. Tap to pause (the menu has Resume, Theme, Sound and Music), Back pauses, and Back again while paused exits. The game pauses when the app goes to the background.

**One-time setup:**

1. Install [Android Studio](https://developer.android.com/studio) (Otter or newer) for the Android SDK.
2. Install **JDK 21**, e.g. `brew install openjdk@21`. The build's Gradle (8.14) runs on Java 17–24; the JDK bundled with recent Android Studio is Java 25 and fails with "Unsupported class file major version 69". In Android Studio, set *Settings → Build, Execution, Deployment → Build Tools → Gradle → Gradle JDK* to JDK 21.
3. Add these to your shell profile:
   ```sh
   export ANDROID_HOME="$HOME/Library/Android/sdk"
   export JAVA_HOME="/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home"
   ```
   SDK Platform 36 is installed automatically by the first build if its license is accepted (otherwise install it in Android Studio's SDK Manager).
4. On the phone, turn on Developer options and USB debugging, and connect it by USB (or use wireless debugging).

**Build and run:**

| Command | Description |
| --- | --- |
| `npm run android:sync` | Build the web app and copy it into `android/` |
| `npm run android:run` | Sync, then install and launch on a connected phone or emulator |
| `npm run android:build` | Sync, then build a debug APK in `android/app/build/outputs/apk/debug/` |
| `npm run android:open` | Open the project in Android Studio |

**Try device mode in a browser:** `?device=1` turns on the phone layout, and `?rot=90` (or `180`, `270`) simulates a turned phone, e.g. `http://localhost:5173/?device=1&rot=90`. The screen-filling maze is the default on the web too.

The app icon and splash screen are generated by `python3 scripts/generate-android-icons.py` (needs Inkscape and ImageMagick). Native code is in `android/app/src/main/java/com/dragoniac/kiroman/MainActivity.java`.

### Deploying to Render

The game is a static site after `npm run build` (output in `dist/`). There are two ways to host it on [Render](https://render.com).

**Web Service** (Node):

| Setting | Value |
| --- | --- |
| Build Command | `npm install --include=dev && npm run build` |
| Start Command | `npm start` |

`npm start` runs `vite preview` on `0.0.0.0` and the port in Render's `PORT` variable (4173 if unset), so Render's port scan finds it. Don't use `npm run dev` here: it binds only to localhost. `--include=dev` is needed because Vite is a dev dependency.

Only `*.onrender.com` hostnames are allowed by default. For a custom domain, set the environment variable `ALLOWED_HOSTS`, e.g. `ALLOWED_HOSTS=kiroman.example.com,www.kiroman.example.com`.

**Static Site** (simpler, served from Render's CDN, no server process):

| Setting | Value |
| --- | --- |
| Build Command | `npm install --include=dev && npm run build` |
| Publish Directory | `dist` |

To check the production server locally: `npm run build`, then `PORT=8080 npm start`, and open http://localhost:8080.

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
| `enemySpriteSheets.normal.*` | 4 | Chomp cycle: mouth open, half, nearly closed, half. Drawn facing right. |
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

#### Character art

Kiro (the Kiro ghost icon) and the four evil Pac-Man enemies are generated by `scripts/generate-character-skins.py`. Edit the script and run `python3 scripts/generate-character-skins.py` to regenerate them for all three themes. It overwrites only `kiro.svg` and the enemy sprites.

- Kiro is drawn facing right. The game mirrors it when moving left and never rotates it.
- Enemies are drawn facing right, with a 4-frame chomp (open, half, nearly closed, half) played at 12 frames per second. The game turns them to face their direction of travel.

#### Fallbacks and walls

- A missing or unloadable file falls back to a placeholder shape for that slot. The game still runs.
- Walls are not sprites. They are drawn as neon outlines from the theme's `wallColor`. `mazeTileSet` only adds an optional texture over them.

### Notes

- Sprites are SVG strips of square frames. See "Adding or replacing a skin" above.

## License

[Apache-2.0](LICENSE)
