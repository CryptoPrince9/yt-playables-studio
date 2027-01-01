import { defineConfig } from 'vite';

export default defineConfig({
  // YouTube Playables MUST use strictly relative paths (no leading '/')
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    emptyOutDir: true,
    sourcemap: false,
    minify: 'esbuild',
    target: 'es2020',
    rollupOptions: {
      output: {
        // Filenames MUST contain only alphanumeric, '_', '-', '.'
        entryFileNames: 'assets/app-[hash].js',
        chunkFileNames: 'assets/chunk-[name]-[hash].js',
        assetFileNames: 'assets/res-[name]-[hash][extname]',
        manualChunks(id) {
          if (id.includes('node_modules/phaser')) {
            return 'engine-phaser';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 4173,
  },
});
