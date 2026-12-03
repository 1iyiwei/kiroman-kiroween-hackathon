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

We built Kiroman spec-first in Kiro IDE. We started with a Kiro spec: a requirements document with acceptance criteria, a design document with the architecture and 40+ correctness properties, and a task list. Kiro then worked through the tasks, running independent ones in parallel with sub-agents. Each later feature (ghost pellets, theme skins, maze sizes, pause, audio, animation, the Android app) was first added to the spec as a new requirement and task group, then implemented. The spec now has 21 requirements.

Beyond the spec, we used these Kiro features as the project grew:

- **Steering and an agent hook.** Two steering files in `.kiro/steering/` keep the core portable and ask for tests, a visual check and matching docs. A hook in `.kiro/hooks/` runs when a file in `core/` is saved. It checks for platform imports, runs the tests and typecheck, runs the enemy-AI evaluation when enemy code changed, and lists docs that went stale.
- **Property-based tests.** All 40 correctness properties from the design are fast-check tests in `core/properties/`. They found two maze generator bugs that the example tests missed: a wall could block the tile next to a tunnel exit, and small mazes used a smaller ghost-pellet spacing than the spec says. Both are fixed.
- **A Kiro Crew multi-agent pass on the enemy AI.** Play-testing showed enemies that ran away from Kiro. In Kiro Crew, a coordinator ran four agents. Quizer wrote repeatable maze scenarios. Solver measured the game's real movement against a shortest-path oracle and ranked the causes. Implementer changed `core/`: path-distance steering, limited reversal, Clyde chasing in chase mode, ghost mode and ghost pellets, and no U-turn on a phase flip near Kiro. Documenter updated the docs. On 3300 generated scenarios, moves away from Kiro fell from 45.3% to 8.3%, and avoidable moves away from 19.1% to 0.8%. The scenarios over-sample junctions and enemies facing away, so these are not rates for a typical play session.
- **A Kiro Crew app.** We packaged that workflow as the Enemy AI Lab app in `crew-app/enemy-ai-lab/`. It has five agents (`enemy-ai-lab--enemy-ai-coordinator`, `-quizer`, `-solver`, `-implementer` and `-documenter`) and a skill with the procedure. See the Best Kiro Crew App field below.

The architecture is split for the "Skeleton Crew" category:

- **`core/`**: the whole game in platform-agnostic TypeScript with zero browser or Android imports. It covers the maze generator, movement, the four enemy personalities, collisions, scoring, frightened and ghost modes, levels, pause, and the theme registry. It exposes one small API: `sendInput`, `tick(dt)` returning a serializable snapshot, `reset`, `pause`, `resume` and `setTheme`.
- **`web/`**: a thin layer that draws the snapshot on an HTML5 Canvas, handles keyboard and swipe input, and plays audio. It is built with Vite and hosted on Render.
- **`android/`**: a Capacitor 8 app (Android 7.0 and later) that runs the same web layer and core in the Android WebView. A small native activity adds what a phone game needs:
  - the screen is locked, so the maze always fills and sticks to the screen;
  - the orientation sensor tells the game how the phone is turned, so Kiro, the enemies, the HUD and the pause menu turn to stay upright;
  - the app runs full screen with the screen kept on.

  The core needed no changes.

Everything visual and audible is generated, with no image or audio downloads:

- **Characters:** a Python script generates the Kiro ghost and the evil Pac-Men as SVG sprite strips (4-frame chomp, themed accessories).
- **Maze:** a seeded lattice carver produces symmetric, fully connected Pac-Man mazes of any size.
- **Walls:** drawn as glowing neon outlines in each theme's color.
- **Music and sound effects:** synthesized live with the Web Audio API (theremin and organ for Halloween, plucked strings for Thanksgiving, bells and sleigh bells for Christmas).

Vitest covers the core, web logic and the enemy-AI tools with 266 tests.

### Challenges we ran into

