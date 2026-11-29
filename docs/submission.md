# Submission

## General info

\* Project name

Kiroman

\* Elevator pitch

A holiday-themed Pac-Man role reversal: play as Kiroman, flee carnivorous Pac-Men, and tunnel through objects in ghost mode. Choose Halloween, Thanksgiving, or Christmas for themed visuals and audio.

## Project Story

\* About the project

Be sure to write what inspired you, what you learned, how you built your project, and the challenges you faced.

### Inspiration

While reviewing the hackathon requirements, the categories and the Kiro icon inspired me to reverse the traditional roles of the ghosts and Pac-Man. Since Kiro is already a ghost, I wanted to make it the protagonist and turn Pac-Man into an evil, carnivorous predator. The project is a “resurrection” of a classic game, a “skeleton crew” that shares core game logic across multiple platforms, such as web and mobile, and a “costume contest” that gives the game a distinct look and feel for each holiday theme.

### What it does

A holiday-themed, role-reversed take on Pac-Man, featuring the Kiro ghost as the protagonist and carnivorous Pac-Men as the enemies. The game retains classic Pac-Man gameplay while introducing a new “ghost” mode that lets Kiroman tunnel through objects. Players can choose from Halloween, Thanksgiving, and Christmas themes, each with its own character costumes, environment skins, background music, and sound effects.

### How we built it

We built Kiroman spec-first in Kiro IDE. We started with a Kiro spec: a requirements document with acceptance criteria, a design document with the architecture and 40+ correctness properties, and a task list. Kiro then worked through the tasks, running independent ones in parallel with sub-agents. Each later feature (ghost pellets, theme skins, maze sizes, pause, audio, animation) was first added to the spec as a new requirement and task group, then implemented. The spec now has 19 requirements.

The architecture is split for the "Skeleton Crew" category:

- **`core/`**: the whole game in platform-agnostic TypeScript with zero browser or Android imports. It covers the maze generator, movement, the four enemy personalities, collisions, scoring, frightened and ghost modes, levels, pause, and the theme registry. It exposes one small API: `sendInput`, `tick(dt)` returning a serializable snapshot, `reset`, `pause`, `resume` and `setTheme`.
- **`web/`**: a thin layer that draws the snapshot on an HTML5 Canvas, handles keyboard and swipe input, and plays audio. It is built with Vite and hosted on Render.

Everything visual and audible is generated, with no image or audio downloads:

- **Characters:** a Python script generates the Kiro ghost and the evil Pac-Men as SVG sprite strips (4-frame chomp, themed accessories).
- **Maze:** a seeded lattice carver produces symmetric, fully connected Pac-Man mazes of any size.
- **Walls:** drawn as glowing neon outlines in each theme's color.
- **Music and sound effects:** synthesized live with the Web Audio API (theremin and organ for Halloween, plucked strings for Thanksgiving, bells and sleigh bells for Christmas).

Vitest covers the core and web logic with 175 tests.

### Challenges we ran into

- **Tests pass, game looks wrong.** The first maze generator passed all its tests but produced an almost wall-less field of dots at level 1. At high difficulty it collapsed to a few tiles. We only saw it in rendered screenshots. We rewrote it as a lattice carver with dead-end removal, extra loops scaled by difficulty, and a pass that joins any disconnected part, so every maze is connected by construction.
- **Hard-coded geometry.** The original design fixed the maze at 28×31, with the Ghost House, tunnels, scatter corners and start positions as constants spread across several systems. Supporting smaller mazes for phones, and any `?size=WxH`, meant deriving all of them from the maze dimensions. Mirroring also requires an even width.
- **Designing ghost mode.** Our first version let ghost-mode Kiro still eat pellets while passing through walls and enemies. That felt inconsistent, so the final rule makes Kiro fully intangible until the mode ends.
- **Crisp, readable graphics at any size.** The first build was blurry on high-DPI screens, and text crowded small mazes. We now render at the device pixel ratio and size HUD text from the window rather than the maze.
- **Audio without audio files.** Browsers block sound until the player interacts, music has to pause and resume in place, and fast game speeds simulate several steps per frame (events from every step must reach the sound engine). We checked levels and errors by rendering every theme's music and effects offline in headless Chrome.
- **Deployment.** The dev server only listens on localhost and newer Vite blocks unknown hostnames, so Render's port scan failed until we added a production `start` command bound to `0.0.0.0:$PORT` with Render hostnames allowed.

