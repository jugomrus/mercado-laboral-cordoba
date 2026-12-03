"use strict";
window.Poblacion = (() => {
  const datos = window.POBLACION_INE;
  const grupos = window.POBLACION_GRUPOS;
  const tramos = { T:"16 a 64 años", U25:"16 a 24 años", "25-29":"25 a 29 años",
    "25-44":"25 a 44 años", "30-44":"30 a 44 años", "45+":"45 años o más" };
  const anos = Object.keys(datos ?? {}).sort().reverse();
  function consultar(codigo, periodo, paro) {
    const ano = anos.find(ano => ano <= periodo.slice(0, 4));
    const habitantes = datos?.[ano]?.[codigo];
    return { ano, habitantes, paro };
  }
  function porGrupo(codigo, periodo, paro, sexo, edad) {
    if (sexo === "T" && edad === "T") return consultar(codigo, periodo, paro);
    const ano = anos.find(ano => ano <= periodo.slice(0, 4) && grupos?.[ano]?.[codigo]?.[edad]);
    const pareja = grupos?.[ano]?.[codigo]?.[edad];
    const habitantes = pareja ? sexo === "H" ? pareja[0] : sexo === "M" ? pareja[1] : pareja[0] + pareja[1] : null;
    return { ano, habitantes, paro };
  }
  function formato(info, csv = false) {
    if (!info.habitantes) return csv ? "" : "—";
    return window.Valores.formato(info.paro, 0, { divisor: info.habitantes, csv });
  }
  return { consultar, porGrupo, formato, tramo: edad => tramos[edad], disponible: anos.length > 0, primerAno: anos.at(-1) };
})();
