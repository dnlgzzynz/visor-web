// =====================================================================
// properties-panel.ts — Render del panel de propiedades del elemento
// =====================================================================
// Recibe las propiedades crudas de un elemento IFC (extraídas con
// IfcPropertiesIndexer/IndexedDB del thatopen-components) y las muestra
// agrupadas: Identidad, Geometría, PSets, Materiales.
// =====================================================================

export type PropGroup = {
  title: string;
  entries: Array<[key: string, value: string | number | boolean | null]>;
};

export function renderPropertiesEmpty(host: HTMLElement, hint?: string) {
  host.innerHTML = `<p class="hint">${hint ?? 'Sin selección.'}</p>`;
}

export function renderProperties(host: HTMLElement, groups: PropGroup[]) {
  host.innerHTML = '';
  if (!groups.length) {
    renderPropertiesEmpty(host, 'El elemento no tiene propiedades indexadas.');
    return;
  }
  groups.forEach((g, idx) => {
    const $group = document.createElement('div');
    $group.className = 'prop-group' + (idx === 0 ? ' is-open' : '');

    const $head = document.createElement('div');
    $head.className = 'prop-group__head';
    $head.innerHTML = `
      <span class="prop-group__caret">▶</span>
      <span>${escapeHtml(g.title)}</span>
      <span class="mono" style="margin-left:auto;color:var(--text-muted);">${g.entries.length}</span>
    `;
    $head.addEventListener('click', () => $group.classList.toggle('is-open'));

    const $body = document.createElement('div');
    $body.className = 'prop-group__body';

    g.entries.forEach(([key, val]) => {
      const $row = document.createElement('div');
      $row.className = 'prop-row';
      const $k = document.createElement('div');
      $k.className = 'prop-row__key';
      $k.textContent = key;
      $k.title = key;
      const $v = document.createElement('div');
      $v.className = 'prop-row__val';
      $v.textContent = val === null || val === undefined ? '—' : String(val);
      $row.append($k, $v);
      $body.appendChild($row);
    });
    $group.append($head, $body);
    host.appendChild($group);
  });
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
