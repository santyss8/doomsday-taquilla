// Extrae las fuentes woff2 incrustadas en base64 en ref/avengers-doomsday-taquilla.html
// y las escribe como archivos en assets/fonts/. Solo módulos incorporados de Node.
// Uso: node scripts/extract-fonts.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(root, "ref", "avengers-doomsday-taquilla.html"), "utf8");
const outDir = join(root, "assets", "fonts");
mkdirSync(outDir, { recursive: true });

const re = /@font-face\{font-family:"([^"]+)";src:url\(data:font\/woff2;base64,([A-Za-z0-9+/=]+)\) format\("woff2"\);font-weight:(\d+)/g;
const names = { Bebas: "bebas-neue", InterX: "inter" };
let n = 0;
for (const m of html.matchAll(re)) {
  const [, family, b64, weight] = m;
  const buf = Buffer.from(b64, "base64");
  if (buf.subarray(0, 4).toString("latin1") !== "wOF2") throw new Error(`${family} ${weight}: firma woff2 inválida`);
  const file = `${names[family] ?? family.toLowerCase()}-${weight}.woff2`;
  writeFileSync(join(outDir, file), buf);
  console.log(`${file}\t${buf.length} bytes`);
  n++;
}
if (n !== 4) throw new Error(`Se esperaban 4 fuentes y se encontraron ${n}`);
