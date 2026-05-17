# BAC Viewer — Visor IFC web standalone

Visor BIM (.ifc / .frag) que corre 100% en el navegador. Sin servidor,
sin cuenta, sin instalación. Sube tu modelo desde el explorador de
archivos o arrastrándolo a la ventana.

Es **un proyecto independiente** del Manager Tauri de BAC HUB. Vive en
la misma carpeta de repo para compartir branding/historial, pero su
build, deps, y deploy son completamente separados.

## Stack

- **Vite 5 + TypeScript** — build rápido, HMR instantáneo
- **Three.js** — render 3D
- **@thatopen/components + fragments** — abstracción del visor BIM
- **web-ifc.wasm** — parseo IFC en el browser (sin servidor)
- **Cero backend** — todo corre en el cliente

## Estructura

```
visor-web/
├── index.html              # Shell + UI estática
├── vite.config.ts          # Headers COOP/COEP para wasm
├── tsconfig.json
├── vercel.json             # Headers seguridad + cache
├── package.json
└── src/
    ├── main.ts             # Entry point — orquesta UI + viewer
    ├── styles/global.css   # Estilos completos (dark + naranja)
    ├── viewer/
    │   ├── viewer.ts       # Núcleo Three + @thatopen/components
    │   └── ifc-loader.ts   # Loader web-ifc → fragments
    └── ui/
        ├── model-list.ts   # Sidebar izquierda
        └── properties-panel.ts # Sidebar derecha
```

## Comandos

```bash
# Primera vez
cd visor-web
npm install

# Dev server (http://localhost:5173)
npm run dev

# Build de producción a /dist
npm run build

# Preview local del build
npm run preview

# Solo typecheck
npm run typecheck
```

## Deploy a Vercel

### Opción A — CLI

```bash
cd visor-web
npx vercel              # primera vez: setup
npx vercel --prod       # publica a producción
```

**Importante**: cuando vercel pregunte "Want to modify settings?" → **N**.
Vercel detecta Vite + TypeScript y configura todo automáticamente.

### Opción B — desde la web

1. Vercel.com/new → importa el repo.
2. **Root Directory** → `visor-web`. **Crítico** — si no, intentará build de
   BAC HUB Tauri o la landing.
3. Framework Preset → `Vite`.
4. Deploy.

### Por qué los headers COOP/COEP

web-ifc.wasm necesita `SharedArrayBuffer` para parseo eficiente, lo cual
require el contexto "cross-origin isolated". Esto se logra con dos headers:

```
Cross-Origin-Opener-Policy:   same-origin
Cross-Origin-Embedder-Policy: require-corp
```

Ya están configurados en:
- `vite.config.ts` → server.headers (dev)
- `vercel.json` → headers (prod)

Si quieres servir desde otro host, asegúrate de replicar esos headers.

## Roadmap

### v0.1 (este release) — MVP ✅
- [x] Carga IFC vía drag-drop o file picker
- [x] Navegación 3D (orbit, pan, zoom)
- [x] Click → seleccionar elemento
- [x] Propiedades básicas del mesh (identidad, posición)
- [x] Botones: abrir, resetear cámara, encuadrar todo
- [x] FPS meter en status bar
- [x] Drop overlay visual
- [x] Loading spinner con progreso
- [x] Lista de modelos cargados (sidebar)
- [x] Remover modelo

### v0.2 — Propiedades + estructura
- [ ] IfcPropertiesIndexer para extraer psets, materiales, types
- [ ] Árbol espacial (IfcSpatialStructure: Site → Building → Storey → Space)
- [ ] Visibilidad por categoría (Walls, Slabs, Windows…)
- [ ] Isolate / hide selección
- [ ] Recordar último modelo via OPFS o IndexedDB

### v0.3 — Coordinación
- [ ] Federar múltiples modelos
- [ ] Secciones / clipping planes
- [ ] Mediciones (distancia, ángulo, área)
- [ ] Anotaciones simples (con persistencia en localStorage)
- [ ] Export BCF 3.0 de viewpoints

### v0.4 — Compartir
- [ ] URL persistente con estado de cámara + selección (`?cam=...&sel=...`)
- [ ] Modo claro
- [ ] Capturar PNG de la vista actual
- [ ] Embed iframe (`<iframe src=".../?model=...">`) para sitios web

### v1.0 — Producto
- [ ] Soporte `.frag` (formato binario optimizado, <50ms load para modelos grandes)
- [ ] Worker dedicado para parseo (no bloquea UI)
- [ ] Tier Pro: pagado con API key (server-side conversion IFC→FRAG)
- [ ] Tier Team: anotaciones compartidas, BCF colaborativo

## Limitaciones conocidas

- **Modelos >100 MB**: el parseo en browser puede tardar 30s+ y consumir
  ~1 GB de RAM. Solución futura: pre-convertir a `.frag` desde el desktop.
- **iOS Safari**: SharedArrayBuffer puede estar bloqueado en iframes; abre
  en pestaña standalone.
- **Firefox**: el wasm de web-ifc funciona pero hay ~20% menos rendimiento
  que en Chromium.

## Diferencias con BAC HUB

| | BAC HUB Visor (Tauri) | BAC Viewer (Web) |
|---|---|---|
| Plataforma | Desktop Windows/Mac/Linux | Browser (cualquier OS) |
| Parsing IFC | IfcConvert binario nativo | web-ifc.wasm (~10x más lento pero portable) |
| Persistencia | SQLite local + BCF | localStorage / IndexedDB |
| Modelo max | Sin límite práctico | ~100 MB práctico, 500 MB con paciencia |
| Bridges Revit/NW | Sí | No (requiere apps locales) |
| Colaboración | Multi-user (futuro) | Solo single-user |
| Costo de hosting | $0 (local) | Vercel free tier alcanza |
| Caso de uso | BIM Managers, coordinación pro | Demos, clientes, freemium |

## Licencia

Por definir. El código es propiedad de BAC / BIMAC.
Tres dependencias clave (Three.js, @thatopen/components, web-ifc) son
todas MIT/LGPL — sin restricciones para uso comercial.

---

*Construido junto a BAC HUB. Para el visor desktop completo (con bridges
Revit/Navisworks, clash detection, persistencia multi-proyecto), ver
[BAC HUB](https://github.com/dnlgzzynz/BAC-HUB).*
