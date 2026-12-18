# Auditoría de seguridad y calidad

Fecha: 17/12/2026. Revisión del propio trabajo contra la lista de seguridad de `PROMPT-claude-code.md`.
Cada control indica cómo se cumple y la evidencia (archivo:línea, o comando y resultado real).
Lo que no se pudo cumplir o verificar está marcado como **LIMITACIÓN** o **PENDIENTE**.

Resumen: de los **17 controles, 16 se cumplen completos y 1 de forma parcial**. El parcial es el 6 (clickjacking), porque GitHub Pages no permite headers HTTP propios; está documentado y la decisión de no cambiar de hosting quedó registrada. Quedan pendientes las verificaciones que necesitan el repositorio en GitHub, Safari o un lector de pantalla.

---

## A. Código del sitio

### 1. Cero dependencias de runtime, sin terceros, sin analytics/cookies/formularios — CUMPLE
- `package.json` no tiene `dependencies` ni `devDependencies`, y no existe `node_modules/`.
  - Comando: `node -e 'const p=require("./package.json"); console.log(p.dependencies??"(ninguna)", p.devDependencies??"(ninguna)")'`
  - Resultado: `(ninguna) (ninguna)`.
- Fuentes locales: [assets/styles.css:3-6](../assets/styles.css) (`url("fonts/…woff2")`).
  - Extraídas del base64 de la referencia con [scripts/extract-fonts.mjs](../scripts/extract-fonts.mjs), que verifica la firma `wOF2`.
  - Licencia OFL 1.1 en [assets/fonts/LICENSE-OFL.txt](../assets/fonts/LICENSE-OFL.txt). El texto se comparó con `diff` contra la copia oficial del repositorio de Inter y es idéntico.
- `grep -nE "https?://" index.html assets/*.js assets/*.css` solo devuelve `http://www.w3.org/2000/svg` ([assets/app.js:283](../assets/app.js) y `favicon.svg`). Es un identificador de espacio de nombres de SVG y no genera ninguna petición.
- `grep -niE "cookie|localStorage|sessionStorage|analytics|gtag|<form|<input|<iframe"` sobre el sitio: sin resultados.
- En el navegador se cargaron solo 9 recursos, todos del mismo origen: html, css, 2 js, 4 woff2, data.json y favicon.

### 2. Sin scripts ni estilos inline ni atributos on* — CUMPLE
- `grep -nE "<style|<script>|style=|\bon[a-z]+=" index.html`: sin resultados.
- El único script es externo: [index.html:15](../index.html) `<script type="module" src="assets/app.js">`.
- Los anchos y posiciones de las barras se fijan por CSSOM (`el.style.width = …`, en `renderRace` y `renderRanking` de [assets/app.js](../assets/app.js)). La CSP permite esto; lo que bloquea son los atributos `style` en el marcado. No se usa `setAttribute("style", …)` (grep sin resultados).

### 3. CSP como primer elemento del head + referrer — CUMPLE
- [index.html:4](../index.html): `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'">`. Es el primer hijo de `<head>`.
- [index.html:5](../index.html): `<meta name="referrer" content="no-referrer">`.
- Verificación con un escucha de `securitypolicyviolation` inyectado antes de cargar la página (DevTools Protocol en Chrome, WebDriver BiDi en Firefox):
  - **0 violaciones** al cargar a 390 px y a 1440 px, en todos los escenarios, en **Chrome headless y Firefox 161 headless**.
  - Control positivo en los dos navegadores: al insertar a propósito un `style=""` y un `<script>` inline, se detectaron `style-src-attr inline` y `script-src-elem inline`, y el script no se ejecutó. Esto prueba que el detector funciona y que la CSP bloquea.
  - En el Chrome del usuario, un `ReportingObserver` con `buffered: true` también dio 0 informes durante la carga.

### 4. Dibujo seguro y validación antes de dibujar — CUMPLE
- `grep -nE "innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function" assets/*.js scripts/*.mjs`: el único resultado es el comentario de [assets/app.js:2](../assets/app.js) que dice que están prohibidos.
- Todo el DOM se crea con `createElement`, `createElementNS`, `textContent` y `createTextNode` (helper `el()` en [assets/app.js](../assets/app.js)).
- Validación previa en [assets/app.js:63-81](../assets/app.js):
  - `fetch` con `credentials: "omit"` y `redirect: "error"` (línea 63).
  - Límite de 20 KB en bytes (línea 70).
  - `JSON.parse` dentro de `try`.
  - `validateData(data)` (línea 74), con las mismas reglas que CI ([assets/core.js:106](../assets/core.js)).
  - Solo si no hay errores se llama a `render(data)` (línea 79).
