---
inclusion: always
---

# Testing and docs

- Run `npm test` and `npm run typecheck` before calling a task done.
- Passing tests are not enough for anything visual or audible. Look at a rendered screenshot, or render the audio offline, before saying it works.
- Tests must not depend on a random maze. Pin the clock or the seed.
- When behavior changes, update the matching docs in the same change: `README.md`, `docs/submission.md` and the spec files under `.kiro/specs/kiroman-game/`.
- Keep test counts and measured numbers in the docs equal to what the last run printed.
- Everything visual and audible is generated in code. Do not add image or audio files.
