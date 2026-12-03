# Requirements Document

## Introduction

Kiroman is a cross-platform game based on classic Pac-Man with a role reversal: the animated Kiro logo (the "K" mark) is the player-controlled protagonist, and carnivorous Pac-Man characters are the enemies. The game preserves the full classic Pac-Man ruleset — dots, power pellets, lives, score, and level progression — while adding a holiday theming system that changes all visual elements (characters, maze environment, items). The initial theme is Halloween; the architecture supports Thanksgiving and Christmas themes without code changes to the core. The core game logic is implemented in TypeScript and shared between a Web frontend (primary surface) and an Android mobile frontend (future surface), satisfying the Kiroween 2026 Skeleton Crew and Costume Contest hackathon categories.

## Glossary

- **Kiro**: The player-controlled protagonist character, visually represented as the animated Kiro "K" logo mark.
- **PacMan Enemy**: An antagonist character modeled after classic Pac-Man; there are multiple PacMan Enemies active per level, and the number of enemies increases as the level becomes more difficult.
- **Dot**: A collectible item placed throughout the maze that awards points when collected by Kiro.
- **Power Pellet**: A special collectible item placed at various places of the maze; consuming one activates Frightened Mode for all PacMan Enemies. The number of pellets decreases as the level becomes more difficult.
- **Frightened Mode**: A temporary state in which PacMan Enemies become vulnerable, turn into holiday-themed food items visually, slow down, and can be captured (in a ghost style) by Kiro for bonus points.
- **Eaten State**: The state of a PacMan Enemy after Kiro consumes it during Frightened Mode; the enemy returns to the Ghost House as an invisible floating mouth sprite.
- **Ghost House**: The central enclosure in the maze where PacMan Enemies respawn and exit from.
- **Maze**: The 2D top-down grid-based play area containing walls, Dots, Power Pellets, Kiro's starting position, and the Ghost House. The maze layout is procedurally generated each session using a seeded algorithm; the same seed always produces the same layout, and different seeds produce different layouts.
- **Life**: One of Kiro's available attempts; Kiro loses a life when touched by a non-frightened PacMan Enemy.
- **Score**: The cumulative point total earned by collecting Dots, Power Pellets, and eating PacMan Enemies.
- **Level**: A completed playthrough of the Maze (all Dots and Power Pellets collected); advancing to the next level increases PacMan Enemy speed and reduces Frightened Mode duration and the number of power pellets.
- **Theme**: A holiday skin set that replaces all visual assets — Kiro costume, PacMan Enemy appearance, Maze decoration, Dot appearance, Power Pellet appearance, and food items — without altering game logic.
- **Theme Registry**: The runtime component that maps a Theme identifier to its asset set.
- **Game Core**: The TypeScript module encapsulating all game logic (movement, collision, scoring, AI, state machine) with no dependency on any rendering or platform API.
- **Web Frontend**: The browser-based rendering and input layer that uses the Game Core.
- **Android Frontend**: The Android-native rendering and input layer that uses the same Game Core (future surface).
- **HUD**: The heads-up display showing current Score, remaining Lives, current Level, and active Theme name.

---

## Requirements

### Requirement 1: Player Character — Kiro

**User Story:** As a player, I want to control an animated Kiro logo character through the maze, so that the game's identity is distinct from classic Pac-Man.

#### Acceptance Criteria

1. THE Game Core SHALL represent Kiro as the sole player-controlled entity in the Maze.
2. WHEN the player provides directional input (up, down, left, right), THE Game Core SHALL update Kiro's movement direction at the next available grid-aligned tile boundary.
3. WHILE Kiro is moving, THE Web Frontend SHALL animate the Kiro "K" mark sprite with a looping movement animation at a minimum of 12 frames per second.
4. WHEN Kiro reaches a tunnel exit on one side of the Maze, THE Game Core SHALL place Kiro at the corresponding tunnel entrance on the opposite side.
5. THE Game Core SHALL initialize Kiro with 3 Lives at the start of a new game.

---

### Requirement 2: PacMan Enemies

**User Story:** As a player, I want to face multiple PacMan Enemy characters that actively pursue me through the maze, so that the game provides the same tension as classic Pac-Man ghosts. The number of enemies per level is a configurable parameter, with a default of 4 enemies at the first and easist level and increases by 1 for each subsequent level up to a maximum of 8 enemies at level 5.

#### Acceptance Criteria

