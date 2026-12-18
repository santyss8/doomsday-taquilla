// Tests del módulo compartido (formato uruguayo, fechas, URLs).
import { test } from "node:test";
import assert from "node:assert/strict";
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
