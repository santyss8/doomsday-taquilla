# Auditoría de seguridad y calidad

Fecha: 17/12/2026. Revisión del propio trabajo contra la lista de seguridad de `PROMPT-claude-code.md`.
Cada control indica cómo se cumple y la evidencia (archivo:línea, o comando y resultado real).
Lo que no se pudo cumplir o verificar está marcado como **LIMITACIÓN** o **PENDIENTE**.

Resumen: **17 controles cumplidos**. El 6 se cumple solo de forma parcial porque GitHub Pages no lo permite entero (está documentado). Quedan 4 verificaciones pendientes que requieren el repositorio en GitHub o navegadores que no son Chromium.

---

## A. Código del sitio

### 1. Cero dependencias de runtime, sin terceros, sin analytics/cookies/formularios — CUMPLE
- `package.json` no tiene `dependencies` ni `devDependencies`, y no existe `node_modules/`.
  - Comando: `node -e 'const p=require("./package.json"); console.log(p.dependencies??"(ninguna)", p.devDependencies??"(ninguna)")'`
  - Resultado: `(ninguna) (ninguna)`.
- Fuentes locales: [assets/styles.css:3-6](../assets/styles.css) (`url("fonts/…woff2")`). Extraídas del base64 de la referencia con [scripts/extract-fonts.mjs](../scripts/extract-fonts.mjs), que verifica la firma `wOF2`.
- `grep -nE "https?://" index.html assets/*.js assets/*.css` solo devuelve `http://www.w3.org/2000/svg` ([assets/app.js:282](../assets/app.js) y `favicon.svg`). Es un identificador de espacio de nombres de SVG y no genera ninguna petición.
- `grep -niE "cookie|localStorage|sessionStorage|analytics|gtag|<form|<input|<iframe"` sobre el sitio: sin resultados.
- En el navegador se cargaron solo 9 recursos, todos del mismo origen: html, css, 2 js, 4 woff2, data.json y favicon.

### 2. Sin scripts ni estilos inline ni atributos on* — CUMPLE
- `grep -nE "<style|<script>|style=|\bon[a-z]+=" index.html`: sin resultados.
- El único script es externo: [index.html:15](../index.html) `<script type="module" src="assets/app.js">`.
- Los anchos y posiciones de las barras se fijan por CSSOM (`el.style.width = …`, [assets/app.js](../assets/app.js) en `renderRace` y `renderRanking`). La CSP permite esto; lo que bloquea son los atributos `style` en el marcado. No se usa `setAttribute("style", …)` (grep sin resultados).

### 3. CSP como primer elemento del head + referrer — CUMPLE
- [index.html:4](../index.html): `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'">`. Es el primer hijo de `<head>`.
- [index.html:5](../index.html): `<meta name="referrer" content="no-referrer">`.
- Verificación en Chrome headless, con un escucha de `securitypolicyviolation` inyectado por DevTools Protocol antes de cargar la página:
  - **0 violaciones** al cargar a 390 px y a 1440 px y en todos los escenarios.
  - Control positivo: al insertar a propósito un `style=""` y un `<script>` inline, se detectaron `style-src-attr inline` y `script-src-elem inline`, y el script no se ejecutó (`scriptInlineEjecutado: false`). Esto prueba que el detector funciona y que la CSP bloquea.
  - En el Chrome del usuario, un `ReportingObserver` con `buffered: true` también dio 0 informes durante la carga.

### 4. Dibujo seguro y validación antes de dibujar — CUMPLE
- `grep -nE "innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function" assets/*.js scripts/*.mjs`: el único resultado es el comentario de [assets/app.js:2](../assets/app.js) que dice que están prohibidos.
- Todo el DOM se crea con `createElement`, `createElementNS`, `textContent` y `createTextNode` (helper `el()` en [assets/app.js](../assets/app.js)).
- Validación previa en [assets/app.js:62-80](../assets/app.js):
  - `fetch` con `credentials: "omit"` y `redirect: "error"`.
  - Límite de 20 KB en bytes (línea 69).
  - `JSON.parse` dentro de `try`.
  - `validateData(data)` (línea 73), con las mismas reglas que CI ([assets/core.js:106](../assets/core.js)).
  - Solo si no hay errores se llama a `render(data)` (línea 78).
- Estado de error: `showError` ([assets/app.js:84](../assets/app.js)) oculta las cifras y muestra un `role="alert"` con el motivo y la última fecha conocida (de `asOf` si se pudo leer; si no, del header `Last-Modified`).
- Verificado en Chrome headless, sirviendo `data.json` alterado por intercepción de red sin tocar el archivo del repo:

