import { defineConfig } from 'vite';
import { resolve } from 'path';
import { copyFileSync, existsSync, mkdirSync } from 'fs';

// Copia los archivos WASM de web-ifc a public/ para que se sirvan
// desde el mismo origen — necesario porque COEP bloquea recursos
// cross-origin sin Cross-Origin-Resource-Policy.
function copyWasmPlugin() {
  return {
    name: 'copy-web-ifc-wasm',
    buildStart() {
      const publicDir = resolve(__dirname, 'public');
      mkdirSync(publicDir, { recursive: true });

      // Busca web-ifc en node_modules local primero, luego en el padre
      const searchPaths = [
        resolve(__dirname, 'node_modules/web-ifc'),
        resolve(__dirname, '../node_modules/web-ifc'),
        resolve(__dirname, '../../node_modules/web-ifc'),
      ];
      const wasmSrc = searchPaths.find((p) => existsSync(`${p}/web-ifc.wasm`));
      if (!wasmSrc) {
        console.warn('[copy-wasm] web-ifc.wasm no encontrado en node_modules');
        return;
      }
      for (const file of ['web-ifc.wasm', 'web-ifc-mt.wasm']) {
        const src = `${wasmSrc}/${file}`;
        const dest = `${publicDir}/${file}`;
        if (existsSync(src) && !existsSync(dest)) {
          copyFileSync(src, dest);
          console.log(`[copy-wasm] copiado ${file} → public/`);
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [copyWasmPlugin()],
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
