import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  build: {
    rollupOptions: { output: { manualChunks: { physics: ['@dimforge/rapier3d-compat'], three: ['three'], react: ['react', 'react-dom'] } } },
    // The physics chunk embeds the engine's WebAssembly so no third-party CDN is needed.
    chunkSizeWarningLimit: 3000,
  },
});

