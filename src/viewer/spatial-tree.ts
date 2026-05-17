// =====================================================================
// spatial-tree.ts — Construcción del árbol espacial IFC
// =====================================================================
// Portado de visor/tree.js de BAC HUB. Recibe las propiedades crudas
// del modelo (mapa expressId → item IFC) y construye la jerarquía:
//   IfcProject → IfcSite → IfcBuilding → IfcBuildingStorey → elementos
// =====================================================================

const IFC_STEP = {
  PROJECT:        103090709,
  SITE:           4097777520,
  BUILDING:       4031249490,
  STOREY:         3124254112,
  REL_AGGREGATES: 160246688,
  REL_CONTAINS:   3242617779,
  REL_NESTS:      3268803585,
  REL_VOIDS:      1401173127,
  REL_FILLS:      3940055652,
} as const;

const SPATIAL_CODES = new Set([
  IFC_STEP.PROJECT, IFC_STEP.SITE, IFC_STEP.BUILDING, IFC_STEP.STOREY,
]);

const TIPO_LEGIBLE: Record<number, string> = {
  [IFC_STEP.PROJECT]:  'Proyecto',
  [IFC_STEP.SITE]:     'Sitio',
  [IFC_STEP.BUILDING]: 'Edificio',
  [IFC_STEP.STOREY]:   'Nivel',
  // Categorías arquitectónicas comunes
  331165853:  'IfcBeam',
  2979338954: 'IfcChimney',
  3732776249: 'IfcColumn',
  4095422895: 'IfcCovering',
  3526490462: 'IfcCurtainWall',
  2453401579: 'IfcDoor',
  2016517767: 'IfcElementAssembly',
  3741786132: 'IfcFooting',
  1419761937: 'IfcMember',
  3697932259: 'IfcPile',
  1411407467: 'IfcPlate',
  3171933400: 'IfcRailing',
  2262370178: 'IfcRamp',
  3024970846: 'IfcRampFlight',
  2411938565: 'IfcRoof',
  4157543285: 'IfcShadingDevice',
  1072016465: 'IfcSlab',
  3376911765: 'IfcStair',
  1039846685: 'IfcStairFlight',
  603570806:  'IfcWall',
  4252922144: 'IfcWallStandardCase',
  2347447852: 'IfcWindow',
  263784265:  'IfcFurnishingElement',
  1426591983: 'IfcBuildingElementProxy',
  3221913625: 'IfcSpace',
  // MEP
  4278684876: 'IfcDistributionElement',
  1091550566: 'IfcElectricDistributionBoard',
  3127900445: 'IfcFlowSegment',
  1621171031: 'IfcPipeSegment',
  1542372670: 'IfcDuctSegment',
};

export function tipoLegible(code: number | undefined): string {
  if (code == null) return 'Elemento';
  return TIPO_LEGIBLE[code] ?? `IfcEntity#${code}`;
}

function valor(v: any): any {
  if (v == null) return null;
  if (typeof v === 'object' && 'value' in v) return v.value;
  return v;
}

export type ElementoIFC = {
  expressId: number;
  tipoCode: number;
  tipo: string;
  nombre: string;
};

export type SpatialNode = {
  expressId: number;
  tipoCode: number;
  tipo: string;
  nombre: string;
  hijos: SpatialNode[];
  elementos: ElementoIFC[] | null;
  visible: boolean;
};

/** Todos los expressIds de elementos bajo un nodo (recursivo). */
export function recolectarExpressIds(nodo: SpatialNode): number[] {
  const ids: number[] = [];
  if (nodo.elementos) ids.push(...nodo.elementos.map((e) => e.expressId));
  for (const h of nodo.hijos) ids.push(...recolectarExpressIds(h));
  if (nodo.expressId > 0) ids.push(nodo.expressId);
  return ids;
}

/**
 * Construye el árbol espacial a partir del mapa de propiedades IFC.
 * @param props  mapa { [expressId]: item } devuelto por getLocalProperties()
 * @param opts   { nombreArchivo? }
 */
