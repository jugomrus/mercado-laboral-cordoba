"use strict";
window.PadronExcel = (() => {
  function leer(texto, separador, nombres) {
    const F = window.FuentesMercado;
    const [cabecera, ...filas] = F.csv(texto, separador);
    const [municipio, sexo, periodo, total] = F.columnas(cabecera ?? [], ["Municipios", "Sexo", "Periodo", "Total"]);
    const grupos = new Map();
    for (const fila of filas) {
      const codigo = String(fila[municipio] ?? "").match(/^14\d{3}(?=\s|$)/)?.[0];
      if (!Object.hasOwn(nombres, codigo) || F.normal(fila[sexo]) !== "TOTAL") continue;
      const ano = Number(fila[periodo]);
      if (!/^(19|20)\d{2}$/.test(fila[periodo] ?? "")) throw Error("El CSV del Padrón contiene un año no válido.");
      const municipios = grupos.get(ano) ?? new Map();
      if (!fila[total]) continue;
      if (municipios.has(codigo)) throw Error("El CSV del Padrón repite el municipio " + codigo + " en " + ano + ".");
      municipios.set(codigo, F.cifra(fila[total]));
      grupos.set(ano, municipios);
    }
    const ano = Math.max(...grupos.keys());
    const municipios = Object.fromEntries(grupos.get(ano) ?? []);
    if (!valido({ ano, municipios }, nombres))
      throw Error("El Padrón debe incluir la población total de los 77 municipios de Córdoba en el último año del CSV.");
    return { ano, municipios };
  }

  function valido(padron, nombres) {
    return Number.isInteger(padron?.ano) && padron.ano >= 1996 && padron.municipios &&
      Object.keys(nombres).length === 77 && Object.keys(padron.municipios).length === 77 &&
      Object.keys(nombres).every(c => Number.isSafeInteger(padron.municipios[c]) && padron.municipios[c] > 0);
  }

  function elegir(instalado, nuevo, nombres) {
    if (valido(nuevo, nombres) && (!valido(instalado, nombres) || nuevo.ano >= instalado.ano)) return nuevo;
    return valido(instalado, nombres) ? instalado : null;
  }

  function codigo(padron) {
    return "window.PADRON_INE = " + JSON.stringify(padron) + ";\n";
  }
  return { leer, elegir, codigo };
})();
