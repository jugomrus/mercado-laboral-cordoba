"use strict";
window.CargaMercado = (() => {
  const periodoValido = p => /^\d{4}(?:-(?:0[1-9]|1[0-2])|T[1-4])$/.test(p);
  const edadValida = edad => /^(?:T|U25|25-29|30-44|25-44|45\+|16-19|20-24|30-39|30-34|35-39|40-44|45-49|50-54|55-59|60-64|65\+)$/.test(edad);
  const mes = p => p.replace(/T([1-4])$/, (_, t) => "-" + String(t * 3).padStart(2, "0"));
  const fechaValida = fecha => /^\d{4}-\d{2}-\d{2}$/.test(fecha) &&
    Number.isFinite(Date.parse(fecha)) && new Date(fecha + "T00:00:00Z").toISOString().slice(0, 10) === fecha;
  function resumenGeneral(nombres, series) {
    let filas = 0, periodo = "";
    for (const serie of Object.values(series)) {
      filas += serie.length;
      for (const [p] of serie) if (mes(p) > periodo) periodo = mes(p);
    }
    return { municipios: Object.keys(nombres).length, filas, periodo };
  }
  function general(datos, { antiguo = false } = {}) {
    if (!datos?.series || !datos.nombres || !fechaValida(datos.fecha) || (antiguo ? Object.hasOwn(datos, "carga") : !datos.carga?.id)) return false;
    const codigos = Object.keys(datos.nombres);
    if (!codigos.length || Object.keys(datos.series).length !== codigos.length + 1) return false;
    const validas = ["provincia", ...codigos].every(codigo => {
      const filas = datos.series[codigo];
      if (!Array.isArray(filas) || !filas.length) return false;
      const vistos = new Set();
      return filas.every(fila => {
        if (!Array.isArray(fila) || !periodoValido(fila[0]) || vistos.has(fila[0]) ||
            fila.length !== (codigo === "provincia" ? 6 : 4) ||
            !fila.slice(1).every(v => v == null || window.Valores.analizar(v)?.min >= 0)) return false;
        vistos.add(fila[0]);
        return true;
      });
    });
    if (!validas || antiguo) return validas;
    const resumen = resumenGeneral(datos.nombres, datos.series);
    return Object.keys(resumen).every(key => resumen[key] === datos.carga[key]);
  }
  function recorrer(datos, transformar) {
    const map = (obj, fn) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, fn(v, k)]));
    return map(datos, (indicadores, codigo) => {
      if (!/^(provincia|14\d{3})$/.test(codigo)) throw Error("Territorio no válido: " + codigo);
      return map(indicadores, (sexos, indicador) => {
        if (!["paro", "contratos", "indefinidos", "temporales", "afiliacion", "tasa", "ocupacion"].includes(indicador))
          throw Error("Indicador no válido: " + indicador);
        return map(sexos, (edades, sexo) => {
          if (!["T", "H", "M"].includes(sexo)) throw Error("Código de sexo no válido: " + sexo);
          return map(edades, (serie, edad) => {
            if (!edadValida(edad)) throw Error("Tramo de edad no válido: " + edad);
            return transformar(serie);
          });
        });
      });
    });
  }
  function resumenDemografia(datos) {
    let filas = 0, periodo = "";
    recorrer(datos, serie => {
      for (const [p, v] of Object.entries(serie)) {
        if (!periodoValido(p) || !(window.Valores.analizar(v)?.min >= 0)) throw Error("Observación demográfica no válida: " + p);
        filas++;
        if (mes(p) > periodo) periodo = mes(p);
      }
    });
    if (!filas) throw Error("No hay observaciones de sexo y edad.");
    return { filas, periodo };
  }
  async function comprimir(datos, id) {
    const resumen = resumenDemografia(datos), periodos = [], indices = new Map();
    const series = recorrer(datos, serie => {
      const claves = Object.keys(serie).sort(), key = claves.join(",");
      if (!indices.has(key)) {
        indices.set(key, periodos.length);
        periodos.push(claves);
      }
      return [indices.get(key), ...claves.map(p => serie[p])];
    });
    const gzip = new Blob([JSON.stringify([periodos, series])]).stream().pipeThrough(new CompressionStream("gzip"));
    const bytes = new Uint8Array(await new Response(gzip).arrayBuffer()), bloques = [];
    for (let i = 0; i < bytes.length; i += 16384) bloques.push(String.fromCharCode(...bytes.subarray(i, i + 16384)));
    return "window.DATOS_DEMOGRAFIA = " + JSON.stringify({ id, ...resumen, formato: 1, gzip: btoa(bloques.join("")) }) + ";\n";
  }
  async function descomprimir(paquete) {
    if (!paquete?.id || paquete.formato !== 1 || !paquete.gzip) throw Error("El archivo de desgloses está incompleto.");
    const bytes = Uint8Array.from(atob(paquete.gzip), c => c.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    const [periodos, series] = await new Response(stream).json();
    const datos = recorrer(series, ([indice, ...valores]) => {
      const claves = periodos[indice];
      if (!Array.isArray(claves) || claves.length !== valores.length) throw Error("Serie demográfica incompleta.");
      return Object.fromEntries(claves.map((p, i) => [p, valores[i]]));
    });
    const { filas, periodo } = resumenDemografia(datos);
    if (filas !== paquete.filas || periodo !== paquete.periodo) throw Error("El desglose está incompleto.");
    return datos;
  }
  async function leerPaquete() {
    const script = document.createElement("script");
    script.src = "datos/datos-demografia.js";
    try {
      await new Promise((resolve, reject) => {
        script.onload = resolve;
        script.onerror = () => reject(Error("No se encuentra datos/datos-demografia.js."));
        document.head.append(script);
      });
      if (!window.DATOS_DEMOGRAFIA?.gzip) throw Error("El archivo de desgloses está incompleto.");
      return window.DATOS_DEMOGRAFIA;
    } finally {
      script.remove();
    }
  }
  return { general, edadValida, resumenGeneral, resumenDemografia, comprimir, descomprimir, leerPaquete, fechaValida };
})();
