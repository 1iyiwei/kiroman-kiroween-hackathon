# Publishing the Android app to Google Play

Notes for releasing the Capacitor app in `android/` to Google Play. For building and running the app during development, see the "Android app" section of the [README](../README.md).

Google's guide: [Create and set up your app](https://support.google.com/googleplay/android-developer/answer/9859152).

## Current configuration

| Setting | Value | Where |
| --- | --- | --- |
| Package name (`applicationId`) | `com.dragoniac.kiroman` | `android/app/build.gradle`, `capacitor.config.ts` |
| `versionCode` / `versionName` | `1` / `1.0` | `android/app/build.gradle` |
| `minSdk` / `targetSdk` | 24 / 36 | `android/variables.gradle` |
| Permissions | `INTERNET` only | `android/app/src/main/AndroidManifest.xml` |
| Release minification | off | `android/app/build.gradle` |

`dist/` is not in git. `npm run android:sync` builds it before copying it into `android/`, so a fresh clone needs only `npm install`.

## Before the first upload

- **Package name is permanent.** Once uploaded, it can't be deleted or reused. Confirm it first.
- **Upload an app bundle (.aab), not an APK.** Build it with `cd android && ./gradlew bundleRelease` after `npm run android:sync`. The existing `npm run android:build` makes only a debug APK.
- **Sign the release.**
  - Create an upload keystore and enroll in Play App Signing, so Google holds the real signing key.
  - Keep the keystore and its passwords out of git (`*.jks`, `keystore.properties`). They are not in `.gitignore` yet.
  - Back the keystore up somewhere safe.
  - The Gradle release build has no signing config yet. Add one that reads from an untracked `keystore.properties`.
- **Raise `versionCode` on every upload.** `versionName` is the number users see.
- **Test the release build** on a real phone and a tablet through the internal testing track before promoting it to production.

## Play Console tasks

- **Create app:** name, package name, default language, game (not app), free, contact email, and the declarations (Developer Program Policies, US export laws, Play App Signing terms).
- **Content rating questionnaire:** expect mild fantasy violence (enemies chase Kiro and can kill it) and a low rating.
- **Data safety form:** no data collected. The app stores only the sound and music settings locally.
- **Privacy policy URL:** Play generally expects one even when nothing is collected. A short page, for example on the Render site, is enough.
- **Other declarations:** target audience, contains ads (no), app access (no login).
- **Store listing:**
  - 512×512 icon.
  - 1024×500 feature graphic.
  - At least 2 phone screenshots. Tablet screenshots are worth adding, since the app supports tablets.
  - Short description of up to 80 characters.
  - Full description of up to 4,000 characters.
- **Testing requirement for new personal accounts:** accounts created after Nov 13, 2023 must meet testing requirements before production access. As far as we know this means a closed test with about 12 testers for 14 days. Check Google's "App testing requirements for new personal developer accounts" article for the current rules, and start early because it sets the launch date.

## App-specific cautions

- **Trademark.** Don't use "Pac-Man" in the listing title, description or keywords. `docs/submission.md` uses it, so don't paste from there. Describe the game as a maze-chase game. Also confirm you may use the Kiro ghost artwork in a public listing.
- **Backups.** `allowBackup="true"` is harmless, since there is nothing worth restoring. It can be set to `false`.
- **Orientation.** The activity uses `screenOrientation="nosensor"` on purpose. The web layer handles device rotation itself (Requirement 20).

## Possible follow-ups

- Add an `android:bundle` npm script.
- Add a release signing config and the keystore entries in `.gitignore`.
- Capture store screenshots, including the start-screen pellet hints.
