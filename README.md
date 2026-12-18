# Avengers: Doomsday · Rastreador de taquilla

Sitio estático, en español de Uruguay, que muestra cuánto lleva recaudado en el mundo **Avengers: Doomsday** y lo compara con la película más taquillera de 2026 y con el récord histórico. Se entiende en cinco segundos: la cifra grande, una barra de progreso, la apertura en EE.UU. y Canadá contra el récord y un ranking corto del año.

> **Página de fans no oficial, sin relación con Marvel Studios ni Disney.** No usa logos, personajes ni imágenes oficiales.

## Cómo está hecho
- HTML, CSS y JavaScript propios, sin dependencias, sin CDN, sin analytics ni cookies.
- `data/data.json` es lo único que cambia a diario. La página lo valida antes de dibujarlo y, si algo está mal, muestra un aviso con la última fecha conocida.
- Fuentes Bebas Neue e Inter servidas desde `assets/fonts/` (licencia SIL Open Font License 1.1, ver `assets/fonts/LICENSE-OFL.txt`).
- Política de seguridad de contenido (CSP) estricta. Detalle de cada control en [`docs/auditoria.md`](docs/auditoria.md).

```
index.html            página
assets/styles.css     estilos
assets/app.js         dibuja la página a partir de los datos
assets/core.js        formato y validación (compartido con el validador)
assets/fonts/         fuentes .woff2 y su licencia
data/data.json        datos (lo único que se actualiza a diario)
scripts/validate.mjs  validador de data.json (solo Node, sin dependencias)
scripts/*.test.mjs    tests con node:test
.github/workflows/    validación en cada push/PR y despliegue en GitHub Pages
CLAUDE.md             reglas del actualizador automático
```

## Cómo se actualiza
1. Un actualizador automático (agente) busca cifras nuevas **solo** en las fuentes permitidas y modifica **solo** `data/data.json`, siguiendo `CLAUDE.md`.
2. Corre `node scripts/validate.mjs` y commitea con el prefijo `data:` citando la fuente.
3. Al llegar a `main`, el workflow **Publicar en GitHub Pages** vuelve a validar y a correr los tests. Si algo falla, no se despliega y queda en línea la versión anterior.

El validador rechaza, entre otras cosas: campos faltantes o desconocidos, tipos incorrectos, números negativos o fuera de rango, un total que baja o que más que se triplica de un día al otro, fechas futuras, textos con `<` o `>` o de más de 120 caracteres, URLs que no son https o de dominios fuera de la lista, archivos de más de 20 KB y commits `data:` que tocan otros archivos. En CI revisa todos los commits del push o del pull request, no solo el último.

## Uso local
Requiere Node 22 o superior y Python 3 (solo para servir los archivos).

```sh
node scripts/validate.mjs   # valida data/data.json
npm test                    # o: node --test scripts/validate.test.mjs scripts/core.test.mjs
python3 -m http.server 8000 # y abrir http://localhost:8000
```

`scripts/extract-fonts.mjs` regenera las fuentes a partir del diseño original en `ref/` (no hace falta correrlo).

## Formato de `data/data.json` (schemaVersion 1)
Montos en millones de dólares.

| Campo | Contenido |
|---|---|
| `asOf` | fecha de los datos, AAAA-MM-DD, hora de Montevideo |
| `doomsday` | `total` y `breakdown[{label, value, date?}]` |
| `leader` / `record` | `name`, `total`, `openDom` (apertura en EE.UU. y Canadá) |
| `opening` | `kind` (`forecast` o `actual`), `median`, `low`, `high`, `count`, `officialDate` |
| `scenarios` | `low`, `base`, `high`, `note` (estimación propia) |
| `top2026` | `[{name, total}]` de mayor a menor; el primero coincide con `leader` |
| `sources` | `[{name, url}]`, solo https y dominios permitidos |

## Seguridad
Ver [`SECURITY.md`](SECURITY.md) para reportar problemas.
