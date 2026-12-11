"use strict";
(() => {
  const M = window.Modelo, C = window.Comparaciones, P = window.Poblacion;
  const $ = id => document.getElementById(id);
  if (!M) {
    const mensaje = window.CargaMercado.general(window.MERCADO, { antiguo: true })
      ? "datos/datos.js usa un formato antiguo. Vuelve a generarlo con el actualizador de esta versión."
      : "No se ha podido cargar datos/datos.js. Comprueba que esté en la carpeta datos y que esté completo.";
    $("panel").innerHTML = '<p class="panel" role="alert">' + mensaje + ' <a href="actualizar.html">Actualizar datos</a>.</p>';
    for (const id of ["filtros", "csv", "pdf"]) $(id).hidden = true;
    document.querySelectorAll("[data-view]").forEach(button => { button.disabled = true; });
    return;
  }
  const A = window.AnalisisLaboral, I = window.Informes, R = window.RegimenesVista;
  const fechaDatos = window.MERCADO.fecha;
  const fechaVisible = new Intl.DateTimeFormat("es-ES", {dateStyle:"long",timeZone:"UTC"})
    .format(new Date(fechaDatos + "T00:00:00Z"));
  $("fecha-datos").dateTime = fechaDatos;
  // Estado de publicación de cada fuente: distingue lo que aún no se ha publicado de lo que falta por un fallo.
  function estadoFuentes() {
    const K = window.Calendario;
    if (!K) return [];
    const ultimo = (c, i) => M.datos(c, i).at(-1)?.[0] ?? null;
    const minimo = lista => lista.includes(null) ? null : lista.sort()[0];
    const municipal = M.municipios.map(([c]) => ultimo(c, 2)).filter(Boolean).sort().at(-1) ?? null;
    const regimenMunicipal = Object.entries(window.AFILIACION_REGIMENES ?? {}).filter(([c]) => c !== "provincia")
      .map(([, serie]) => serie.at(-1)?.[0]).filter(Boolean).sort().at(-1) ?? null;
    const ultimoMunicipal = i => M.municipios.map(([c]) => ultimo(c, i)).filter(Boolean).sort().at(-1) ?? null;
    return [
      K.estado("sepe", minimo([ultimo("provincia", 0), ultimo("provincia", 1)])),
      K.estado("sepeMunicipal", minimo([ultimoMunicipal(0), ultimoMunicipal(1)])),
      K.estado("afiliacion", ultimo("provincia", 2)),
      K.estado("municipal", municipal),
      ...(regimenMunicipal ? [K.estado("regimenMunicipal", regimenMunicipal)] : []),
      K.estado("epa", ultimo("provincia", 3))
    ];
  }
  const estadosFuentes = estadoFuentes();
  (() => {
    const K = window.Calendario, nodo = $("estado-datos");
    if (!K || !nodo) return;
    nodo.classList.toggle("retraso", estadosFuentes.some(e => e.tipo === "retraso"));
    nodo.textContent = K.resumen(estadosFuentes) + " Detalle en «Fuentes y notas».";
  })();
  // Aviso al público cuando la última actualización automática ha fallado fuera del plazo normal
  // (datos/estado-actualizacion.js). Distingue «aún no disponible» de «publicado, pero no incorporado».
  (() => {
    const K = window.Calendario, nodo = $("aviso-actualizacion"), esc = window.Valores.escape;
    const fallos = window.ESTADO_ACTUALIZACION?.fallos;
    if (!K || !nodo || !Array.isArray(fallos)) return;
    const alDia = clave => estadosFuentes.some(e => e.clave === clave && e.tipo === "al-dia");
    const vistos = new Set(), lectura = [], descarga = [];
    for (const f of fallos) {
      if (f.clave && alDia(f.clave)) continue; // el dato ya está en el visor
      const id = (f.clave ?? f.fuente) + "|" + f.periodo + "|" + f.tipo;
      if (vistos.has(id)) continue;
      vistos.add(id);
      (f.tipo === "lectura" ? lectura : descarga).push(f);
    }
    const nombre = f => f.clave && K.reglas[f.clave] ? K.reglas[f.clave].nombre : f.fuente;
    const cuando = f => f.periodo ? " de " + K.nombrePeriodo(f.periodo) : "";
    const fechaLarga = iso => new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", timeZone: "UTC" })
      .format(new Date(iso + "T00:00:00Z"));
    const dia = f => f.desde ? " (desde el " + fechaLarga(f.desde) + ")" : "";
    // Datos que el organismo aún no ha publicado, dentro de su plazo normal (se agrupan por mes y plazo).
    const conFallo = new Set([...lectura, ...descarga].map(f => f.clave).filter(Boolean));
    const grupos = new Map();
    for (const e of estadosFuentes.filter(e => e.tipo === "pendiente" && !conFallo.has(e.clave))) {
      const id = e.falta + "|" + e.plazo;
      grupos.set(id, [...(grupos.get(id) ?? []), e]);
    }
    const lista = xs => xs.join(", ").replace(/, ([^,]*)$/, " y $1");
    const pendientes = [...grupos.values()].map(es => {
      const habituales = [...new Set(es.map(e => K.reglas[e.clave].habitual))];
      const anteriores = [...new Set(es.map(e => e.ultimo))];
      return `<p><strong>Pendiente de publicar.</strong> ${esc(K.nombrePeriodo(es[0].falta).replace(/^./, c => c.toUpperCase()))}` +
        ` aún no está publicado en ${esc(lista(es.map(e => K.reglas[e.clave].corto)))}.` +
        ` Es normal: se publica ${esc(habituales.join(" o "))} (plazo: ${esc(fechaLarga(es[0].plazo))}).` +
        (anteriores.length === 1 ? ` Mientras tanto, se muestran los datos de ${esc(K.nombrePeriodo(anteriores[0]))}.` : "") +
        ` Se incorporará automáticamente en cuanto esté disponible.</p>`;
    });
    const lineas = [
      ...lectura.map(f => f.periodo
        ? `<p><strong>Incidencia técnica${esc(dia(f))}.</strong> Los datos de ${esc(nombre(f).replace(/^./, c => c.toLowerCase()))}${esc(cuando(f))} ya están publicados por el organismo, pero no se han podido incorporar al visor por un problema técnico. Mientras se soluciona, se muestran los datos anteriores.</p>`
        : `<p><strong>Incidencia técnica${esc(dia(f))}.</strong> No se ha podido completar la última actualización automática. Mientras se soluciona, se muestran los datos anteriores.</p>`),
      ...descarga.map(f => `<p><strong>Datos pendientes.</strong> ${esc(nombre(f))}${esc(cuando(f))}: todavía no está disponible en la web del organismo` +
        (f.clave && K.reglas[f.clave] ? `, aunque suele publicarse ${esc(K.reglas[f.clave].habitual)}` : "") +
        `. Se incorporará automáticamente en cuanto esté disponible.</p>`),
      ...pendientes
    ];
    nodo.hidden = !lineas.length;
    nodo.className = "aviso-actualizacion" + (lectura.length ? " incidencia" : " pendiente");
    nodo.innerHTML = lineas.join("");
  })();
  $("fecha-datos").textContent = fechaVisible;
  const el = { panel:$("panel"), territorio:$("territorio"), indicador:$("indicador"),
    desde:$("desde"), hasta:$("hasta"), periodo:$("periodo"), buscar:$("buscar"), ambitoConsulta:$("ambito-consulta") };
  const pages = {
    resumen:["Resumen","Mercado laboral de Córdoba","Últimos datos y evolución del ámbito seleccionado."],
    ranking20:["Ranking de más de 20.000 habitantes","Ranking de municipios de más de 20.000 habitantes","Compara el paro registrado, los contratos y la afiliación de estos municipios."],
    consultas:["Ranking de municipios","Ranking de municipios","Consulta el dato de un mes, su variación y sus récords históricos."],
    diagramas:["Gráficos","Gráficos del mercado laboral","Explora la serie del indicador en el periodo elegido."],
    registros:["Tabla de datos","Tabla de datos","Consulta los valores publicados y sus cambios por periodo."],
    regimenes:["Afiliación por régimen","Afiliación por régimen","Afiliación a fin de mes en la provincia y sus municipios."],
    demografia:["Sexo y edad","Mercado laboral por sexo y edad","Compara la evolución de cada grupo en la provincia o en un municipio."],
    ficha:["Ficha municipal","Ficha municipal","Indicadores del mes y comparación con la provincia."],
    zonas:["Agrupaciones","Agrupaciones territoriales","Consulta los datos por ámbito territorial y la cobertura de cada agregado."],
    mapa:["Mapa","Mapa municipal de Córdoba","Selecciona un indicador y consulta sus valores por municipio."],
    alertas:["Variaciones atípicas del paro","Variaciones atípicas del paro","Consulta qué municipios se alejan de su evolución habitual del paro registrado."],
    fuentes:["Fuentes y notas","Fuentes y notas","Cobertura, definiciones y actualización de los datos."]
  };
  const state = { view:"resumen", resumen:"mensual", scope:"provincia", metric:0, range:"13", page:0, sort:{col:0,dir:-1} };
  let table = null, observation = null;
  let afiliacionProvincial;
  const { escape } = window.Valores;
  const esRanking = view => ["consultas","ranking20"].includes(view);
  const ranking20 = () => state.view === "ranking20";
  const padron = window.PADRON_INE;
  const municipios20 = M.municipios.filter(([codigo]) => padron?.municipios?.[codigo] > 20000);
  const ordenInicial = view => ({ col: esRanking(view) ? 3 : 0, dir: -1 });
  let revision = 0, busquedaEnCurso = false;
  function options(select, values, active) {
    select.replaceChildren(...values.map(([val, label]) => new Option(label,String(val),false,String(val)===String(active))));
  }
  const resumenEPA = () => state.view === "resumen" && state.resumen === "epa";
  const ambitoSerie = () => resumenEPA() ? "provincia" : state.scope;
  function metrics() {
    if (state.view === "resumen") return resumenEPA() ? [3,4] : [0,1,2];
    return state.scope==="provincia" && !esRanking(state.view) && !(state.view==="diagramas" && A.comparar()) ? [0,1,2,3,4] : [0,1,2];
  }
  function referenceScope() { return esRanking(state.view) ? "14021" : ambitoSerie(); }
  const consultaProvincial = () => !ranking20() && el.ambitoConsulta.value === "provincia";
  function serieProvincial() {
    if (state.metric !== 2) return { filas: M.datos("provincia", state.metric) };
    return afiliacionProvincial ??= C.afiliacionProvincial();
  }
  function coberturaProvincial(periodo, cobertura) {
    return [0, 1, 12].map(meses => cobertura.get(M.mesAnterior(periodo, meses)) ?? 0);
  }
  function syncSelects() {
    const allowed=metrics();
    if(!allowed.includes(state.metric))state.metric=allowed[0];
    el.territorio.value = ambitoSerie();
    el.territorio.disabled = resumenEPA();
    options(el.indicador,allowed.map(i=>[i,M.indicador(referenceScope(),i)]),state.metric);
    if(esRanking(state.view)){
      const old=el.periodo.value;
      const filas = consultaProvincial() ? serieProvincial().filas
        : (ranking20() ? municipios20 : M.municipios).flatMap(([code]) => M.datos(code, state.metric));
      const periods = [...new Set(filas.map(([p]) => p))].sort().reverse();
      options(el.periodo,periods.map(p=>[p,M.fecha(p)]),periods.includes(old)?old:periods[0]);
    }
  }
  // Periodos con dato para lo que se está consultando. Valor en AAAA-MM (los trimestres usan su mes de cierre).
  function periodosRango() {
    const filas = state.view === "diagramas" && A.comparar() ? A.periodosComparados(state.metric)
      : M.datos(ambitoSerie(), state.metric).map(([p]) => p);
    const unicos = new Map(filas.map(p => [M.mensual(p), M.fecha(p)]));
    return [...unicos].sort(([a], [b]) => a.localeCompare(b));
  }
  // Ajusta un valor al periodo disponible más cercano: hacia delante para «Desde» y hacia atrás para «Hasta».
  function ajustarFecha(valor, periodos, haciaDelante) {
    if (!valor) return "";
    const valores = periodos.map(([v]) => v);
    if (valores.includes(valor)) return valor;
    return (haciaDelante ? valores.find(v => v >= valor) : valores.findLast(v => v <= valor)) ?? (haciaDelante ? valores.at(-1) : valores[0]) ?? "";
  }
  function rellenarFechas(desde = el.desde.value, hasta = el.hasta.value) {
    const periodos = periodosRango(), recientes = periodos.slice().reverse();
    options(el.desde, [["", "Primer dato"], ...recientes], ajustarFecha(desde, periodos, true));
    options(el.hasta, [["", "Último dato"], ...recientes], ajustarFecha(hasta, periodos, false));
  }
  function applyRange(range) {
    state.range=range;
    const last=state.view==="resumen"
      ? metrics().map(i=>M.datos(ambitoSerie(),i).at(-1)?.[0]).filter(Boolean).map(M.mensual).sort().at(-1)
      : M.mensual(M.datos(state.view === "diagramas" && A.comparar() ? "provincia" : state.scope,
        state.metric).at(-1)?.[0] || "");
    rellenarFechas(range==="all"||!last?"":M.mesAnterior(last,Number(range)-1), range==="all"?"":last || "");
  }
  function filtered(metric = state.metric) {
    const desde=el.desde.value,hasta=el.hasta.value;
    return M.datos(ambitoSerie(),metric).filter(([p])=>(!desde||M.mensual(p)>=desde)&&(!hasta||M.mensual(p)<=hasta));
  }
  const mesLargo = new Intl.DateTimeFormat("es-ES", { month: "long", timeZone: "UTC" });
  function card(metric) {
    const ambito = ambitoSerie();
    const title = M.indicador(ambito, metric);
    const ultima = filtered(metric).at(-1);
    if (!ultima) return `<article class="card"><h3>${escape(title)}</h3><p class="empty">Sin datos en el periodo.</p></article>`;
    const [p] = ultima;
    const historico = M.datos(ambito, metric);
    const { municipal, dato, anterior, interanual, general, estacional } = C.estadisticas(historico, metric, p, ambito);
    const inicio = historico[0][0];
    const short=metric>=3?"Trimestre anterior":"Mes anterior";
    const recordLabel=M.esMinimo(metric)?"Mínimo":"Máximo";
    const mismoPeriodo = metric>=3 ? "del mismo trimestre" : "en un mes de " + mesLargo.format(new Date(p.slice(0,7) + "-01T00:00:00Z"));
    const recordValue = ({record}) => record
      ? C.datoVisible(record[1], metric, municipal, record[2]) + " · " + escape(M.fecha(record[0])) : "—";
    const distancia = C.detalle(general, metric, false, true, municipal);
    const css=delta=>M.esNumero(delta)&&delta!==0?(((metric===0||metric===3)?delta<0:delta>0)?"improve":"decrease"):"";
    return `<article class="card"><h3>${escape(title)}</h3><p class="value">${C.datoVisible(dato, metric, municipal)}</p><p class="period">${escape(M.fecha(p))}</p>
      <div class="variations"><div><span>${short}</span><b class="${css(anterior.aproximada ? null : anterior.cambio)}">${C.cambioVisible(anterior, metric, false, municipal)}</b></div>
      <div><span>Mismo periodo del año anterior</span><b class="${css(interanual.aproximada ? null : interanual.cambio)}">${C.cambioVisible(interanual, metric, false, municipal)}</b></div>
      <div><span>${recordLabel} desde ${escape(M.fecha(inicio))}</span><b>${recordValue(general)}</b></div>
      <div><span>Diferencia con el ${recordLabel.toLowerCase()}</span><b>${distancia}</b></div>
      <div><span>${recordLabel} ${escape(mismoPeriodo)}</span><b>${recordValue(estacional)}</b></div></div></article>`;
  }
  function chart(rows) {
    const ambito = ambitoSerie();
    const heading=M.indicador(ambito,state.metric);
    const coverage=rows.length?M.fecha(rows[0][0])+" – "+M.fecha(rows.at(-1)[0]):"Sin datos";
    return `<section class="panel"><div class="chart-head"><div><h2>${escape(heading)}</h2><p>${escape(M.nombre(ambito))} · ${escape(coverage)}</p></div></div>
      <div class="chart"><canvas id="grafico" tabindex="0" aria-label="${escape("Evolución de "+heading+" en "+M.nombre(ambito))}"></canvas><div id="tooltip" role="status" hidden></div></div>
      <p class="body-note">Pasa el ratón o toca el gráfico para ver el dato de cada periodo. Con el teclado, usa las flechas.${state.metric < 3 && rows.some(([, v]) => !M.esNumero(v) && v != null) ? " Las cifras no exactas se señalan con un marcador distinto." : ""}</p>
      <div class="chart-actions"><button class="text-button" data-go="registros">Ver valores en la tabla →</button></div></section>`;
  }
  function tablaDatos(rows, compare, provincia = null) {
    const columnas=compare?C.columnas(state.metric):[];
    const headers=compare?[provincia?"Ámbito":"Municipio",...columnas.map(([key, label]) =>
      label),
      ...(ranking20() ? ["Población total (" + padron?.ano + ")"] : [])]:
      ["Periodo","Dato",state.metric>=3?"Cambio trimestral":"Cambio mensual","Cambio interanual"];
    let full=rows.map(r=>r.slice());
    const {col,dir}=state.sort;
    const sortValue = r => {
      if (col === 0) return r[0];
      if (!compare) return col === 1 ? window.Valores.analizar(r[1])?.min : r[col].cambio;
      if (columnas[col - 1]) return C.orden(r[1], columnas[col - 1]);
      if (ranking20() && col === headers.length - 1) return r[3];
      return null;
    };
    full.sort((a,b)=>{
      const x=sortValue(a),y=sortValue(b);
      if(x==null||y==null)return x==null?(y==null?0:1):-1;
      if(col>0 && M.esNumero(x)!==M.esNumero(y))return M.esNumero(x)?-1:1;
      return dir*(typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y),"es"));
    });
    table={headers,rows:full,compare,columnas,provincia};
    return renderTabla();
  }
  function renderTabla(forPrint=false) {
    const {headers,rows,compare,columnas,provincia}=table;
    const municipal = M.afiliacionMunicipal(compare ? provincia ? "provincia" : "municipios" : state.scope, state.metric);
    const pages=Math.max(1,Math.ceil(rows.length/25));state.page=Math.min(state.page,pages-1);
    const block=forPrint?rows:rows.slice(state.page*25,state.page*25+25);
    const subtitulo = provincia ? provincia.fuente + " · " + M.fecha(el.periodo.value)
      : rows.length + (compare ? " municipios · " + M.fecha(el.periodo.value) : " periodos · " + M.nombre(state.scope));
    const metadatos = provincia?.cobertura;
    const total = M.municipios.length;
    const notaCobertura = metadatos ? `<p class="body-note stats-note">El total provincial suma la afiliación de los municipios a fin de mes.${metadatos.some(n => n < total) ? ` Hay dato de ${metadatos[0]} de ${total} municipios este mes, ${metadatos[1]} el mes anterior y ${metadatos[2]} hace un año. Si el número cambia, las comparaciones no son homogéneas.` : ""}</p>` : "";
    const cuerpo = block.map(r=>`<tr><th scope="row">${escape(compare?r[0]:M.fecha(r[0]))}</th>${
      compare?C.celdas(r[1],columnas,state.metric) + (ranking20() ? '<td class="number">' + C.datoVisible(r[3], 0) + "</td>" : ""):[C.datoVisible(r[1], state.metric, municipal), C.cambioVisible(r[2], state.metric, false, municipal), C.cambioVisible(r[3], state.metric, false, municipal)].map(v => `<td class="number">${v}</td>`).join("")
    }</tr>`).join("");
    return `<section class="panel ${compare?"stats-history":""}"><div class="table-actions"><div><h2>${escape(M.indicador(referenceScope(),state.metric))}</h2><p class="body-note">${escape(subtitulo)}</p></div></div>
    <div class="table-scroll" ${compare?'tabindex="0" role="region" aria-label="Comparación por periodo"':""}><table class="${compare?"stats-table":""}"><thead><tr>${headers.map((h,i)=>`<th scope="col" ${i?"class=number":""} ${!provincia&&state.sort.col===i?'aria-sort="'+(state.sort.dir===1?"ascending":"descending")+'"':""}>${provincia ? escape(h) : `<button data-sort="${i}">${escape(h)} ${state.sort.col===i?(state.sort.dir===1?"↑":"↓"):"↕"}</button>`}</th>`).join("")}</tr></thead>
    <tbody>${cuerpo}</tbody></table></div>
    ${ranking20() && padron ? `<p class="body-note stats-note">Municipios con más de 20.000 habitantes según el Padrón a 1 de enero de ${escape(padron.ano)}. La lista es la misma en todos los meses consultados. <a href="https://www.ine.es/jaxiT3/Tabla.htm?t=2901">INE · Padrón municipal</a>.</p>` : ""}
    ${notaCobertura}${C.leyenda(cuerpo)}
    ${!rows.length?'<p class="empty">No se encontraron datos con estos filtros.</p>':""}
    ${provincia ? "" : `<div class="pagination"><button data-page="-1" ${state.page===0?"disabled":""}>Anterior</button><span>Página ${state.page+1} de ${pages}</span><button data-page="1" ${state.page+1>=pages?"disabled":""}>Siguiente</button></div>`}</section>`;
  }
  function fuentes() {
    function cobertura(metric, municipal = false) {
      const territorios = municipal ? M.municipios.map(([code])=>code) : ["provincia"];
      const periodos = territorios.flatMap(code=>M.datos(code,metric).map(([p])=>p)).sort();
      return periodos.length ? M.fecha(periodos[0])+" – "+M.fecha(periodos.at(-1)) : "Sin datos";
    }
    return `<section class="panel notes"><h2>Procedencia y cobertura</h2>
      <p>Carga de datos generales del ${escape(fechaVisible)}.</p>
      <ul>
        <li>Paro municipal (${escape(cobertura(0,true))}) y contratos municipales (${escape(cobertura(1,true))}). <a href="https://www.sepe.es/HomeSepe/que-es-el-sepe/estadisticas/datos-estadisticos/municipios.html">SEPE · Series municipales</a></li>
        <li>Afiliación municipal a fin de mes (${escape(cobertura(2,true))}). <a href="https://www.seg-social.es/wps/portal/wss/internet/EstadisticasPresupuestosEstudios/Estadisticas/est8/est10/est305/c43ad8ea-fe79-4329-ac8e-e5758f3c4d7a/6609c55f-65e4-4e64-b1ab-8917fce27a84">TGSS · Total por régimen y municipio</a></li>
        <li>Afiliación media provincial desde 2012. Se publica el mismo día que el paro registrado. <a href="https://w6.seg-social.es/PXWeb/pxweb/es/">Seguridad Social · PXWeb, afiliados medios por provincia, régimen y sexo</a></li>
        <li>Paro registrado provincial (${escape(cobertura(0))}). <a href="https://www.sepe.es/HomeSepe/que-es-el-sepe/estadisticas/datos-avance/paro-prov.html">SEPE · Paro por provincias</a>. Hasta abril de 2005, estimaciones retrospectivas SISPE.</li>
        <li>Afiliación media provincial de 2004 a 2011. <a href="https://www.juntadeandalucia.es/institutodeestadisticaycartografia/boletincoyuntura/boletin.htm?p=14">IECA · Boletín de coyuntura provincial</a></li>
        <li>Contratos provinciales (${escape(cobertura(1))}). <a href="https://www.sepe.es/HomeSepe/que-es-el-sepe/estadisticas/datos-avance/contratos-prov.html">SEPE · Contratos por provincias</a></li>
        <li>Tasa de paro y ocupación provinciales trimestrales. <a href="https://www.ine.es/dyngs/INEbase/es/operacion.htm?c=Estadistica_C&amp;cid=1254736176918&amp;idp=1254735976595&amp;menu=resultados">INE · Encuesta de Población Activa</a></li>
      </ul><h2>Cómo interpretar las cifras</h2>
      <p>El histórico municipal de afiliación no tiene dato en junio de 2009, marzo de 2011 y diciembre de 2017 porque los ficheros de la Seguridad Social de esos meses contienen datos de otras fechas.</p>
      <dl class="glosario">
        <dt>≥ 100</dt><dd>100 o más. Para proteger el secreto estadístico, algunas cifras se publican como mínimo.</dd>
        <dt>&lt;5</dt><dd>Menos de 5 (de 0 a 4).</dd>
        <dt>5–9</dt><dd>Un valor entre 5 y 9. También se usa en las variaciones: «+5 a +9».</dd>
        <dt>≈ 1.338</dt><dd>Cifra estimada. Solo se usa en la afiliación municipal: se toma el mínimo publicado o el punto medio del intervalo. Las variaciones y los récords con ≈ son orientativos.</dd>
        <dt>No calculable</dt><dd>Con cifras no exactas no se puede saber si el dato sube o baja.</dd>
        <dt>—</dt><dd>Sin dato o sin un periodo con el que comparar.</dd>
        <dt>pp</dt><dd>Puntos porcentuales. Es la diferencia entre dos tasas: pasar del 14,5 % al 14,4 % es −0,1 pp.</dd>
        <dt>Mínimo / máximo histórico</dt><dd>El mejor dato de la serie desde su primer mes: el mínimo en paro y tasa de paro, el máximo en contratos, afiliación y ocupación. «Del mismo mes» compara solo meses iguales (por ejemplo, todos los octubres), lo que evita el efecto de la estacionalidad.</dd>
        <dt>Afiliación a fin de mes / media</dt><dd>Por municipio se publica la afiliación del último día del mes. El dato provincial del Resumen es la media mensual oficial, por eso no coincide con la suma de los municipios.</dd>
        <dt>Tasa de paro</dt><dd>Porcentaje de personas paradas sobre la población activa. Solo la publica la EPA del INE y solo para la provincia. Para los municipios, el visor muestra el paro registrado en el SEPE, que es una cifra de personas, no una tasa.</dd>
      </dl>
      <p>En los gráficos, las cifras no exactas se señalan con un marcador distinto.</p>
      <p>Sexo y edad: en los municipios, el paro se puede cruzar por sexo y edad; los contratos, por sexo y por tipo de contrato; la afiliación, por sexo, y puede mostrarse como intervalo. </p>
      ${notaAnosPoblacion()}
      ${estadosFuentes.length ? `<h2>Estado de los datos</h2>
      <p>Cada organismo publica en fechas distintas. «Normal» significa que el dato siguiente aún no se ha publicado y todavía está dentro de su plazo habitual. «Retraso» significa que ya debería estar disponible: hay que actualizar los datos o revisar la descarga.</p>
      <div class="table-scroll"><table><thead><tr><th scope="col">Fuente</th><th scope="col">Último dato</th><th scope="col">Estado</th></tr></thead><tbody>
      ${estadosFuentes.map(e => `<tr><th scope="row">${escape(window.Calendario.reglas[e.clave].nombre)}</th><td>${e.ultimo ? escape(M.fecha(e.ultimo)) : "—"}</td><td class="estado-${e.tipo}">${escape(window.Calendario.texto(e))}</td></tr>`).join("")}
      </tbody></table></div>` : ""}
      <p>Actualiza los datos desde las fuentes oficiales o desde el Excel de mercado laboral en <a href="actualizar.html">Actualizar datos</a>.</p></section>`;
  }
  function notaAnosPoblacion() {
    const anos = Object.keys(window.POBLACION_INE ?? {}).sort();
    const partes = [];
    if (anos.length) partes.push(`Población del INE (tamaño de las agrupaciones): 1 de enero de ${escape(anos[0])} a ${escape(anos.at(-1))}.`);
    if (padron?.ano) partes.push(`Padrón del ranking de más de 20.000 habitantes: 1 de enero de ${escape(padron.ano)}.`);
    if (anos.length && padron?.ano && String(padron.ano) !== anos.at(-1))
      partes.push("Ambas cifras se publican en fechas distintas, por lo que sus años pueden no coincidir.");
    return partes.length ? `<p>${partes.join(" ")}</p>` : "";
  }
  function filaConsulta(codigo, nombre, filas, periodo) {
    const info = C.estadisticas(filas, state.metric, periodo, codigo);
    return [nombre, info, null];
  }
  function render() {
    const actual = ++revision;
    observation?.disconnect();observation=null;table=null;
    window.Demografia.cerrar();
    const [nav,title,sub]=pages[state.view];
    $("ruta").textContent=nav;$("titulo").textContent=title;
    $("subtitulo").textContent = resumenEPA() ? "Encuesta de Población Activa (INE) · Provincia de Córdoba"
      : state.view === "resumen" ? "Paro registrado, contratos y afiliación con periodicidad mensual." : sub;
    $("filtro-resumen").hidden = state.view !== "resumen";
    document.querySelectorAll("[data-resumen]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.resumen === state.resumen)));
    document.querySelectorAll("[data-view]").forEach(b=>{
      if(b.dataset.view===state.view)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");
    });
    const compare=esRanking(state.view), sources=state.view==="fuentes";
    const propia = A.esPropia(state.view), diagrama = state.view === "diagramas";
    const combinado = diagrama && A.comparar();
    document.body.dataset.vista = state.view;
    $("filtros").hidden=sources||propia||["demografia","regimenes"].includes(state.view);
    $("csv").hidden=sources||state.view==="ficha";$("pdf").hidden=sources;
    for(const id of ["territorio","desde","hasta"])$("campo-"+id).hidden=compare;
    if (!compare && !sources) rellenarFechas();
    $("campo-periodo").hidden = !compare;
    $("campo-ambito-consulta").hidden = !compare || ranking20();
    $("campo-territorio").hidden = compare || combinado;
    $("campo-buscar").hidden=!compare||consultaProvincial();
    $("atajos").hidden=compare;
    document.querySelectorAll("[data-range]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.range===state.range)));
    const error=!compare&&el.desde.value&&el.hasta.value&&el.desde.value>el.hasta.value;
    $("filtro-error").textContent=error?"La fecha inicial debe ser anterior o igual a la final.":"";
    $("csv").disabled=Boolean(error);
    if(sources){el.panel.innerHTML=fuentes();return;}
    if (state.view === "demografia") {
      $("csv").disabled = $("pdf").disabled = true;
      window.Demografia.abrir(el.panel, () => actual === revision, () => guardarURL()).then(cargada => {
        if (cargada && actual === revision) $("csv").disabled = $("pdf").disabled = false;
      });
      return;
    }
    $("pdf").disabled = false;
    if (state.view === "regimenes") {
      el.panel.innerHTML = R.mostrar(state.scope);
      $("csv").disabled = !R.csv().length;
      return;
    }
    if (propia) {
      el.panel.innerHTML = A.mostrar(state.view, state.scope);
      $("csv").disabled = (A.csv()?.length ?? 0) < 2;
      return;
    }
    if (combinado) {
      el.panel.innerHTML = A.filtrosDiagrama(state.metric) + (error ? "" : A.grafico(state.metric, el.desde.value, el.hasta.value));
      if (!error) A.activarGrafico(el.panel, () => guardarURL(true));
      return;
    }
    if (diagrama && error) {
      el.panel.innerHTML = A.filtrosDiagrama(state.metric);
      return;
    }
    if(error){el.panel.innerHTML="";return;}
    if(compare) {
      const p=el.periodo.value;
      if (consultaProvincial()) {
        const { filas, cobertura } = serieProvincial();
        const provincia = cobertura
          ? { fuente: "Suma municipal de afiliación a fin de mes · TGSS", cobertura: coberturaProvincial(p, cobertura) }
          : { fuente: "Serie provincial · SEPE" };
        const rows = p ? [filaConsulta("provincia", M.nombre("provincia"), filas, p)] : [];
        el.panel.innerHTML = tablaDatos(rows, true, provincia);
        return;
      }
      const term=M.normal(el.buscar.value.trim());
      const rows=(ranking20() ? municipios20 : M.municipios).filter(([,n])=>M.normal(n).includes(term))
        .map(([code,name])=>[...filaConsulta(code, name, M.datos(code,state.metric), p), padron?.municipios?.[code]]);
      el.panel.innerHTML=tablaDatos(rows,true);
      if (ranking20()) $("csv").disabled = !rows.length;
      return;
    }
    const rows=filtered();
    if(state.view==="registros"){
      el.panel.innerHTML=tablaDatos(rows.map(([p])=>[p,...M.calcular(state.scope,state.metric,p)]),false);return;
    }
    el.panel.innerHTML=(state.view==="resumen"
      ? (resumenEPA() ? "" : I.resumen()) + (cartas => `<div class="cards">${cartas}</div>` + C.leyenda(cartas.replace(/<span>[^<]*<\/span>|<h3>[^<]*<\/h3>|<p class="period">[^<]*<\/p>/g, "")))(metrics().map(card).join("")) +
        (ambitoSerie() === "provincia" ? "" : `<p class="chart-actions"><button class="button" data-ficha="${state.scope}" data-ficha-mes="">Abrir ficha municipal</button></p>`)
      : A.filtrosDiagrama(state.metric)) + chart(rows);
    const media = diagrama && state.metric < 3 && A.suavizar()
      ? window.GraficosLaborales.media12(M.datos(state.scope,state.metric)) : null;
    if (media) el.panel.querySelector(".chart-actions").insertAdjacentHTML("beforebegin",
      '<p class="body-note">Línea discontinua: media de 12 meses consecutivos con datos exactos.</p>');
    const canvas=$("grafico");
    const draw=()=>window.dibujarSerie(canvas,rows,state.metric,media);
    draw();observation=new ResizeObserver(draw);observation.observe(canvas);
  }
  function go(view) {
    const previous=state.view;
    state.view=view;state.page=0;state.sort=ordenInicial(view);
    syncSelects();
    if(state.range && (previous==="resumen" || esRanking(previous) || view==="resumen" || view==="diagramas"))applyRange(state.range);
    actualizar();
  }
  options(el.territorio,[["provincia","Provincia de Córdoba"],...M.municipios],state.scope);
  function guardarURL(reemplazar = false) {
    const params = new URLSearchParams({
      vista: state.view, territorio: state.scope, indicador: state.metric, resumen: state.resumen,
      rango: state.range ?? "personalizado", desde: el.desde.value, hasta: el.hasta.value,
      ambito: el.ambitoConsulta.value, periodo: el.periodo.value, buscar: el.buscar.value,
      orden: state.sort.col, direccion: state.sort.dir, pagina: state.page + 1
    });
    if (state.view === "demografia") window.Demografia.guardar(params);
    if (state.view === "regimenes") params.set("mes-regimen", R.periodo());
    for (const [key, value] of [...params]) if (!value) params.delete(key);
    A.guardar(params);
    const hash = "#" + params;
    if (location.hash !== hash) history[reemplazar ? "replaceState" : "pushState"](null, "", hash);
  }
  function restaurarURL() {
    const params = new URLSearchParams(location.hash.slice(1));
    const vista = params.get("vista"), scope = params.get("territorio"), range = params.get("rango");
    state.view = Object.hasOwn(pages, vista) ? vista : "resumen";
    state.scope = scope === "provincia" || M.municipios.some(([codigo]) => codigo === scope) ? scope : "provincia";
    state.metric = Number(params.get("indicador") ?? 0);
    const grupo = params.get("resumen");
    state.resumen = grupo === "epa" || (grupo == null && state.view === "resumen" && [3,4].includes(state.metric)) ? "epa" : "mensual";
    state.range = range === "personalizado" ? null : ["13","60","all"].includes(range) ? range : "13";
    el.ambitoConsulta.value = params.get("ambito") === "provincia" ? "provincia" : "municipios";
    el.buscar.value = params.get("buscar") ?? "";
    el.periodo.value = "";
    A.restaurar(params);
    syncSelects();
    if ([...el.periodo.options].some(option => option.value === params.get("periodo"))) el.periodo.value = params.get("periodo");
    if (state.range) applyRange(state.range);
    if (params.has("desde") || params.has("hasta") || !state.range)
      rellenarFechas(params.has("desde") || !state.range ? params.get("desde") ?? "" : el.desde.value,
        params.has("hasta") || !state.range ? params.get("hasta") ?? "" : el.hasta.value);
    state.sort = ordenInicial(state.view);
    const orden = Number(params.get("orden"));
    const maximo = esRanking(state.view)
      ? C.columnas(state.metric).length + Number(ranking20()) : 3;
    if (params.has("orden") && Number.isInteger(orden) && orden >= 0 && orden <= maximo)
      state.sort = { col: orden, dir: params.get("direccion") === "1" ? 1 : -1 };
    const pagina = Number(params.get("pagina"));
    state.page = Number.isSafeInteger(pagina) && pagina > 0 ? pagina - 1 : 0;
    busquedaEnCurso = false;
    R.seleccionar(params.get("mes-regimen"));
    if (state.view === "demografia") window.Demografia.restaurar(params);
    else {
      const claves = [...params.keys()].filter(key => key.startsWith("dem-"));
      for (const key of claves) params.delete(key);
      if (claves.length) history.replaceState(null, "", "#" + params);
    }
    render();
  }
  function actualizar(reemplazar = false) {
    render();
    guardarURL(reemplazar);
  }
  el.territorio.addEventListener("change",()=>{state.scope=el.territorio.value;syncSelects();if(state.range)applyRange(state.range);state.page=0;actualizar();});
  el.indicador.addEventListener("change",()=>{
    state.metric=Number(el.indicador.value);
    if(esRanking(state.view))state.sort=ordenInicial(state.view);
    syncSelects();
    if(state.range&&!esRanking(state.view)&&state.view!=="resumen")applyRange(state.range);
    state.page=0;actualizar();
  });
  el.ambitoConsulta.addEventListener("change",()=>{syncSelects();state.page=0;actualizar();});
  for(const key of ["desde","hasta"])el[key].addEventListener("change",()=>{state.range=null;state.page=0;actualizar();});
  el.periodo.addEventListener("change",()=>{state.page=0;actualizar();});
  el.buscar.addEventListener("input", () => {
    state.page = 0;
    actualizar(busquedaEnCurso);
    busquedaEnCurso = true;
  });
  el.buscar.addEventListener("blur", () => { busquedaEnCurso = false; });
  $("limpiar").addEventListener("click",()=>{
    state.scope="provincia";state.metric=0;state.resumen="mensual";el.territorio.value=state.scope;el.buscar.value="";el.periodo.value="";
    el.ambitoConsulta.value="municipios";
    state.page=0;state.sort=ordenInicial(state.view);syncSelects();applyRange("13");actualizar();
  });
  el.panel.addEventListener("change", async event => {
    const campo = event.target;
    if (campo.id === "regimen-ambito" || campo.id === "regimen-periodo") {
      if (campo.id === "regimen-ambito") state.scope = campo.value;
      else R.seleccionar(campo.value);
      syncSelects();
      actualizar();
      $(campo.id)?.focus({preventScroll:true});
      return;
    }
    if (campo.dataset.territorial) {
      A.actualizar(campo);
      if (campo.id === "modoSerie") {
        syncSelects();
        if (state.range) applyRange(state.range);
      }
      actualizar();
      $(campo.id)?.focus({preventScroll:true});
    }
    if (campo.id !== "archivo-oficinas" || !campo.files.length) return;
    try {
      const texto = await campo.files[0].text();
      if (!campo.isConnected) return;
      window.TerritoriosVista.cargarOficinas(texto);
      actualizar();
      $("archivo-oficinas")?.focus({preventScroll:true});
    } catch (e) {
      if (campo.isConnected) $("estado-oficinas").textContent = e.message;
      campo.value = "";
    }
  });
  document.addEventListener("click",event=>{
    const mapa = event.target.closest("[data-municipio-mapa]");
    if (mapa) {
      const campo = $("mapaMunicipio");
      campo.value = mapa.dataset.municipioMapa;
      A.actualizar(campo);
      actualizar();
      return;
    }
    const b=event.target.closest("button");if(!b)return;
    if (b.dataset.resumen && b.dataset.resumen !== state.resumen) {
      state.resumen = b.dataset.resumen;
      syncSelects();
      if (state.range) applyRange(state.range);
      actualizar();
    }
    if (b.hasAttribute("data-copiar-mes")) I.copiar();
    if (b.dataset.ficha) {
      A.seleccionarFicha(b.dataset.ficha,b.dataset.fichaMes);
      go("ficha");
      $("municipioFicha")?.focus();
    }
    if (b.dataset.view || b.dataset.go) {
      if (b.dataset.go === "registros" && resumenEPA()) state.scope = ambitoSerie();
      go(b.dataset.view || b.dataset.go);
      if (b.dataset.go) $("titulo").scrollIntoView({block:"nearest"});
    }
    if(b.dataset.range){applyRange(b.dataset.range);state.page=0;actualizar();}
    if(b.dataset.sort!==undefined){
      const col=Number(b.dataset.sort);
      const relativa = esRanking(state.view) && ["anterior","interanual"].includes(table.columnas[col - 1]?.[0]);
      state.sort={col,dir:col===state.sort.col?-state.sort.dir:relativa?-1:1};state.page=0;
      actualizar();el.panel.querySelector(`[data-sort="${col}"]`)?.focus({preventScroll:true});
    }
    if(b.dataset.page){state.page+=Number(b.dataset.page);el.panel.innerHTML=renderTabla();guardarURL();}
  });
  const csvCell=x=>'"'+String(x??"").replaceAll('"','""')+'"';
  const registroCSV = ([p, dato, anterior, interanual], metric) => [p, C.datoCSV(dato, M.afiliacionMunicipal(ambitoSerie(), metric)), C.cambioCSV(anterior), C.cambioCSV(interanual)];
  $("csv").addEventListener("click",()=>{
    if (state.view === "regimenes") { descargarCSV(R.csv()); return; }
    if(state.view==="demografia"){descargarCSV(window.Demografia.csv());return;}
    if (A.esPropia(state.view) || state.view === "diagramas" && A.comparar()) {
      const filas = A.csv();
      if (filas?.length) descargarCSV(filas);
      return;
    }
    if(table?.compare){
      const { rows, headers, provincia } = table;
      const extra = [];
      if (ranking20()) extra.push(headers.at(-1));
      if (provincia) extra.push("Fuente");
      if (provincia?.cobertura) extra.push("Municipios con dato", "Municipios con dato el mes anterior", "Municipios con dato el mismo mes del año anterior");
      const metadatos = provincia ? [provincia.fuente, ...(provincia.cobertura ?? [])] : [];
      descargarCSV([[headers[0],"Periodo",...C.cabeceraCSV(state.metric),...extra],
        ...rows.map(([name,info,,totalPadron])=>[name,el.periodo.value,...C.filaCSV(info),
          ...(ranking20() ? [totalPadron] : []),...metadatos])]);
      return;
    }
    const headers=table
      ? [table.headers[0],"Periodo",...table.headers.slice(1)]
      : ["Territorio","Indicador","Periodo","Dato","Cambio respecto al periodo anterior","Cambio interanual"];
    const ambito = ambitoSerie();
    const rows=table?table.rows.map(r=>[M.nombre(ambito),...registroCSV(r, state.metric)]):
      (state.view==="resumen"?metrics():[state.metric]).flatMap(i=>filtered(i).map(([p])=>[M.nombre(ambito),M.indicador(ambito,i),...registroCSV([p,...M.calcular(ambito,i,p)], i)]));
    if(table)headers[0]="Territorio";
    descargarCSV([headers,...rows]);
  });
  function descargarCSV(filas){
    const csv="\ufeff"+filas.map(r=>r.map(csvCell).join(";")).join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
    const nombre = state.view === "resumen" ? "resumen-" + state.resumen : state.view;
    const link=document.createElement("a");link.href=url;link.download="mercado-laboral-"+nombre+".csv";link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  $("pdf").addEventListener("click",()=>{window.print();});
  window.addEventListener("beforeprint",()=>{if(table)el.panel.innerHTML=renderTabla(true);});
  window.addEventListener("afterprint",()=>{if(table)el.panel.innerHTML=renderTabla();});
  document.querySelector(".skip").addEventListener("click", event => {
    event.preventDefault();
    $("contenido").focus();
  });
  window.addEventListener("popstate", restaurarURL);
  restaurarURL();
  if (!location.hash) guardarURL(true);
})();
