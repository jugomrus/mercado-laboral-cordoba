"use strict";
window.Modelo = (() => {
  if (!window.CargaMercado.general(window.MERCADO)) return null;
  const { nombres, series } = window.MERCADO;
  const municipios = Object.entries(nombres).sort((a, b) => a[1].localeCompare(b[1], "es"));
  const etiquetas = ["Paro registrado", "Contratos registrados", "Afiliación", "EPA · Tasa de paro", "EPA · Ocupación"];
  const V = window.Valores;
  const { esNumero } = V;
  const indices = Object.fromEntries(Object.entries(series).map(([k, rows]) => [k, new Map(rows.map(row => [row[0], row]))]));
  function nombre(territorio) {
    return territorio === "provincia" ? "Provincia de Córdoba" : nombres[territorio];
  }
  function indicador(territorio, id) {
    return id === 2 ? (territorio === "provincia" ? "Afiliación media mensual" : "Afiliación a fin de mes") : etiquetas[id];
  }
  const mensual = p => p.replace(/T([1-4])$/, (_, t) => "-" + String(t * 3).padStart(2, "0"));
  function mesAnterior(p, n) {
    if (p.includes("T")) {
      const idx = Number(p.slice(0, 4))*4 + Number(p.slice(-1)) - 1 - n;
      return Math.floor(idx / 4) + "T" + (idx % 4 + 1);
    }
    const idx = Number(p.slice(0, 4))*12 + Number(p.slice(-2)) - 1 - n;
    return Math.floor(idx / 12) + "-" + String(idx % 12 + 1).padStart(2, "0");
  }
  const formato = (value, metric, delta = false) => V.formato(value, metric, { delta });
  const datos = (territorio, metric) => series[territorio]
    .filter(r => r[metric + 1] != null).map(r => [r[0], r[metric + 1]]).sort((a,b) => a[0].localeCompare(b[0]));
  const valor = (territorio, metric, p) => indices[territorio]?.get(p)?.[metric + 1] ?? null;
  const esMinimo = metric => metric === 0 || metric === 3;
  function extremo(rows, min, estimar = false) {
    const conocidos = rows.map(([p, v]) => [p, v, V.analizar(v)]).filter(([, , rango]) => rango);
    if (!conocidos.length) return null;
    const mejor = conocidos.reduce((a, b) => {
      const x = min ? a[2].max : a[2].min, y = min ? b[2].max : b[2].min;
      return (min ? y < x : y > x) || (x === y && b[0] < a[0]) ? b : a;
    });
    const umbral = min ? mejor[2].max : mejor[2].min;
    const incierto = conocidos.some(row => {
      if (row === mejor) return false;
      const posible = min ? row[2].min : row[2].max;
      return (min ? posible < umbral : posible > umbral) || (posible === umbral && row[0] < mejor[0]);
    });
    if (!incierto) return mejor.slice(0, 2);
    if (!estimar) return null;
    const [periodo, valor] = conocidos.reduce((a, b) => {
      const x = V.estimacion(a[2]), y = V.estimacion(b[2]);
      return y > x || (y === x && b[0] < a[0]) ? b : a;
    });
    return [periodo, valor, true];
  }
  const afiliacionMunicipal = (territorio, metric) => territorio !== "provincia" && metric === 2;
  function estadisticas(filas, metric, p, territorio = "provincia") {
    const municipal = afiliacionMunicipal(territorio, metric);
    const datosPorPeriodo = filas instanceof Map ? filas : new Map(filas);
    const dato = datosPorPeriodo.get(p) ?? null;
    const historico = [...datosPorPeriodo].filter(([periodo]) => periodo <= p);
    const maximo = extremo(historico, false, municipal);
    const minimo = esMinimo(metric);
    function comparar(pasos) {
      const base = datosPorPeriodo.get(mesAnterior(p, pasos)) ?? null;
      return V.variacion(dato, base, municipal);
    }
    function distancia(record) {
      const datoRecord = record?.[1];
      const eleccionEstimada = record?.[2] === true;
      if (record?.[0] === p) {
        return { record, distancia: 0, porcentaje: V.analizar(datoRecord).min > 0 ? 0 : null, aproximada: eleccionEstimada };
      }
      const diferencia = V.variacion(dato, datoRecord, municipal);
      const absoluta = cota => !cota ? null : cota.min >= 0 ? cota : { min: -cota.max, max: -cota.min };
      return {
        record, distancia: diferencia.cambio === null ? null : Math.abs(diferencia.cambio),
        porcentaje: diferencia.porcentaje === null ? null : Math.abs(diferencia.porcentaje),
        cota: absoluta(diferencia.cota), cotaPorcentaje: absoluta(diferencia.cotaPorcentaje),
        noCalculable: diferencia.noCalculable, aproximada: eleccionEstimada || diferencia.aproximada
      };
    }
    return {
      municipal, dato, anterior: comparar(1), interanual: comparar(metric >= 3 ? 4 : 12), maximo,
      general: distancia(minimo ? extremo(historico, true) : maximo),
      estacional: distancia(extremo(historico.filter(([periodo]) => periodo.slice(4) === p.slice(4)), minimo, municipal))
    };
  }
  function calcular(territorio, metric, p) {
    const actual = valor(territorio, metric, p);
    return [actual, ...[1, metric >= 3 ? 4 : 12].map(n =>
      V.variacion(actual, valor(territorio, metric, mesAnterior(p, n)), afiliacionMunicipal(territorio, metric)))];
  }
  function fecha(p) {
    if (!p) return "—";
    return p.includes("T") ? p.slice(-1)+"T "+p.slice(0,4) :
      new Intl.DateTimeFormat("es-ES", { month:"short",year:"numeric",timeZone:"UTC" }).format(new Date(p+"-01T00:00:00Z"));
  }
  const normal = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
  return {municipios,nombre,indicador,mensual,mesAnterior,esNumero,esMinimo,formato,
    datos,valor,calcular,estadisticas,afiliacionMunicipal,fecha,normal};
})();