1. THE Game Core SHALL maintain exactly N+L PacMan Enemy entities at Level L (starting from 1), with N default to 3.
2. THE Game Core SHALL implement four distinct AI personalities for the PacMan Enemies, equivalent in behavior to the Blinky (direct chase), Pinky (ambush ahead of Kiro), Inky (flanking), and Clyde (chaser that uses his corner only in scatter mode) archetypes from classic Pac-Man.
3. WHEN a Level begins, THE Game Core SHALL release PacMan Enemies from the Ghost House according to a fixed timing schedule that becomes progressively faster with each Level.
4. WHILE a PacMan Enemy is in normal state, THE Game Core SHALL alternate the enemy between Chase mode and Scatter mode according to the classic Pac-Man timing table.
5. WHEN Kiro's tile overlaps a non-frightened PacMan Enemy's tile, THE Game Core SHALL decrement Kiro's Lives by 1 and reset Kiro and all PacMan Enemies to their starting positions.

---

### Requirement 3: Classic Pac-Man Ruleset — Dots and Scoring

**User Story:** As a player, I want to collect dots and earn points just like in classic Pac-Man, so that the core gameplay loop is preserved.

#### Acceptance Criteria

1. THE Game Core SHALL place Dots in every navigable tile of the Maze that is not occupied by a Power Pellet, the Ghost House, or Kiro's starting position.
2. WHEN Kiro's tile overlaps a Dot, THE Game Core SHALL remove the Dot from the Maze and add 10 points to the Score.
3. WHEN Kiro's tile overlaps a Power Pellet, THE Game Core SHALL remove the Power Pellet from the Maze and add 50 points to the Score.
4. WHEN all Dots and Power Pellets in the Maze are collected, THE Game Core SHALL increment the Level counter by 1 and reload the Maze with all Dots and Power Pellets restored.
5. THE Game Core SHALL award a bonus life to Kiro when the Score reaches 10,000 points for the first time in a session.

---

### Requirement 4: Power Pellets and Frightened Mode

**User Story:** As a player, I want eating a power pellet to temporarily make enemies vulnerable and visually transform them into food items matching the current holiday theme, so that the role-reversal twist is reinforced by the theme.

#### Acceptance Criteria

1. THE Game Core SHALL place exactly N+L Power Pellets in the Maze at Level L, randomly but uniformly distributed. N defaults to 3.
2. WHEN Kiro collects a Power Pellet, THE Game Core SHALL set all active PacMan Enemies to Frightened Mode for a duration of 7 seconds at Level 1, decreasing by 0.5 seconds per Level to a minimum of 2 seconds.
3. WHILE a PacMan Enemy is in Frightened Mode, THE Web Frontend SHALL render the enemy as the holiday-themed food item sprite defined by the active Theme.
4. WHILE a PacMan Enemy is in Frightened Mode, THE Game Core SHALL reduce the enemy's movement speed to 50% of its normal speed.
5. WHEN Kiro's tile overlaps a PacMan Enemy in Frightened Mode, THE Game Core SHALL set the enemy to Eaten State, award bonus points (200 for the first, 400 for the second, 800 for the third, 1600 for the fourth, etc. in one Power Pellet activation), and begin returning the enemy to the Ghost House.
6. WHEN the Frightened Mode timer expires, THE Game Core SHALL return all remaining frightened PacMan Enemies to their prior mode (Chase or Scatter).
7. WHEN a second Power Pellet is collected while Frightened Mode is active, THE Game Core SHALL reset the Frightened Mode timer to its full duration for the current Level.

---

### Requirement 5: Holiday Theming System

**User Story:** As a player, I want the game's visual appearance to reflect a holiday theme (Halloween first, then Thanksgiving and Christmas), so that the game feels festive and unique for each occasion.

#### Acceptance Criteria

1. THE Theme Registry SHALL define a Theme interface that maps a theme identifier string to a complete set of visual asset references covering: Kiro costume sprite sheet, PacMan Enemy sprite sheets (normal and frightened states), Maze tile set, Dot sprite, Power Pellet sprite, food item sprites (one per frightened PacMan Enemy), and background color.
2. THE Theme Registry SHALL include a fully implemented Halloween theme as the default Theme at launch.
3. WHERE the Thanksgiving theme is configured, THE Theme Registry SHALL provide a Thanksgiving-specific asset set that replaces all visual elements without requiring changes to the Game Core or Web Frontend rendering logic.
4. WHERE the Christmas theme is configured, THE Theme Registry SHALL provide a Christmas-specific asset set that replaces all visual elements without requiring changes to the Game Core or Web Frontend rendering logic.
5. WHEN a Theme is activated, THE Web Frontend SHALL apply the Theme's asset set to all rendered game elements within one rendered frame.
6. THE HUD SHALL display the name of the active Theme at all times during gameplay.

---

### Requirement 6: Lives, Death Sequence, and Game Over

**User Story:** As a player, I want clear feedback when I lose a life or the game ends, so that I understand my progress and can react accordingly.

#### Acceptance Criteria

