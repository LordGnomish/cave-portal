import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import { announcerCspPreprocessor } from './scripts/announcer-csp.js';
export default defineConfig({
  plugins: [
    sveltekit({
      adapter: adapter(),
      paths: { relative: false },
      version: { name: process.env.PANEL_VERSION || 'development', pollInterval: 0 },
      preprocess: announcerCspPreprocessor
    })
  ]
});
