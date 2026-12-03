"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, readdirSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");

// Compila todos los scripts del visor y del actualizador para detectar errores
// de sintaxis o declaraciones duplicadas en archivos que las demás pruebas no cargan.
const carpetas = ["js", "actualizador"];

for (const carpeta of carpetas) {
  const ruta = resolve(__dirname, "..", carpeta);
  for (const archivo of readdirSync(ruta).filter(nombre => nombre.endsWith(".js")).sort()) {
    test("se compila " + carpeta + "/" + archivo, () => {
      assert.doesNotThrow(() => new vm.Script(readFileSync(resolve(ruta, archivo), "utf8"), { filename: archivo }));
    });
  }
}
