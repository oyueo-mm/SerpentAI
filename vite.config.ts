import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: '/SerpentAI/',
  plugins: [react(), tailwindcss()],
  worker: { format: 'es' },
  // Fonts come in many small subsets that the browser picks from: inlining them would make everyone load all of them.
  build: { assetsInlineLimit: 0 },
});