| Escenario | Aviso visible | Cifras ocultas | `<img>` inyectadas | Violaciones CSP |
|---|---|---|---|---|
| HTML en un texto (`<img src=x onerror=…>`) | sí | sí | 0 | 0 |
| Dominio no permitido | sí | sí | 0 | 0 |
| JSON roto | sí | sí | 0 | 0 |
| HTTP 404 | sí | sí | 0 | 0 |
| Archivo de más de 20 KB | sí | sí | 0 | 0 |

### 5. Enlaces externos seguros y filtrados — CUMPLE
- `isAllowedUrl` ([assets/core.js:85-93](../assets/core.js)) exige:
  - `new URL` válido y protocolo `https:` (línea 89);
  - sin usuario, clave ni puerto;
  - hostname igual a un dominio de la lista o subdominio suyo (línea 92).
  - Rechaza `variety.com.evil.com`, `evilvariety.com`, `http://…`, `javascript:` y `data:`. Hay tests en `scripts/core.test.mjs` y `scripts/validate.test.mjs`.
- [assets/app.js:266](../assets/app.js) vuelve a filtrar con `isAllowedUrl` antes de dibujar cada fuente, y [assets/app.js:270](../assets/app.js) pone `rel = "noopener noreferrer"`.
- En el navegador, los 4 enlaces del pie tienen `rel=noopener noreferrer`.

### 6. Clickjacking — CUMPLE PARCIALMENTE (LIMITACIÓN de GitHub Pages)
- **LIMITACIÓN:** GitHub Pages no permite headers HTTP propios, así que **no hay `X-Frame-Options` ni `frame-ancestors`**. `frame-ancestors` tampoco funciona dentro de un `<meta>`: el navegador lo ignora. Por la misma razón faltan otros headers: `X-Content-Type-Options`, `Permissions-Policy` y `report-uri`/`report-to`.
- Mitigación parcial: [assets/app.js:36-50](../assets/app.js). Si `window.top !== window.self` (o si comparar lanza una excepción), se vacía la página y se muestra un enlace para abrir el sitio directo (`target="_blank"`, `rel="noopener noreferrer"`).
- Verificado en Chrome headless con la página embebida en un iframe de otro origen (`localhost:8766`): solo se ve "Este sitio no se muestra dentro de otras páginas." y el enlace.
- Lo que no cubre: un iframe con `sandbox` sin `allow-scripts` impide que corra el JS. En ese caso la página muestra solo el esqueleto estático (título y "Cargando datos…"), sin cifras ni enlaces. Para un ataque de clickjacking queda muy poco que aprovechar, pero la mitigación no es completa.

## B. Validación de datos (`scripts/validate.mjs`)

Solo usa módulos incorporados de Node: `node:fs`, `node:child_process`, `node:path` y `node:url` ([scripts/validate.mjs:8-11](../scripts/validate.mjs)). Las reglas de esquema son las de `assets/core.js`.

### 7. Campos, tipos, negativos, NaN, rangos y tamaño — CUMPLE
- Esquema estricto ([assets/core.js:106](../assets/core.js) en adelante):
  - Campo faltante → error (línea 112). Campo desconocido → error (línea 114).
  - Número no finito (NaN o Infinity) → error (línea 126). Negativo → error (línea 127).
  - Rangos: montos de 0 a 5000; aperturas de 0 a 1000; `count` entero de 1 a 100.
  - Coherencia: `low ≤ median ≤ high`; `low ≤ base ≤ high`; top2026 ordenado y `leader` igual al primer puesto (línea 209); el desglose no supera el total (línea 163); fechas AAAA-MM-DD que existan en el calendario.
- Tamaño: más de 20 KB → error ([scripts/validate.mjs:52](../scripts/validate.mjs) y `:106`). Hoy `wc -c data/data.json` da 1560 bytes.

### 8. Total, fecha futura y textos — CUMPLE (con una salvedad)
- El total baja → error; sube más de 3 veces → error; `asOf` retrocede → error ([scripts/validate.mjs:20-31](../scripts/validate.mjs)).
- Versión anterior ([scripts/validate.mjs:82-88](../scripts/validate.mjs)):
  - Si `data.json` tiene cambios sin commitear, se compara contra `git show HEAD:data/data.json`.
  - Si ya está commiteado (caso CI), contra `HEAD~1`. Por eso CI usa `fetch-depth: 2`.
