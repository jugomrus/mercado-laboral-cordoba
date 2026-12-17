"use strict";
window.Comparaciones = (() => {
  const M = window.Modelo;
  const V = window.Valores;
  const { escape } = V;
  // Textos del glosario. La leyenda de cada vista solo incluye los símbolos que aparecen en pantalla.
  const textos = {
    estimacion: "<b>≈</b> cifra estimada. La Seguridad Social no publica la afiliación exacta de algunos municipios pequeños y se usa una aproximación. Las variaciones y los récords con ≈ son orientativos.",
    limite: "Algunas cifras no se publican exactas para proteger el secreto estadístico: <b>≥ 100</b> significa «100 o más», <b>&lt;5</b> «menos de 5» y <b>5–9</b> «entre 5 y 9».",
    noCalculable: "<b>No calculable</b>: con cifras no exactas no se puede saber si el dato sube o baja.",
    guion: "<b>—</b> sin dato o sin un periodo con el que comparar.",
    grafico: "En los gráficos, las cifras no exactas se señalan con un marcador distinto."
  };
  const nota = [textos.limite, textos.noCalculable, textos.guion].join(" ");
  const notaAfiliacion = textos.estimacion;
  // Recibe el HTML o el texto de los valores mostrados (sin cabeceras ni notas).
  function leyenda(contenido, { grafico = false } = {}) {
    const texto = String(contenido ?? "").replace(/<[^>]*>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    const limite = /[≥≤<]\s?[+\-−]?\d|\d–\d|\d\s?%?\s?a\s[+\-−]?\d/.test(texto);
    const partes = [
      texto.includes("≈") && textos.estimacion,
      limite && textos.limite,
      /no calculable/i.test(texto) && textos.noCalculable,
      /(^|\s)—(\s|$)/.test(texto) && textos.guion,
      grafico && (limite || texto.includes("≈")) && textos.grafico
    ].filter(Boolean);
    return partes.length ? '<p class="body-note leyenda">' + partes.join(" ") + "</p>" : "";
  }
  const nombres = metric => ({
    anterior: metric >= 3 ? "Trimestre anterior" : "Mes anterior",
    interanual: "Mismo periodo del año anterior",
    estacional: (M.esMinimo(metric) ? "Mínimo" : "Máximo") + (metric >= 3 ? " del mismo trimestre" : " del mismo mes"),
    general: M.esMinimo(metric) ? "Mínimo histórico" : "Máximo histórico"
  });
  function columnas(metric) {
    const nombre = nombres(metric);
    return [
      ["dato", "Dato", "dato"],
      ["anterior", nombre.anterior, "cambio"],
      ["interanual", nombre.interanual, "cambio"],
      ...(M.esMinimo(metric) ? [["maximo", "Máximo histórico", "maximo"]] : []),
      ["general", nombre.general, "record"],
      ["estacional", nombre.estacional, "record"]
    ];
  }
  function agregarMunicipios(codigos, metric) {
    const acumulados = new Map();
    for (const codigo of codigos) {
      for (const [periodo, dato] of M.datos(codigo, metric)) {
        const rango = V.analizar(dato);
        if (!rango) continue;
        if (!acumulados.has(periodo)) acumulados.set(periodo, { min: 0, max: 0, codigos: [] });
        const total = acumulados.get(periodo);
        total.min += rango.min;
        total.max += rango.max;
        total.codigos.push(codigo);
      }
    }
    const filas = [...acumulados].map(([periodo, {min, max, codigos: presentes}]) => [periodo,
      presentes.length < codigos.length || !Number.isFinite(max) ? "≥" + min :
        min === max ? min : min + "–" + max]);
    const cobertura = new Map([...acumulados].map(([periodo, info]) => [periodo, info.codigos.length]));
    const miembros = new Map([...acumulados].map(([periodo, info]) => [periodo, info.codigos.join(",")]));
    return { filas, cobertura, miembros };
  }
  const afiliacionProvincial = () => agregarMunicipios(M.municipios.map(([codigo]) => codigo), 2);
  const { estadisticas } = M;
  function orden(info, columna) {
    const [key, , tipo] = columna;
    const valor = info[key];
    if (tipo === "cambio") return valor.porcentaje;
    const cifra = tipo === "record" ? valor.record?.[1] : tipo === "maximo" ? valor?.[1] : valor;
    const rango = V.analizar(cifra);
    return rango && info.municipal ? V.estimacion(rango) : rango?.min;
  }
  function detalle(item, metric, incluirPorcentaje, distancia = false, municipal = false) {
    if (item.noCalculable) return "no calculable";
    const opciones = { distancia, municipal, aproximada: item.aproximada };
    const cantidad = V.formatoCambio(distancia ? item.distancia : item.cambio, item.cota, metric, opciones);
    const ratio = incluirPorcentaje && M.esNumero(item.porcentaje)
      ? V.formatoCambio(item.porcentaje, item.cotaPorcentaje, metric, { ...opciones, porcentaje: true })
      : "";
    return escape(cantidad + (ratio ? " (" + ratio + ")" : ""));
  }
  const datoVisible = (dato, metric, municipal = false, aproximada = false) => escape(V.formato(dato, metric, { municipal, aproximada }));
  const cambioVisible = (item, metric, incluirPorcentaje = false, municipal = false) => detalle(item, metric, incluirPorcentaje, false, municipal);
  function fechaRecord(record, metric, municipal) {
    return record ? datoVisible(record[1], metric, municipal, record[2]) + '<small>' + escape(M.fecha(record[0])) + "</small>" : "—";
  }
  function valor(info, key, metric) {
    const { municipal } = info;
    if (key === "dato") return datoVisible(info.dato, metric, municipal);
    if (key === "maximo") return fechaRecord(info.maximo, metric, municipal);
    const item = info[key];
    if (key === "anterior" || key === "interanual") {
      let clase = "";
      if (!item.aproximada && M.esNumero(item.cambio) && item.cambio !== 0) {
        // El color indica si el cambio es favorable: en paro (y tasas) mejora al bajar; en el resto, al subir.
        const mejora = M.esMinimo(metric) ? item.cambio < 0 : item.cambio > 0;
        clase = mejora ? ' class="cambio-positivo"' : ' class="cambio-negativo"';
      }
      return datoVisible(item.dato, metric, municipal) + "<small" + clase + ">" +
        cambioVisible(item, metric, true, municipal) + "</small>";
    }
    return fechaRecord(item.record, metric, municipal) + '<small>Diferencia: ' +
      detalle(item, metric, true, true, municipal) + "</small>";
  }
  function celdas(info, columnas, metric) {
    return columnas.map(([key]) => '<td class="number">' + valor(info, key, metric) + "</td>").join("");
  }
  function cabeceraCSV(metric) {
    const n = nombres(metric);
    const unidad = metric === 3 ? " (pp)" : "";
    return ["Dato", n.anterior, "Variación anterior" + unidad, "Variación anterior (%)",
      n.interanual, "Variación interanual" + unidad, "Variación interanual (%)",
      "Máximo histórico", "Periodo del máximo", "Récord histórico (" + n.general.toLowerCase() + ")", "Periodo del récord general",
      "Distancia al récord general" + unidad, "Distancia al récord general (%)",
      n.estacional, "Periodo del récord estacional", "Distancia al récord estacional" + unidad,
      "Distancia al récord estacional (%)"];
  }
  const datoCSV = (dato, municipal = false, aproximada = false) => V.formato(dato, 0, { csv: true, municipal, aproximada });
  function cambioCSV(item, { porcentaje = false, distancia = false } = {}) {
    if (item.noCalculable) return "no calculable";
    const valor = porcentaje ? item.porcentaje : distancia ? item.distancia : item.cambio;
    const cota = porcentaje ? item.cotaPorcentaje : item.cota;
    return V.formatoCambio(valor, cota, 0, { porcentaje, distancia, csv: true, aproximada: item.aproximada });
  }
  function filaCSV(info) {
    const csvDato = dato => datoCSV(dato, info.municipal);
    const variacion = item => [csvDato(item.dato), cambioCSV(item), cambioCSV(item, { porcentaje: true })];
    const csvRecord = record => datoCSV(record?.[1], info.municipal, record?.[2]);
    const record = item => [csvRecord(item.record), item.record?.[0],
      cambioCSV(item, { distancia: true }), cambioCSV(item, { distancia: true, porcentaje: true })];
    return [csvDato(info.dato), ...variacion(info.anterior), ...variacion(info.interanual), csvRecord(info.maximo),
      info.maximo?.[0], ...record(info.general), ...record(info.estacional)];
  }
  return { nota, notaAfiliacion, textos, leyenda, columnas, agregarMunicipios, afiliacionProvincial, estadisticas, orden, datoVisible, cambioVisible,
    detalle, valor, celdas, cabeceraCSV, filaCSV, datoCSV, cambioCSV };
})();
