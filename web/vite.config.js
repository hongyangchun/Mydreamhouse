import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MODEL_MANIFEST_PATH = path.join(__dirname, 'src', 'config', 'modelAsset.json');

function readModelGlbUrl() {
  const manifest = JSON.parse(fs.readFileSync(MODEL_MANIFEST_PATH, 'utf8'));
  return manifest.glb;
}

function injectModelAssetPlugin() {
  return {
    name: 'inject-model-asset-url',
    transformIndexHtml(html) {
      return html.replaceAll('%MODEL_GLB_URL%', readModelGlbUrl());
    },
  };
}

export default defineConfig({
  plugins: [injectModelAssetPlugin()],
  server: {
    fs: {
      allow: ['..'],
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/n8ao')) {
            return 'n8ao';
          }
          if (id.includes('node_modules/three/examples/jsm/postprocessing/SMAAPass')) {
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