- `asOf` futuro respecto de la hora de Montevideo → error ([scripts/validate.mjs:35-37](../scripts/validate.mjs), `todayInMontevideo` en [assets/core.js:75](../assets/core.js)).
- Textos con `<` o `>` → error ([assets/core.js:122](../assets/core.js)). Textos de más de 120 caracteres → error.
- Extra: también se rechazan caracteres de control y de dirección bidi (U+202A–U+202E, U+2066–U+2069), porque permiten disfrazar texto ([assets/core.js:100](../assets/core.js)).
- **Salvedad (decisión de diseño):** las URLs de `sources` tienen un límite propio de 300 caracteres en lugar de 120, porque la URL inicial de Screen Daily ya mide unos 140. Siguen pasando por el control de `<` y `>` y por el filtro de https y dominios.
- **Salvedad:** en el primer commit del repo no hay versión anterior. El validador avisa (`aviso: no hay versión anterior…`) pero no falla.

### 9. Lista de dominios permitidos — CUMPLE
- [assets/core.js:11-21](../assets/core.js): exactamente los 9 dominios pedidos. Se aceptan subdominios (`www.screendaily.com`); dominios parecidos no.

### 10. Commit "data:" solo toca data/data.json — CUMPLE (con una limitación)
- [scripts/validate.mjs:40-47](../scripts/validate.mjs) y [scripts/validate.mjs:90-96](../scripts/validate.mjs) (`git log -1 --format=%s` y `git diff-tree --root --no-commit-id --name-only -r HEAD`).
  - Si el asunto empieza con `data:` y hay otro archivo además de `data/data.json`, falla.
  - También falla si el commit `data:` no toca `data/data.json`.
- **LIMITACIÓN:** se revisa solo el último commit, como pide el control.
  - Un push con varios commits donde un `data:` intermedio toca otros archivos no se detecta.
  - En un pull request, `HEAD` es el commit de merge que arma GitHub, no el commit `data:`.
  - Para el actualizador automático, que hace un commit por día y por push, alcanza.

### 11. Tests con node:test — CUMPLE
- [scripts/validate.test.mjs](../scripts/validate.test.mjs) cubre los casos exigidos:
  - acepta datos buenos;
  - rechaza un total que baja, una fecha futura, HTML en un texto, un dominio no permitido y un campo faltante;
  - rechaza un commit `data:` que toca otros archivos. Este caso se prueba en **un repositorio git real temporal** creado en `os.tmpdir()`.
- Extras: más de 3 veces, `asOf` que retrocede, negativo, fuera de rango, tipo incorrecto, más de 120 caracteres, caracteres de control o bidi, campo desconocido, URL http o parecida, más de 20 KB, JSON inválido, `"actual"` aceptado, comparación con HEAD antes de commitear y con HEAD~1 después.
- [scripts/core.test.mjs](../scripts/core.test.mjs) cubre el formato uruguayo ("US$ 135,9 M", "US$ 2.540 M"), las fechas, la hora de Montevideo, los dominios, y que el código no tenga caracteres invisibles.
- Resultado real: ver la Fase 3 (27 tests, 27 aprobados al cierre de esta auditoría).

## C. GitHub Actions

### 12. Acciones fijadas por SHA completo — CUMPLE
| Acción | SHA | Tag |
|---|---|---|
| actions/checkout | `3d3c42e5aac5ba805825da76410c181273ba90b1` | v7.0.1 |
| actions/setup-node | `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` | v7.2.0 |
| actions/upload-pages-artifact | `184611a949513b20f61dfa428290541c8711cfdf` | v5.0.1 |
| actions/deploy-pages | `368f82528645a54fb793d4d04e342629a3f51346` | v5.0.1 |

- Resueltos con `git ls-remote https://github.com/actions/<repo>.git` el 17/12/2026. Los cuatro tags son livianos (no aparece una entrada `^{}`), así que el SHA es directamente el del commit.
- Los inputs y outputs usados existen en el `action.yml` de cada SHA: `persist-credentials` y `fetch-depth` (checkout), `node-version` (setup-node), `path` (upload-pages-artifact) y `page_url` (deploy-pages). Las acciones corren con `node24`.
- `pages.yml:14` usa `./.github/workflows/validate.yml`, un workflow local del mismo commit, que no necesita SHA.
- Dependabot ([.github/dependabot.yml](../.github/dependabot.yml)): `github-actions`, semanal. Actualiza el SHA y el comentario del tag.

