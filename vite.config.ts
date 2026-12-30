import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import gridbreakServiceWorkerPlugin from './scripts/sw-build-plugin.mjs';

// Repository-aware base path: GitHub Actions supplies VITE_BASE_PATH='/<repo>/'
// for project sites (https://<user>.github.io/<repo>/), while local previews and
// portable static deployments default to relative './'.
const base = process.env.VITE_BASE_PATH || './';

export default defineConfig({
  base,
  plugins: [react(), gridbreakServiceWorkerPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: true,
  },
});
