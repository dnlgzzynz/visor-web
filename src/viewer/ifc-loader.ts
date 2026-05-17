// =====================================================================
// ifc-loader.ts — Carga modelos IFC y .frag desde File del browser
// =====================================================================
// Usa @thatopen/components IfcLoader + FragmentsManager.
// El IFC se parsea en el browser (web-ifc.wasm corre como Worker)
// y se convierte a fragmentos optimizados antes de añadirse al scene.
//
// Importante: web-ifc requiere headers COOP/COEP en el servidor
// (configurado en vite.config.ts → headers).
// =====================================================================

import * as OBC from '@thatopen/components';
import * as THREE from 'three';
import type { Viewer } from './viewer';

export type LoadProgress = (pct: number, msg: string) => void;

export type ModeloCargado = {
  modelId: string;
  nombre: string;
  tamanoBytes: number;
  expressIdsCount: number;
};

export class IfcLoaderWeb {
  private _viewer: Viewer;
  private _ifcLoader: OBC.IfcLoader;
  private _ready = false;

  constructor(viewer: Viewer) {
    this._viewer = viewer;
    this._ifcLoader = viewer.components.get(OBC.IfcLoader);
  }

  /** Inicializa el wasm de web-ifc — se llama una sola vez. */
  async init() {
    if (this._ready) return;
    // Configurar el path al wasm de web-ifc.
    // Vite emite los wasm a /node_modules/.vite/deps cuando los excluimos
    // de optimizeDeps. Usamos el CDN público como fallback.
    await this._ifcLoader.setup({
      autoSetWasm: false,
      wasm: {
        path: 'https://unpkg.com/web-ifc@0.0.68/',
        absolute: true,
      },
    });
    this._ready = true;
  }

  /**
   * Carga un File (del input/drag) como modelo IFC.
   * Devuelve metadata del modelo cargado.
   */
  async loadIfc(file: File, onProgress?: LoadProgress): Promise<ModeloCargado> {
    if (!this._ready) await this.init();
    onProgress?.(5, 'Leyendo archivo…');

    const buf = await file.arrayBuffer();
    onProgress?.(25, `Parseando IFC (${(buf.byteLength / 1024 / 1024).toFixed(1)} MB)…`);

    const uint8 = new Uint8Array(buf);
    const model = await this._ifcLoader.load(uint8);
    onProgress?.(85, 'Renderizando…');

    const modelId = `m-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    model.name = file.name;
    this._viewer.addModelo(modelId, model);

    onProgress?.(100, 'Listo');

    return {
      modelId,
      nombre: file.name,
      tamanoBytes: buf.byteLength,
      expressIdsCount: this._contarMeshes(model),
    };
  }

  private _contarMeshes(root: THREE.Object3D): number {
    let n = 0;
    root.traverse((o) => { if ((o as THREE.Mesh).isMesh) n++; });
    return n;
  }
}