- Estado de error: `showError` ([assets/app.js:85](../assets/app.js)) oculta las cifras y muestra un `role="alert"` con el motivo y la última fecha conocida (de `asOf` si se pudo leer; si no, del header `Last-Modified`).
- Verificado sirviendo `data.json` alterado por intercepción de red, sin tocar el archivo del repo:

| Escenario | Navegador | Aviso visible | Cifras ocultas | `<img>` inyectadas | Violaciones CSP |
|---|---|---|---|---|---|
| HTML en un texto (`<img src=x onerror=…>`) | Chrome y Firefox | sí | sí | 0 | 0 |
| Dominio no permitido | Chrome | sí | sí | 0 | 0 |
| JSON roto | Chrome | sí | sí | 0 | 0 |
| HTTP 404 | Chrome | sí | sí | 0 | 0 |
| Archivo de más de 20 KB | Chrome | sí | sí | 0 | 0 |

### 5. Enlaces externos seguros y filtrados — CUMPLE
- `isAllowedUrl` ([assets/core.js:85-93](../assets/core.js)) exige:
  - `new URL` válido y protocolo `https:` (línea 89);
  - sin usuario, clave ni puerto;
  - hostname igual a un dominio de la lista o subdominio suyo (línea 92).
  - Rechaza `variety.com.evil.com`, `evilvariety.com`, `http://…`, `javascript:` y `data:`. Hay tests en `scripts/core.test.mjs` y `scripts/validate.test.mjs`.
- [assets/app.js:267](../assets/app.js) vuelve a filtrar con `isAllowedUrl` antes de dibujar cada fuente, y [assets/app.js:271](../assets/app.js) pone `rel = "noopener noreferrer"`.
- En el navegador, los 4 enlaces del pie tienen `rel=noopener noreferrer`.

### 6. Clickjacking — CUMPLE PARCIALMENTE (LIMITACIÓN de GitHub Pages)
- **LIMITACIÓN:** GitHub Pages no permite headers HTTP propios, así que **no hay `X-Frame-Options` ni `frame-ancestors`**. `frame-ancestors` tampoco funciona dentro de un `<meta>`: el navegador lo ignora. Por la misma razón faltan otros headers: `X-Content-Type-Options`, `Permissions-Policy` y `report-uri`/`report-to`.
- Mitigación parcial: [assets/app.js:36-51](../assets/app.js).
  - Si `window.top !== window.self` (o si comparar lanza una excepción), se vacía la página y se muestra un enlace para abrir el sitio directo (`target="_blank"`, `rel="noopener noreferrer"`).
  - También se quita el enlace "Saltar al contenido" (línea 43), que apuntaría a un contenido que ya no existe.
- Verificado con la página embebida en un iframe de otro origen (`localhost:8766`), en Chrome y en Firefox: solo se ve "Este sitio no se muestra dentro de otras páginas." y el enlace.
- Lo que no cubre: un iframe con `sandbox` sin `allow-scripts` impide que corra el JS. En ese caso la página muestra solo el esqueleto estático (título y "Cargando datos…"), sin cifras ni enlaces. Para un ataque de clickjacking queda muy poco que aprovechar, pero la mitigación no es completa.
- **Decisión registrada:** se evaluó mudar el sitio a Cloudflare Pages o Workers, que permiten headers con un archivo `_headers`. Se descartó porque:
  - el sitio no tiene formularios, cuentas ni acciones que un atacante pueda aprovechar embebiéndolo;
  - obligaría a dar acceso al repo a una app de terceros o a guardar un token como secreto;
  - la especificación pide GitHub Pages.
  - Si el sitio suma funciones interactivas, conviene revisar esta decisión.

## B. Validación de datos (`scripts/validate.mjs`)

Solo usa módulos incorporados de Node: `node:fs`, `node:child_process`, `node:path` y `node:url` ([scripts/validate.mjs:10-13](../scripts/validate.mjs)). Las reglas de esquema son las de `assets/core.js`.

