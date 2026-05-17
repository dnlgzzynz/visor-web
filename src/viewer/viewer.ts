// =====================================================================
// viewer.ts — Núcleo del visor 3D
// =====================================================================
// Encapsula Three.js + @thatopen/components para tener un visor
// reutilizable con: render, cámara orbit, picking, raycasting.
//
// Nota sobre tipos: la API de @thatopen/components 2.4.x tiene tipos
// públicos genéricos (BaseScene/BaseCamera/BaseRenderer) que no exponen
// directamente las propiedades concretas (setup(), three, controls).
// Por eso usamos `any` puntualmente al acceder a esas propiedades.
// =====================================================================

import * as THREE from 'three';
import * as OBC from '@thatopen/components';

export type SelectEvent = {
  modelId: string;
  expressId: number;
  mesh: THREE.Object3D;
};

export type ViewerOpts = {
  canvasContainer: HTMLElement;
  onSelect?: (ev: SelectEvent | null) => void;
  onFps?: (fps: number) => void;
};

export class Viewer {
  components!: OBC.Components;
  world!: OBC.World;
  scene!: THREE.Scene;
  camera!: THREE.PerspectiveCamera;
  renderer!: THREE.WebGLRenderer;

  private _container: HTMLElement;
  private _onSelect?: ViewerOpts['onSelect'];
  private _onFps?: ViewerOpts['onFps'];
  private _disposed = false;
  private _lastFpsAt = performance.now();
  private _frames = 0;
  private _raycaster = new THREE.Raycaster();
  private _mouseNDC = new THREE.Vector2();

  // Bucket de modelos cargados para iteración + dispose.
  // Cada modelo es un Group (con muchos meshes adentro) marcado con userData.modelId.
  modelos = new Map<string, THREE.Object3D>();

  constructor(opts: ViewerOpts) {
    this._container = opts.canvasContainer;
    this._onSelect = opts.onSelect;
    this._onFps = opts.onFps;
    this._init();
  }

  private _init() {
    // Setup OBC mono-mundo
    this.components = new OBC.Components();
    const worlds = this.components.get(OBC.Worlds);
    this.world = worlds.create();

    // Construir scene/renderer/camera (cast a any para asignaciones — los
    // tipos públicos no aceptan asignación directa pero la API runtime sí).
    (this.world as any).scene    = new OBC.SimpleScene(this.components);
    (this.world as any).renderer = new OBC.SimpleRenderer(this.components, this._container);
    (this.world as any).camera   = new OBC.SimpleCamera(this.components);

    this.components.init();

    // Atajos directos a Three.js debajo de OBC
    this.scene    = (this.world.scene as any).three as THREE.Scene;
    this.camera   = (this.world.camera as any).three as THREE.PerspectiveCamera;
    this.renderer = (this.world.renderer as any).three as THREE.WebGLRenderer;

    // Fondo del scene
    this.scene.background = new THREE.Color(0x0a0a14);

    // Luces básicas vía SimpleScene.setup() (no tipado pero existe en runtime)
    try { (this.world.scene as any).setup(); } catch (_e) { /* sin luces preset */ }

    // Grid de referencia (visible cuando no hay modelo)
    const grids = this.components.get(OBC.Grids);
    grids.create(this.world);

    // Cámara inicial
    (this.world.camera as any).controls.setLookAt(15, 12, 15, 0, 0, 0);

    // Picking en click
    this.renderer.domElement.addEventListener('click', (ev) => this._handleClick(ev));

    // FPS meter
    this._tickFps();

    // Resize observer — usa update() del renderer que sí está expuesto
    const ro = new ResizeObserver(() => {
      const rd = this.world.renderer as any;
      // SimpleRenderer expone resize() o update(); intentamos ambos
      if (rd && typeof rd.resize === 'function') {
        try { rd.resize(new THREE.Vector2(this._container.clientWidth, this._container.clientHeight)); }
        catch (_e) { try { rd.resize(); } catch (_e2) { /* noop */ } }
      } else if (rd && typeof rd.update === 'function') {
        rd.update();
      }
    });
    ro.observe(this._container);
  }

  private _tickFps() {
    if (this._disposed) return;
    this._frames++;
    const now = performance.now();
    if (now - this._lastFpsAt >= 1000) {
      const fps = Math.round(this._frames * 1000 / (now - this._lastFpsAt));
      this._frames = 0;
      this._lastFpsAt = now;
      this._onFps?.(fps);
    }
    requestAnimationFrame(() => this._tickFps());
  }