1. WHEN Kiro's Lives reach 0, THE Game Core SHALL transition the game to the Game Over state.
2. WHEN Kiro loses a life and Lives remain above 0, THE Game Core SHALL pause all entity movement for 2 seconds, play the death animation for Kiro, then reset all entities to their starting positions and resume gameplay.
3. WHILE the game is in Game Over state, THE Web Frontend SHALL display the final Score, the Level reached, and an option to start a new game.
4. THE HUD SHALL display the current number of remaining Lives as individual Kiro sprite icons.

---

### Requirement 7: Level Progression and Difficulty Scaling

**User Story:** As a player, I want each new level to be faster and more challenging, so that the game rewards skill and provides increasing difficulty.

#### Acceptance Criteria

1. WHEN a new Level begins, THE Game Core SHALL increase the base movement speed of all PacMan Enemies by 5% relative to the previous Level, up to a maximum of 150% of the Level 1 base speed.
2. WHEN a new Level begins, THE Game Core SHALL increase Kiro's movement speed by 2% relative to the previous Level, up to a maximum of 120% of the Level 1 base speed.
3. WHEN a new Level begins, THE Web Frontend SHALL briefly display the Level number centered on the screen for 2 seconds before gameplay resumes.
4. THE Game Core SHALL retain the current Score and remaining Lives across Level transitions.

---

### Requirement 8: Web Frontend

**User Story:** As a player, I want to play Kiroman in a web browser with keyboard controls, so that the game is immediately accessible without installation.

#### Acceptance Criteria

1. THE Web Frontend SHALL render the game at a target of 60 frames per second using an HTML5 Canvas element.
2. THE Web Frontend SHALL accept keyboard directional input (arrow keys and WASD) for controlling Kiro's movement direction.
3. THE Web Frontend SHALL accept touch swipe input on mobile browsers for controlling Kiro's movement direction, with a minimum swipe distance of 20 pixels.
4. THE Web Frontend SHALL scale the game canvas to fill the available viewport while maintaining the original aspect ratio of the Maze.
5. THE Web Frontend SHALL load and initialize the Game Core as a TypeScript module with no platform-specific code in the Game Core.

---

### Requirement 9: Cross-Platform Architecture (Skeleton Crew)

**User Story:** As a developer, I want the game logic separated from the rendering layer, so that the same Game Core can power both the Web Frontend and an Android Frontend.

#### Acceptance Criteria

1. THE Game Core SHALL expose a platform-agnostic API surface that accepts input events, advances game state by a given time delta, and returns a serializable snapshot of all entity positions, states, and scores.
2. THE Game Core SHALL contain zero imports or references to browser APIs, DOM APIs, Android APIs, or any other platform-specific runtime.
3. THE Web Frontend SHALL communicate with the Game Core exclusively through the platform-agnostic API defined in Requirement 9.1.
4. WHERE an Android Frontend is implemented, THE Android Frontend SHALL communicate with the Game Core exclusively through the same platform-agnostic API defined in Requirement 9.1, without modification to the Game Core source.
5. THE Game Core SHALL be distributable as a standalone TypeScript/JavaScript module (npm package or equivalent) that can be consumed by both the Web Frontend and the Android Frontend build systems.

---

### Requirement 10: HUD and UI

**User Story:** As a player, I want a clear heads-up display showing my score, lives, and level, so that I always know my current game state.

#### Acceptance Criteria

1. THE HUD SHALL display the current Score updated within one rendered frame of any point-awarding event.
2. THE HUD SHALL display the number of remaining Lives as a row of Kiro sprite icons, updated within one rendered frame of any life-change event.
3. THE HUD SHALL display the current Level number, updated within one rendered frame of a Level transition.
4. THE HUD SHALL display the name of the active Theme.
5. WHEN the game is in a paused or start-screen state, THE Web Frontend SHALL overlay a message indicating the game state and the input required to proceed.

---

### Requirement 11: Maze Generation

**User Story:** As a player, I want each game session to present a unique, navigable maze that gets harder over levels, so that the game stays fresh and challenging across repeated plays.

#### Acceptance Criteria

1. THE Game Core SHALL generate a unique maze layout for each new game session using a seeded procedural algorithm, ensuring no two runs produce the same layout when different seeds are used.
2. THE generated maze SHALL always be a 28×31 tile grid maintaining left-right symmetry, a fixed Ghost House enclosure in the center (columns 12–15, rows 13–14), two tunnel exits (one on each horizontal edge at row 14), and Kiro's starting position below the Ghost House (column 13, row 23).
3. AS the level number increases, THE maze generator SHALL increase maze complexity (more wall segments, narrower corridors, reduced open space) parameterized by the level number via the formula `min(1.0, (level - 1) / 9)`, within bounds that guarantee full maze connectivity — every navigable tile is reachable from every other navigable tile.
4. THE maze geometry (wall/path tile layout) SHALL be independent of the active Theme; the Theme SHALL only control the visual assets applied to each tile type (wall texture, floor color, decorations), not which tiles are walls or paths.
5. THE Game Core SHALL expose the generated maze layout as part of the GameSnapshot so both the Web Frontend and Android Frontend can render it without maintaining independent maze state.
6. Power Pellet positions SHALL be chosen by the maze generator (not hardcoded), placed in navigable corner-like regions of the generated maze, with count determined by the current level formula.

