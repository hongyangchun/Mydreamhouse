import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    fs: {
      allow: ['..'],
    },
  },
  optimizeDeps: {
    exclude: ['input-switch-polyfill'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/n8ao')) {
            return 'n8ao';
          }
          if (id.includes('node_modules/three/examples/jsm')) {
            return 'three-addons';
          }
          if (id.includes('node_modules/three/build/three.core')) {
            return 'three-core';
          }
          if (id.includes('node_modules/three')) {
            return 'three-engine';
          }
        },
      },
    },
  },
});
