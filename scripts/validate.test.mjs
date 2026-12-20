// Tests del validador. Uso: node --test scripts/
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { todayInMontevideo } from "../assets/core.js";
import { validateText, checkAgainstPrevious, checkNotFuture, checkDataCommit, run } from "./validate.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// Dato de prueba fijo: así los tests no dependen de las actualizaciones diarias de data/data.json.
const GOOD_TEXT = readFileSync(join(root, "scripts", "fixtures", "data.good.json"), "utf8");
const REAL_TEXT = readFileSync(join(root, "data", "data.json"), "utf8");
const good = () => JSON.parse(GOOD_TEXT);
const TODAY = "2026-12-17";
const check = (obj, opts = {}) => validateText(JSON.stringify(obj, null, 2), { today: TODAY, ...opts });
const has = (errors, re) => errors.some((e) => re.test(e));

describe("datos buenos", () => {
  test("acepta el dato de prueba fijo", () => {
    assert.deepEqual(validateText(GOOD_TEXT, { today: TODAY }), []);
  });
  test("acepta el data.json real del repositorio (con la fecha real de Montevideo)", () => {
    assert.deepEqual(validateText(REAL_TEXT, { today: todayInMontevideo() }), []);
  });
  test("acepta una actualización normal respecto de la versión anterior", () => {
    const next = good();
    next.asOf = "2026-12-18";
    next.doomsday.total = 210.4;
    assert.deepEqual(check(next, { today: "2026-12-18", prevText: GOOD_TEXT }), []);
  });
  test("acepta opening.kind = actual", () => {
    const d = good();
    d.opening.kind = "actual";
    assert.deepEqual(check(d), []);
  });
});

describe("rechazos exigidos", () => {
  test("total que baja respecto de la versión anterior", () => {
    const d = good();
    d.doomsday.total = 120.0;
    d.doomsday.breakdown = [];
    const errors = check(d, { prevText: GOOD_TEXT });
    assert.ok(has(errors, /bajó/), errors.join("\n"));
  });
  test("fecha futura", () => {
    const d = good();
    d.asOf = "2026-12-18";
    const errors = check(d, { today: TODAY });
    assert.ok(has(errors, /fecha futura/), errors.join("\n"));
  });
  test("HTML en un texto", () => {
    const d = good();
    d.top2026[1].name = '<img src=x onerror="alert(1)">';
    const errors = check(d);
    assert.ok(has(errors, /top2026\[1\]\.name: no puede contener < ni >/), errors.join("\n"));
  });
  test("dominio no permitido", () => {
    const d = good();
    d.sources[0].url = "https://evil.example.com/variety";
    const errors = check(d);
    assert.ok(has(errors, /sources\[0\]\.url: debe ser https y de un dominio permitido/), errors.join("\n"));
  });
  test("campo faltante", () => {
    const d = good();
    delete d.opening.officialDate;
    const errors = check(d);
    assert.ok(has(errors, /opening: falta el campo "officialDate"/), errors.join("\n"));
  });
});

describe("otros rechazos", () => {
  test("total que sube más de 3 veces de un día al otro", () => {
    const d = good();
    d.asOf = "2026-12-18";
    d.doomsday.total = 135.9 * 3 + 1;
    const errors = check(d, { today: "2026-12-18", prevText: GOOD_TEXT });
    assert.ok(has(errors, /más de 3 veces/), errors.join("\n"));
  });
  test("asOf que retrocede", () => {
    const d = good();
    d.asOf = "2026-12-16";
    d.doomsday.breakdown[0].date = "2026-12-16";
    assert.ok(has(check(d, { prevText: GOOD_TEXT }), /asOf retrocedió/));
  });
  test("número negativo", () => {
    const d = good();
    d.scenarios.low = -1;
    assert.ok(has(check(d), /scenarios\.low: no puede ser negativo/));
  });
  test("número fuera de rango", () => {
    const d = good();
    d.record.total = 99999;
    assert.ok(has(check(d), /record\.total: fuera de rango/));
  });
  test("tipo incorrecto", () => {
    const d = good();
    d.doomsday.total = "135.9";
    assert.ok(has(check(d), /doomsday\.total: debe ser un número finito/));
  });
  test("texto de más de 120 caracteres", () => {
    const d = good();
    d.scenarios.note = "x".repeat(121);
    assert.ok(has(check(d), /scenarios\.note: supera 120 caracteres/));
  });
  test("caracteres de control o de dirección bidi en un texto", () => {
    for (const bad of ["Spider\u202eMan", "Toy\u0000Story", "Mi\u2066chael"]) {
      const d = good();
      d.top2026[2].name = bad;
      assert.ok(has(check(d), /top2026\[2\]\.name: contiene caracteres de control/), JSON.stringify(bad));
    }
  });
  test("campo desconocido", () => {
    const d = good();
    d.leader.poster = "x";
    assert.ok(has(check(d), /leader: campo no permitido "poster"/));
  });
  test("URL http y dominios parecidos", () => {
    for (const url of ["http://variety.com/x", "https://variety.com.evil.com/x", "https://evilvariety.com/x", "https://user:pw@variety.com/x", "javascript:alert(1)"]) {
      const d = good();
      d.sources[0].url = url;
      assert.ok(has(check(d), /sources\[0\]\.url/), url);
    }
  });
  test("archivo de más de 20 KB", () => {
    const text = GOOD_TEXT + " ".repeat(21 * 1024);
    assert.ok(has(validateText(text, { today: TODAY }), /pesa \d+ bytes/));
  });
  test("JSON inválido", () => {
    assert.ok(has(validateText("{ nope", { today: TODAY }), /no es JSON válido/));
  });
  test("reglas puras", () => {
    assert.deepEqual(checkAgainstPrevious({ doomsday: { total: 2 } }, { doomsday: { total: 1 } }), []);
    assert.deepEqual(checkNotFuture("2026-12-17", "2026-12-17"), []);
    assert.deepEqual(checkDataCommit("data: Variety", ["data/data.json"]), []);
    assert.deepEqual(checkDataCommit("fix: estilos", ["assets/styles.css", "data/data.json"]), []);
  });
});

