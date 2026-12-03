"use strict";
window.Demografia = (() => {
  const modelo = window.Modelo, comparaciones = window.Comparaciones;
  const V = window.Valores;
  if (!modelo) return null;
  let datos, carga;
  const { escape: esc } = window.Valores;
  async function cargar() {
    const C = window.CargaMercado;
    datos = await C.descomprimir(await C.leerPaquete());
  }
  function aviso() {
    const general = window.MERCADO.carga, dem = window.DATOS_DEMOGRAFIA;
    const motivos = [];
    if (general.periodo !== dem.periodo) {
      motivos.push("Sexo y edad llega hasta " + modelo.fecha(dem.periodo) +
        " y los datos generales hasta " + modelo.fecha(general.periodo) + ".");
    }
    if (general.id !== dem.id) motivos.push("Los dos archivos corresponden a cargas diferentes.");
    return motivos.length ? '<p class="panel body-note" role="status">' + esc(motivos.join(" ")) + "</p>" : "";
  }
  const indicadores = {
    paro: ["Paro registrado", 0],
    contratos: ["Contratos registrados", 1],
    indefinidos: ["Contratos indefinidos", 1],
    temporales: ["Contratos temporales", 1],
    afiliacion: ["Afiliación", 2],
    tasa: ["EPA · Tasa de paro", 3],
    ocupacion: ["EPA · Ocupación", 4]
  };
  const sexos = { T: "Ambos sexos", H: "Hombres", M: "Mujeres" };
  const edades = {
    T: "Todas las edades", U25: "Menores de 25", "25-29": "25 a 29", "30-44": "30 a 44",
    "25-44": "25 a 44", "45+": "45 o más",
    "16-19": "16 a 19", "20-24": "20 a 24", "30-39": "30 a 39", "30-34": "30 a 34", "35-39": "35 a 39",
    "40-44": "40 a 44", "45-49": "45 a 49", "50-54": "50 a 54", "55-59": "55 a 59",
    "60-64": "60 a 64", "65+": "65 o más"
  };
  const territorios = [["provincia", "Provincia de Córdoba"], ...modelo.municipios];
  const state = { territorio: "provincia", indicador: "paro", sexo: "T", edad: "T", periodo: "", detalle: "0" };
  let exportar = [], observer = null;

  const campo = id => document.getElementById("dem-" + id);
  function opciones(key, list) {
    const select = campo(key);
    if (!list.some(([id]) => id === state[key])) state[key] = list[0]?.[0] ?? "";
    select.replaceChildren(...list.map(([id, label]) => new Option(label, id, false, id === state[key])));
    select.disabled = list.length <= 1;
  }
  const amplios = ["U25", "25-44", "45+"];
  const detalleOrden = ["16-19", "20-24", "25-29", "30-34", "35-39", "30-39", "40-44", "30-44",
    "45-49", "50-54", "55-59", "60-64", "65+"];
  function rangos(serie) {
    const disponibles = Object.keys(edades).filter(id => Object.keys(serie[id] ?? {}).length >= 12);
    const seleccionados = [];
    for (const id of detalleOrden.filter(id => disponibles.includes(id))) {
      const [desde, hasta = Infinity] = id.match(/\d+/g).map(Number);
      if (seleccionados.every(([, a, b]) => hasta < a || desde > b)) seleccionados.push([id, desde, hasta]);
    }
    return {
      base: ["T", ...amplios.filter(id => disponibles.includes(id))],
      detalle: ["T", ...seleccionados.sort((a, b) => a[1] - b[1]).map(([id]) => id)]
    };
  }
  function opcionesEdad(series) {
    const listas = rangos(series);
    const todos = Object.keys(edades).filter(id => Object.keys(series[id] ?? {}).length);
    const base = listas.base.filter(id => todos.includes(id));
    const detallados = listas.detalle.filter(id => todos.includes(id));
    const hayDetalle = detallados.some(id => id !== "T");
    campo("detalle-label").hidden = todos.length === base.length && !hayDetalle;
    const modos = [["0", "Tramos amplios"], ...(hayDetalle ? [["1", "Tramos detallados"]] : []),
      ["2", "Todos los tramos publicados"]];
    if (!base.length) state.detalle = "2";
    opciones("detalle", modos);
    const ids = state.detalle === "2" ? todos : state.detalle === "1" ? detallados : base;
    tramosVisibles = ids;
    opciones("edad", ids.map(id => { const u = ultimoPeriodo(series[id]); return [id, edades[id] + (u ? " · hasta " + modelo.fecha(u) : "")]; }));
  }
  function notaAfiliacion(series) {
    if (state.indicador !== "afiliacion" || state.territorio === "provincia") return "";
    const fechas = Object.fromEntries(Object.entries(sexos).map(([id,label]) =>
      [label, Object.keys(series[id]?.T ?? {}).sort().at(-1)]));
    const valores = Object.values(fechas).filter(Boolean);
    if (!valores.length || new Set(Object.values(fechas)).size < 2) return "";
    return '<p class="body-note dem-desfase">Los datos por sexo no llegan al mismo mes. Último mes disponible: ' +
      Object.entries(fechas).map(([label,p]) => esc(label + " · " + (p ? modelo.fecha(p) : "sin serie"))).join(" · ") + ".</p>";
  }
  // Origen de cada tramo: organismo, publicación y clave del calendario de publicación.
  function fuenteTramo(indicador, territorio, sexo, edad) {
    const provincia = territorio === "provincia";
    const F = (nombre, clave, enlace) => ({ nombre, clave, enlace });
    const sepeMunicipal = F("SEPE · Fichero municipal mensual", "sepeMunicipal", "https://www.sepe.es/HomeSepe/que-es-el-sepe/estadisticas/datos-estadisticos/municipios.html");
    if (indicador === "tasa" || indicador === "ocupacion") return F("INE · Encuesta de Población Activa", "epa", "https://www.ine.es/dyngs/INEbase/operacion.htm?c=Estadistica_C&cid=1254736176918");
    if (indicador === "indefinidos" || indicador === "temporales") return sepeMunicipal;
    if (indicador === "paro") {
      if (!provincia) return sepeMunicipal;
      if (sexo === "T" && edad === "T") return F("SEPE · Paro registrado", "sepe", "https://www.sepe.es/HomeSepe/que-es-el-sepe/estadisticas/datos-avance.html");
      return ["25-29", "30-44"].includes(edad)
        ? F("SEPE · Avance provincial de paro (solo publica el último mes)", "sepe", "https://www.sepe.es/HomeSepe/que-es-el-sepe/estadisticas/datos-avance.html")
        : F("SEPE · Avance provincial (último mes) y fichero municipal (histórico)", "sepe", "https://www.sepe.es/HomeSepe/que-es-el-sepe/estadisticas/datos-avance.html");
    }
    if (indicador === "contratos") {
      if (!provincia) return sepeMunicipal;
      if (["25-29", "30-39", "40-44", "30-44"].includes(edad))
        return F("Observatorio Argos (SAE) · Informe mensual de contratación", "argos", "https://www.juntadeandalucia.es/servicioandaluzdeempleo/web/argos/");
      return F(edad === "T" ? "SEPE · Contratos registrados" : "SEPE · Avance provincial de contratos por edad (solo publica el último mes)", "sepe",
        "https://www.sepe.es/HomeSepe/que-es-el-sepe/estadisticas/datos-avance.html");
    }
    if (!provincia) return F("Seguridad Social · Afiliación municipal a fin de mes", "municipal", "https://www.seg-social.es/wps/portal/wss/internet/EstadisticasPresupuestosEstudios/Estadisticas");
    return sexo === "T" && edad === "T"
      ? F("Seguridad Social · Afiliación media mensual", "afiliacion", "https://www.seg-social.es/wps/portal/wss/internet/EstadisticasPresupuestosEstudios/Estadisticas")
      : F("Seguridad Social · Afiliados por provincia, sexo y edad", "afiliacionEdad", "https://www.seg-social.es/wps/portal/wss/internet/EstadisticasPresupuestosEstudios/Estadisticas");
  }
  const ultimoPeriodo = serie => Object.keys(serie ?? {}).sort().at(-1);
  function estadoTramo(fuente, ultimo) {
    const K = window.Calendario;
    if (!K || !ultimo) return null;
    return K.estado(fuente.clave, ultimo);
  }
  const etiquetaEstado = e => !e ? "" : e.tipo === "al-dia" ? "Al día" : e.tipo === "pendiente"
    ? "Normal · " + window.Calendario.nombrePeriodo(e.falta) + " aún no publicado"
    : "Retraso · " + (e.falta ? window.Calendario.nombrePeriodo(e.falta) + " ya debería estar" : "sin datos");
  // Tabla de los tramos visibles con su fuente, su último dato y su estado de publicación.
  function tablaFuentes(series, ids) {
    const filas = ids.filter(id => series[id]).map(id => {
      const fuente = fuenteTramo(state.indicador, state.territorio, state.sexo, id), ultimo = ultimoPeriodo(series[id]);
      const e = estadoTramo(fuente, ultimo);
      return `<tr${id === state.edad ? ' class="activo"' : ""}><th scope="row">${esc(edades[id])}</th><td><a href="${esc(fuente.enlace)}">${esc(fuente.nombre)}</a></td>
        <td>${ultimo ? esc(modelo.fecha(ultimo)) : "—"}</td><td class="estado-${e?.tipo ?? "al-dia"}">${esc(etiquetaEstado(e))}</td></tr>`;
    });
    if (!filas.length) return "";
    return `<section class="panel dem-fuentes"><h2>Fuente y actualización de cada tramo</h2>
      <p class="body-note">Cada tramo procede de una publicación distinta y no todas salen el mismo día. «Normal» indica que el mes siguiente aún está dentro de su plazo habitual de publicación; «Retraso», que ya debería estar cargado.</p>
      <div class="table-scroll"><table class="stats-table"><thead><tr><th scope="col">Tramo</th><th scope="col">Fuente</th><th scope="col">Último dato</th><th scope="col">Estado</th></tr></thead>
      <tbody>${filas.join("")}</tbody></table></div></section>`;
  }
  let tramosVisibles = [];
  function titulo(id) {
    return indicadores[id][1] === 2 ? modelo.indicador(state.territorio, 2) : indicadores[id][0];
  }

  function tiposContrato(series, periodo) {
    if (!["contratos", "indefinidos", "temporales"].includes(state.indicador) ||
        state.sexo !== "T" || state.edad !== "T") return "";
    const indefinidos = series.indefinidos?.T?.T?.[periodo], temporales = series.temporales?.T?.T?.[periodo];
    if (indefinidos == null && temporales == null) return "";
    return `<section class="panel tipo-contratos"><h2>Contratos por tipo · ${esc(modelo.fecha(periodo))}</h2>
      <div class="dem-cifras"><div><span>Indefinidos</span><strong>${comparaciones.datoVisible(indefinidos, 1)}</strong></div>
      <div><span>Temporales</span><strong>${comparaciones.datoVisible(temporales, 1)}</strong></div></div>
      <p class="body-note">Los indefinidos incluyen los iniciales y los convertidos en indefinidos. Los intervalos reflejan cifras protegidas en origen. <a href="https://www.sepe.es/HomeSepe/que-es-el-sepe/estadisticas/datos-estadisticos/municipios.html">SEPE · Publicación municipal y total provincial</a>.</p></section>`;
  }

  function actualizar() {
    const series = {...datos[state.territorio]};
    for (const [id, [, indice]] of Object.entries(indicadores)) {
      if (id === "indefinidos" || id === "temporales") continue;
      const general = modelo.datos(state.territorio, indice);
      if (general.length) {
        series[id] = {...series[id], T: {...series[id]?.T, T: { ...series[id]?.T?.T, ...Object.fromEntries(general) }}};
      }
    }
    opciones("territorio", territorios);
    opciones("indicador", Object.keys(indicadores)
      .filter(id => Object.hasOwn(series, id)).map(id => [id, titulo(id)]));
    const grupos = series[state.indicador];
    if (!grupos) {
      for (const key of ["sexo", "edad", "periodo"]) opciones(key, []);
      campo("detalle-label").hidden = true;
      campo("cobertura").textContent = "";
      exportar = [["Territorio", "Indicador", "Sexo", "Grupo de edad", "Periodo", "Dato"]];
      observer?.disconnect();
      campo("resultado").innerHTML = '<section class="panel"><p class="empty">No hay datos para este municipio.</p></section>';
      return;
    }
    opciones("sexo", Object.entries(sexos).filter(([id]) => Object.hasOwn(grupos, id)));
    const edadesDisponibles = grupos[state.sexo];
    opcionesEdad(edadesDisponibles);
    const serie = edadesDisponibles[state.edad] ?? {};
    const periodos = Object.keys(serie).sort().reverse();
    if (!periodos.includes(state.periodo)) state.periodo = periodos[0];
    opciones("periodo", periodos.map(p => [p, modelo.fecha(p)]));
    if (!periodos.length) {
      campo("cobertura").textContent = "Selecciona «Todos los tramos publicados» para consultar las series cortas.";
      campo("resultado").innerHTML = notaAfiliacion(grupos);
      exportar = [];
      observer?.disconnect();
      return;
    }
    const pos = indicadores[state.indicador][1];
    const porPeriodo = new Map(Object.entries(serie));
    const historico = periodos.map(p => [p, comparaciones.estadisticas(porPeriodo, pos, p)]);
    const result = historico.find(([p]) => p === state.periodo)[1];
    const columnas = comparaciones.columnas(pos);
    const unidad = pos >= 3 ? "trimestres" : "meses";
    const desde = periodos.at(-1), hasta = periodos[0];
    let esperados = 0;
    for (let p = hasta; p >= desde; p = modelo.mesAnterior(hasta, ++esperados)) {}
    const huecos = esperados - periodos.length;
    campo("cobertura").textContent = `Desde ${modelo.fecha(desde)} hasta ${modelo.fecha(hasta)} · ${periodos.length} ${unidad} con dato` +
      (huecos ? ` · ${huecos} sin dato` : "");
    const sujeto = [modelo.nombre(state.territorio), sexos[state.sexo], edades[state.edad]].map(esc).join(" · ");
    const origen = fuenteTramo(state.indicador, state.territorio, state.sexo, state.edad);
    const estadoElegido = estadoTramo(origen, hasta);
    const fuente = (state.indicador === "afiliacion" && state.territorio === "provincia" && state.sexo === "T" && state.edad === "T" && state.periodo < "2021-01"
      ? "IECA · Datos de la Seguridad Social" : origen.nombre) + (estadoElegido ? " · " + window.Calendario.texto(estadoElegido) : "");
    exportar = [["Territorio","Indicador","Sexo","Grupo de edad","Periodo",...comparaciones.cabeceraCSV(pos)],
      ...historico.map(([p, info]) =>
        [modelo.nombre(state.territorio), titulo(state.indicador), sexos[state.sexo], edades[state.edad],
          p, ...comparaciones.filaCSV(info)])];
    const valoresVisibles = columnas.map(([key]) => comparaciones.valor(result, key, pos)).join(" ") + " " +
      historico.map(([, info]) => comparaciones.celdas(info, columnas, pos)).join(" ");
    campo("resultado").innerHTML = notaAfiliacion(grupos) + tiposContrato(series, state.periodo) + `<section class="panel" aria-live="polite">
      <h2>${esc(titulo(state.indicador))} · ${esc(modelo.fecha(state.periodo))}</h2>
      <p class="body-note">${sujeto}</p><p class="body-note estado-${estadoElegido?.tipo ?? "al-dia"}">Fuente: ${esc(fuente)}</p>
      <div class="dem-cifras stats-values">${columnas.map(([key, label]) =>
        `<div><span>${label}</span><strong>${comparaciones.valor(result, key, pos)}</strong></div>`).join("")}</div>
      <div class="chart"><canvas id="dem-grafico" tabindex="0" aria-label="Evolución de la serie seleccionada"></canvas><div id="tooltip" role="status" hidden></div></div>
      ${comparaciones.leyenda(valoresVisibles, { grafico: true })}
      <p class="body-note">Pasa el ratón o toca el gráfico para ver el dato de cada periodo. Con el teclado, usa las flechas.</p>
      </section>
      ${tablaFuentes(edadesDisponibles, tramosVisibles)}
      <section class="panel stats-history"><h2>Serie histórica del grupo</h2><div class="table-scroll dem-serie" tabindex="0" role="region" aria-label="Comparaciones por periodo"><table class="stats-table">
      <thead><tr><th scope="col">Periodo</th>${columnas.map(([, label]) => `<th scope="col" class="number">${label}</th>`).join("")}</tr></thead>
      <tbody>${historico.map(([p, info]) => `<tr><th scope="row">${esc(modelo.fecha(p))}</th>${comparaciones.celdas(info, columnas, pos)}</tr>`).join("")}</tbody>
      </table></div></section>`;
    const dibujar = () => window.dibujarSerie(campo("grafico"), Object.entries(serie).sort(([a], [b]) => a.localeCompare(b)), pos);
    observer?.disconnect();
    observer = new ResizeObserver(dibujar);
    observer.observe(campo("grafico"));
    dibujar();
  }

  async function abrir(panel, sigueActiva, cambio) {
    if (!datos) {
      panel.innerHTML = '<p class="panel" role="status">Cargando datos de Sexo y edad…</p>';
      try {
        await (carga ??= cargar().catch(error => { carga = null; throw error; }));
      } catch {
        if (sigueActiva()) panel.innerHTML = '<p class="panel" role="alert">No se ha podido cargar datos/datos-demografia.js. Comprueba que esté en la carpeta datos, que esté completo y que el navegador sea compatible.</p>';
        return false;
      }
    }
    if (!sigueActiva()) return false;
    panel.innerHTML = aviso() + `<section class="panel filters" aria-label="Filtros de sexo y edad"><div class="controls dem-filtros">
      <label>Ámbito o municipio<select id="dem-territorio"></select></label>
      <label>Indicador<select id="dem-indicador"></select></label>
      <label>Sexo<select id="dem-sexo"></select></label>
      <label>Grupo de edad<select id="dem-edad" aria-describedby="dem-cobertura"></select><small id="dem-cobertura" aria-live="polite"></small></label>
      <label>Periodo<select id="dem-periodo"></select></label>
      <label id="dem-detalle-label" hidden>Tramos visibles<select id="dem-detalle"></select></label></div>
      <p class="body-note"><b>Tramos visibles:</b> «Tramos amplios» muestra los grandes grupos de edad y «Tramos detallados», grupos más estrechos cuando existen. Ambos ocultan los grupos con menos de 12 meses de datos. «Todos los tramos publicados» los muestra todos, aunque tengan pocos meses o se solapen entre sí.</p>
      </section><div id="dem-resultado"></div>`;
    for (const key of Object.keys(state)) {
      campo(key).addEventListener("change", event => {
        state[key] = event.target.value;
        if(key !== "periodo") state.periodo = "";
        actualizar();
        cambio();
      });
    }
    actualizar();
    return true;
  }
  function restaurar(params) {
    const defaults = { territorio: "provincia", indicador: "paro", sexo: "T", edad: "T", periodo: "", detalle: "0" };
    for (const key of Object.keys(state)) state[key] = params.get("dem-" + key) ?? defaults[key];
    if (!params.has("dem-detalle") && detalleOrden.includes(state.edad)) state.detalle = "2";
  }
  function guardar(params) {
    for (const [key, value] of Object.entries(state)) if (value && !(key === "detalle" && value === "0")) params.set("dem-" + key, value);
  }
  function cerrar() { observer?.disconnect(); observer = null; }
  return { abrir, cerrar, restaurar, guardar, csv: () => exportar };
})();
