// Tests del módulo compartido (formato uruguayo, fechas, URLs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { formatUSD, formatInt, formatPct, formatAmount, isAllowedUrl, isValidDate, todayInMontevideo } from "../assets/core.js";

const sp = (s) => s.replace(/ /g, " ");

test("montos con formato uruguayo", () => {
  assert.equal(sp(formatUSD(135.9)), "US$ 135,9 M");
  assert.equal(sp(formatUSD(2539.8)), "US$ 2.540 M");
  assert.equal(sp(formatUSD(2925.5)), "US$ 2.926 M");
  assert.equal(sp(formatUSD(34.6)), "US$ 34,6 M");
  assert.equal(sp(formatUSD(999.96)), "US$ 1.000 M");
  assert.equal(formatAmount(1013.3), "1.013");
  assert.equal(formatInt(3413), "3.413");
  assert.equal(formatInt(500), "500");
  assert.equal(sp(formatPct((135.9 / 2539.8) * 100)), "5,4 %");
});

test("fechas", () => {
  assert.ok(isValidDate("2026-12-17"));
  assert.ok(!isValidDate("2026-02-30"));
  assert.ok(!isValidDate("17/12/2026"));
  assert.ok(!isValidDate(20261217));
  // 02:30 UTC del 18/12 todavía es 17/12 en Montevideo (UTC−3)
  assert.equal(todayInMontevideo(new Date("2026-12-18T02:30:00Z")), "2026-12-17");
  assert.equal(todayInMontevideo(new Date("2026-12-18T03:30:00Z")), "2026-12-18");
});

test("el código y los datos no contienen caracteres invisibles ni de dirección bidi", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const files = ["index.html", "assets/app.js", "assets/core.js", "assets/styles.css", "data/data.json",
    "scripts/validate.mjs", "scripts/validate.test.mjs", "scripts/core.test.mjs", "scripts/extract-fonts.mjs",
    ".github/workflows/validate.yml", ".github/workflows/pages.yml", "CLAUDE.md"];
  const invisible = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\u00ad\ufeff]/;
  for (const f of files) {
    readFileSync(join(root, f), "utf8").split("\n").forEach((line, i) => {
      assert.ok(!invisible.test(line), `${f}:${i + 1} tiene un carácter invisible`);
    });
  }
});

test("lista de dominios permitidos", () => {
  assert.ok(isAllowedUrl("https://variety.com/2026/film/"));
  assert.ok(isAllowedUrl("https://www.screendaily.com/news/x"));
  assert.ok(!isAllowedUrl("http://variety.com/"));
  assert.ok(!isAllowedUrl("https://variety.com.evil.com/"));
  assert.ok(!isAllowedUrl("https://evilvariety.com/"));
  assert.ok(!isAllowedUrl("https://variety.com:8443/"));
  assert.ok(!isAllowedUrl("data:text/html,hola"));
  assert.ok(!isAllowedUrl("no es una url"));
});
