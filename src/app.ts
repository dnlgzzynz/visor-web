// =====================================================================
// app.ts — Bootstrap del BAC Viewer con @thatopen/ui + @thatopen/ui-obc
// =====================================================================
// Reemplazo completo del UI custom por componentes nativos de ThatOpen:
//  - bim-grid / bim-panel / bim-toolbar / bim-tabs (layout)
//  - BUIC.buttons.loadIfc (carga IFC integrada)
//  - BUIC.tables.modelsList (lista de modelos)
//  - BUIC.tables.relationsTree (árbol espacial IFC)
//  - BUIC.tables.classificationTree (categorías IFC)
//  - BUIC.tables.elementProperties (psets/materiales del elemento)
//  - BUIC.tables.entityAttributes (atributos IFC crudos)
//  - bim-viewport + bim-view-cube (canvas 3D)
// =====================================================================

import "./styles/global.css";
import * as THREE from "three";
import * as BUI from "@thatopen/ui";
import * as BUIC from "@thatopen/ui-obc";
import * as OBC from "@thatopen/components";
import * as OBF from "@thatopen/components-front";

// 1. Registrar custom elements (bim-button, bim-panel, bim-grid, etc.)
BUI.Manager.init();

// 2. Crear el container OBC con todos los componentes BIM
const components = new OBC.Components();
const worlds = components.get(OBC.Worlds);
const world = worlds.create<
  OBC.SimpleScene,
  OBC.SimpleCamera,
  OBC.SimpleRenderer
>();

// 3. Crear el viewport (bim-viewport) — será el container del renderer
const viewport = BUI.Component.create<BUI.Viewport>(
  () => BUI.html`<bim-viewport></bim-viewport>`,
);
viewport.name = "viewer";

// 4. Inicializar scene, renderer y camera de Three.js dentro del viewport
world.scene = new OBC.SimpleScene(components);
world.renderer = new OBC.SimpleRenderer(components, viewport);
world.camera = new OBC.SimpleCamera(components);

components.init();

// 5. Setup de la escena (luces preset)
world.scene.setup();
world.scene.three.background = null;

// Cámara inicial
world.camera.controls.setLookAt(15, 12, 15, 0, 0, 0);

// 6. Grilla de referencia
const grids = components.get(OBC.Grids);
grids.create(world);

// 7. ViewCube (esquina superior derecha del viewport)
const viewCube = document.createElement("bim-view-cube");
(viewCube as any).camera = world.camera.three;
viewport.appendChild(viewCube);
world.renderer.onAfterUpdate.add(() => (viewCube as any).updateOrientation());

// 8. IFC Loader — wasm same-origin (sirvebien con headers COEP)
const ifcLoader = components.get(OBC.IfcLoader);
await ifcLoader.setup({
  autoSetWasm: false,
  wasm: { path: "/", absolute: true },
});

// 9. Highlighter para selección/hover en el viewport (vive en components-front)
const highlighter = components.get(OBF.Highlighter);
highlighter.setup({ world });

// 10. Indexador de relaciones IFC (necesario para RelationsTree)
const indexer = components.get(OBC.IfcRelationsIndexer);

// 11. Classifier para categorías IFC (necesario para ClassificationTree)
const classifier = components.get(OBC.Classifier);

// 12. Hider — gestiona visibilidad por fragmentIdMap
components.get(OBC.Hider);

// 13. Cuando carga un fragmento, indexar relaciones y clasificar
const fragments = components.get(OBC.FragmentsManager);
fragments.onFragmentsLoaded.add(async (model) => {
  try {
    if ((model as any).hasProperties) {
      await indexer.process(model);
    }
    classifier.byEntity(model);
  } catch (err) {
    console.warn("[onFragmentsLoaded] error al indexar:", err);
  }
  // Encuadrar cámara al primer modelo
  setTimeout(() => fitToAll(), 200);
});

function fitToAll() {
  // Calcula el bounding de todos los modelos cargados y encuadra cámara
  if (fragments.groups.size === 0) return;
  const box = new THREE.Box3();
  fragments.groups.forEach((g: any) => box.expandByObject(g));
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z) || 10;
  const dist = maxDim * 1.5;
  world.camera.controls.setLookAt(
    center.x + dist,
    center.y + dist,
    center.z + dist,
    center.x,
    center.y,
    center.z,
    true,
  );
}

// =====================================================================
// 14. Componentes UI BUIC (cada uno se actualiza solo cuando cambia el OBC)
// =====================================================================

const [loadIfcBtn] = BUIC.buttons.loadIfc({ components });

const [modelsList] = BUIC.tables.modelsList({
  components,
  tags: { schema: true, viewDefinition: false },
  actions: { visibility: true, download: false, dispose: true },
});

const [relationsTree, updateRelationsTree] = BUIC.tables.relationsTree({
  components,
  models: [],
});
// Re-render del árbol cuando hay un nuevo modelo
fragments.onFragmentsLoaded.add(() => {
  updateRelationsTree({ models: [...fragments.groups.values()] });
});
fragments.onFragmentsDisposed.add(() => {
  updateRelationsTree({ models: [...fragments.groups.values()] });
});

const [classificationsTree] = BUIC.tables.classificationTree({
  components,
  classifications: ["entities"],
});

