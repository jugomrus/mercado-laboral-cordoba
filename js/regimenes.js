"use strict";
window.RegimenesVista = (() => {
  const M = window.Modelo;
  const V = window.Valores;
  const C = window.Comparaciones;
  const datos = window.AFILIACION_REGIMENES ?? {};
  const columnas = p => ["Régimen General sin Agrario ni Hogar", "Autónomos (RETA)",
    p < "2012-01" ? "Régimen Especial Agrario" : "Sistema Especial Agrario",
    p < "2012-01" ? "Régimen Especial de Empleados de Hogar" : "Sistema Especial de Empleados de Hogar",
    "Total de afiliación"];
  const reformas = [[], ["2008-01"], ["2008-01", "2012-01"], ["2012-01"], []];
  const ambitos = [["provincia", "Provincia de Córdoba"], ...M.municipios];
  let periodo = "", csv = [];
  const opciones = (filas, activo) => filas.map(([codigo, nombre]) =>
    `<option value="${V.escape(codigo)}"${codigo === activo ? " selected" : ""}>${V.escape(nombre)}</option>`).join("");
  const analizar = v => typeof v === "string" && v.startsWith(">")
    ? V.analizar("≥" + (Number(v.slice(1)) + 1)) : V.analizar(v);
  const formato = v => {
    const rango = analizar(v);
    if (!rango) return "—";
    if (rango.tipo === "exacto") return V.formato(v, 2, {municipal:true});
    return V.escape(v) + (Number.isFinite(rango.max)
      ? ` <small>(≈ ${V.formato(V.estimacion(rango), 2, {municipal:true})})</small>` : "");
  };
  const variacion = (valor, previo) => {
    const a = analizar(valor), b = analizar(previo);
    if (!a || !b) return ["—", "—"];
    if (![a,b].every(r => r.tipo === "exacto" || Number.isFinite(r.max)))
      return ["No calculable", "—"];
    const v = V.variacion(valor, previo, true);
    return [V.formatoCambio(v.cambio, null, 2, {aproximada:v.aproximada,municipal:true}),
      V.formatoCambio(v.porcentaje, null, 2, {porcentaje:true,aproximada:v.aproximada})];
  };
  const mesLargo = new Intl.DateTimeFormat("es-ES", { month: "long", timeZone: "UTC" });
  function mostrar(ambito) {
    const filas = datos[ambito] ?? [];
    const porMes = new Map(filas.map(fila => [fila[0], fila.slice(1)]));
    // Solo los meses publicados para este territorio (sin los meses sin fichero ni los anteriores a su alta).
    const mesesAmbito = filas.map(([p]) => p).sort().reverse();
    if (!mesesAmbito.includes(periodo)) periodo = mesesAmbito[0] ?? "";
    const actual = porMes.get(periodo);
    function comparar(i, mesesAtras) {
      const referencia = M.mesAnterior(periodo, mesesAtras);
      const previo = porMes.get(referencia)?.[i];
      if (previo != null && reformas[i].some(corte => referencia < corte && periodo >= corte))
        return ["Cambio de régimen", "—"];
      return variacion(actual[i], previo);
    }
    // Récords dentro del tramo comparable de cada régimen: desde el último cambio de clasificación anterior al mes elegido.
    const normalizar = v => typeof v === "string" && v.startsWith(">") ? "≥" + (Number(v.slice(1)) + 1) : v;
    function records(i) {
      const inicio = reformas[i].filter(corte => corte <= periodo).at(-1) ?? "";
      const serie = filas.filter(([p]) => p >= inicio && p <= periodo && fila(p)?.[i] != null).map(([p]) => [p, normalizar(porMes.get(p)[i])]);
      const info = M.estadisticas(serie, 2, periodo, ambito);
      return { info, desde: inicio ? serie[0]?.[0] : "" };
    }
    const fila = p => porMes.get(p);
    const extremos = actual ? columnas(periodo).map((_, i) => records(i)) : [];
    const registros = actual ? columnas(periodo).map((nombre, i) => [nombre, actual[i],
      ...comparar(i, 1), ...comparar(i, 12)]) : [];
    const cabecera = ["Régimen", "Afiliaciones", "Variación mensual", "Variación mensual (%)",
      "Variación interanual", "Variación interanual (%)"];
    const cabeceraRecords = ["Máximo histórico", "Máximo del mismo mes"];
    const csvRecord = item => [C.datoCSV(item.record?.[1], ambito !== "provincia", item.record?.[2]), item.record?.[0] ?? "",
      C.cambioCSV(item, { distancia: true }), C.cambioCSV(item, { distancia: true, porcentaje: true })];
    csv = actual ? [["Territorio", "Periodo", ...cabecera,
      "Máximo histórico", "Periodo del máximo", "Diferencia con el máximo", "Diferencia con el máximo (%)",
      "Máximo del mismo mes", "Periodo del máximo del mismo mes", "Diferencia con el máximo del mismo mes", "Diferencia con el máximo del mismo mes (%)",
      "Serie comparable desde"],
      ...registros.map((registro, i) => [M.nombre(ambito), periodo, ...registro,
        ...csvRecord(extremos[i].info.general), ...csvRecord(extremos[i].info.estacional), extremos[i].desde || filas[0]?.[0] || ""])] : [];
    const celdaRecord = (i, key) => {
      const { info, desde } = extremos[i];
      if (!info[key].record) return "<td>—</td>";
      const item = info[key], [mes, valor, estimado] = item.record;
      const cifra = V.escape(V.formato(valor, 2, { municipal: true, aproximada: estimado }));
      const detalle = mes === periodo ? "<small><b>Es el máximo</b></small>" : "<small>Diferencia: " + C.detalle(item, 2, true, true, true) + "</small>";
      return '<td class="record">' + cifra + "<small>" + V.escape(M.fecha(mes)) + "</small>" + detalle +
        (desde ? "<small>Serie desde " + V.escape(M.fecha(desde)) + "</small>" : "") + "</td>";
    };
    const cuerpo = registros.map(([nombre, valor, ...cambios], i) => `<tr><th scope="row">${nombre}</th><td>${formato(valor)}</td>
        ${[0, 2].map(j => `<td>${V.escape(cambios[j])}${cambios[j + 1] && cambios[j + 1] !== "—" ? " <small class=\"porcentaje\">(" + V.escape(cambios[j + 1]) + ")</small>" : ""}</td>`).join("")}${celdaRecord(i, "general")}${celdaRecord(i, "estacional")}</tr>`).join("");
    return `<section class="panel filters" aria-label="Filtros de afiliación por régimen">
      <div class="controls">
        <label for="regimen-ambito">Territorio<select id="regimen-ambito">${opciones(ambitos, ambito)}</select></label>
        <label for="regimen-periodo">Mes<select id="regimen-periodo">${opciones(mesesAmbito.map(p => [p, M.fecha(p)]), periodo)}</select></label>
      </div></section>
      <section class="panel"><h2>${V.escape(M.nombre(ambito))} · ${periodo ? V.escape(M.fecha(periodo)) : "Sin datos"}</h2>
      ${actual ? `<div class="table-scroll"><table class="tabla-regimenes"><thead><tr>${["Régimen", "Afiliaciones", "Variación mensual", "Variación interanual", ...cabeceraRecords].map(c => `<th scope="col">${c}</th>`).join("")}</tr></thead>
      <tbody>${cuerpo}</tbody></table></div>` : '<p class="empty">Sin datos para esta selección en el histórico disponible.</p>'}
      <p class="body-note">Afiliación del último día del mes (Seguridad Social). El total incluye todos los regímenes, también los que no aparecen en la tabla (como el del Mar o la Minería del Carbón).</p>
      ${actual ? `<p class="body-note"><b>Máximo histórico</b>: la cifra más alta desde ${V.escape(M.fecha(filas[0]?.[0]))} hasta el mes elegido. <b>Máximo del mismo mes</b>: la más alta entre los meses de ${V.escape(mesLargo.format(new Date(periodo + "-01T00:00:00Z")))}. «Diferencia» indica cuánto falta para alcanzarlo y «Es el máximo», que el mes elegido es el récord. En los regímenes afectados por los cambios de 2008 y 2012, el máximo se busca solo desde el cambio («Serie desde…»).</p>` : ""}
      ${C.leyenda(cuerpo)}
      <p class="body-note"><b>Cambios de clasificación.</b> En 2008 los autónomos agrarios pasaron al RETA (autónomos). En 2012 el régimen agrario por cuenta ajena y el de empleados de hogar se integraron en el Régimen General como sistemas especiales. Al comparar con un mes anterior a esos cambios se indica «Cambio de régimen», porque las cifras no son comparables.</p></section>`;
  }
  return { mostrar, csv: () => csv, periodo: () => periodo, seleccionar: mes => { periodo = mes ?? ""; } };
})();
