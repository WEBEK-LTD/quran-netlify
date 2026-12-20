import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],

  // The phone listener worker (src/recite/worker.js, app only) bundles the speech library,
  // which writes BigInt literals; every WebView that runs it has BigInt. The rest of the
  // site has none, so this changes nothing there.
  esbuild: { supported: { bigint: true } },
  worker: { format: 'es' },
  // …and loads its engine files from the downloaded pack, never from the site: this build of
  // the engine has no reference to its 21 MB file, so it is not copied into dist.
  resolve: { conditions: ['onnxruntime-web-use-extern-wasm'] },

  build: {
    // Optimize for mobile WebView
    target: 'es2015',
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    minify: 'esbuild',
    
    rollupOptions: {
      output: {
        // Code splitting for faster load
        manualChunks: {
          'react-core':  ['react', 'react-dom', 'react-router-dom'],
          'quran-data':  ['./src/data.js', './src/hifzData.js'],
          'i18n':        ['./src/i18n.js'],
        },
      },
    },
    
    // Increase chunk size limit for Quran data
    chunkSizeWarningLimit: 1000,
  },

  // For Capacitor: use relative paths
  base: '/',
  
  server: {
    port: 3000,
    host: true,
  },
});