### 7. Campos, tipos, negativos, NaN, rangos y tamaño — CUMPLE
- Esquema estricto ([assets/core.js:106](../assets/core.js) en adelante):
  - Campo faltante → error (línea 112). Campo desconocido → error (línea 114).
  - Número no finito (NaN o Infinity) → error (línea 126). Negativo → error (línea 127).
  - Rangos: montos de 0 a 5000; aperturas de 0 a 1000; `count` entero de 1 a 100.
  - Coherencia: `low ≤ median ≤ high`; `low ≤ base ≤ high`; top2026 ordenado y `leader` igual al primer puesto (línea 209); el desglose no supera el total (línea 163); fechas AAAA-MM-DD que existan en el calendario.
- Tamaño: más de 20 KB → error ([scripts/validate.mjs:54](../scripts/validate.mjs) y `:132`). Hoy `wc -c data/data.json` da 1560 bytes.

### 8. Total, fecha futura y textos — CUMPLE (con salvedades)
- El total baja → error; sube más de 3 veces → error; `asOf` retrocede → error ([scripts/validate.mjs:22-34](../scripts/validate.mjs)).
- Versión anterior ([scripts/validate.mjs:84-90](../scripts/validate.mjs)):
  - Si `data.json` tiene cambios sin commitear, se compara contra `git show HEAD:data/data.json`.
  - Si ya está commiteado (caso CI), contra `HEAD~1`.
- `asOf` futuro respecto de la hora de Montevideo → error ([scripts/validate.mjs:37-39](../scripts/validate.mjs), `todayInMontevideo` en [assets/core.js:75](../assets/core.js)).
- Textos con `<` o `>` → error ([assets/core.js:122](../assets/core.js)). Textos de más de 120 caracteres → error.
- Extra: también se rechazan caracteres de control y de dirección bidi (U+202A a U+202E y U+2066 a U+2069), porque permiten disfrazar texto ([assets/core.js:100](../assets/core.js)).
- **Salvedad (decisión de diseño):** las URLs de `sources` tienen un límite propio de 300 caracteres en lugar de 120, porque la URL inicial de Screen Daily ya mide unos 140. Siguen pasando por el control de `<` y `>` y por el filtro de https y dominios.
- **Salvedad:** en el primer commit del repo no hay versión anterior. El validador avisa (`aviso: no hay versión anterior…`) pero no falla.

### 9. Lista de dominios permitidos — CUMPLE
- [assets/core.js:11-21](../assets/core.js): exactamente los 9 dominios pedidos. Se aceptan subdominios (`www.screendaily.com`); dominios parecidos no.

### 10. Commit "data:" solo toca data/data.json — CUMPLE (y más de lo pedido)
- Regla: [scripts/validate.mjs:42-49](../scripts/validate.mjs).
  - Si el asunto empieza con `data:` y hay otro archivo además de `data/data.json`, falla.
  - También falla si el commit `data:` no toca `data/data.json`.
  - Los archivos de cada commit se obtienen con `git diff-tree --root --no-commit-id --name-only -r` ([scripts/validate.mjs:92-98](../scripts/validate.mjs)).
- El control pide revisar el último commit. **Además se revisan todos los commits del push o del pull request** ([scripts/validate.mjs:112-122](../scripts/validate.mjs) y `run`, líneas 126-163):
  - [validate.yml:30-36](../.github/workflows/validate.yml) pasa el rango por variables de entorno: `VALIDATE_BASE`, que es la base del PR o `github.event.before` en un push, y `VALIDATE_HEAD`.
  - Se toma el ancestro común (`git merge-base`). Así, en un PR se revisan solo sus propios commits aunque `main` haya avanzado, y en un push forzado se revisa todo lo nuevo.
  - Por eso el checkout usa `fetch-depth: 0`, el historial completo ([validate.yml:22](../.github/workflows/validate.yml)).
  - Si el rango no sirve (rama nueva con base en ceros, SHA inválido o más de 500 commits), vuelve a revisar solo el último commit e imprime un aviso. En una ejecución manual no hay rango y se revisa el último commit.
- Comando de prueba sobre este repo: `VALIDATE_BASE=<sha e2b1bf4> VALIDATE_HEAD=<sha HEAD> node scripts/validate.mjs` → `commits revisados: 1 (989bd35)` y `OK`. Con una base en ceros → `aviso: no se pudo usar el rango 0000000..HEAD: se revisa solo el último commit`.

