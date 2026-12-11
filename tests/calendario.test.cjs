"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");

const context = vm.createContext({ window: {} });
vm.runInContext(readFileSync(resolve(__dirname, "..", "js/calendario.js"), "utf8"), context);
const K = context.window.Calendario;
const dia = (a, m, d) => new Date(a, m - 1, d, 12);

test("plazos de publicación", () => {
  // Noviembre de 2026 termina en lunes 30: 5 días hábiles después es el lunes 7 de diciembre.
  assert.equal(K.plazo("sepe", "2026-11"), "2026-12-07");
  assert.equal(K.plazo("municipal", "2026-11"), "2026-12-20");
  assert.equal(K.plazo("epa", "2026T3"), "2026-10-31");
  assert.equal(K.plazo("epa", "2026T4"), "2027-01-31");
  assert.equal(K.cerrado("sepe", dia(2027, 1, 3)), "2026-12");
  assert.equal(K.cerrado("epa", dia(2027, 1, 3)), "2026T4");
});

test("estado: normal mientras no vence el plazo y retraso después", () => {
  const e1 = K.estado("sepe", "2026-10", dia(2026, 12, 1));
  assert.equal(e1.tipo, "pendiente");
  assert.equal(e1.falta, "2026-11");
  assert.match(K.texto(e1), /^Normal: noviembre de 2026 aún no está publicado/);
  assert.equal(K.estado("sepe", "2026-10", dia(2026, 12, 8)).tipo, "retraso");
  assert.equal(K.estado("sepe", "2026-11", dia(2026, 12, 8)).tipo, "al-dia");
  // Si falta también el mes anterior, es un retraso aunque el último mes aún no haya vencido.
  const e2 = K.estado("sepe", "2026-09", dia(2026, 12, 1));
  assert.equal(e2.tipo, "retraso");
  assert.equal(e2.falta, "2026-10");
  assert.equal(K.estado("municipal", "2026-10", dia(2026, 12, 15)).tipo, "pendiente");
  assert.equal(K.estado("regimenMunicipal", "2026-10", dia(2026, 12, 11)).tipo, "pendiente");
  assert.equal(K.estado("regimenMunicipal", "2026-10", dia(2026, 12, 21)).tipo, "retraso");
  assert.equal(K.estado("epa", "2026T3", dia(2027, 1, 20)).tipo, "pendiente");
  assert.equal(K.estado("epa", "2026T2", dia(2026, 12, 1)).tipo, "retraso");
  assert.equal(K.aunNoPublicado("sepe", "2026-11", dia(2026, 12, 2)), true);
  assert.equal(K.aunNoPublicado("sepe", "2026-10", dia(2026, 12, 2)), false);
});

test("control del Excel: «Sí · …» cuenta como listo", () => {
  const ctx = vm.createContext({ window: {} });
  vm.runInContext(readFileSync(resolve(__dirname, "..", "actualizador/estado-excel.js"), "utf8"), ctx);
  const control = { pendientes: [] };
  const leer = ctx.window.EstadoExcel.lector(control, celdas => i => celdas[i]);
  leer(6, ["Paro provincial", "2026-11", 1, 0, "Aún no publicado"]);
  leer(23, ["Listo para generar la app", null, null, null, "Sí · el último mes aún no está publicado en algunas series"]);
  assert.equal(control.listo, true);
  assert.equal(control.parcial, true);
  assert.equal(control.pendientes.length, 0);
  assert.equal(control.noPublicados.length, 1);
});
