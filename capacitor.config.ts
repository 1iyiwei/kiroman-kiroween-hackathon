import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Capacitor packages the Vite build (`dist/`) into the Android app
 * (Requirement 20.1). The app id is the Google Play package name; it can be
 * changed freely until the first upload to Play, and never after.
 */
const config: CapacitorConfig = {
  appId: 'com.dragoniac.kiroman',
  appName: 'Kiroman',
  webDir: 'dist',
  backgroundColor: '#000000',
  android: {
    backgroundColor: '#000000',
  },
};

export default config;
