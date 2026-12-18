// Dibuja el rastreador a partir de data/data.json.
// Reglas: solo textContent / createElement (nunca innerHTML ni similares),
// y los datos se validan antes de dibujar.
import {
  MAX_BYTES, validateData, isValidDate, isAllowedUrl,
  formatUSD, formatAmount, formatInt, formatPct, formatDecimal1,
} from "./core.js";

const $ = (id) => document.getElementById(id);
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- utilidades de DOM seguras ---------- */

function el(tag, cls, txt) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (txt !== undefined) n.textContent = txt;
  return n;
}
function setText(id, txt) { $(id).textContent = txt; }
function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
function show(id) { $(id).hidden = false; }

function parseDate(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
function longDate(s, withWeekday = false) {
  const opts = { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" };
  if (withWeekday) { opts.weekday = "long"; delete opts.year; }
  return parseDate(s).toLocaleDateString("es-UY", opts);
}

/* ---------- 1. Mitigación de clickjacking (sin headers en GitHub Pages) ---------- */

function isFramed() {
  try { return window.top !== window.self; } catch { return true; }
}

if (isFramed()) {
  const page = $("page");
  clear(page);
  document.querySelector(".skip")?.remove(); // apuntaría a un contenido que ya no existe
  const box = el("div", "framed");
  box.appendChild(el("p", null, "Este sitio no se muestra dentro de otras páginas."));
  const a = el("a", null, "Abrir el rastreador de taquilla directamente");
  a.href = window.location.href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  box.appendChild(a);
  page.appendChild(box);
} else {
  document.documentElement.classList.add("js");
  drawDial();
  load();
}

/* ---------- 2. Carga y validación ---------- */

async function load() {
  let lastKnown = null;
  try {
    const res = await fetch("data/data.json", { cache: "no-cache", credentials: "omit", redirect: "error" });
    const lm = res.headers.get("Last-Modified");
    if (lm && !Number.isNaN(Date.parse(lm))) {
      lastKnown = new Date(lm).toLocaleDateString("es-UY", { day: "numeric", month: "long", year: "numeric" });
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = await res.text();
    if (new TextEncoder().encode(raw).length > MAX_BYTES) throw new Error("el archivo de datos es demasiado grande");
    let data;
    try { data = JSON.parse(raw); } catch { throw new Error("el archivo de datos no es JSON válido"); }
    if (data && typeof data === "object" && isValidDate(data.asOf)) lastKnown = longDate(data.asOf);
    const errors = validateData(data);
    if (errors.length) {
      console.warn("data.json no pasó la validación:", errors);
      throw new Error("los datos no pasaron la verificación");
    }
    render(data);
  } catch (e) {
    showError(e instanceof Error ? e.message : String(e), lastKnown);
  }
}

function showError(reason, lastKnown) {
  $("status").hidden = true;
  for (const id of ["money", "carrera", "apertura", "ranking", "sourcesWrap"]) $(id).hidden = true;
  setText("errorMsg", `Motivo: ${reason}. Probá recargar en unos minutos.`);
  setText("errorDate", lastKnown || "desconocida");
  setText("asOf", lastKnown || "fecha desconocida");
  show("errorBox");
}

/* ---------- 3. Dibujo ---------- */

function render(D) {
  const now = D.doomsday.total;

  $("status").hidden = true;
  for (const id of ["money", "carrera", "apertura", "ranking"]) show(id);

  renderBadge(D);
  renderHero(D, now);
  const grow = renderRace(D, now);
  renderOpening(D);
  const growRank = renderRanking(D, now);
  renderFooter(D);
  animate(() => { grow(); growRank(); });
}

function renderBadge(D) {
  const dates = D.doomsday.breakdown.map((b) => b.date).filter(Boolean).sort();
  if (!dates.length) return;
  const start = parseDate(dates[0]);
  const t = new Date();
  const today = Date.UTC(t.getFullYear(), t.getMonth(), t.getDate());
  const n = Math.round((today - start) / 864e5) + 1;
  setText("day", n >= 1 ? `En cines · día ${n}` : "Preventa");
}

function renderHero(D, now) {
  setText("totalSr", formatUSD(now));
  countUp($("total"), now, 1600);

  const bd = $("breakdown");
  clear(bd);
  for (const b of D.doomsday.breakdown) {
    const li = el("li", null, b.label + ": ");
    li.appendChild(el("b", null, formatUSD(b.value)));
    bd.appendChild(li);
  }
  bd.hidden = D.doomsday.breakdown.length === 0;

  const v = $("verdict");
  clear(v);
  const parts = (...xs) => xs.forEach((x) => v.appendChild(typeof x === "string" ? document.createTextNode(x) : x));
  if (now > D.record.total) {
    parts("Ya superó el ", el("b", null, "récord histórico"), " de " + D.record.name + ".");
  } else if (now > D.leader.total) {
    parts("Ya es ", el("b", null, "la más taquillera de 2026"), ".");
  } else if (D.scenarios.base > D.record.total) {
    parts("Según la proyección base (" + D.scenarios.note + "), va camino a ", el("b", null, "romper el récord histórico"), " de " + D.record.name + ".");
  } else if (D.scenarios.base > D.leader.total) {
    parts("Va camino a destronar a ", el("b", "g", D.leader.name), " como la más taquillera de 2026, según la proyección base (" + D.scenarios.note + ").");
  } else {
    parts("Por ahora, la proyección base (" + D.scenarios.note + ") la deja por debajo de ", el("b", "g", D.leader.name), ".");
  }
}

function renderRace(D, now) {
  const max = Math.ceil(Math.max(D.record.total, D.scenarios.high, now) / 500) * 500;
  const pc = (x) => Math.min(100, (x / max) * 100) + "%";

  const h2 = $("carreraTitle");
  clear(h2);
  if (now >= D.leader.total) {
    h2.appendChild(document.createTextNode("Ya superó a la líder del año"));
  } else {
    h2.appendChild(document.createTextNode("Lleva el "));
    h2.appendChild(el("span", "n", formatPct((now / D.leader.total) * 100)));
    h2.appendChild(document.createTextNode(" del camino a la cima del año"));
  }
  setText("carreraSub", "De cero al récord histórico. La línea punteada muestra hasta dónde llegaría en el escenario base (" + D.scenarios.note + ").");

  $("mLead").style.left = pc(D.leader.total);
  $("mRec").style.left = pc(D.record.total);

  const ticks = $("ticks");
  clear(ticks);
  const step = max > 2000 ? 1000 : 500;
  for (let t = 0; t <= max; t += step) {
    const s = el("span", t === max ? "end" : null, formatInt(t));
    s.style.left = pc(t);
    ticks.appendChild(s);
  }

  $("raceFig").setAttribute("aria-label",
    `Doomsday lleva ${formatUSD(now)}. La líder de 2026, ${D.leader.name}, tiene ${formatUSD(D.leader.total)}. ` +
    `El récord histórico, ${D.record.name}, es ${formatUSD(D.record.total)}. ` +
    `Proyección base (${D.scenarios.note}): ${formatUSD(D.scenarios.base)}.`);

  setText("kLead", "Líder 2026 · " + D.leader.name);
  setText("kRec", "Récord · " + D.record.name);
  setText("kProj", "Proyección base · " + D.scenarios.note);
  setText("sLead", formatUSD(D.leader.total));
  setText("sRec", formatUSD(D.record.total));
  setText("sProj", formatUSD(D.scenarios.base));
  setText("sRange", "Rango " + formatInt(D.scenarios.low) + "–" + formatInt(D.scenarios.high));

  return () => {
    $("fill").style.width = pc(now);
    $("proj").style.width = pc(D.scenarios.base);
  };
}

function renderOpening(D) {
  const o = D.opening;
  const forecast = o.kind === "forecast";
  const holder = D.leader.openDom >= D.record.openDom ? D.leader : D.record;

  setText("oKind", forecast ? "Pronóstico" : "Apertura oficial");
  setText("oProj", formatDecimal1(o.median));
  const range = $("oRange");
  if (forecast) {
    range.textContent = `Mediana de ${o.count} pronósticos · ${formatInt(o.low)} a ${formatInt(o.high)}`;
    range.hidden = false;
  } else {
    range.textContent = "";
    range.hidden = true;
  }
  setText("oRec", formatDecimal1(holder.openDom));
  setText("oRecName", holder.name);

  const diff = (o.median / holder.openDom - 1) * 100;
  const pill = $("oPill");
  clear(pill);
  pill.appendChild(el("span", null, diff >= 0 ? "▲" : "▼")).setAttribute("aria-hidden", "true");
  pill.appendChild(document.createTextNode(
    diff >= 0 ? `${formatPct(diff)} sobre el récord` : `${formatPct(-diff)} debajo del récord`));

  const note = $("oNote");
  if (forecast) {
    note.textContent = `Las cifras oficiales se conocen el ${longDate(o.officialDate, true)}.`;
    note.hidden = false;
  } else {
    note.textContent = "";
    note.hidden = true;
  }
}

function renderRanking(D, now) {
  const list = D.top2026.map((r) => ({ name: r.name, total: r.total, me: false }))
    .concat([{ name: "Avengers: Doomsday", total: now, me: true }])
    .sort((a, b) => b.total - a.total);
  const rmax = Math.max(list[0].total, D.scenarios.base);
  const ol = $("rank");
  clear(ol);
  const bars = [];
  list.forEach((r, i) => {
    const li = el("li", r.me ? "me" : (r.name === D.leader.name ? "lead" : null));
    li.appendChild(el("span", "pos", String(i + 1))).setAttribute("aria-hidden", "true");
    li.appendChild(el("span", "nm", r.name));
    li.appendChild(el("span", "val", formatUSD(r.total)));
    const rb = el("span", "rb");
    rb.setAttribute("aria-hidden", "true");
    if (r.me) {
      const p = el("span", "bar-p");
      rb.appendChild(p);
      bars.push([p, (D.scenarios.base / rmax) * 100]);
    }
    const b = el("span", "bar-v");
    rb.appendChild(b);
    bars.push([b, (r.total / rmax) * 100]);
    li.appendChild(rb);
    if (r.me) li.appendChild(el("span", "note", `Línea punteada: proyección base, ${D.scenarios.note} (${formatUSD(D.scenarios.base)})`));
    ol.appendChild(li);
  });
  return () => bars.forEach(([n, w]) => { n.style.width = Math.min(100, w) + "%"; });
}

function renderFooter(D) {
  setText("asOf", longDate(D.asOf));
  setText("noteFoot", D.scenarios.note);
  const ul = $("sources");
  clear(ul);
  for (const s of D.sources) {
    if (!isAllowedUrl(s.url)) continue; // doble control: ya validado, pero nunca se dibuja un enlace fuera de la lista
    const li = el("li");
    const a = el("a", null, s.name);
    a.href = s.url;
    a.rel = "noopener noreferrer";
    a.target = "_blank";
    li.appendChild(a);
    ul.appendChild(li);
  }
  $("sourcesWrap").hidden = ul.childElementCount === 0;
}

/* ---------- 4. Decoración y animación ---------- */

function drawDial() {
  const g = $("tk");
  const NS = "http://www.w3.org/2000/svg";
  for (let i = 0; i < 60; i++) {
    const a = (i * 6 * Math.PI) / 180;
    const r1 = i % 5 ? 184 : 176;
    const line = document.createElementNS(NS, "line");
    line.setAttribute("x1", String(200 + r1 * Math.sin(a)));
    line.setAttribute("y1", String(200 - r1 * Math.cos(a)));
    line.setAttribute("x2", String(200 + 190 * Math.sin(a)));
    line.setAttribute("y2", String(200 - 190 * Math.cos(a)));
    g.appendChild(line);
  }
}

function countUp(node, to, ms) {
  if (reduceMotion) { node.textContent = formatAmount(to); return; }
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    const e = 1 - Math.pow(1 - k, 4);
    node.textContent = formatAmount(to * e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function animate(grow) {
  const sections = document.querySelectorAll(".rise");
  if (reduceMotion || !("IntersectionObserver" in window)) {
    sections.forEach((s) => s.classList.add("in"));
    grow();
    return;
  }
  let grown = false;
  const growOnce = () => { if (!grown) { grown = true; grow(); } };
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add("in");
    if (e.target.id === "carrera" || e.target.id === "ranking") growOnce();
    io.unobserve(e.target);
  }), { threshold: 0.2 });
  sections.forEach((s) => io.observe(s));
  setTimeout(() => { sections.forEach((s) => s.classList.add("in")); growOnce(); }, 2500);
}