### 11. Tests con node:test — CUMPLE
- [scripts/validate.test.mjs](../scripts/validate.test.mjs) cubre los casos exigidos:
  - acepta datos buenos;
  - rechaza un total que baja, una fecha futura, HTML en un texto, un dominio no permitido y un campo faltante;
  - rechaza un commit `data:` que toca otros archivos. Este caso se prueba en **un repositorio git real temporal** creado en `os.tmpdir()`.
- Extras de datos: más de 3 veces, `asOf` que retrocede, negativo, fuera de rango, tipo incorrecto, más de 120 caracteres, caracteres de control o bidi, campo desconocido, URL http o parecida, más de 20 KB, JSON inválido, `"actual"` aceptado, comparación con HEAD antes de commitear y con HEAD~1 después.
- Extras del rango de commits, en otro repo temporal con una rama desviada:
  - sin rango, el commit `data:` intermedio se escapa (documenta el comportamiento anterior);
  - con el rango, se detecta;
  - con la base de un PR cuyo `main` avanzó, se usa el ancestro común;
  - con una base en ceros, vuelve al último commit con aviso.
- [scripts/core.test.mjs](../scripts/core.test.mjs) cubre el formato uruguayo ("US$ 135,9 M", "US$ 2.540 M"), las fechas, la hora de Montevideo, los dominios, y que el código no tenga caracteres invisibles.
- Resultado real: ver la Fase 3.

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
- Las expresiones del rango (`github.event…sha`) van en `env:`, no dentro del `run:`. Así no se interpolan en el shell; además, son SHAs.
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
| Contraste WCAG AA | **Medido píxel por píxel** en Chrome headless; detalle en la sección siguiente. Todos los textos pasan: 98 a 390 px y 86 a 1440 px. |
| aria en las gráficas | La barra de la carrera tiene `role="img"` y un `aria-label` con todas las cifras ([assets/app.js:177](../assets/app.js)). Las barras del ranking, las marcas, los ticks, el dial y el "VS" son `aria-hidden` y sus valores están como texto. La cifra grande tiene una versión para lectores de pantalla (`.sr`) y la animación queda oculta para ellos. |
| Teclado | Enlace "Saltar al contenido" que lleva el foco a `main`, más foco visible de 2 px. Verificado con Tab en Chrome headless: Saltar → Variety → Screen Daily → The Numbers → Disney, todos con contorno sólido de 2 px. Enter en el salto deja el foco en `#contenido`. |
| prefers-reduced-motion | Las animaciones solo existen dentro de `@media (prefers-reduced-motion:no-preference)` ([assets/styles.css:149](../assets/styles.css)). Con `reduce` emulado en Chrome: animación de los anillos `none`, del punto `none`, transición de la barra `0s`, cifra final directa, secciones visibles. |
| Sin desborde horizontal | **Chrome:** a 390 px, `scrollWidth` 390 = `clientWidth` 390; a 1440 px, 1425 = 1425 (sin barra de scroll). **Firefox 161:** 390 = 390 y 1440 = 1440. En los dos, ningún elemento sale del ancho. |
| Formato uruguayo | "US$ 135,9 M", "US$ 2.540 M", "5,4 %" (tests en `scripts/core.test.mjs`, y verificado en pantalla en Chrome y Firefox). Se usan espacios no separables para que no se corten. |
| Consola | 0 errores y 0 advertencias con datos válidos, en Chrome y en Firefox. En los escenarios de error solo aparecen la advertencia esperada `data.json no pasó la validación` o el 404 provocado. |
| Fuentes | Las 4 cargan (`loaded`) en Chrome y en Firefox. |
| `opening.kind` | Con `"actual"`: "Apertura oficial", sin "Mediana de…" ni el aviso de cifras oficiales. Con `"forecast"`: "Pronóstico", "Mediana de 8 pronósticos · 270 a 427" y "Las cifras oficiales se conocen el domingo, 20 de diciembre." |

### Cómo se midió el contraste
1. Se carga la página en Chrome headless, a 390 y 1440 px, con movimiento reducido para que todo quede en su estado final.
2. Se toma la caja de cada fragmento de texto visible con `Range.getClientRects()`, junto con su color y su tamaño.
3. Se inyecta un estilo que vuelve invisible todo el texto, incluido el degradé del título, y se saca una captura PNG. Esa captura es el **fondo real** detrás de cada texto: brillos verdes, anillos y tarjetas.
4. Para cada texto se calcula la relación de contraste WCAG contra **cada píxel** de su caja y se toma la peor. Se exige 4,5:1 en texto normal y 3:1 en texto grande (24 px o más, o 18,66 px en negrita).