---

## Ghost Pellets Feature Extension

### Additional Glossary Terms

- **Maze_Generator**: The `generateMaze` module in the Game Core that produces a seeded Maze layout (Requirement 11).
- **Ghost Pellet**: A collectible item, distinct from a Power Pellet, placed on an open tile of the Maze; consuming one activates Ghost Mode for Kiro.
- **Ghost Mode**: A temporary state of Kiro in which Kiro passes through wall tiles, wraps across the outer Maze boundary, cannot be killed by PacMan Enemies, cannot eat PacMan Enemies, and cannot collect Dots, Power Pellets, or Ghost Pellets. Kiro is intangible: walls, enemies, and collectibles all pass through it.
- **Ghost Mode Timer**: The remaining Ghost Mode time in seconds, stored in the Kiro state and exposed in the GameSnapshot.
- **Ghost Pellet Count**: The number of Ghost Pellets the Maze Generator places in a freshly generated Maze; the default is 2 (`GHOST_PELLET_COUNT`).
- **Minimum Ghost Pellet Spacing**: The minimum Manhattan distance in tiles between any two Ghost Pellet positions in a freshly generated Maze; the default is 8 tiles (`GHOST_PELLET_MIN_SPACING`).
- **Push-Out**: The relocation of Kiro from a wall tile to the nearest non-wall tile when Ghost Mode ends while Kiro occupies a wall tile.

### Assumptions

- Ghost Pellets award 50 points, the same as Power Pellets (`GHOST_PELLET_POINTS = 50`).
- Ghost Pellets count toward level completion. The existing level-complete check (no `dot` or `power-pellet` tiles remain) is extended to include `ghost-pellet` tiles, so a level completes only when all Dots, Power Pellets, and Ghost Pellets are consumed. Ghost Pellets are always reachable because they are placed on open tiles that pass the connectivity check.
- Ghost Pellet count is fixed at 2 per Maze and does not vary with level.
- Ghost Mode duration is computed with the same formula as Frightened Mode duration (Requirement 4.2), so Level L gives `max(2.0, 7.0 - 0.5 × (L - 1))` seconds.
- Ghost Mode and Frightened Mode are independent timers and can be active at the same time.
- Ghost Mode does not interact with the Ghost House walls or enemy movement; only Kiro gains wall-tunneling.

### Requirement 12: Ghost Pellets and Ghost Mode

**User Story:** As a player, I want to eat ghost pellets that let Kiro pass through walls like a ghost for a short time, so that I can take shortcuts and escape enemies.

#### Acceptance Criteria

