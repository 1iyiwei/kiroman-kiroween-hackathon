# Android Frontend (Placeholder)

This directory is reserved for the future Android frontend that will consume the same
platform-agnostic `core/` module as the Web frontend.

The Android frontend will communicate with the Game Core exclusively through the
`IGameCore` interface defined in `core/types.ts`, without any modification to the core
source (Requirement 9.4).

## Planned approach

- React Native or Kotlin/JVM via Hermes/J2V8 to run the compiled Game Core JS bundle
- Native touch input adapter mapping swipe gestures to `InputEvent`
- Native canvas-equivalent renderer driven by the `GameSnapshot` returned from `tick()`