Peor caso por color:

| Color | 390 px | 1440 px |
|---|---|---|
| Texto principal `#eef3f0` | 15,76 | 17,17 |
| `--mut` `#b3c0b9` | 8,64 | 9,60 |
| `--faint` `#a6b4ac` | 7,72 | 8,38 |
| Esmeralda `#34e894` | 10,24 | 8,63 |
| Dorado `#f0bf5a` | 10,23 | 10,58 |
| Plateado `#dbe3df` | 13,59 | 13,82 |
| Título "Doomsday", tramo más oscuro del degradé | 3,18 | 3,26 |

Cambios que salieron de la medición:
- La primera medición encontró que el tramo más oscuro del degradé metálico del título (`#5c6b63`) daba 2,26:1 sobre el brillo verde, por debajo del 3:1 que exige el texto grande. Se aclaró a `#74837b` ([assets/styles.css:57](../assets/styles.css)) y ahora da 3,18:1.
- Antes, en la Fase 1, se habían aclarado `--mut` y `--faint` respecto de la referencia.
- El enlace "Saltar al contenido" queda fuera de la pantalla hasta que recibe foco, así que no entra en la captura. Es texto `#04140b` sobre esmeralda sólido: 11,82:1 calculado.

## Hallazgos durante la auditoría y correcciones
1. **Caracteres bidi literales en el código fuente** (estilo "Trojan Source"). En [assets/core.js:100](../assets/core.js), la expresión que rechaza caracteres bidi tenía esos caracteres escritos de forma literal e invisible, en vez de como secuencias de escape. La herramienta de edición convertía las secuencias de escape en caracteres. La lógica funcionaba igual, pero el código no mostraba lo que contenía.
   - Corrección: se reemplazaron por escapes ASCII.
   - Prevención: se agregó un test que falla si algún archivo de código o datos tiene caracteres invisibles o bidi. Ese test detectó dos casos más en los propios tests, también corregidos.
2. **Nombres cortados a 390 px** en el ranking ("The Super Mario Galaxy Movie" se cortaba con puntos suspensivos). Ahora pasan a la línea siguiente.
3. **Tick final mal alineado**: el último valor del eje se alineaba a la derecha aunque no estuviera al final de la barra. Corregido.
4. **Contraste del título** por debajo de 3:1 en el tramo oscuro del degradé. Corregido (ver arriba).
5. **El control 10 solo miraba el último commit.** Ahora revisa todo el push o PR (ver el control 10).
6. **"Saltar al contenido" visible dentro de un iframe**, apuntando a contenido eliminado. Ahora se quita.

## Limitaciones y pendientes
- **LIMITACIÓN – headers HTTP:** ver el control 6. No hay `X-Frame-Options`, `frame-ancestors`, `X-Content-Type-Options` ni `Permissions-Policy`. Mudarse de hosting se evaluó y se descartó a propósito.
- **PENDIENTE – primera corrida real de los workflows en GitHub:** no se creó el repositorio, como pide el prompt, así que los workflows no corrieron nunca. La sintaxis no se validó con `actionlint`: no está instalado y se decidió no descargarlo, porque la primera corrida en GitHub valida lo mismo. Los inputs sí se cotejaron con cada `action.yml`.
- **PENDIENTE – configuración de Pages:** en el repositorio hay que elegir Settings → Pages → Source: "GitHub Actions" (lo hace el dueño).
- **PENDIENTE – Safari:** se probó en Chrome (el del usuario y uno headless) y en Firefox 161 headless. Falta Safari, que necesita macOS o iOS.
- **PENDIENTE – lector de pantalla real:** los aria se revisaron en el código y en el árbol del DOM. No se probó con Narrador, NVDA ni VoiceOver.
- Nota: el movimiento reducido se verificó solo en Chrome, porque WebDriver BiDi no permite emular esa preferencia en Firefox.
- Nota: `img-src` permite `data:` porque así lo pide la política indicada, aunque el sitio no lo usa.
- Nota: el contador "En cines · día N" usa el reloj del visitante, no `asOf`.
