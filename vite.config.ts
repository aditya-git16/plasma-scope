import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './', // relative paths, so the build works from any GitHub Pages subfolder
  plugins: [react()],
  worker: { format: 'es' },
  build: { rolldownOptions: { input: ['index.html', 'docs/index.html'] } }, // the app, and its guide at docs/
  test: { include: ['tests/**/*.test.ts'] },
});
