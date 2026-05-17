import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5173,
    host: false,
    // web-ifc.wasm requiere isolated context para SharedArrayBuffer
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  optimizeDeps: {
    exclude: ['web-ifc'],
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          'thatopen-components': ['@thatopen/components'],
          'thatopen-fragments': ['@thatopen/fragments'],
        },
      },
    },
  },
  resolve: {
    alias: {
      '@': '/src',
      '@viewer': '/src/viewer',
      '@ui': '/src/ui',
      '@styles': '/src/styles',
    },
  },
});