const [elementProps, updateElementProps] = BUIC.tables.elementProperties({
  components,
  fragmentIdMap: {},
});

const [entityAttrs, updateEntityAttrs] = BUIC.tables.entityAttributes({
  components,
  fragmentIdMap: {},
  tableDefinition: {},
});

// 15. Conectar Highlighter → tablas de propiedades / atributos
highlighter.events.select.onHighlight.add((fragmentIdMap: any) => {
  updateElementProps({ fragmentIdMap });
  updateEntityAttrs({ fragmentIdMap });
});
highlighter.events.select.onClear.add(() => {
  updateElementProps({ fragmentIdMap: {} });
  updateEntityAttrs({ fragmentIdMap: {} });
});

// =====================================================================
// 16. Layout: topbar + sidebar-izq + viewport + sidebar-der + statusbar
// =====================================================================

const leftPanel = BUI.Component.create(
  () => BUI.html`
    <bim-panel>
      <bim-tabs>
        <bim-tab label="Modelos" name="modelos">
          ${modelsList}
        </bim-tab>
        <bim-tab label="Estructura" name="estructura">
          ${relationsTree}
        </bim-tab>
        <bim-tab label="Categorías" name="categorias">
          ${classificationsTree}
        </bim-tab>
      </bim-tabs>
    </bim-panel>
  `,
);

const rightPanel = BUI.Component.create(
  () => BUI.html`
    <bim-panel>
      <bim-tabs>
        <bim-tab label="Propiedades" name="props">
          ${elementProps}
        </bim-tab>
        <bim-tab label="Atributos" name="attrs">
          ${entityAttrs}
        </bim-tab>
      </bim-tabs>
    </bim-panel>
  `,
);

const toolbar = BUI.Component.create(
  () => BUI.html`
    <bim-toolbar style="justify-content: space-between; gap: 0.5rem;">
      <div style="display: flex; align-items: center; gap: 0.5rem; padding: 0 0.75rem;">
        <span style="font-weight: 800; color: var(--bim-ui_color-base, #fff);">BAC</span>
        <span style="color: var(--bim-ui_accent-base, #FF7A45); font-weight: 700;">|</span>
        <span style="color: var(--bim-ui_accent-base, #FF7A45); font-weight: 700;">Viewer</span>
      </div>
      <bim-toolbar-section label="IFC" icon="material-symbols:file-open-rounded">
        ${loadIfcBtn}
      </bim-toolbar-section>
      <bim-toolbar-section label="Cámara" icon="mdi:camera">
        <bim-button
          label="Encuadrar"
          icon="mdi:fit-to-screen"
          @click=${() => fitToAll()}
        ></bim-button>
        <bim-button
          label="Reset"
          icon="mdi:refresh"
          @click=${() =>
            world.camera.controls.setLookAt(15, 12, 15, 0, 0, 0, true)}
        ></bim-button>
      </bim-toolbar-section>
    </bim-toolbar>
  `,
);

// 17. Statusbar con FPS
const statusbar = BUI.Component.create<HTMLDivElement>(
  () => BUI.html`
    <div style="display: flex; justify-content: space-between; align-items: center;
                padding: 4px 14px; font-size: 11px;
                color: var(--bim-ui_color-base, #a0a0b5);
                background: var(--bim-ui_bg-base, #1a1a2a);
                border-top: 1px solid var(--bim-ui_bg-contrast-20, #2a2a3d);">
      <span id="status-text">Listo · sube tu primer modelo IFC</span>
      <span style="font-family: 'JetBrains Mono', monospace;">
        <span id="fps-meter">— FPS</span> · v0.3.0
      </span>
    </div>
  `,
);

// FPS meter actualizado cada segundo
let _frames = 0;
let _lastFpsAt = performance.now();
function tickFps() {
  _frames++;
  const now = performance.now();
  if (now - _lastFpsAt >= 1000) {
    const fps = Math.round((_frames * 1000) / (now - _lastFpsAt));
    const $fps = document.getElementById("fps-meter");
    if ($fps) $fps.textContent = `${fps} FPS`;
    _frames = 0;
    _lastFpsAt = now;
  }
  requestAnimationFrame(tickFps);
}
tickFps();

// 18. Layout principal con CSS Grid (más simple que bim-grid floating)
const root = document.getElementById("app")!;
root.style.cssText = `
  display: grid;
  grid-template-rows: 52px 1fr 28px;
  grid-template-columns: 300px 1fr 320px;
  grid-template-areas:
    "top top top"
    "left view right"
    "status status status";
  width: 100%; height: 100%;
`;

(toolbar.style as any).gridArea = "top";
(leftPanel.style as any).gridArea = "left";
(viewport.style as any).gridArea = "view";
(rightPanel.style as any).gridArea = "right";
(statusbar.style as any).gridArea = "status";

root.append(toolbar, leftPanel, viewport, rightPanel, statusbar);

// 19. Status text — actualizar al cargar modelos
fragments.onFragmentsLoaded.add((model) => {
  const $status = document.getElementById("status-text");
  if ($status) {
    $status.textContent = `${(model as any).name || "modelo"} · ${
      fragments.groups.size
    } modelo(s) cargado(s)`;
  }
});

console.log("[BAC Viewer] v0.3.0 — UI ThatOpen completa");
