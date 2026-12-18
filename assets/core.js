// Módulo puro (sin DOM ni APIs de Node). Lo usan el navegador (assets/app.js)
// y el validador de CI (scripts/validate.mjs), así las reglas son una sola.

export const SCHEMA_VERSION = 1;
export const MAX_BYTES = 20 * 1024;
export const MAX_TEXT = 120;
export const MAX_URL = 300;
export const MAX_TOTAL = 5000;   // millones de US$; el récord histórico ronda 2925
export const MAX_OPENING = 1000; // millones de US$ en un fin de semana de EE.UU. y Canadá

export const ALLOWED_DOMAINS = Object.freeze([
  "variety.com",
  "deadline.com",
  "boxofficemojo.com",
  "the-numbers.com",
  "screendaily.com",
  "boxofficepro.com",
  "hollywoodreporter.com",
  "thewaltdisneycompany.com",
  "sonypictures.com",
]);

/* ---------- formato uruguayo ---------- */

const NBSP = " ";

function group(intStr) {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** Entero con punto de miles: 2539.8 → "2.540". */
export function formatInt(v) {
  return group(String(Math.round(v)));
}

/** Un decimal con coma: 135.94 → "135,9"; desde 1000 se redondea a entero con miles. */
export function formatAmount(v) {
  const r = Math.round(v * 10) / 10;
  if (Math.abs(r) >= 1000) return formatInt(v);
  const [i, d] = r.toFixed(1).split(".");
  return group(i) + "," + d;
}

/** Monto en millones: "US$ 135,9 M", "US$ 2.540 M" (con espacios no separables). */
export function formatUSD(v) {
  return "US$" + NBSP + formatAmount(v) + NBSP + "M";
}

/** Siempre un decimal: 5.35 → "5,4". */
export function formatDecimal1(v) {
  const [i, d] = (Math.round(v * 10) / 10).toFixed(1).split(".");
  return group(i) + "," + d;
}

export function formatPct(v) {
  return formatDecimal1(v) + NBSP + "%";
}

/* ---------- fechas ---------- */

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** true si es AAAA-MM-DD y existe en el calendario. */
export function isValidDate(s) {
  if (typeof s !== "string") return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 2000 || y > 2100) return false;
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

/** Fecha de hoy (AAAA-MM-DD) en la hora de Montevideo. */
export function todayInMontevideo(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Montevideo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/* ---------- URLs ---------- */

export function isAllowedUrl(s) {
  if (typeof s !== "string" || s.length > MAX_URL) return false;
  let u;
  try { u = new URL(s); } catch { return false; }
  if (u.protocol !== "https:") return false;
  if (u.username || u.password || u.port) return false;
  const host = u.hostname.toLowerCase();
  return ALLOWED_DOMAINS.some((d) => host === d || host.endsWith("." + d));
}

/* ---------- validación del esquema ---------- */

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
// Caracteres de control y de dirección bidi (permiten disfrazar texto).
const BAD_CHARS = /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/;

/**
 * Valida la forma, los tipos, los rangos y los textos de data.json.
 * Devuelve una lista de errores en español (vacía si todo está bien).
 */
export function validateData(d) {
  const errors = [];
  const err = (path, msg) => errors.push(`${path}: ${msg}`);

  function keys(obj, path, required, optional = []) {
    if (!isObj(obj)) { err(path, "debe ser un objeto"); return false; }
    for (const k of required) if (!Object.hasOwn(obj, k)) err(path, `falta el campo "${k}"`);
    for (const k of Object.keys(obj)) {
      if (!required.includes(k) && !optional.includes(k)) err(path, `campo no permitido "${k}"`);
    }
    return true;
  }
  function text(v, path, max = MAX_TEXT) {
    if (typeof v !== "string") return err(path, "debe ser texto");
    if (v.trim() === "") return err(path, "no puede estar vacío");
    if (v.length > max) err(path, `supera ${max} caracteres`);
    if (/[<>]/.test(v)) err(path, "no puede contener < ni >");
    if (BAD_CHARS.test(v)) err(path, "contiene caracteres de control");
  }
  function num(v, path, min, max) {
    if (!isNum(v)) return err(path, "debe ser un número finito");
    if (v < 0) return err(path, "no puede ser negativo");
    if (v < min || v > max) err(path, `fuera de rango (${min}–${max})`);
  }
  function date(v, path) {
    if (!isValidDate(v)) err(path, "debe ser una fecha AAAA-MM-DD válida");
  }
  function url(v, path) {
    if (typeof v !== "string") return err(path, "debe ser texto");
    if (/[<>]/.test(v) || BAD_CHARS.test(v)) return err(path, "contiene caracteres no permitidos");
    if (!isAllowedUrl(v)) err(path, "debe ser https y de un dominio permitido");
  }
  function list(v, path, min, max) {
    if (!Array.isArray(v)) { err(path, "debe ser una lista"); return false; }
    if (v.length < min || v.length > max) err(path, `debe tener entre ${min} y ${max} elementos`);
    return true;
  }

  if (!keys(d, "data", ["schemaVersion", "asOf", "doomsday", "leader", "record", "opening", "scenarios", "top2026", "sources"])) {
    return errors;
  }
  if (d.schemaVersion !== SCHEMA_VERSION) err("schemaVersion", `debe ser ${SCHEMA_VERSION}`);
  date(d.asOf, "asOf");

  if (keys(d.doomsday, "doomsday", ["total", "breakdown"])) {
    num(d.doomsday.total, "doomsday.total", 0, MAX_TOTAL);
    if (list(d.doomsday.breakdown, "doomsday.breakdown", 0, 10)) {
      let sum = 0;
      d.doomsday.breakdown.forEach((b, i) => {
        const p = `doomsday.breakdown[${i}]`;
        if (!keys(b, p, ["label", "value"], ["date"])) return;
        text(b.label, `${p}.label`);
        num(b.value, `${p}.value`, 0, MAX_TOTAL);
        if (Object.hasOwn(b, "date")) date(b.date, `${p}.date`);
        if (isNum(b.value)) sum += b.value;
      });
      if (isNum(d.doomsday.total) && sum > d.doomsday.total + 0.1) {
        err("doomsday.breakdown", "la suma del desglose supera el total");
      }
    }
  }

  for (const k of ["leader", "record"]) {
    if (!keys(d[k], k, ["name", "total", "openDom"])) continue;
    text(d[k].name, `${k}.name`);
    num(d[k].total, `${k}.total`, 0, MAX_TOTAL);
    num(d[k].openDom, `${k}.openDom`, 0, MAX_OPENING);
  }

  if (keys(d.opening, "opening", ["kind", "median", "low", "high", "count", "officialDate"])) {
    const o = d.opening;
    if (o.kind !== "forecast" && o.kind !== "actual") err("opening.kind", 'debe ser "forecast" o "actual"');
    for (const k of ["median", "low", "high"]) num(o[k], `opening.${k}`, 0, MAX_OPENING);
    if (!Number.isInteger(o.count) || o.count < 1 || o.count > 100) err("opening.count", "debe ser un entero entre 1 y 100");
    date(o.officialDate, "opening.officialDate");
    if (isNum(o.low) && isNum(o.median) && isNum(o.high) && !(o.low <= o.median && o.median <= o.high)) {
      err("opening", "debe cumplirse low ≤ median ≤ high");
    }
  }

  if (keys(d.scenarios, "scenarios", ["low", "base", "high", "note"])) {
    const s = d.scenarios;
    for (const k of ["low", "base", "high"]) num(s[k], `scenarios.${k}`, 0, MAX_TOTAL);
    text(s.note, "scenarios.note");
    if (isNum(s.low) && isNum(s.base) && isNum(s.high) && !(s.low <= s.base && s.base <= s.high)) {
      err("scenarios", "debe cumplirse low ≤ base ≤ high");
    }
  }

  if (list(d.top2026, "top2026", 1, 10)) {
    let prev = Infinity;
    d.top2026.forEach((t, i) => {
      const p = `top2026[${i}]`;
      if (!keys(t, p, ["name", "total"])) return;
      text(t.name, `${p}.name`);
      num(t.total, `${p}.total`, 0, MAX_TOTAL);
      if (isNum(t.total)) {
        if (t.total > prev) err(p, "la lista debe estar ordenada de mayor a menor");
        prev = t.total;
      }
    });
    const first = d.top2026[0];
    if (isObj(first) && isObj(d.leader) && (first.name !== d.leader.name || first.total !== d.leader.total)) {
      err("leader", "debe coincidir con el primer puesto de top2026");
    }
  }

  if (list(d.sources, "sources", 1, 10)) {
    d.sources.forEach((s, i) => {
      const p = `sources[${i}]`;
      if (!keys(s, p, ["name", "url"])) return;
      text(s.name, `${p}.name`);
      url(s.url, `${p}.url`);
    });
  }

  return errors;
}
