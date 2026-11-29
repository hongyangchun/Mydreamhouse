import { defineConfig } from 'vite';

export default defineConfig({
  optimizeDeps: {
    exclude: ['input-switch-polyfill'],
  },
});
