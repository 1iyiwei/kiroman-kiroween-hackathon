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
2. THE Game Core SHALL implement four distinct AI personalities for the PacMan Enemies, equivalent in behavior to the Blinky (direct chase), Pinky (ambush ahead of Kiro), Inky (flanking), and Clyde (scatter/close-chase) archetypes from classic Pac-Man.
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