1. THE Maze_Generator SHALL place exactly 2 Ghost Pellets in each generated Maze by default.
2. THE Maze_Generator SHALL place each Ghost Pellet on a navigable tile that is not a Power Pellet position, Kiro's starting position, a tunnel exit, or inside the Ghost House.
3. THE Maze_Generator SHALL place Ghost Pellets so that the Manhattan distance between any two Ghost Pellets is at least the Minimum Ghost Pellet Spacing.
4. WHEN `generateMaze` is called twice with the same seed and options, THE Maze_Generator SHALL produce identical Ghost Pellet positions.
5. WHEN Kiro's tile overlaps a Ghost Pellet, THE Game Core SHALL remove the Ghost Pellet from the Maze, add 50 points to the Score, and activate Ghost Mode.
6. WHEN Ghost Mode is activated, THE Game Core SHALL set the Ghost Mode Timer to `max(2.0, 7.0 - 0.5 × (L - 1))` seconds at Level L.
7. WHILE Ghost Mode is active, WHEN Kiro's tile overlaps a Dot, Power Pellet, or Ghost Pellet, THE Game Core SHALL leave the tile, the Score, the Ghost Mode Timer, and the Frightened Mode state unchanged. (Revised: previously a second Ghost Pellet reset the timer.)
8. WHILE Ghost Mode is active, THE Game Core SHALL allow Kiro to move into wall tiles, including tiles of the Ghost House border.
9. WHILE Ghost Mode is active, WHEN Kiro moves past the outer Maze boundary in any direction, THE Game Core SHALL place Kiro on the opposite side of the Maze in the same row or column.
10. WHILE Ghost Mode is active, WHEN Kiro's tile overlaps a PacMan Enemy that is in chase or scatter mode, THE Game Core SHALL leave Kiro's Lives unchanged.
11. WHILE Ghost Mode is active, WHEN Kiro's tile overlaps a PacMan Enemy that is in Frightened Mode, THE Game Core SHALL leave the enemy state and the Score unchanged, even if a Power Pellet was also collected.
12. WHILE Ghost Mode is active and a Power Pellet was collected before Ghost Mode began, THE Game Core SHALL continue to run the Frightened Mode timer and enemy frightened behavior.
13. WHEN the Ghost Mode Timer reaches 0 and Kiro occupies a non-wall tile, THE Game Core SHALL end Ghost Mode and continue normal movement.
14. WHEN the Ghost Mode Timer reaches 0 and Kiro occupies a wall tile, THE Game Core SHALL move Kiro to the nearest non-wall tile by Manhattan distance, resolving ties in the order up, down, left, right, and end Ghost Mode.
15. WHEN the Game Core resets entity positions after a death, starts a new Level, or resets the game, THE Game Core SHALL end Ghost Mode and set the Ghost Mode Timer to 0.
16. WHEN all Dots, Power Pellets, and Ghost Pellets in the Maze are collected, THE Game Core SHALL transition the game to the level-transition state.
17. THE Game Core SHALL expose the Ghost Mode state, the Ghost Mode Timer, and the Ghost Pellet positions in the GameSnapshot.
18. THE Theme Registry SHALL define a Ghost Pellet sprite slot in the Theme asset set for each registered Theme, with a placeholder asset path for Halloween, Thanksgiving, and Christmas.
19. IF the Ghost Pellet sprite asset fails to load, THEN THE Web Frontend SHALL draw a placeholder shape for the Ghost Pellet.
20. THE Web Frontend SHALL render Ghost Pellets with a visual appearance distinct from Dots and Power Pellets.
21. WHILE Ghost Mode is active, THE Web Frontend SHALL render Kiro with reduced opacity.
22. WHILE Ghost Mode is active, THE HUD SHALL display the remaining Ghost Mode time in seconds.

---

## Theme Skins and Crisp Rendering Extension

### Additional Glossary Terms

- **Skin**: The complete set of hand-authored vector SVG sprite files for one Theme, stored under `web/public/assets/<theme>/` and referenced by the Theme's asset paths.
- **Sprite_Strip**: A single SVG file holding one or more animation frames laid out left to right. Every frame is a square of equal size, so the file width is the frame count multiplied by the file height. A single-frame sprite is a Sprite_Strip with one frame.
- **Logical_Canvas**: The fixed coordinate space of 448 logical units in width (`MAZE_COLS × TILE_SIZE`) and `MAZE_ROWS × TILE_SIZE + HUD height` in height in which the Renderer issues all draw calls, independent of display size.
- **Backing_Store**: The pixel buffer of the canvas element, measured by the canvas `width` and `height` attributes.
- **Device_Pixel_Ratio**: The value of `window.devicePixelRatio`, the ratio of physical pixels to CSS pixels on the current display.
- **Wall_Renderer**: The part of the Renderer that draws maze walls from tile data and the Theme's `wallColor`.
- **Asset_Loader**: The part of the Web Frontend (`preloadTheme` in `web/main.ts`) that loads the images of a Theme before they are drawn.

### Assumptions

- The Theme asset interface (`ThemeAssets`) keeps its existing slots; only the file extensions of the asset paths change from `.png` to `.svg`.
- The Vite root is `web`, so files under `web/public/` are served at the site root and the path `assets/halloween/kiro.svg` resolves to `web/public/assets/halloween/kiro.svg`.
- Maze geometry stays independent of the Theme (Requirement 11.4); a Skin changes only appearance.

### Requirement 13: Theme Skins and Crisp Rendering

**User Story:** As a player, I want the game drawn with sharp, themed artwork at any screen size, so that the maze, characters, and items look polished instead of blurry or blocky.

#### Acceptance Criteria

