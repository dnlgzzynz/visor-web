// =====================================================================
// spatial-panel.ts — Panel de árbol espacial IFC
// =====================================================================
// Renderiza la jerarquía Site → Building → Storey → Elementos con:
//   - Collapse / expand por nodo
//   - Toggle de visibilidad por nodo (oculta/muestra meshes)
//   - Click en elemento → selección en el viewer
// =====================================================================

import type { SpatialNode, ElementoIFC } from '@viewer/spatial-tree';
import { recolectarExpressIds } from '@viewer/spatial-tree';

export type SpatialPanelOpts = {
  host: HTMLElement;
  arbol: SpatialNode | null;
  onSelect?: (expressId: number) => void;
  onToggleVisibility?: (expressIds: number[], visible: boolean) => void;
};

export function renderSpatialPanel(opts: SpatialPanelOpts) {
  const { host, arbol, onSelect, onToggleVisibility } = opts;
  host.innerHTML = '';

  if (!arbol) {
    host.innerHTML = '<p class="hint">Carga un modelo IFC para ver su estructura espacial.</p>';
    return;
  }

  // Estado mutable de visibilidad (mirror del árbol)
  const visibilidadMap = new Map<number, boolean>();

  const toggleVis = (nodo: SpatialNode | ElementoIFC, $btn: HTMLElement) => {
    const key = nodo.expressId;
    const current = visibilidadMap.get(key) ?? true;
    const next = !current;
    visibilidadMap.set(key, next);
    $btn.textContent = next ? '👁' : '🚫';
    $btn.title = next ? 'Ocultar' : 'Mostrar';
    $btn.classList.toggle('is-hidden', !next);

    const ids = 'hijos' in nodo
      ? recolectarExpressIds(nodo as SpatialNode)
      : [nodo.expressId];
    onToggleVisibility?.(ids, next);
  };

  const makeVisBtn = (nodo: SpatialNode | ElementoIFC): HTMLButtonElement => {
    const $btn = document.createElement('button');
    $btn.className = 'tree-vis';
    $btn.textContent = '👁';
    $btn.title = 'Ocultar';
    $btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      toggleVis(nodo, $btn);
    });
    return $btn;
  };

  const renderNodo = (nodo: SpatialNode, depth: number): HTMLElement => {
    const $wrap = document.createElement('div');
    $wrap.className = 'tree-node';
    $wrap.dataset.depth = String(depth);

    const hasChildren = nodo.hijos.length > 0 || (nodo.elementos?.length ?? 0) > 0;
    const isOpen = depth < 3; // Project/Site/Building abiertas por defecto; Storey cerrado

    const $row = document.createElement('div');
    $row.className = 'tree-row';
    $row.style.paddingLeft = `${8 + depth * 14}px`;

    const $caret = document.createElement('span');
    $caret.className = 'tree-caret';
    $caret.textContent = hasChildren ? (isOpen ? '▾' : '▸') : ' ';

    const $icon = document.createElement('span');
    $icon.className = 'tree-icon';
    $icon.textContent = iconoPara(nodo.tipoCode);

    const $name = document.createElement('span');
    $name.className = 'tree-name';
    $name.textContent = nodo.nombre;
    $name.title = nodo.nombre;

    const $badge = document.createElement('span');
    $badge.className = 'tree-badge';
    const total = contarElementos(nodo);
    if (total > 0) $badge.textContent = String(total);

    const $vis = makeVisBtn(nodo);

    $row.append($caret, $icon, $name, $badge, $vis);

    const $children = document.createElement('div');
    $children.className = 'tree-children';
    if (!isOpen) $children.hidden = true;

    if (hasChildren) {
      $row.addEventListener('click', () => {
        const open = !$children.hidden;
        $children.hidden = open;
        $caret.textContent = open ? '▸' : '▾';
      });
    }

    // Renderizar hijos espaciales
    for (const hijo of nodo.hijos) {
      $children.appendChild(renderNodo(hijo, depth + 1));
    }

    // Renderizar elementos del storey
    if (nodo.elementos?.length) {
      // Agrupar por tipo
      const grupos = new Map<string, ElementoIFC[]>();
      for (const e of nodo.elementos) {
        const key = e.tipo;
        if (!grupos.has(key)) grupos.set(key, []);
        grupos.get(key)!.push(e);
      }
      grupos.forEach((items, tipo) => {
        $children.appendChild(renderGrupo(tipo, items, depth + 1));
      });
    }

    $wrap.append($row, $children);
    return $wrap;
  };

  const renderGrupo = (tipo: string, items: ElementoIFC[], depth: number): HTMLElement => {
    const $wrap = document.createElement('div');
    $wrap.className = 'tree-node';

    const $row = document.createElement('div');
    $row.className = 'tree-row tree-row--group';
    $row.style.paddingLeft = `${8 + depth * 14}px`;

    const $caret = document.createElement('span');
    $caret.className = 'tree-caret';
    $caret.textContent = '▸';

    const $icon = document.createElement('span');
    $icon.className = 'tree-icon';
    $icon.textContent = '📦';

    const $name = document.createElement('span');
    $name.className = 'tree-name';
    $name.textContent = tipo.replace(/^Ifc/, '');
    $name.title = tipo;

    const $badge = document.createElement('span');
    $badge.className = 'tree-badge';
    $badge.textContent = String(items.length);

    $row.append($caret, $icon, $name, $badge);

    const $children = document.createElement('div');
    $children.className = 'tree-children';
    $children.hidden = true;

    $row.addEventListener('click', () => {
      const open = !$children.hidden;
      $children.hidden = open;
      $caret.textContent = open ? '▾' : '▸';
    });

    for (const elem of items) {
      $children.appendChild(renderElemento(elem, depth + 1));
    }

    $wrap.append($row, $children);
    return $wrap;
  };

  const renderElemento = (elem: ElementoIFC, depth: number): HTMLElement => {
    const $row = document.createElement('div');
    $row.className = 'tree-row tree-row--elem';
    $row.style.paddingLeft = `${8 + depth * 14}px`;
    $row.title = `${elem.tipo} · #${elem.expressId}`;

    const $icon = document.createElement('span');
    $icon.className = 'tree-icon';
    $icon.textContent = '▪';

    const $name = document.createElement('span');
    $name.className = 'tree-name';
    $name.textContent = elem.nombre;

    const $vis = makeVisBtn(elem);

    $row.append($icon, $name, $vis);
    $row.addEventListener('click', (ev) => {
      if ((ev.target as HTMLElement).classList.contains('tree-vis')) return;
      document.querySelectorAll('.tree-row--elem.is-selected')
        .forEach((el) => el.classList.remove('is-selected'));
      $row.classList.add('is-selected');
      onSelect?.(elem.expressId);
    });

    return $row;
  };

  host.appendChild(renderNodo(arbol, 0));
}

function contarElementos(nodo: SpatialNode): number {
  let n = nodo.elementos?.length ?? 0;
  for (const h of nodo.hijos) n += contarElementos(h);
  return n;
}

function iconoPara(tipoCode: number): string {
  const ICONS: Record<number, string> = {
    103090709:  '📁', // Project
    4097777520: '🌍', // Site
    4031249490: '🏢', // Building
    3124254112: '📐', // Storey
    3221913625: '🔲', // Space
  };
  return ICONS[tipoCode] ?? '📦';
}