export function construirArbol(
  props: Record<string, any>,
  opts: { nombreArchivo?: string } = {},
): SpatialNode | null {
  if (!props || typeof props !== 'object') return null;
  const { nombreArchivo = null } = opts;

  const por = new Map<number, any>();
  for (const [idStr, item] of Object.entries(props)) por.set(Number(idStr), item);

  const aggregates: any[] = [];
  const contains: any[]   = [];
  const nests: any[]      = [];
  const voids: any[]      = [];
  const fills: any[]      = [];

  por.forEach((item) => {
    if (!item) return;
    switch (item.type) {
      case IFC_STEP.REL_AGGREGATES: aggregates.push(item); break;
      case IFC_STEP.REL_CONTAINS:   contains.push(item);   break;
      case IFC_STEP.REL_NESTS:      nests.push(item);      break;
      case IFC_STEP.REL_VOIDS:      voids.push(item);      break;
      case IFC_STEP.REL_FILLS:      fills.push(item);      break;
    }
  });

  const GENERICOS = new Set([
    '0001', 'Default', 'Default Project', 'Default Site', 'Default Building', '', 'Project Number',
  ]);
  const limpio = (v: any): string | null => {
    const s = String(v ?? '').trim();
    return !s || GENERICOS.has(s) ? null : s;
  };
  const nombreItem = (id: number): string => {
    const it = por.get(id);
    if (!it) return `#${id}`;
    const nm = limpio(it?.Name?.value)
            || limpio(it?.LongName?.value)
            || limpio(it?.Description?.value);
    if (nm) return nm;
    if (it.type === IFC_STEP.PROJECT)  return nombreArchivo || 'Proyecto';
    if (it.type === IFC_STEP.SITE)     return nombreArchivo ? `Sitio · ${nombreArchivo}` : 'Sitio';
    if (it.type === IFC_STEP.BUILDING) return nombreArchivo ? `Edificio · ${nombreArchivo}` : 'Edificio';
    if (it.type === IFC_STEP.STOREY)   return 'Nivel';
    return `#${id}`;
  };

  const relList = (x: any): any[] => Array.isArray(x) ? x : (x == null ? [] : [x]);

  const hijosDe = (id: number): number[] => {
    const out: number[] = [];
    for (const r of aggregates) {
      if (valor(r.RelatingObject) !== id) continue;
      for (const ro of relList(r.RelatedObjects)) {
        const eid = valor(ro);
        if (typeof eid === 'number') out.push(eid);
      }
    }
    return out;
  };

  const elementosEn = (storeyId: number): ElementoIFC[] => {
    const out: ElementoIFC[] = [];
    for (const r of contains) {
      if (valor(r.RelatingStructure) !== storeyId) continue;
      for (const ro of relList(r.RelatedElements)) {
        const eid = valor(ro);
        if (typeof eid !== 'number') continue;
        const item = por.get(eid);
        out.push({
          expressId: eid,
          tipoCode: item?.type ?? 0,
          tipo: tipoLegible(item?.type),
          nombre: item?.Name?.value || `#${eid}`,
        });
      }
    }
    return out;
  };

  // Cierre transitivo: elementos que cuelgan de otro ya ubicado en un storey
  const ubicadosEnStorey = new Set<number>();
  for (const r of contains) {
    for (const ro of relList(r.RelatedElements)) {
      const eid = valor(ro);
      if (typeof eid === 'number') ubicadosEnStorey.add(eid);
    }
  }
  const padreDe = new Map<number, number>();
  const setParent = (child: any, parent: any) => {
    const c = valor(child); const p = valor(parent);
    if (typeof c === 'number' && typeof p === 'number' && !padreDe.has(c)) padreDe.set(c, p);
  };
  for (const r of aggregates) {
    const parent = valor(r.RelatingObject);
    for (const ro of relList(r.RelatedObjects)) setParent(ro, parent);
  }
  for (const r of nests) {
    const parent = valor(r.RelatingObject);
    for (const ro of relList(r.RelatedObjects)) setParent(ro, parent);
  }
  for (const r of voids)  setParent(r.RelatedOpeningElement, r.RelatingBuildingElement);
  for (const r of fills)  setParent(r.RelatedBuildingElement, r.RelatingOpeningElement);

  let cambio = true;
  let iters = 0;
  while (cambio && iters++ < 20) {
    cambio = false;
    for (const [child, parent] of padreDe) {
      if (!ubicadosEnStorey.has(child) && ubicadosEnStorey.has(parent)) {
        ubicadosEnStorey.add(child);
        cambio = true;
      }
    }
  }

  // Físicos sin estructura espacial (huérfanos)
  const todosFisicos: number[] = [];
  por.forEach((item, id) => {
    if (!item || !item.GlobalId) return;
    if (SPATIAL_CODES.has(item.type)) return;
    todosFisicos.push(id);
  });
  const huerfanos: ElementoIFC[] = todosFisicos
    .filter((id) => !ubicadosEnStorey.has(id))
    .map((id) => {
      const item = por.get(id);
      return { expressId: id, tipoCode: item?.type ?? 0, tipo: tipoLegible(item?.type), nombre: item?.Name?.value || `#${id}` };
    });

  const construir = (id: number): SpatialNode => {
    const item = por.get(id);
    const nodo: SpatialNode = {
      tipo: tipoLegible(item?.type),
      tipoCode: item?.type ?? 0,
      expressId: id,
      nombre: nombreItem(id),
      hijos: [],
      elementos: null,
      visible: true,
    };
    if (item?.type === IFC_STEP.STOREY) nodo.elementos = elementosEn(id);
    for (const h of hijosDe(id)) nodo.hijos.push(construir(h));
    return nodo;
  };

  let projectId: number | null = null;
  por.forEach((item, id) => {
    if (item?.type === IFC_STEP.PROJECT && projectId === null) projectId = id;
  });

  if (projectId !== null) {
    const root = construir(projectId);
    if (huerfanos.length) {
      root.hijos.push({
        tipo: 'Huérfanos',
        tipoCode: 0,
        expressId: -1,
        nombre: `Sin nivel (${huerfanos.length})`,
        hijos: [],
        elementos: huerfanos,
        visible: true,
      });
    }
    return root;
  }

  if (todosFisicos.length) {
    return {
      tipo: 'Modelo',
      tipoCode: 0,
      expressId: -1,
      nombre: `Sin estructura espacial · ${todosFisicos.length} elementos`,
      hijos: [],
      elementos: todosFisicos.map((id) => {
        const item = por.get(id);
        return { expressId: id, tipoCode: item?.type ?? 0, tipo: tipoLegible(item?.type), nombre: item?.Name?.value || `#${id}` };
      }),
      visible: true,
    };
  }

  return null;
}