- **Tests pass, game looks wrong.** The first maze generator passed all its tests but produced an almost wall-less field of dots at level 1. At high difficulty it collapsed to a few tiles. We only saw it in rendered screenshots. We rewrote it as a lattice carver with dead-end removal, extra loops scaled by difficulty, and a pass that joins any disconnected part, so every maze is connected by construction.
- **Hard-coded geometry.** The original design fixed the maze at 28×31, with the Ghost House, tunnels, scatter corners and start positions as constants spread across several systems. Supporting smaller mazes for phones, and any `?size=WxH`, meant deriving all of them from the maze dimensions. Mirroring also requires an even width.
- **Designing ghost mode.** Our first version let ghost-mode Kiro still eat pellets while passing through walls and enemies. That felt inconsistent, so the final rule makes Kiro fully intangible until the mode ends.
- **Crisp, readable graphics at any size.** The first build was blurry on high-DPI screens, and text crowded small mazes. We now render at the device pixel ratio and size HUD text from the window rather than the maze.
- **Audio without audio files.** Browsers block sound until the player interacts, music has to pause and resume in place, and fast game speeds simulate several steps per frame (events from every step must reach the sound engine). We checked levels and errors by rendering every theme's music and effects offline in headless Chrome.
- **Rotation on a phone.** We wanted the maze to fill the phone screen and stay put when the phone turns, with only the characters and controls turning upright. That meant locking the Android screen, reading the orientation sensor natively, and drawing every sprite, the HUD and the menu in the viewer's frame. Swipes keep working unchanged because the maze never moves relative to the screen.
- **Phone-shaped mazes exposed generator gaps.** Tall 20×43 mazes showed solid wall slabs down the middle and a double bottom wall, which the web sizes had hidden. We added random centre crossings with a guaranteed maximum gap, and use odd row counts.
- **Camera cutouts.** Apps targeting Android 15+ always draw edge to edge, so the game reads the safe-area insets that Capacitor and the WebView provide and fits the maze inside them.
- **Fast on desktop, 2 fps on a phone.** On a real Android phone the first build drew about 2 frames per second, so the game crawled and taps arrived so late they looked like long presses. Desktop browsers had hidden it. The glowing walls were redrawn with a canvas blur every frame, and every sprite was drawn from SVG. We now draw the walls once per maze into a cached layer and turn each SVG into a bitmap once. The phone went from 2 to about 91 frames per second.
- **Enemies stuck against walls.** When an enemy's direction was set from outside the pathfinder (a chase/scatter reversal, or leaving the Ghost House), it could point at a wall. It then slid into the wall, snapped back and repeated forever, so some Pac-Men seemed to freeze or wander aimlessly. Lowering the game speed made a test expose it. Enemies now pick an open direction whenever the way ahead is blocked, and a regression test checks that every released enemy keeps moving.
- **Different devices, different limits.** On an Amazon Fire tablet the game ran at about 16 frames per second even after the phone fix. Profiling showed the time was in drawing the ~400 dots and pellets one by one, so they now go into a cached layer that is rebuilt only when something is eaten. Further tests showed that tablet's WebView caps any animated canvas at about 30 frames per second, even a blank one, so the game now runs at that ceiling there.
- **Toolchain versions.** The newest Android Studio bundles Java 25, but the Gradle version Capacitor 8 uses runs on Java 24 at most, so the first build failed with an unsupported class file error. Building with JDK 21 fixed it.
- **Flaky tests from random mazes.** Some tests depended on whichever maze was generated at the time. We pinned the clock in those tests so each run uses the same maze.
- **Deployment.** The dev server only listens on localhost and newer Vite blocks unknown hostnames, so Render's port scan failed until we added a production `start` command bound to `0.0.0.0:$PORT` with Render hostnames allowed.

### Accomplishments that we're proud of

- **One core, multiple frontends:** the game logic has no platform dependencies, so new frontends reuse it unchanged.
- **Three complete holiday themes:** each has its own characters, colors, wall style, music and sound effects. You can switch themes in the middle of a game while paused without losing anything.
- **Generated assets, tiny download:** the full game, with 42 SVG sprites and all music, ships as about 20 KB of gzipped JavaScript plus small SVGs. There are no audio files.
- **New mechanics on a classic:** ghost pellets and ghost mode, plus a role reversal where the hunters are hungry Pac-Men.
- **Fits any screen:** the maze fills the window at a fixed tile size (48 px by default, set in `core/config.ts`), with maze size presets and custom sizes also available, an adjustable game speed, and swipe controls.
- **Rotation that never disrupts play:** on Android phones and tablets the maze fills the screen and stays fixed while Kiro, the enemies, the HUD and the menu turn upright, so turning the phone never resets or shrinks the game.
- **The spec stayed the source of truth:** it grew from the initial plan to 21 requirements as the game evolved, with 263 automated tests.

### What we learned

