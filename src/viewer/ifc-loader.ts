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
import { construirArbol, type SpatialNode } from './spatial-tree';
import { buildPropertyIndices, type PsetIndex, type TypeIndex } from './ifc-properties';

export type LoadProgress = (pct: number, msg: string) => void;

export type ModeloCargado = {
  modelId: string;
  nombre: string;
  tamanoBytes: number;
  expressIdsCount: number;
  arbol: SpatialNode | null;
  /** Mapa crudo expressId → entidad IFC (para consulta de propiedades). */
  props: Record<string, any> | null;
  /** Índice inverso expressId → psetIds. */
  psetIndex: PsetIndex | null;
  /** Índice inverso expressId → typeId. */
  typeIndex: TypeIndex | null;
  /** Referencia al FragmentsGroup original (any para evitar cast de tipos OBC). */
  group: any;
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
    // Los archivos .wasm se sirven desde el mismo origen (public/)
    // para cumplir con el header COEP (require-corp bloquea CDN sin CORP).
    await this._ifcLoader.setup({
      autoSetWasm: false,
      wasm: {
        path: '/',
        absolute: true,
      },
    });
    this._ready = true;
  }

  /**
   * Carga un File (del input/drag) como modelo IFC.
   * Devuelve metadata del modelo cargado incluyendo el árbol espacial.
   */
  async loadIfc(file: File, onProgress?: LoadProgress): Promise<ModeloCargado> {
    if (!this._ready) await this.init();
    onProgress?.(5, 'Leyendo archivo…');

    const buf = await file.arrayBuffer();
    onProgress?.(25, `Parseando IFC (${(buf.byteLength / 1024 / 1024).toFixed(1)} MB)…`);

    const uint8 = new Uint8Array(buf);
    const model = await this._ifcLoader.load(uint8);
    onProgress?.(80, 'Construyendo árbol espacial…');

    const modelId = `m-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    model.name = file.name;
    this._viewer.addModelo(modelId, model);

    // Extraer propiedades: árbol espacial + índices para lookup por expressId
    let arbol: SpatialNode | null = null;
    let props: Record<string, any> | null = null;
    let psetIndex: PsetIndex | null = null;
    let typeIndex: TypeIndex | null = null;
    try {
      props = typeof (model as any).getLocalProperties === 'function'
        ? (model as any).getLocalProperties()
        : (model as any).properties ?? null;
      if (props) {
        arbol = construirArbol(props, { nombreArchivo: file.name });
        const indices = buildPropertyIndices(props);
        psetIndex = indices.psetIndex;
        typeIndex = indices.typeIndex;
      }
    } catch (e) {
      console.warn('[IfcLoaderWeb] no se pudieron extraer propiedades:', e);
    }

    onProgress?.(100, 'Listo');

    return {
      modelId,
      nombre: file.name,
      tamanoBytes: buf.byteLength,
      expressIdsCount: this._contarMeshes(model),
      arbol,
      props,
      psetIndex,
      typeIndex,
      group: model,
    };
  }

  private _contarMeshes(root: THREE.Object3D): number {
    let n = 0;
    root.traverse((o) => { if ((o as THREE.Mesh).isMesh) n++; });
    return n;
  }
}
