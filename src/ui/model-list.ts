// =====================================================================
// model-list.ts — Render del listado de modelos cargados
// =====================================================================

import type { ModeloCargado } from '@viewer/ifc-loader';

export type ModelListOpts = {
  host: HTMLElement;
  modelos: Map<string, ModeloCargado>;
  onRemove: (modelId: string) => void;
  onFocus?: (modelId: string) => void;
};

export function renderModelList(opts: ModelListOpts) {
  const { host, modelos, onRemove, onFocus } = opts;
  host.innerHTML = '';
  if (modelos.size === 0) {
    host.innerHTML = '<p class="hint">Carga un modelo IFC para empezar.</p>';
    return;
  }
  modelos.forEach((m) => {
    const $item = document.createElement('div');
    $item.className = 'model-item';
    $item.innerHTML = `
      <span class="model-item__icon">🏗️</span>
      <div class="model-item__info">
        <div class="model-item__name" title="${escapeHtml(m.nombre)}">${escapeHtml(m.nombre)}</div>
        <div class="model-item__meta">${(m.tamanoBytes / 1024 / 1024).toFixed(1)} MB · ${m.expressIdsCount} meshes</div>
      </div>
      <button class="model-item__remove" title="Quitar modelo">×</button>
    `;
    if (onFocus) {
      $item.addEventListener('click', (ev) => {
        if ((ev.target as HTMLElement).classList.contains('model-item__remove')) return;
        onFocus(m.modelId);
      });
    }
    const $btn = $item.querySelector<HTMLButtonElement>('.model-item__remove')!;
    $btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      onRemove(m.modelId);
    });
    host.appendChild($item);
  });
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