- Spec-driven development with Kiro made large changes safe. Writing the requirement first forced decisions about edge cases, such as what happens when ghost mode ends inside a wall, before any code existed.
- Automated tests check what you thought to assert. Looking at the actual output, through screenshots and rendered sprites, caught problems the tests could not.
- A small platform-agnostic API (input in, snapshot and events out) makes the frontend easy to replace. Sound effects, animation and pause all plugged in without touching rendering code.
- Procedural assets (SVG generated from code, synthesized music) are quick to iterate on and avoid licensing questions.
- A web game can become a phone app with little new code when the core is platform-agnostic. The work is in the phone-specific experience: orientation, safe areas, the back button and app lifecycle.

### What's next for Kiroman

- Smarter enemies: path-distance chasing is in; next is tuning the ambush and flanking targets and the difficulty curve across levels.
- Test the Android app on more devices and publish it on Google Play.
- An iOS version of the game.
- More holiday themes, such as Lunar New Year and Valentine's Day.

\* Built with

Kiro IDE (specs + spec task execution with sub-agents + steering + agent hooks), Kiro Crew (multi-agent enemy AI pass), TypeScript, HTML5 Canvas 2D, Web Audio API, SVG, Vite, Vitest, Python (sprite and icon generators), Node.js, Capacitor 8, Android (Java), Render (hosting), GitHub

\* "Try it out" links

https://kiroman-kiroween-hackathon.onrender.com/

\* Demo video URL

https://youtu.be/OC1z0ld56kc

\* Sponsor / Special Prizes
Best Kiro Crew App,
Bonus Blog Prize,
Social Blitze Prize,
Best Startup Project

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

The entire project was built via Kiro IDE and Kiro Crew.

- **Specs:** the whole game is defined in a Kiro spec (`.kiro/specs/kiroman-game/`). It has a requirements document (21 requirements with acceptance criteria), a design document (architecture, interfaces and 40+ correctness properties) and a task list with a dependency graph. Every feature added after the first version was added to the spec first.
- **Spec task execution and sub-agents:** Kiro executed the task list and ran independent tasks in parallel with sub-agents (for example the renderer, HUD and input adapter at the same time, and the three theme skins at the same time).
- **Agent chat in Kiro IDE:** used for iterative changes driven by play-testing feedback. Examples are ghost-mode rules, maze sizes, pause, audio, animation, the Render deployment and the Android app.
- **Multi-agent enemy AI pass:** after play-testing showed enemies that seemed to run away from Kiro, we used Kiro Crew, an agent orchestration layer that runs on top of Kiro's agent. In it, a coordinator agent handed out the work to four Kiro sub-agents. A Quizer agent wrote a deterministic generator of maze scenarios (`tools/enemy-ai/quizer.ts`). A Solver agent measured the game's real movement code against a breadth-first-search oracle and ranked the causes in `tools/enemy-ai/FINDINGS.md`. An Implementer agent changed `core/` (path-distance steering, limited reversal, Clyde, Pinky and Inky targets, ghost mode, ghost pellets, phase flips) and added `core/systems/EnemyAI.test.ts`. A Documenter agent updated the README and the specs. The measured share of chase moves that go away although a closer move existed fell from 19.1% to 0.8%, and all moves away from Kiro fell from 45.3% to 8.3%. The numbers come from generated scenarios that over-sample junctions and enemies facing away, so they are not rates for a typical play session.
- **Steering docs:** `.kiro/steering/` has two files. `core-architecture.md` loads only when a file in `core/` is open and states the rules that kept the core portable: no platform imports, geometry derived from the maze size, a small public API, path-distance enemy steering, and spec first. `testing-and-docs.md` always loads and asks for tests plus a visual check, and for docs and numbers to match the last run. We added them late in the project, after the enemy-AI pass showed which rules we kept repeating by hand, so we cannot report a measured before and after.
- **Agent hooks:** `.kiro/hooks/core-change-checks.kiro.hook` runs when a file in `core/` is saved. It asks the agent to confirm that `core/` has no platform imports, run the tests and the typecheck, run the enemy-AI evaluation if enemy code changed, and list docs that the change makes wrong. It automates the checks we ran by hand after every core change. Like the steering files, it came late and has not yet been run over a full feature.
- **Custom agents:** none inside Kiro IDE. The enemy-AI pass used four role agents (Quizer, Solver, Implementer, Documenter) under a coordinator in Kiro Crew. Each had one brief, its own files and a stop condition. Splitting them kept the measurement code (Quizer, Solver) separate from the change (Implementer), so the 19.1% to 0.8% result was measured by code the Implementer did not write.
- **Kiro IDE and Kiro Crew:** the IDE carried the spec and task execution, and most of the build. Kiro Crew was used only for the enemy-AI pass, where several agents needed to run in parallel and hand results to each other. We did not use the Kiro CLI or Kiro Web in this project.
- **Specs compared to vibe coding:** play-testing fixes (such as the enemy AI pass) started as chat. Anything that changed rules went into the spec first, which forced edge cases, such as ghost mode ending inside a wall, to be decided before code.
- **Not used:** MCP servers and Kiro powers. We did not need an outside tool, since sprites, audio and mazes are generated in code.
- **Correctness properties (PBT):** all 40 correctness properties from the design are fast-check property tests in `core/properties/` (100 or more random runs each, named `Feature: kiroman-game, Property N: <title>`). They drive the real code: movement, scoring, frightened and ghost modes, maze generation, level changes and the web renderer helpers. They found two generator bugs, now fixed: a wall could block the tile next to a tunnel exit (seed 26 on the 28×31 maze), and small mazes used a smaller ghost-pellet spacing than the spec says. They also showed that Property 39 in the design names `computeWallSegments` while the code has `computeWallOutline`.

