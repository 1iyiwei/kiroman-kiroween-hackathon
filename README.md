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

### Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite server |
| `npm test` | Run the test suite (Vitest) |
| `npm run test:watch` | Run tests in watch mode |
| `npm run typecheck` | Type-check with TypeScript |
| `npm run build` | Type-check and write the production build to `dist/` |
| `npm run preview` | Serve the production build locally |

### Notes

- No sprite image files exist yet. The renderer draws colored placeholder shapes for missing sprites.
- Sprite sheets are expected to be horizontal strips of square frames.
