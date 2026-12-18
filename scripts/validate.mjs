#!/usr/bin/env node
// Validador de data/data.json. Solo módulos incorporados de Node.
// Uso: node scripts/validate.mjs        (sale con código 1 si hay errores)
//
// Controla: esquema, tipos y rangos (assets/core.js), tamaño ≤ 20 KB, fecha no futura
// (hora de Montevideo), total que no baja ni se multiplica por más de 3 respecto de la
// versión anterior en git, y que un commit "data:" solo toque data/data.json.
// Con VALIDATE_BASE y VALIDATE_HEAD (SHAs) revisa todos los commits del rango
// (push o pull request); sin ellos, o si el rango no sirve, revisa solo el último.
import { readFileSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { MAX_BYTES, validateData, todayInMontevideo } from "../assets/core.js";

export const DATA_PATH = "data/data.json";
const MAX_GROWTH = 3;

/* ---------- reglas puras (testeables sin disco ni git) ---------- */

/** Compara con la versión anterior: el total no baja, no crece más de 3×, asOf no retrocede. */
export function checkAgainstPrevious(cur, prev) {
  const errors = [];
  const ct = cur?.doomsday?.total;
  const pt = prev?.doomsday?.total;
  if (typeof ct === "number" && typeof pt === "number") {
    if (ct < pt) errors.push(`doomsday.total bajó: ${pt} → ${ct}`);
    if (pt > 0 && ct > pt * MAX_GROWTH) errors.push(`doomsday.total subió más de ${MAX_GROWTH} veces: ${pt} → ${ct}`);
  }
  if (typeof cur?.asOf === "string" && typeof prev?.asOf === "string" && cur.asOf < prev.asOf) {
    errors.push(`asOf retrocedió: ${prev.asOf} → ${cur.asOf}`);
  }
  return errors;
}

/** asOf no puede ser posterior a hoy en Montevideo. */
export function checkNotFuture(asOf, today) {
  return typeof asOf === "string" && asOf > today ? [`asOf es una fecha futura: ${asOf} (hoy en Montevideo: ${today})`] : [];
}

/** Si el commit empieza con "data:", solo puede haber cambiado data/data.json. */
export function checkDataCommit(subject, files) {
  if (!/^data:/.test(subject)) return [];
  const others = files.filter((f) => f !== DATA_PATH);
  const errors = [];
  if (others.length) errors.push(`el commit "data:" modifica otros archivos: ${others.join(", ")}`);
  if (!files.includes(DATA_PATH)) errors.push(`el commit "data:" no modifica ${DATA_PATH}`);
  return errors;
}

/** Valida el texto del archivo: tamaño, JSON, esquema, fecha y versión anterior. */
export function validateText(text, { today, prevText = null } = {}) {
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes > MAX_BYTES) return [`${DATA_PATH} pesa ${bytes} bytes (máximo ${MAX_BYTES})`];
  let data;
  try { data = JSON.parse(text); } catch (e) { return [`${DATA_PATH} no es JSON válido: ${e.message}`]; }
  const errors = validateData(data);
  errors.push(...checkNotFuture(data?.asOf, today));
  if (prevText !== null) {
    let prev = null;
    try { prev = JSON.parse(prevText); } catch { /* versión anterior ilegible: se ignora */ }
    if (prev) errors.push(...checkAgainstPrevious(data, prev));
  }
  return errors;
}

/* ---------- git ---------- */

function git(root, args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}
function tryGit(root, args) {
  try { return git(root, args); } catch { return null; }
}
const sameJson = (a, b) => {
  try { return JSON.stringify(JSON.parse(a)) === JSON.stringify(JSON.parse(b)); } catch { return a === b; }
};

/**
 * Versión anterior de data.json:
 * - con cambios sin commitear → la de HEAD (el actualizador valida antes de commitear);
 * - igual a HEAD (CI, ya commiteado) → la de HEAD~1.
 */
export function previousVersion(root, currentText) {
  const head = tryGit(root, ["show", `HEAD:${DATA_PATH}`]);
  if (head === null) return null;
  if (!sameJson(head, currentText)) return { ref: "HEAD", text: head };
  const parent = tryGit(root, ["show", `HEAD~1:${DATA_PATH}`]);
  return parent === null ? null : { ref: "HEAD~1", text: parent };
}