\* Disclose any pre-existing code or work you used (beyond standard frameworks, libraries, and starter templates)

The project was built from ground up for this hackathon.

\* Which Bonus Prizes are you entering?

Best Kiro Crew App,
Bonus Blog Prize,
Social Blitze Prize,
Best Startup Project

\* If entering Startup Bonus Prize, confirm that you are a founder of the startup, and include your LinkedIn profile and startup website

I confirm that I an a co-founder of a startup, as described under https://www.linkedin.com/in/liyiwei/ and https://worldinsights.ai/.

\* If entering the Best Kiro Crew Bonus Prize, provide the URL to your GitHub repo with the Kiro Crew app and a description of its features and functionality

https://github.com/1iyiwei/kiroman-kiroween-hackathon/tree/main/crew-app/enemy-ai-lab

**Enemy AI Lab** is a Kiro Crew app (`crew-app/enemy-ai-lab/`) that packages the multi-agent workflow we used to fix the enemies in Kiroman. It ships five agents and one skill, with no backend or UI.

- `enemy-ai-lab--enemy-ai-coordinator` runs the pass in order and checks each result against test and evaluator output.
- `enemy-ai-lab--enemy-ai-quizer` writes repeatable maze scenarios from the game's own maze generator.
- `enemy-ai-lab--enemy-ai-solver` scores the real enemy movement against a shortest-path oracle and ranks why enemies move away from the player.
- `enemy-ai-lab--enemy-ai-implementer` changes the game core from the ranked findings and re-measures.
- `enemy-ai-lab--enemy-ai-documenter` updates the README, this submission text and the specs with the measured numbers.
- The `enemy-ai-lab` skill holds the procedure: Quizer and Solver in parallel, then Implementer, then the coordinator's own re-measurement, then Documenter.

Install with `kirocrew app install crew-app/enemy-ai-lab` and `kirocrew app enable enemy-ai-lab`. The app adds two commands to the Kiro Crew command bar (Cmd+K): **Enemy AI Lab: re-measure enemy AI** and **Enemy AI Lab: run a full enemy-AI pass**. Each opens a chat on the app's coordinator agent with the prompt filled in. Result in Kiroman, on 3300 generated scenarios: moves away from Kiro fell from 45.3% to 8.3%, and avoidable moves away from 19.1% to 0.8%. The scenarios over-sample junctions and enemies facing away, so these are not rates for a typical play session. The app was built after the pass, from the same agent briefs. As an installed app, the re-measure command has been run on Kiroman; the full pass has not yet been run through the app.

\* If entering the Social Blitz Bonus Prize, provide the URL to your post. It must start with #KiroweenHackathon26.

https://x.com/liyiwei/status/2127558187436110015

\* If entering the Bonus Blog Prize, provide the URL to your public blog post on any platform. Blog must be about Kiro and published during the submission period.

https://blog.liyiwei.org/2026/11/30/kiroman/

## X post

#KiroweenHackathon26
Meet Kiroman: the ghost who’s done being the hunted. Flip the Pac-Man script—dodge carnivorous Pac-Men, phase through walls, and devour ghost pellets in three festive worlds: Halloween, Thanksgiving, and Christmas. Play now at https://kiroman-kiroween-hackathon.onrender.com/ 🎃👻🦃🎄


## Blog post titled Kiroman

Not every AI project needs to tackle a grand scientific challenge. For the Kiroween Hackathon, I used Kiro IDE to make something more delightfully immediate: a playable holiday game you can try [here](https://github.com/1iyiwei/kiroman-kiroween-hackathon).

[what it does above]

[inspiration from above]
