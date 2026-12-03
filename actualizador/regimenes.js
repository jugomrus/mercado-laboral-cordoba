"use strict";
window.RegimenesExcel = (() => {
  const hoja = "Afiliación por régimen";
  const cabecera = ["Código INE", "Territorio", "Periodo", "Régimen General sin Agrario ni Hogar",
    "Autónomos (RETA)", "Agrario", "Empleados de Hogar", "Total de afiliación"];
  const mensual = /^\d{4}-(0[1-9]|1[0-2])$/;
  function recuento(valor) {
    if (/^\d+$/.test(valor)) {
      const entero = Number(valor);
      if (Number.isSafeInteger(entero)) return entero;
    }
    const cota = String(valor).replace(/^>=/, "≥").replace(/[.\s]/g, "");
    if (/^(?:<5|[>≥]\d+)$/.test(cota)) return cota;
    throw Error("Cifra de afiliación por régimen no válida: «" + valor + "».");
  }
  function lector(series, extraer) {
    const claves = new Set();
    return (fila, celdas) => {
      if (fila < 5) return;
      const lugar = hoja + ", fila " + fila;
      const leer = extraer(celdas, lugar);
      if (fila === 5) {
        if (cabecera.some((nombre, i) => leer(i) !== nombre && !(nombre === "Agrario" && leer(i) === "Sistema Especial Agrario"))) throw Error(lugar + ": cabecera inesperada.");
        return;
      }
      const [codigo, nombre, periodo, ...cifras] = cabecera.map((_, i) => leer(i));
      if (![codigo, nombre, periodo, ...cifras].some(Boolean)) return;
      if (!(codigo === "provincia" || /^14\d{3}$/.test(codigo)) || !nombre || !mensual.test(periodo))
        throw Error(lugar + ": territorio o periodo no válido.");
      const clave = codigo + "|" + periodo;
      if (claves.has(clave)) throw Error(lugar + ": territorio y periodo repetidos.");
      claves.add(clave);
      (series[codigo] ??= []).push([periodo, ...cifras.map(recuento)]);
    };
  }
  function fusionar(anterior, nuevo) {
    return Object.fromEntries([...new Set([...Object.keys(anterior), ...Object.keys(nuevo)])].sort().map(codigo => {
      const meses = new Map([...(anterior[codigo] ?? []), ...(nuevo[codigo] ?? [])].map(fila => [fila[0], fila]));
      return [codigo, [...meses.values()].sort((a, b) => a[0].localeCompare(b[0]))];
    }));
  }
  function codigo(series) {
    const filas = Object.entries(series).map(([c, f]) => JSON.stringify(c) + ":" + JSON.stringify(f));
    return "window.AFILIACION_REGIMENES = {\n" + filas.join(",\n") + "\n};\n";
  }
  return { hoja, recuento, lector, fusionar, codigo };
})();