describe("commit \"data:\" en un repositorio git real (temporal)", () => {
  let dir;
  const g = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  before(() => {
    dir = mkdtempSync(join(tmpdir(), "doomsday-validate-"));
    mkdirSync(join(dir, "data"));
    g("init", "-q");
    g("config", "user.name", "Test");
    g("config", "user.email", "test@example.invalid");
    writeFileSync(join(dir, "data", "data.json"), GOOD_TEXT);
    writeFileSync(join(dir, "README.md"), "inicial\n");
    g("add", ".");
    g("commit", "-q", "-m", "chore: inicial");
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  test("rechaza un commit \"data:\" que toca otros archivos", () => {
    const d = good();
    d.doomsday.total = 150.0;
    writeFileSync(join(dir, "data", "data.json"), JSON.stringify(d, null, 2));
    writeFileSync(join(dir, "README.md"), "modificado\n");
    g("add", ".");
    g("commit", "-q", "-m", "data: actualización (fuente: Variety)");
    const { errors } = run({ root: dir, today: TODAY });
    assert.ok(has(errors, /el commit "data:" modifica otros archivos: README\.md/), errors.join("\n"));
  });

  test("acepta un commit \"data:\" que solo toca data/data.json y compara con HEAD~1", () => {
    const d = good();
    d.doomsday.total = 160.0;
    writeFileSync(join(dir, "data", "data.json"), JSON.stringify(d, null, 2));
    g("add", ".");
    g("commit", "-q", "-m", "data: actualización (fuente: Variety)");
    const r = run({ root: dir, today: TODAY });
    assert.deepEqual(r.errors, []);
    assert.equal(r.prevRef, "HEAD~1");
  });

  test("antes de commitear compara contra HEAD y detecta la baja", () => {
    const d = good();
    d.doomsday.total = 140.0;
    writeFileSync(join(dir, "data", "data.json"), JSON.stringify(d, null, 2));
    const r = run({ root: dir, today: TODAY });
    assert.equal(r.prevRef, "HEAD");
    assert.ok(has(r.errors, /bajó: 160 → 140/), r.errors.join("\n"));
  });
});

describe("todos los commits del push o PR (rango base..head)", () => {
  let dir;
  const sha = {};
  const g = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const writeData = (total) => {
    const d = good();
    d.doomsday.total = total;
    writeFileSync(join(dir, "data", "data.json"), JSON.stringify(d, null, 2));
  };
  before(() => {
    dir = mkdtempSync(join(tmpdir(), "doomsday-range-"));
    mkdirSync(join(dir, "data"));
    g("init", "-q", "-b", "main");
    g("config", "user.name", "Test");
    g("config", "user.email", "test@example.invalid");
    writeData(135.9);
    writeFileSync(join(dir, "README.md"), "inicial\n");
    g("add", ".");
    g("commit", "-q", "-m", "chore: inicial");
    sha.base = g("rev-parse", "HEAD");
    // rama desviada (como main que avanzó mientras se trabajaba en un PR)
    g("checkout", "-q", "-b", "otra");
    writeFileSync(join(dir, "OTRA.md"), "x\n");
    g("add", ".");
    g("commit", "-q", "-m", "chore: otra rama");
    sha.otra = g("rev-parse", "HEAD");
    g("checkout", "-q", "main");
    // commit intermedio "data:" que toca otro archivo
    writeData(150);
    writeFileSync(join(dir, "README.md"), "modificado\n");
    g("add", ".");
    g("commit", "-q", "-m", "data: intermedio (fuente: Variety)");
    sha.mid = g("rev-parse", "HEAD");
    // último commit "data:" correcto
    writeData(160);
    g("add", ".");
    g("commit", "-q", "-m", "data: final (fuente: Variety)");
    sha.head = g("rev-parse", "HEAD");
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  test("sin rango solo se revisa el último commit (el intermedio pasaría)", () => {
    const r = run({ root: dir, today: TODAY });
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.checked, ["HEAD"]);
  });
  test("con el rango del push detecta el commit \"data:\" intermedio que toca otros archivos", () => {
    const r = run({ root: dir, today: TODAY, range: { base: sha.base, head: sha.head } });
    assert.equal(r.checked.length, 2);
    assert.ok(has(r.errors, new RegExp(`${sha.mid.slice(0, 7)} "data: intermedio.*modifica otros archivos: README\\.md`)), r.errors.join("\n"));
  });
  test("si la base no es ancestro (PR con main adelantado) usa el ancestro común", () => {
    const r = run({ root: dir, today: TODAY, range: { base: sha.otra, head: sha.head } });
    assert.equal(r.checked.length, 2);
    assert.ok(has(r.errors, /data: intermedio/), r.errors.join("\n"));
  });
  test("rango inválido (rama nueva, SHA en ceros) vuelve al último commit con aviso", () => {
    const r = run({ root: dir, today: TODAY, range: { base: "0".repeat(40), head: sha.head } });
    assert.deepEqual(r.checked, ["HEAD"]);
    assert.ok(r.warnings.some((w) => /no se pudo usar el rango/.test(w)), r.warnings.join("\n"));
  });
});