1. THE Web Frontend SHALL set the Backing_Store width and height to the CSS pixel size of the canvas multiplied by the Device_Pixel_Ratio, rounded to the nearest integer.
2. THE Renderer SHALL issue all draw calls in Logical_Canvas coordinates by applying a uniform scale transform of Backing_Store width divided by Logical_Canvas width.
3. THE Renderer SHALL enable image smoothing at high quality on the canvas context.
4. THE Web Frontend SHALL omit the CSS `image-rendering: pixelated` and `image-rendering: crisp-edges` declarations from the canvas element.
5. WHEN the browser window is resized, THE Web Frontend SHALL recompute the CSS size and the Backing_Store size and redraw within the next rendered frame.
6. WHEN the Device_Pixel_Ratio changes, THE Web Frontend SHALL recompute the Backing_Store size within the next rendered frame.
7. THE Renderer SHALL derive the frame size of every Sprite_Strip from the image height and the frame count from the image width divided by the image height, without assuming a fixed pixel size.
8. WHEN a Sprite_Strip contains one frame, THE Renderer SHALL draw that frame for every animation frame index.
9. WHEN a Sprite_Strip contains more than one frame, THE Renderer SHALL draw the frame whose index equals the animation frame index modulo the frame count.
10. THE Theme Registry SHALL reference every Skin asset path with the `.svg` extension for the Halloween, Thanksgiving, and Christmas themes.
11. THE Skin of each registered Theme SHALL provide one SVG file for every slot of `ThemeAssets`: the Kiro sprite sheet, the four normal enemy sprite sheets, the frightened enemy sprite sheet, the maze tile set, the Dot sprite, the Power Pellet sprite, the Ghost Pellet sprite, and four food item sprites.
12. THE Skin of each registered Theme SHALL provide the Kiro sprite sheet as a Sprite_Strip of 4 frames showing a mouth-opening and mouth-closing cycle.
13. THE Skin of each registered Theme SHALL provide each normal enemy sprite sheet as a Sprite_Strip of 2 frames showing a wobble cycle.
14. THE Halloween Skin SHALL depict Kiro as a friendly pumpkin ghost-hunter character, the four enemies as spooky pumpkin, bat, ghost, and spider creatures in the colors red, pink, cyan, and orange respectively, and the maze with orange and purple glowing walls.
15. THE Halloween Skin SHALL depict the four food items as candy corn, a ghost-shaped cookie, a pumpkin candy, and a spider candy.
16. THE Thanksgiving Skin SHALL depict Kiro, the four enemies, and the four food items with turkey, pilgrim, and autumn-palette artwork distinct from the Halloween Skin.
17. THE Christmas Skin SHALL depict Kiro, the four enemies, and the four food items with snowman, elf, and candy-cane-palette artwork distinct from the Halloween Skin and the Thanksgiving Skin.
18. THE Wall_Renderer SHALL draw each wall tile as a rounded glowing neon-style segment in the Theme's `wallColor`, joining adjacent wall tiles without visible seams.
19. THE Wall_Renderer SHALL determine wall shapes only from the tile layout of the Maze, so that two Themes rendering the same Maze draw walls in identical positions.
20. WHILE a PacMan Enemy is in Frightened Mode, THE Renderer SHALL draw the food item sprite assigned to that enemy when the sprite is loaded, and the Theme's frightened enemy sprite sheet otherwise.
21. WHEN a Theme is activated, THE Asset_Loader SHALL load all images of that Theme before the Renderer draws any sprite of that Theme.
22. IF an image of the active Theme fails to load, THEN THE Renderer SHALL draw the placeholder shape for that sprite slot and continue rendering the remaining slots.
23. WHEN the player activates a different Theme, THE Web Frontend SHALL draw the new Theme's Skin and background color and keep Maze geometry and game state unchanged.
24. THE project README SHALL document the Sprite_Strip convention, the asset directory layout, the file name of every asset slot, and the steps to add or replace a Skin.


---

## Later Changes (implemented after Requirement 13)

### Requirement 14: Character Skins Redesign
**User Story:** As a player, I want Kiro to look like the Kiro ghost icon and the enemies to look like evil Pac-Men, so that the role reversal is obvious at a glance.
#### Acceptance Criteria
1. THE Kiro sprite in every Theme SHALL show the Kiro ghost icon: a rounded white ghost with a wavy hem, two tall oval eyes, and a purple outline, plus a small themed accessory, in a 4-frame hover animation.
2. THE Web Frontend SHALL mirror Kiro horizontally when moving left and SHALL NOT rotate Kiro for any direction.
3. EACH normal-mode enemy sprite SHALL be a round Pac-Man body with a wedge mouth, in the enemy's classic color with a themed accent, in a 2-frame chomp animation, drawn facing right.
4. THE Web Frontend SHALL turn normal-mode enemies to face their direction of travel (mirror for left, rotate for up and down).
5. THE Web Frontend SHALL draw Kiro and normal-mode enemies at 1.3 times the tile size, centered on their tile.

### Requirement 15: Configurable Maze Size and Game Speed
**User Story:** As a player on a small screen, I want a smaller maze and an adjustable speed, so that tiles are larger and the game is playable on my device.
#### Acceptance Criteria
1. THE Game Core SHALL accept a maze size as a preset (`small` 20×21, `medium` 24×25, `large` 28×31) or as explicit dimensions, clamping each side to 8–64 tiles and rounding an odd width up to even.
2. THE Maze Generator SHALL derive the Ghost House, tunnel row, Kiro start, scatter corners, and Ghost House exit from the maze dimensions; for `large` these equal the original fixed positions.
3. THE Web Frontend SHALL read `?size=small|medium|large|<W>x<H>`, default to `small` on viewports whose shorter side is under 700 CSS px or that are portrait and to `large` otherwise, and cycle presets with the M key (starting a new game).
4. THE Web Frontend SHALL read `?speed=<multiplier>` clamped to 0.25–4 (default 1) and run the whole game at that rate, simulating in steps of at most 1/60 s.
5. THE HUD and overlay text SHALL be sized in CSS pixels from the window (2.2% of the shorter side, 11–20 px) and shrink to fit, dropping the theme name before overlapping.

