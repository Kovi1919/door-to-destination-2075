import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Produces one self-contained HTML file (all JS/CSS inlined) that works from file://
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  base: './',
  build: { outDir: 'dist-single', emptyOutDir: true, chunkSizeWarningLimit: 5000 },
});