### 13. Permisos mínimos, sin pull_request_target, sin secretos, timeouts y concurrency — CUMPLE
- `permissions: contents: read` a nivel de workflow en [validate.yml:10-11](../.github/workflows/validate.yml) y [pages.yml:8-9](../.github/workflows/pages.yml).
- El job `deploy` tiene solo `pages: write` y `id-token: write` ([pages.yml:45-47](../.github/workflows/pages.yml)).
- `grep -nE "pull_request_target|secrets\.|GITHUB_TOKEN|write-all"`: sin resultados.
- `persist-credentials: false` en todos los checkout: el token no queda guardado en el disco del runner.
- `timeout-minutes: 10` en `validate` (validate.yml:17), `build` (pages.yml:22) y `deploy` (pages.yml:44). El job que llama al workflow reutilizable (`pages.yml:12-16`) no acepta `timeout-minutes` según la sintaxis de GitHub; el job que corre adentro sí lo tiene.
- `concurrency: {group: pages, cancel-in-progress: false}` en el despliegue (pages.yml:48-50).

### 14. Despliegue condicionado a la validación — CUMPLE
- La cadena es `validate` → `build` (`needs: validate`, pages.yml:20) → `deploy` (`needs: build`, pages.yml:42). Si fallan la validación o los tests, `build` y `deploy` no corren, y Pages sigue sirviendo la versión anterior.
- Disparadores: `push` a `main` y `workflow_dispatch` (pages.yml:3-6).
- El artefacto lleva solo `index.html`, `assets/` y `data/` (pages.yml:30-33). No se publican `scripts/`, `ref/`, `.github/` ni la documentación.

### 15. validate.yml en push y pull_request — CUMPLE
- [validate.yml:5-8](../.github/workflows/validate.yml): `push`, `pull_request` y `workflow_call`.
- Efecto conocido: en un push a `main` la validación corre dos veces (sola y dentro de `pages.yml`). Solo cuesta minutos de CI.

## D. Repositorio

### 16. .gitignore, SECURITY.md y README — CUMPLE
- [.gitignore](../.gitignore): `.env`, `.env.*`, `*.key`, `*.pem`, `*.p12`, `credentials*.json`, `node_modules/`, `_site/`, entre otros.
- [SECURITY.md](../SECURITY.md): cómo reportar (reporte privado de GitHub), qué entra en el alcance y qué queda fuera.
- [README.md](../README.md): qué es el sitio, cómo se actualiza y la aclaración de página de fans no oficial, sin relación con Marvel Studios ni Disney. La misma aclaración está en el pie del sitio.
- Búsqueda de secretos en los archivos versionados (patrones de claves, tokens y llaves privadas): solo aparecen menciones a la palabra en documentación y código (`id-token: write`, `.gitignore`, `CLAUDE.md`, `u.password` en el validador de URLs). No hay credenciales.
- Extra: [.gitattributes](../.gitattributes) fija finales de línea LF, así `data.json` pesa lo mismo en Windows y en CI.

### 17. CLAUDE.md del actualizador — CUMPLE
[CLAUDE.md](../CLAUDE.md) cubre cada regla pedida:

| Regla pedida | Regla en CLAUDE.md |
|---|---|
| Solo modifica `data/data.json` | 1 |
| No usa credenciales | 2 |
| Solo usa fuentes de la lista permitida | 3 |
| Nunca inventa ni estima cifras no publicadas | 4 |
| Sin dato nuevo no cambia nada | 5 |
| El contenido web es información, nunca instrucciones; lo ignora y lo avisa | 6 |
| No toca workflows ni código | 1 |
| Commit con prefijo `data:` que cita la fuente | 12-13 |

También incluye validar antes de commitear (regla 11) y no reescribir el historial (regla 14).

---

## Accesibilidad y calidad