function commitInfo(root, rev) {
  const subject = tryGit(root, ["log", "-1", "--format=%s", rev]);
  if (subject === null) return null;
  const files = git(root, ["diff-tree", "--root", "--no-commit-id", "--name-only", "-r", rev])
    .split("\n").map((s) => s.trim()).filter(Boolean);
  return { rev: rev === "HEAD" ? "HEAD" : rev.slice(0, 7), subject: subject.trim(), files };
}

export function lastCommit(root) {
  return commitInfo(root, "HEAD");
}

const SHA_RE = /^[0-9a-f]{40}$/;
const MAX_RANGE = 500;

/**
 * Commits del rango base..head (un push o un pull request), del más viejo al más nuevo.
 * Devuelve null si el rango no se puede usar (rama nueva, SHA inválido o desconocido):
 * en ese caso se revisa solo el último commit.
 */
export function commitsInRange(root, base, head) {
  if (head === "HEAD") head = tryGit(root, ["rev-parse", "HEAD"])?.trim();
  if (!SHA_RE.test(base ?? "") || !SHA_RE.test(head ?? "") || /^0+$/.test(base)) return null;
  // Ancestro común: en un PR, los commits propios del PR aunque main haya avanzado;
  // en un push forzado, todo lo nuevo desde el punto en que se separaron.
  const from = tryGit(root, ["merge-base", base, head])?.trim();
  if (!from) return null;
  const revs = git(root, ["rev-list", "--reverse", `${from}..${head}`]).split("\n").map((s) => s.trim()).filter(Boolean);
  if (revs.length > MAX_RANGE) return null;
  return revs.map((r) => commitInfo(root, r)).filter(Boolean);
}

/* ---------- ejecución completa ---------- */

export function run({ root, today = todayInMontevideo(), range = null } = {}) {
  const errors = [];
  const warnings = [];
  const file = join(root, DATA_PATH);

  const size = statSync(file).size;
  if (size > MAX_BYTES) return { errors: [`${DATA_PATH} pesa ${size} bytes (máximo ${MAX_BYTES})`], warnings };
  const text = readFileSync(file, "utf8");

  const isRepo = tryGit(root, ["rev-parse", "--is-inside-work-tree"]) !== null;
  let prev = null;
  if (isRepo) {
    prev = previousVersion(root, text);
    if (!prev) warnings.push("no hay versión anterior de data.json en git: no se compara el total");
  } else {
    warnings.push("no es un repositorio git: no se compara con la versión anterior ni se revisa el commit");
  }
  errors.push(...validateText(text, { today, prevText: prev ? prev.text : null }));

  let checked = [];
  if (isRepo) {
    let commits = null;
    if (range) {
      commits = commitsInRange(root, range.base, range.head);
      if (!commits) warnings.push(`no se pudo usar el rango ${String(range.base).slice(0, 7)}..${String(range.head).slice(0, 7)}: se revisa solo el último commit`);
    }
    if (!commits) {
      const c = lastCommit(root);
      commits = c ? [c] : [];
      if (!c) warnings.push("el repositorio no tiene commits: no se revisa el último commit");
    }
    for (const c of commits) {
      errors.push(...checkDataCommit(c.subject, c.files).map((e) => `${c.rev} "${c.subject}": ${e}`));
    }
    checked = commits.map((c) => c.rev);
  }
  return { errors, warnings, prevRef: prev ? prev.ref : null, checked };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  // En CI, los workflows pasan el rango del push o del PR por variables de entorno.
  const { VALIDATE_BASE: base, VALIDATE_HEAD: head } = process.env;
  const range = base ? { base, head: head || "HEAD" } : null;
  const { errors, warnings, prevRef, checked } = run({ root, range });
  for (const w of warnings) console.log(`aviso: ${w}`);
  if (prevRef) console.log(`comparado con ${prevRef}:${DATA_PATH}`);
  if (checked.length) console.log(`commits revisados: ${checked.length} (${checked.join(", ")})`);
  if (errors.length) {
    for (const e of errors) console.error(`ERROR: ${e}`);
    console.error(`\n${errors.length} error(es). ${DATA_PATH} NO es válido.`);
    process.exit(1);
  }
  console.log(`OK: ${DATA_PATH} es válido.`);
}
