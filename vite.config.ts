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
});