  private _handleClick(ev: MouseEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this._mouseNDC.set(
      ((ev.clientX - rect.left) / rect.width) * 2 - 1,
      -((ev.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this._raycaster.setFromCamera(this._mouseNDC, this.camera);

    // Raycast contra todos los meshes de los modelos cargados
    const targets: THREE.Object3D[] = [];
    this.modelos.forEach((group) => {
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) targets.push(obj);
      });
    });

    const hits = this._raycaster.intersectObjects(targets, false);
    if (!hits.length) {
      this._onSelect?.(null);
      return;
    }
    const hit = hits[0]!;
    // Buscar el modelId en algún ancestor (lo set el loader)
    let cursor: THREE.Object3D | null = hit.object;
    let modelId: string | undefined;
    while (cursor) {
      if (cursor.userData.modelId) {
        modelId = cursor.userData.modelId;
        break;
      }
      cursor = cursor.parent;
    }
    if (!modelId) {
      this._onSelect?.(null);
      return;
    }
    // expressId: primero userData, luego el sistema de fragmentos de OBC
    let expressId: number = hit.object.userData.expressId
      ?? hit.object.userData.expressID
      ?? -1;

    if (expressId === -1 && hit.instanceId != null) {
      const fragMesh = hit.object as any;
      if (fragMesh.fragment && typeof fragMesh.fragment.getItemID === 'function') {
        const id = fragMesh.fragment.getItemID(hit.instanceId);
        if (typeof id === 'number') expressId = id;
      }
    }

    this._onSelect?.({
      modelId,
      expressId,
      mesh: hit.object,
    });
  }

  /** Agrega un modelo cargado al scene y al bucket interno. */
  addModelo(modelId: string, root: THREE.Object3D) {
    root.userData.modelId = modelId;
    this.scene.add(root);
    this.modelos.set(modelId, root);
  }

  /**
   * Muestra u oculta un conjunto de expressIds en un modelo.
   * Usa OBC.Hider + FragmentsGroup.getFragmentMap si está disponible;
   * cae a manipulación directa de fragmentos como fallback.
   */
  setVisibility(modelId: string, expressIds: number[], visible: boolean) {
    const group = this.modelos.get(modelId) as any;
    if (!group) return;
    try {
      const hider = this.components.get(OBC.Hider as any);
      if (hider && typeof group.getFragmentMap === 'function') {
        const map = group.getFragmentMap(expressIds);
        (hider as any).set(visible, map);
        return;
      }
    } catch (_) { /* cae al fallback */ }
    // Fallback: iterar fragmentos directamente
    if (typeof group.items === 'object') {
      for (const fragment of (group.items as any[])) {
        if (!fragment?.mesh) continue;
        const ids = fragment.ids as Set<number> | undefined;
        if (!ids) { fragment.mesh.visible = visible; continue; }
        if (expressIds.some((id) => ids.has(id))) {
          try {
            if (typeof fragment.setVisibility === 'function') {
              fragment.setVisibility(visible, new Set(expressIds.filter((id) => ids.has(id))));
            } else {
              fragment.mesh.visible = visible;
            }
          } catch (_) { fragment.mesh.visible = visible; }
        }
      }
    }
  }

  /** Remueve un modelo (libera materiales/geometrías) */
  removeModelo(modelId: string) {
    const root = this.modelos.get(modelId);
    if (!root) return;
    this.scene.remove(root);
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry?.dispose();
        const mat = mesh.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      }
    });
    this.modelos.delete(modelId);
  }

  /** Encuadra la cámara sobre todos los modelos cargados. */
  fitAll() {
    if (this.modelos.size === 0) return;
    const box = new THREE.Box3();
    this.modelos.forEach((g) => box.expandByObject(g));
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z) || 10;
    const dist = maxDim * 1.5;
    (this.world.camera as any).controls.setLookAt(
      center.x + dist, center.y + dist, center.z + dist,
      center.x, center.y, center.z,
      true,
    );
  }

  /** Resetea cámara a posición default. */
  resetCamera() {
    (this.world.camera as any).controls.setLookAt(15, 12, 15, 0, 0, 0, true);
  }

  dispose() {
    this._disposed = true;
    this.modelos.forEach((_, id) => this.removeModelo(id));
    this.components.dispose();
  }
}