### Accomplishments that we're proud of

- **One core, multiple frontends:** the game logic has no platform dependencies, so new frontends reuse it unchanged.
- **Three complete holiday themes:** each has its own characters, colors, wall style, music and sound effects. You can switch themes in the middle of a game while paused without losing anything.
- **Generated assets, tiny download:** the full game, with 42 SVG sprites and all music, ships as about 20 KB of gzipped JavaScript plus small SVGs. There are no audio files.
- **New mechanics on a classic:** ghost pellets and ghost mode, plus a role reversal where the hunters are hungry Pac-Men.
- **Fits any screen:** maze size presets or any custom size, an adjustable game speed, and swipe controls.
- **The spec stayed the source of truth:** it grew from the initial plan to 19 requirements as the game evolved, with 175 automated tests.

### What we learned

- Spec-driven development with Kiro made large changes safe. Writing the requirement first forced decisions about edge cases, such as what happens when ghost mode ends inside a wall, before any code existed.
- Automated tests check what you thought to assert. Looking at the actual output, through screenshots and rendered sprites, caught problems the tests could not.
- A small platform-agnostic API (input in, snapshot and events out) makes the frontend easy to replace. Sound effects, animation and pause all plugged in without touching rendering code.
- Procedural assets (SVG generated from code, synthesized music) are quick to iterate on and avoid licensing questions.

### What's next for Kiroman

- Smarter enemies: review and tune the chase, ambush and flanking behaviors and the difficulty curve across levels.
- An Android app built on the same core.
- An iOS version of the game.
- Property-based tests (fast-check) for the correctness properties defined in the spec.
- More holiday themes, such as Lunar New Year and Valentine's Day.

\* Built with

Kiro IDE (specs, spec task execution with sub-agents), TypeScript, HTML5 Canvas 2D, Web Audio API, SVG, Vite, Vitest, Python (sprite generator), Node.js, Render (hosting), GitHub

\* "Try it out" links

https://kiroman-kiroween-hackathon.onrender.com/

\* Demo video URL

https://youtu.be/IvwlaAsHzhc

\* Sponsor / Special Prizes

\* Category

Costume Contest

\* Public GitHub (NO GitLab or BitBucket) repo URL

https://github.com/1iyiwei/kiroman-kiroween-hackathon

\* Provide a URL to a working demo, hosted application or test build of your project.

https://kiroman-kiroween-hackathon.onrender.com/

Testing instructions or credentials the judges need to test your project, if any.

Just follow the on-screen instructions.

\* Explain how your project meets the main technology requirement.
Your project must use Kiro. Name each product you used and what it does in your project (Kiro tools, custom agents, hooks, specs, steering, MCP, PBT, powers).

The entire project was built via Kiro IDE.

- **Specs:** the whole game is defined in a Kiro spec (`.kiro/specs/kiroman-game/`). It has a requirements document (19 requirements with acceptance criteria), a design document (architecture, interfaces and 40+ correctness properties) and a task list with a dependency graph. Every feature added after the first version was added to the spec first.
- **Spec task execution and sub-agents:** Kiro executed the task list and ran independent tasks in parallel with sub-agents (for example the renderer, HUD and input adapter at the same time, and the three theme skins at the same time).
- **Agent chat in Kiro IDE:** used for iterative changes driven by play-testing feedback. Examples are ghost-mode rules, maze sizes, pause, audio, animation and the Render deployment.
- **Correctness properties (PBT):** the design defines the properties for property-based testing, and fast-check is set up in the project. Turning those properties into property tests is planned.

\* Disclose any pre-existing code or work you used (beyond standard frameworks, libraries, and starter templates)

The project was built from ground up for this hackathon.

\* Which Bonus Prizes are you entering?

Startup project

\* If entering Startup Bonus Prize, confirm that you are a founder of the startup, and include your LinkedIn profile and startup website

https://www.linkedin.com/in/liyiwei/

https://worldinsights.ai/