### Requirement 16: Pause and Theme Switching While Paused
**User Story:** As a player, I want to pause the game and switch the holiday theme while paused, so that I can change the look without losing my game.
#### Acceptance Criteria
1. WHEN the player presses P or Escape or the Pause button WHILE the status is `playing`, `dying`, or `level-transition`, THE Game Core SHALL enter `paused` and remember the previous status.
2. WHILE paused, THE Game Core SHALL leave positions, timers, score, lives, and maze tiles unchanged on every tick and SHALL ignore direction input.
3. WHEN the player resumes, THE Game Core SHALL return to the remembered status with its timers unchanged.
4. WHILE paused, THE Web Frontend SHALL allow theme changes (T key or Theme button) that change only the visuals, and SHALL show "PAUSED" with the keys to resume and change theme.
5. WHEN the browser tab becomes hidden, THE Web Frontend SHALL pause the game.
6. THE Web Frontend SHALL accept `?theme=halloween|thanksgiving|christmas` as the starting theme.

### Requirement 17: Pac-Man-Style Maze Carving and Wall Outlines
**User Story:** As a player, I want the maze to look and play like a Pac-Man maze, so that the game has corridors to navigate instead of an open field.
#### Acceptance Criteria
1. THE Maze Generator SHALL carve corridors on a lattice of cells (recursive backtracker), remove dead ends, and add extra loops with probability `0.05 + 0.35 × (1 − complexity)`, keeping left-right symmetry.
2. THE Maze Generator SHALL keep the centre column as wall except on crossing rows, open a one-tile corridor around the Ghost House, and join any disconnected part to Kiro's component, so every navigable tile is reachable.
3. THE Maze Generator SHALL place Power Pellets round-robin across the four quadrants on the dot tile nearest each quadrant's outer corner, at least 3 tiles from other Power Pellets.
4. THE Maze Generator SHALL reject a layout whose Ghost House exit tile is not navigable or whose navigable share is under 25%, and retry.
5. THE Web Frontend SHALL draw each wall area as a translucent fill with one glowing outline inset 3 units on the sides facing open tiles, with no seams between wall tiles; the geometry SHALL depend only on the tiles.

### Requirement 18: Synthesized Sound Effects and Holiday Music
**User Story:** As a player, I want sound effects for game actions and background music that matches the selected holiday theme, so that the game feels lively and the themes sound different.
#### Acceptance Criteria
1. THE Game Core SHALL report one-shot game events in every GameSnapshot (`events`): game start, dot, power pellet, ghost pellet, eat enemy (with combo index), bonus life, death, game over, level clear, level start, frightened end, ghost mode end, pause, and resume. Each event SHALL appear in exactly one snapshot.
2. THE Game Core SHALL stay free of audio code; only the platform layer turns events into sound.
3. THE Web Frontend SHALL synthesize all audio with the Web Audio API at runtime, using no audio files.
4. WHEN a game event arrives, THE Web Frontend SHALL play its sound effect using the active theme's instruments; dot sounds SHALL be rate-limited to at most one per 60 ms, and eat-enemy pitch SHALL rise with the combo index.
5. WHILE the status is `playing`, THE Web Frontend SHALL loop the active theme's background music: Halloween (original D-minor melody with an organ motif), Thanksgiving (original G-major folk melody on plucked strings), Christmas (Jingle Bells, public domain, on bells with sleigh bells).
6. WHILE any enemy is frightened, THE Web Frontend SHALL play a faster frightened loop instead of the main music; WHILE Kiro is in Ghost Mode, THE music SHALL pass through a low-pass filter.
7. WHEN the game is paused, THE music SHALL fade out and keep its position; WHEN resumed, it SHALL continue from there. Music SHALL stop in the start, dying, level-transition, and game-over states.
8. WHEN the theme changes, THE music SHALL switch to the new theme's music.
9. THE Web Frontend SHALL start audio only after the first user gesture (browser autoplay rules).
10. THE N key (revised from S, see Requirement 20.15) and a Sound button SHALL toggle all sound; THE B key SHALL toggle music only. Both settings SHALL persist across visits.
11. THE Web Frontend SHALL deliver the events of every simulated sub-step of a frame (see Requirement 15.4), not only the last one.

