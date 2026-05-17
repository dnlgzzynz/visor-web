// =====================================================================
// ifc-properties.ts — Extracción de propiedades IFC por expressId
// =====================================================================
// buildPropertyIndices: corre una sola vez por modelo (O(N)) y genera
//   dos mapas inversos: psetIndex y typeIndex.
// extractIfcProperties: consulta esos índices para un expressId dado
//   y devuelve grupos listos para renderProperties().
// =====================================================================

import type { PropGroup } from '@ui/properties-panel';
import { tipoLegible } from './spatial-tree';

const REL_DEFINES_BY_PROPS = 4186316022;
const REL_DEFINES_BY_TYPE  = 781010003;

/** expressId → [psetId, …]  (IfcPropertySet | IfcElementQuantity) */
export type PsetIndex = Map<number, number[]>;
/** expressId → typeId  (IfcTypeObject subtype) */
export type TypeIndex = Map<number, number>;

function unwrap(v: any): string {
  if (v == null) return '—';
  if (typeof v === 'object' && 'value' in v) {
    const val = v.value;
    if (val == null) return '—';
    if (typeof val === 'number') return Number.isInteger(val) ? String(val) : val.toFixed(4);
    return String(val);
  }
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(4);
  return String(v);
}

function unwrapNum(v: any): number | null {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (typeof v === 'object' && typeof v.value === 'number') return v.value;
  return null;
}

function relList(v: any): any[] {
  if (Array.isArray(v)) return v;
  if (v == null) return [];
  return [v];
}

function getProp(props: Record<string, any>, id: number): any {
  return props[id] ?? props[String(id)] ?? null;
}

/**
 * Construye índices inversos a partir del mapa de propiedades IFC.
 * Llamar una vez por modelo durante la carga.
 */
export function buildPropertyIndices(props: Record<string, any>): {
  psetIndex: PsetIndex;
  typeIndex: TypeIndex;
} {
  const psetIndex: PsetIndex = new Map();
  const typeIndex: TypeIndex = new Map();

  for (const val of Object.values(props)) {
    if (!val) continue;

    if (val.type === REL_DEFINES_BY_PROPS) {
      const psetId = unwrapNum(val.RelatingPropertyDefinition);
      if (psetId == null) continue;
      for (const r of relList(val.RelatedObjects)) {
        const elemId = unwrapNum(r);
        if (elemId == null) continue;
        const arr = psetIndex.get(elemId);
        if (arr) arr.push(psetId);
        else psetIndex.set(elemId, [psetId]);
      }
    }

    if (val.type === REL_DEFINES_BY_TYPE) {
      const typeId = unwrapNum(val.RelatingType);
      if (typeId == null) continue;
      for (const r of relList(val.RelatedObjects)) {
        const elemId = unwrapNum(r);
        if (elemId == null) continue;
        typeIndex.set(elemId, typeId);
      }
    }
  }

  return { psetIndex, typeIndex };
}

/**
 * Extrae propiedades IFC de un elemento dado su expressId.
 * Requiere el mapa de props y los índices producidos por buildPropertyIndices.
 */
export function extractIfcProperties(
  props: Record<string, any>,
  psetIndex: PsetIndex,
  typeIndex: TypeIndex,
  expressId: number,
): PropGroup[] {
  const groups: PropGroup[] = [];
  const item = getProp(props, expressId);
  if (!item) return groups;

  // ── Identidad ──────────────────────────────────────────────────────
  const idEntries: PropGroup['entries'] = [];
  idEntries.push(['Tipo IFC', tipoLegible(item.type)]);
  const name = item.Name?.value;
  if (name) idEntries.push(['Nombre', String(name)]);
  const desc = item.Description?.value;
  if (desc) idEntries.push(['Descripción', String(desc)]);
  const objType = item.ObjectType?.value;
  if (objType) idEntries.push(['ObjectType', String(objType)]);
  const tag = item.Tag?.value;
  if (tag) idEntries.push(['Tag', String(tag)]);
  const globalId = item.GlobalId?.value;
  if (globalId) idEntries.push(['GlobalId', String(globalId)]);
  idEntries.push(['expressId', expressId]);
  groups.push({ title: 'Identidad', entries: idEntries });

  // ── PSets y Quantities ────────────────────────────────────────────
  for (const psetId of psetIndex.get(expressId) ?? []) {
    const pset = getProp(props, psetId);
    if (!pset) continue;
    const title = pset.Name?.value ? String(pset.Name.value) : `Set #${psetId}`;
    const entries: PropGroup['entries'] = [];

    for (const pRef of relList(pset.HasProperties ?? pset.Quantities)) {
      const pid = unwrapNum(pRef);
      if (pid == null) continue;
      const p = getProp(props, pid);
      if (!p) continue;
      const key = p.Name?.value ? String(p.Name.value) : `#${pid}`;
      const val =
        p.NominalValue != null      ? unwrap(p.NominalValue) :
        p.LengthValue != null       ? `${unwrap(p.LengthValue)} m` :
        p.AreaValue != null         ? `${unwrap(p.AreaValue)} m²` :
        p.VolumeValue != null       ? `${unwrap(p.VolumeValue)} m³` :
        p.CountValue != null        ? unwrap(p.CountValue) :
        p.WeightValue != null       ? `${unwrap(p.WeightValue)} kg` :
        p.EnumerationValues != null ? relList(p.EnumerationValues).map(unwrap).join(', ') :
        p.ListValues != null        ? relList(p.ListValues).map(unwrap).join(', ') :
        '—';
      entries.push([key, val]);
    }

    if (entries.length) groups.push({ title, entries });
  }

  // ── Tipo IFC ──────────────────────────────────────────────────────
  const typeId = typeIndex.get(expressId);
  if (typeId != null) {
    const typeObj = getProp(props, typeId);
    if (typeObj) {
      const entries: PropGroup['entries'] = [];
      const tn = typeObj.Name?.value;
      if (tn) entries.push(['Nombre', String(tn)]);
      const td = typeObj.Description?.value;
      if (td) entries.push(['Descripción', String(td)]);
      const tt = typeObj.Tag?.value;
      if (tt) entries.push(['Tag', String(tt)]);
      if (entries.length) groups.push({ title: 'Tipo IFC', entries });
    }
  }

  return groups;
}
