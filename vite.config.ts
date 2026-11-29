import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  root: 'web',
  resolve: {
    alias: {
      '@core': resolve(__dirname, 'core/index.ts'),
    },
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
  preview: {
    // Hostnames allowed to reach `vite preview` (used by `npm start` in
    // production). Render serves the app on *.onrender.com; add custom
    // domains as a comma-separated ALLOWED_HOSTS environment variable.
    allowedHosts: [
      '.onrender.com',
      ...(process.env.ALLOWED_HOSTS ?? '')
        .split(',')
        .map((h) => h.trim())
        .filter(Boolean),
    ],
  },
});
