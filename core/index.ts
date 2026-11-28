/**
 * Public barrel export for the Kiroman Game Core.
 *
 * Platform layers (Web, Android) import exclusively from this file.
 * Zero browser/DOM/Android API imports anywhere in this module tree.
 *
 * Requirements: 9.1, 9.2, 9.5
 */

// Core types (Direction, InputEvent, GameSnapshot, IGameCore, etc.)
export * from './types.js';

// Config constants and helpers
export * from './config.js';
export * from './geometry.js';

// Maze Generator
export * from './MazeGenerator.js';

// Entities
export * from './entities/Kiro.js';
export * from './entities/PacManEnemy.js';
export * from './entities/EnemyPersonalities.js';

// Systems
export * from './systems/MovementSystem.js';
export * from './systems/CollisionSystem.js';
export * from './systems/ScoringSystem.js';
export * from './systems/FrightenedSystem.js';

// State machine
export * from './GameState.js';

// Theme registry
export * from './themes/ThemeRegistry.js';
export * from './themes/halloween.js';
export * from './themes/thanksgiving.js';
export * from './themes/christmas.js';

// GameCore — main public API (IGameCore interface + GameCore class)
// computeLevelConfig and advanceLevel are also re-exported from here.
export * from './GameCore.js';
