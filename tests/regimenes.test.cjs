"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");

const context = vm.createContext({ window: {} });
for (const archivo of ["js/valores.js", "js/carga.js", "datos/datos.js", "js/modelo.js", "js/comparaciones.js",
  "datos/afiliacion-regimenes.js", "js/regimenes.js"]) {
  vm.runInContext(readFileSync(resolve(__dirname, "..", archivo), "utf8"), context);
}
const R = context.window.RegimenesVista;
const fila = (csv, regimen) => csv.find(f => f[2] === regimen);

test("afiliación por régimen: máximo histórico y del mismo mes dentro del tramo comparable", () => {
  R.seleccionar("2011-05");
  const html = R.mostrar("provincia");
  assert.match(html, /Máximo histórico/);
  assert.match(html, /Máximo del mismo mes/);
  const csv = R.csv();
  const reta = fila(csv, "Autónomos (RETA)");
  assert.equal(reta.at(-1), "2008-01");
  assert.ok(reta[9] >= "2008-01", "el máximo del RETA no puede ser anterior al cambio de 2008");
  const total = fila(csv, "Total de afiliación");
  assert.equal(total.at(-1), "2003-01");
  // El máximo del mismo mes es siempre un mes de mayo y no supera al máximo histórico.
  for (const f of csv.slice(1)) {
    assert.equal(f[13].slice(5), "05");
    assert.ok(Number(f[12]) <= Number(f[8]));
    assert.ok(f[9] <= "2011-05" && f[13] <= "2011-05");
  }
  R.seleccionar("");
});

test("afiliación por régimen: el selector de mes omite los meses sin fichero y depende del territorio", () => {
  R.seleccionar("2009-06");
  const html = R.mostrar("provincia");
  assert.doesNotMatch(html, /value="2009-06"/);
  // Último mes con fichero de regímenes (avanza con cada actualización automática de los datos).
  assert.equal(R.periodo(), context.window.AFILIACION_REGIMENES.provincia.at(-1)[0]);
  const nuevo = R.mostrar("14901");
  const primero = context.window.AFILIACION_REGIMENES["14901"][0][0];
  assert.doesNotMatch(nuevo, new RegExp('value="' + context.window.Modelo.mesAnterior(primero, 1) + '"'));
  R.seleccionar("");
});