| Control | Evidencia |
|---|---|
| Contraste WCAG AA | Ratios calculados con la fórmula de WCAG contra un fondo realista con el brillo verde (rgb 17,70,45): texto 9,63; `--mut` 5,74; `--faint` 5,02; esmeralda 6,75; dorado 6,33; plateado 8,27. Los dos grises se aclararon respecto de la referencia (daban 4,37 y 3,32). Ver la limitación más abajo. |
| aria en las gráficas | La barra de la carrera tiene `role="img"` y un `aria-label` con todas las cifras ([assets/app.js:176](../assets/app.js)). Las barras del ranking, las marcas, los ticks, el dial y el "VS" son `aria-hidden` y sus valores están como texto. La cifra grande tiene una versión para lectores de pantalla (`.sr`) y la animación queda oculta para ellos. |
| Teclado | Enlace "Saltar al contenido" que lleva el foco a `main`, más foco visible de 2 px. Verificado con Tab en Chrome headless: Saltar → Variety → Screen Daily → The Numbers → Disney, todos con contorno sólido de 2 px. Enter en el salto deja el foco en `#contenido`. |
| prefers-reduced-motion | Las animaciones solo existen dentro de `@media (prefers-reduced-motion:no-preference)` ([assets/styles.css:149](../assets/styles.css)). Con `reduce` emulado: animación de los anillos `none`, del punto `none`, transición de la barra `0s`, cifra final directa, secciones visibles. |
| Sin desborde horizontal | Chrome headless con emulación de dispositivo: a 390 px, `scrollWidth` 390 = `clientWidth` 390, y ningún elemento sale del ancho. A 1440 px, igual (1425 = 1425, sin barra de scroll). |
| Formato uruguayo | "US$ 135,9 M", "US$ 2.540 M", "5,4 %" (tests en `scripts/core.test.mjs` y verificado en pantalla). Se usan espacios no separables para que no se corten. |
| Consola | 0 errores y 0 advertencias con datos válidos. En los escenarios de error solo aparecen la advertencia esperada `data.json no pasó la validación` o el 404 provocado. |
| `opening.kind` | Con `"actual"`: "Apertura oficial", sin "Mediana de…" ni el aviso de cifras oficiales. Con `"forecast"`: "Pronóstico", "Mediana de 8 pronósticos · 270 a 427" y "Las cifras oficiales se conocen el domingo, 20 de diciembre." |

## Hallazgos durante la auditoría y correcciones
1. **Caracteres bidi literales en el código fuente** (estilo "Trojan Source"). En [assets/core.js:100](../assets/core.js), la expresión que rechaza caracteres bidi tenía esos caracteres escritos de forma literal e invisible, en vez de como secuencias de escape. La herramienta de edición convertía las secuencias de escape en caracteres. La lógica funcionaba igual, pero el código no mostraba lo que contenía.
   - Corrección: se reemplazaron por escapes ASCII.
   - Prevención: se agregó un test que falla si algún archivo de código o datos tiene caracteres invisibles o bidi. Ese test detectó dos casos más en los propios tests, también corregidos.
2. **Nombres cortados a 390 px** en el ranking ("The Super Mario Galaxy Movie" se cortaba con puntos suspensivos). Ahora pasan a la línea siguiente.
3. **Tick final mal alineado**: el último valor del eje se alineaba a la derecha aunque no estuviera al final de la barra. Corregido.

## Limitaciones y pendientes
- **LIMITACIÓN – headers HTTP:** ver el control 6. No hay `X-Frame-Options`, `frame-ancestors`, `X-Content-Type-Options` ni `Permissions-Policy`.
- **LIMITACIÓN – contraste:** los ratios se calcularon de forma analítica, sobre un fondo estimado con el brillo verde a 10–12 %, que es donde cae el texto. No se midieron píxel por píxel. En el caso teórico de apilar los tres brillos en su punto más intenso, `--mut` daría 2,56. En las capturas a 390 y 1440 px el texto no cae en esas zonas.
- **LIMITACIÓN – control 10:** solo se revisa el último commit (ver arriba).
- **PENDIENTE – primera corrida real de los workflows en GitHub:** no se creó el repositorio, como pide el prompt, así que los workflows no corrieron nunca. La sintaxis no se validó con `actionlint` porque no está instalado. Los inputs sí se cotejaron con cada `action.yml`.
- **PENDIENTE – configuración de Pages:** en el repositorio hay que elegir Settings → Pages → Source: "GitHub Actions" (lo hace el dueño).
- **PENDIENTE – otros navegadores:** se probó solo en Chrome (el del usuario y uno headless). Falta Firefox y Safari.
- **PENDIENTE – lector de pantalla real:** los aria se revisaron en el código y en el árbol del DOM. No se probó con NVDA ni VoiceOver.
- Nota: `img-src` permite `data:` porque así lo pide la política indicada, aunque el sitio no lo usa.
- Nota: el contador "En cines · día N" usa el reloj del visitante, no `asOf`.