### Requirement 19: Enemy Chomp Animation
**User Story:** As a player, I want the evil Pac-Men to open and close their mouths as they move, so that they look alive instead of static.
#### Acceptance Criteria
1. EACH normal-mode enemy sprite SHALL have 4 frames: mouth open, half open, nearly closed, half open (revises Requirement 14.3).
2. WHILE the status is `playing`, THE Game Core SHALL advance each enemy's animation frame at 12 frames per second, cycling through 4 frames; sheets with fewer frames wrap modulo their frame count.
3. THE Game Core SHALL NOT advance the frame of an enemy in `eaten` mode, and SHALL reset it to 0 when the enemy is reset.
4. WHILE paused, enemy animation frames SHALL not change.

### Requirement 20: Android App with a Device-Fixed Maze
**User Story:** As a mobile player, I want an Android app whose maze fills my screen and stays put when I turn the phone, with the characters and controls turning to stay upright, so that the game always fits the screen and rotating never disrupts play.
#### Acceptance Criteria
1. THE Android Frontend SHALL package the web build with Capacitor 8, support Android 7.0 (API 24) and later, and use the Game Core without modification (Requirement 9.4).
2. THE Android app SHALL lock the screen to the device's natural orientation and SHALL NOT recreate its activity on configuration changes, so a rotation never resets or reloads the game.
3. WHEN a game session starts in device mode, THE Web Frontend SHALL choose maze dimensions that fill the screen: 20 tiles across the shorter side and as many whole tiles as fit along the longer side, with an even column count, clamped to 8–64 per side.
4. THE Android app SHALL report the device rotation (0, 90, 180, or 270 degrees, clockwise from natural) to the web layer from the orientation sensor, switching only when the device is within 30 degrees of a new quadrant and ignoring readings while the device lies flat.
5. WHEN the device rotation changes, THE maze, walls, dots, and entity positions SHALL stay fixed relative to the screen, and Kiro, the enemies (including frightened food items and eaten eyes), and the power and ghost pellet sprites SHALL be drawn upright relative to the viewer.
6. THE facing of Kiro and the enemies SHALL follow the direction of travel as the viewer sees it: Kiro is mirrored when moving toward the viewer's left; enemies face their travel direction.
7. IN device mode, THE HUD SHALL be one translucent row drawn over the outer wall border along the viewer's top edge, and overlay messages SHALL be centered and upright.
8. Swipe directions SHALL be read in screen coordinates, so a swipe toward any edge moves Kiro toward that edge at every rotation.
9. IN device mode, a tap (movement under 10 px, shorter than 300 ms) SHALL start or restart the game on the start and game-over screens and SHALL pause during play; WHILE paused, an upright menu SHALL offer Resume, Theme, Sound, and Music.
10. WHEN the Android back button is pressed during play, THE game SHALL pause; WHEN pressed while paused, THE app SHALL exit.
11. WHEN the app goes to the background, THE game SHALL pause and audio SHALL be suspended; on return the game stays paused until the player resumes.
12. THE Android app SHALL run full screen with the system bars hidden (swipe from an edge to reveal them) and keep the screen on while in the foreground.
13. Device mode SHALL be testable in a browser with `?device=1` and `?rot=0|90|180|270`; THE screen-filling maze size SHALL also be the default on the web when `?size=` is absent (`?size=fill` selects it explicitly), and SHALL be recomputed from the window on the start screen. On the web it SHALL use whole tiles of `TARGET_TILE_PX` (48 CSS px, in `core/config.ts`; `?tile=<px>` overrides it) so characters keep a constant legible size.
14. THE Android app SHALL use an icon showing the Kiro ghost.
15. THE keyboard shortcut for sound on/off SHALL be N, because S moves Kiro down (WASD); this revises Requirement 18.10.

### Requirement 21: Slower Default Pace and On-Screen Controls Help
**User Story:** As a new player, I want a calmer default pace and to be told how to move on the start screen, so that the first level is approachable on both web and phone.
#### Acceptance Criteria
1. THE base movement speed of Kiro and the PacMan Enemies at Level 1 SHALL be 1.5 tiles per second (20% of the original 7.5), on web and Android; level scaling (Requirements 7 and 17 of the design) multiplies this base. Timers (frightened, ghost mode, release, chase/scatter) are unchanged and remain in seconds.
2. THE start screen SHALL show how to move Kiro: on the web "ARROW KEYS, WASD OR SWIPE TO MOVE" and the keys for pause, theme, and sound; in device mode "SWIPE TO MOVE KIRO" and "TAP DURING PLAY TO PAUSE".
3. AN enemy at a tile centre whose current direction leads into a wall SHALL choose a new open direction before moving; after a reversal, an enemy SHALL stop at its tile centre before choosing where to go (fix for enemies stuck against walls).
