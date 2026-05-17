// =====================================================================
// main.ts — Entry point del BAC Viewer
// =====================================================================
// Bootstraps el visor, conecta UI (botones, drop-zone, sidebars) y
// coordina los handlers de carga / selección / dispose.
// =====================================================================

import './styles/global.css';
import { Viewer, type SelectEvent } from '@viewer/viewer';
import { IfcLoaderWeb, type ModeloCargado } from '@viewer/ifc-loader';
import { renderModelList } from '@ui/model-list';
import { renderProperties, renderPropertiesEmpty, type PropGroup } from '@ui/properties-panel';

// ── Refs DOM (asumimos que index.html ya cargó) ────────────────────
const $canvasWrap     = document.getElementById('canvas-wrap') as HTMLElement;
const $emptyState     = document.getElementById('empty-state') as HTMLElement;
const $dropOverlay    = document.getElementById('drop-overlay') as HTMLElement;
const $loading        = document.getElementById('loading') as HTMLElement;
const $loadingText    = document.getElementById('loading-text') as HTMLElement;
const $modelList      = document.getElementById('model-list') as HTMLElement;
const $properties     = document.getElementById('properties') as HTMLElement;
const $btnOpen        = document.getElementById('btn-open') as HTMLButtonElement;
const $btnReset       = document.getElementById('btn-reset') as HTMLButtonElement;
const $btnFit         = document.getElementById('btn-fit') as HTMLButtonElement;
const $statusText     = document.getElementById('status-text') as HTMLElement;
const $fpsMeter       = document.getElementById('fps-meter') as HTMLElement;

// ── Estado ─────────────────────────────────────────────────────────
const modelos = new Map<string, ModeloCargado>();
let viewer: Viewer | null = null;
let loader: IfcLoaderWeb | null = null;

// ── Inicializar viewer al primer modelo (lazy) ─────────────────────
function ensureViewer(): { viewer: Viewer; loader: IfcLoaderWeb } {
  if (viewer && loader) return { viewer, loader };
  viewer = new Viewer({
    canvasContainer: $canvasWrap,
    onSelect: handleSelect,
    onFps: (fps) => { $fpsMeter.textContent = `${fps} FPS`; },
  });
  loader = new IfcLoaderWeb(viewer);
  return { viewer, loader };
}

// ── Status helper ──────────────────────────────────────────────────
function setStatus(msg: string) {
  $statusText.textContent = msg;
}

function showLoading(show: boolean, text = 'Cargando…') {
  $loading.hidden = !show;
  $loadingText.textContent = text;
}

// ── Carga de modelos ───────────────────────────────────────────────
async function loadFile(file: File) {
  if (!/\.(ifc|ifczip|frag)$/i.test(file.name)) {
    alert(`Formato no soportado: ${file.name}\n\nSoportados: .ifc, .ifczip, .frag`);
    return;
  }
  $emptyState.style.display = 'none';
  showLoading(true, `Cargando ${file.name}…`);
  setStatus(`Cargando ${file.name}…`);

  try {
    const { viewer: vw, loader: ld } = ensureViewer();
    const meta = await ld.loadIfc(file, (pct, msg) => {
      showLoading(true, `${msg} (${pct}%)`);
      setStatus(msg);
    });
    modelos.set(meta.modelId, meta);
    renderListaModelos();
    vw.fitAll();
    $btnReset.disabled = false;
    $btnFit.disabled = false;
    setStatus(`${meta.nombre} · ${meta.expressIdsCount} meshes · listo`);
    showLoading(false);
  } catch (err: any) {
    console.error('[loadFile] error:', err);
    setStatus(`Error: ${err?.message || err}`);
    showLoading(false);
    alert(`No se pudo cargar el modelo:\n\n${err?.message || err}`);
    if (modelos.size === 0) $emptyState.style.display = 'flex';
  }
}

function removeModelo(modelId: string) {
  const meta = modelos.get(modelId);
  if (!meta) return;
  viewer?.removeModelo(modelId);
  modelos.delete(modelId);
  renderListaModelos();
  if (modelos.size === 0) {
    $emptyState.style.display = 'flex';
    $btnReset.disabled = true;
    $btnFit.disabled = true;
    renderPropertiesEmpty($properties);
    setStatus('Listo');
  } else {
    setStatus(`${meta.nombre} removido`);
  }
}

function renderListaModelos() {
  renderModelList({
    host: $modelList,
    modelos,
    onRemove: removeModelo,
  });
}

// ── Selección de elemento ──────────────────────────────────────────
function handleSelect(ev: SelectEvent | null) {
  if (!ev) {
    renderPropertiesEmpty($properties, 'Click sobre un elemento del modelo para ver sus propiedades.');
    setStatus('Sin selección');
    return;
  }
  const meta = modelos.get(ev.modelId);
  const nombre = meta?.nombre ?? ev.modelId;
  setStatus(`Seleccionado · ${nombre} · expressId ${ev.expressId}`);

  // Por ahora propiedades básicas (sin extraer psets del IFC).
  // En v0.2 conectamos IfcPropertiesIndexer para extraer atributos completos.
  const groups: PropGroup[] = [
    {
      title: 'Identidad',
      entries: [
        ['Modelo',     nombre],
        ['expressId',  ev.expressId],
        ['Mesh name',  ev.mesh.name || '(sin nombre)'],
        ['Mesh uuid',  ev.mesh.uuid.slice(0, 8)],
      ],
    },
    {
      title: 'Posición',
      entries: [
        ['Position X', ev.mesh.position.x.toFixed(3)],
        ['Position Y', ev.mesh.position.y.toFixed(3)],
        ['Position Z', ev.mesh.position.z.toFixed(3)],
      ],
    },
  ];
  renderProperties($properties, groups);
}

// ── Botones ────────────────────────────────────────────────────────
$btnOpen.addEventListener('click', () => {
  const $inp = document.createElement('input');
  $inp.type = 'file';
  $inp.accept = '.ifc,.ifczip,.frag';
  $inp.multiple = false;
  $inp.style.display = 'none';
  $inp.addEventListener('change', () => {
    const file = $inp.files?.[0];
    if (file) loadFile(file);
    $inp.remove();
  });
  document.body.appendChild($inp);
  $inp.click();
});

$btnReset.addEventListener('click', () => viewer?.resetCamera());
$btnFit.addEventListener('click',   () => viewer?.fitAll());

// ── Drag & drop ────────────────────────────────────────────────────
let dragCounter = 0;
window.addEventListener('dragenter', (ev) => {
  if (!Array.from(ev.dataTransfer?.types || []).includes('Files')) return;
  ev.preventDefault();
  dragCounter++;
  $dropOverlay.classList.add('is-active');
});
window.addEventListener('dragleave', () => {
  dragCounter--;
  if (dragCounter <= 0) {
    dragCounter = 0;
    $dropOverlay.classList.remove('is-active');
  }
});
window.addEventListener('dragover',  (ev) => ev.preventDefault());
window.addEventListener('drop', (ev) => {
  ev.preventDefault();
  dragCounter = 0;
  $dropOverlay.classList.remove('is-active');
  const file = ev.dataTransfer?.files?.[0];
  if (file) loadFile(file);
});

// ── Init UI ────────────────────────────────────────────────────────
renderListaModelos();
renderPropertiesEmpty($properties, 'Click sobre un elemento del modelo para ver sus propiedades.');
setStatus('Listo · sube tu primer modelo');

console.log('[BAC Viewer] v0.1.0 — listo');
