"use strict";
window.TerritoriosVista = (() => {
  const M = window.Modelo, V = window.Valores, C = window.Comparaciones, P = window.Poblacion;
  const { escape: esc, esNumero } = V;
  const numeros = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });
  const mesesMunicipales = new Map();
  function meses(metric) {
    if (!mesesMunicipales.has(metric)) {
      const fechas = new Set(M.municipios.flatMap(([c]) => M.datos(c, metric).map(([p]) => p)));
      mesesMunicipales.set(metric, [...fechas].sort().reverse());
    }
    return mesesMunicipales.get(metric);
  }
  const opciones = (valores, actual) => valores.map(([key, nombre]) =>
    `<option value="${esc(key)}"${String(key) === String(actual) ? " selected" : ""}>${esc(nombre)}</option>`).join("");
  const filtro = (id, label, valores, actual, renderizar = true) => `<label>${label}<select id="${id}"${renderizar ? ` data-territorial="${id}"` : ""}>${opciones(valores, actual)}</select></label>`;
  const filtroMes = (id, periodos, p, renderizar) => filtro(id, "Mes", periodos.map(m => [m, M.fecha(m)]), p, renderizar);
  const rango = '<div class="table-scroll" tabindex="0" role="region" aria-label="Resultados">';
  const codigos = new Set(M?.municipios.map(([c]) => c));
  const grupos = Object.fromEntries(Object.entries(window.TERRITORIOS).map(([tipo, zonas]) => [tipo,
    zonas.map(([nombre, ids]) => [nombre, ids.map(n => "14" + String(n).padStart(3, "0")).filter(c => codigos.has(c))])]));
  let oficinas = [];
  const cache = new Map();

  function cargarOficinas(texto) {
    const [cabecera, ...filas] = texto.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
    if (cabecera.trim().toLowerCase() !== "codigo ine;oficina") throw Error("La primera fila debe ser «Codigo INE;Oficina».");
    const zonas = new Map(), vistos = new Set();
    for (const [i, linea] of filas.entries()) {
      if (!linea.trim()) continue;
      const [codigo, oficina, extra] = linea.split(";").map(c => c.trim());
      if (extra !== undefined || !codigos.has(codigo) || !oficina || vistos.has(codigo))
        throw Error(`Revisa el código, la oficina o los duplicados en la fila ${i + 2}.`);
      vistos.add(codigo);
      if (!zonas.has(oficina)) zonas.set(oficina, []);
      zonas.get(oficina).push(codigo);
    }
    if (!vistos.size) throw Error("El CSV debe incluir al menos una asignación.");
    oficinas = [...zonas].sort(([a], [b]) => a.localeCompare(b, "es"));
    for (const key of cache.keys()) if (key.startsWith("oficina:")) cache.delete(key);
  }
  function suma(tipo, indice, lista, metric) {
    const key = [tipo, indice, metric].join(":");
    if (!cache.has(key)) cache.set(key, C.agregarMunicipios(lista, metric));
    return cache.get(key);
  }
  function compararCobertura(info, datos, p) {
    return Object.fromEntries([["anterior", 1], ["interanual", 12]].map(([campo, n]) => {
      const anterior = M.mesAnterior(p, n);
      return [campo, datos.miembros.get(p) && datos.miembros.get(p) === datos.miembros.get(anterior) ? info[campo] : {}];
    }));
  }
  function coberturaMunicipal(miembros, metric, p) {
    const cifras = miembros.map(c => V.analizar(M.valor(c, metric, p)));
    const exactos = cifras.filter(r => r?.tipo === "exacto").length;
    const conLimite = cifras.filter(r => r && r.tipo !== "exacto").length;
    return [exactos, conLimite, miembros.length - exactos - conLimite];
  }
  function variacionExacta(miembros, p, previo, total) {
    const pares = miembros.map(c => [M.valor(c, 2, p), M.valor(c, 2, previo)])
      .filter(([actual, anterior]) => esNumero(actual) && esNumero(anterior));
    const [actual, anterior] = pares.reduce(([a,b], [x,y]) => [a+x,b+y], [0,0]);
    const cambio = pares.length ? V.variacion(actual, anterior) : {};
    const rango = V.analizar(total);
    const cuota = pares.length && rango?.min > 0 ? actual / rango.min : null;
    return { cambio, municipios: pares.length, cuota, maxima: cuota !== null && rango.tipo !== "exacto" };
  }
  const porcentajeCuota = new Intl.NumberFormat("es-ES", { style: "percent", maximumFractionDigits: 1 });
  function detalleVariacion({ cambio, municipios, cuota, maxima }, total) {
    const visible = maxima ? Math.ceil(cuota * 1000 - 1e-9) / 1000 : cuota;
    const textoCuota = cuota === null ? "" : ", " + (maxima ? "hasta " : "") + porcentajeCuota.format(visible) + " de la afiliación de la zona";
    return C.cambioVisible(cambio, 2, true) +
      `<small>${municipios} de ${total} con dato exacto en ambos meses${esc(textoCuota)}</small>`;
  }
  const cuotaPoblacion = new Intl.NumberFormat("es-ES", { style: "percent", maximumFractionDigits: 1 });
  function zonas(state) {
    const tipos = [["mancomunidad", "Mancomunidades"], ["comarca", "Comarcas agrarias"], ["oficina", "Oficinas SAE · asignación aportada"]];
    const tipo = tipos.some(([id]) => id === state.tipo) ? state.tipo : "mancomunidad";
    const metric = [0, 1, 2].includes(Number(state.medida)) ? Number(state.medida) : 0;
    const lista = tipo === "oficina" ? oficinas : grupos[tipo];
    const periodos = meses(metric), p = periodos.includes(state.mesZona) ? state.mesZona : periodos[0];
    const metadatos = ["Municipios exactos","Municipios con límite o intervalo","Municipios sin dato"];
    const cabeceraMuestra = periodo => ["Municipios comparados · " + periodo, "Cuota de la afiliación del mes elegido (%) · " + periodo,
      "Tipo de cuota · " + periodo];
    const csv = [["Agrupación", "Zona", "Periodo", "Indicador", "Dato", "Variación mensual", "Variación mensual (%)",
      "Variación interanual", "Variación interanual (%)", ...metadatos, "Municipios asignados",
      ...["Mes anterior","Año anterior"].flatMap(p => metadatos.map(m => m + " · " + p)),
      ...(metric === 2 ? [...cabeceraMuestra("Mensual"), ...cabeceraMuestra("Interanual")] : []),
      ...(metric === 0 ? ["Población de 16 a 64 años", "Año de la población", "Peso en la población provincial (%)"] : [])]];
    // Tamaño de cada zona: población de 16 a 64 años (INE) y su peso en la provincia.
    const poblacionZona = miembros => {
      const info = miembros.map(c => P.consultar(c, p));
      if (!p || !info.length || info.some(x => !x.habitantes)) return null;
      return { habitantes: info.reduce((n, x) => n + x.habitantes, 0), ano: info[0].ano };
    };
    const poblacionProvincia = metric === 0 ? poblacionZona(M.municipios.map(([c]) => c)) : null;
    const celdaPoblacion = (zona, provincia = false) => {
      if (!zona) return '<td class="number">—</td>';
      const peso = poblacionProvincia ? zona.habitantes / poblacionProvincia.habitantes : null;
      return `<td class="number">${C.datoVisible(zona.habitantes, 0)}<small>INE ${esc(zona.ano)}${!provincia && peso !== null ? " · " + esc(cuotaPoblacion.format(peso)) + " de la provincia" : ""}</small></td>`;
    };
    const csvPoblacion = zona => !zona ? ["", "", ""] : [zona.habitantes, zona.ano,
      poblacionProvincia ? String(Number((zona.habitantes * 100 / poblacionProvincia.habitantes).toFixed(6))).replace(".", ",") : ""];
    const rows = !p ? "" : lista.map(([nombre, miembros], i) => {
      const totales = suma(tipo, i, miembros, metric);
      const referencias = [0, 1, 12].map(n => M.mesAnterior(p, n));
      const cobertura = referencias.map(m => coberturaMunicipal(miembros, metric, m));
      const info = C.estadisticas(totales.filas, metric, p);
      const muestras = metric === 2 ? referencias.slice(1).map(m => variacionExacta(miembros, p, m, info.dato)) : [];
      const { anterior, interanual } = compararCobertura(info, totales, p);
      const [mensual, anual] = metric === 2 ? muestras.map(m => m.cambio) : [anterior, interanual];
      const zona = metric === 0 ? poblacionZona(miembros) : null;
      csv.push([tipos.find(([key]) => key === tipo)[1], nombre, p, M.indicador("14021", metric), C.datoCSV(info.dato),
        C.cambioCSV(mensual), C.cambioCSV(mensual, { porcentaje: true }), C.cambioCSV(anual),
        C.cambioCSV(anual, { porcentaje: true }), ...cobertura[0], miembros.length, ...cobertura.slice(1).flat(),
        ...muestras.flatMap(({municipios, cuota, maxima}) => [municipios,
          cuota === null ? "" : C.cambioCSV({porcentaje:maxima ? Math.ceil(cuota * 1e8 - 1e-9) / 1e8 : cuota},{porcentaje:true}),
          cuota === null ? "" : maxima ? "Máxima" : "Exacta"]), ...(metric === 0 ? csvPoblacion(zona) : [])]);
      const variaciones = metric === 2 ? muestras.map(m => detalleVariacion(m, miembros.length)) :
        [mensual, anual].map(cambio => C.cambioVisible(cambio, metric, true));
      return `<tr><th scope="row"><details><summary>${esc(nombre)}</summary><p>${esc(miembros.map(M.nombre).sort((a,b) => a.localeCompare(b,"es")).join(", "))}</p></details></th>
        <td class="number">${C.datoVisible(info.dato, metric)}</td>
        ${variaciones.map(v => '<td class="number">' + v + '</td>').join("")}
        ${metric === 0 ? celdaPoblacion(zona) : ""}
        <td class="number cobertura-zona">${cobertura[0].map((n,i) => `<span><b>${n}</b> ${["exactos","con límite","sin dato"][i]}</span>`).join("")}</td></tr>`;
    }).join("");
    const filaProvincia = metric === 0 && p ? (() => {
      const info = C.estadisticas(M.datos("provincia", 0), 0, p);
      return `<tfoot><tr><th scope="row">Provincia de Córdoba</th><td class="number">${C.datoVisible(info.dato, 0)}</td>
        ${[info.anterior, info.interanual].map(c => '<td class="number">' + C.cambioVisible(c, 0, true) + "</td>").join("")}
        ${celdaPoblacion(poblacionProvincia, true)}<td class="number">${M.municipios.length} municipios</td></tr></tfoot>`;
    })() : "";
    const descripcion = {
      mancomunidad: 'Siete zonas que reúnen los 77 municipios sin repetir ninguno. Vega del Guadalquivir incluye Córdoba capital y sigue la comarca de su oficina comarcal agraria (OCA). Delimitaciones: <a href="https://bop.dipucordoba.es/visor-pdf/13-03-2026/BOP-A-2026-735.pdf">municipios de cada mancomunidad (BOP)</a> · <a href="https://www.juntadeandalucia.es/sites/default/files/inline-files/2025/02/Plan%20Transformaci%C3%B3n%20Oficinas%20Comarcales%20Agrarias%20%28OCA%29.pdf">comarca de la Vega (OCA)</a>.',
      comarca: 'Zonas de las oficinas comarcales agrarias (OCA) de la Junta de Andalucía. Las tres oficinas de Los Pedroches se agrupan en una sola comarca. <a href="https://www.juntadeandalucia.es/sites/default/files/inline-files/2025/02/Plan%20Transformaci%C3%B3n%20Oficinas%20Comarcales%20Agrarias%20%28OCA%29.pdf">Delimitación comarcal</a>.',
      oficina: 'Carga un CSV que indique la oficina SAE de cada municipio. Solo admite municipios atendidos por una única oficina: para repartir un municipio entre varias haría falta el dato por oficina o código postal.'
    }[tipo];
    return { csv, html: `<section class="panel filters"><div class="controls controles-informes">
      ${filtro("tipo", "Agrupación", tipos, tipo)}${filtro("medida", "Indicador", [0,1,2].map(i => [i, M.indicador("14021", i)]), metric)}
      ${filtroMes("mesZona", periodos, p)}
      </div><p class="body-note">${descripcion}</p>
      ${tipo === "oficina" ? `<label class="archivo-oficinas">CSV local con cabecera <code>Codigo INE;Oficina</code><input type="file" id="archivo-oficinas" accept=".csv,text/csv"></label>
      <p id="estado-oficinas" class="body-note" role="status">${lista.length ? lista.reduce((n,[,c]) => n+c.length,0) + " municipios asignados de " + codigos.size + ". " : ""}La asignación se conserva mientras la página está abierta.</p>` : ""}
      </section>
      ${rows ? `<section class="panel">${rango}<table class="tabla-zonas"><thead><tr><th scope="col">Zona</th><th scope="col" class="number">Dato</th>
      <th scope="col" class="number">Variación mensual</th><th scope="col" class="number">Interanual</th>${metric === 0 ? '<th scope="col" class="number">Población de 16 a 64 años</th>' : ""}<th scope="col" class="number">Cobertura</th></tr></thead>
      <tbody>${rows}</tbody>${filaProvincia}</table></div>${metric === 0 ? `<p class="body-note"><b>Población de 16 a 64 años:</b> tamaño de cada zona según el INE (1 de enero) y su peso en la población de la provincia. Ayuda a valorar las cifras de paro: unos pocos parados más o menos pesan mucho más en una zona pequeña.</p>` : ""}
      <p class="body-note"><b>Cobertura:</b> cuántos municipios de la zona tienen en el mes elegido una cifra exacta, una cifra no exacta (por secreto estadístico) o ningún dato. Si no todos son exactos, el total de la zona es aproximado o un mínimo (≥).</p>
      <p class="body-note">${metric === 2 ? "Las variaciones de afiliación suman solo los municipios con cifra exacta en los dos meses comparados. Debajo se indica cuántos son y qué parte de la afiliación de la zona representan." : "Las variaciones solo se calculan si el mes de comparación tiene dato de los mismos municipios."}</p>${C.leyenda(rows.replace(/<details>[\s\S]*?<\/details>|<td class="number cobertura-zona">[\s\S]*?<\/td>/g, ""))}</section>` : '<p class="panel empty">Sin datos para esta agrupación.</p>'}` };
  }

  // Indicadores del mapa: [id, nombre, métrica, meses de comparación, cortes fijos ±(a, b) en %].
  // Los cortes se eligieron a partir de la distribución municipal de los últimos 36 meses (datos/datos.js).
  const indicadoresMapa = [
    ["paro", "Paro registrado", 0], ["paroMensual", "Variación mensual del paro (%)", 0, 1, [2, 6]],
    ["interanual", "Variación interanual del paro (%)", 0, 12, [5, 15]], ["contratos", "Contratos registrados", 1],
    ["contratosInteranual", "Variación interanual de los contratos (%)", 1, 12, [10, 30]],
    ["afiliacionInteranual", "Variación interanual de la afiliación (%)", 2, 12, [2, 5]], ["afiliacion", "Afiliación a fin de mes", 2]];
  const unidadesMapa = [["parado", "parados"], ["contrato", "contratos"], ["afiliado", "afiliados"]];
  const BASE_PEQUENA = 50;
  const menos = texto => String(texto).replace(/-(?=\d)/g, "−");
  function mapa(state) {
    const geo = window.MAPA_CORDOBA;
    if (!geo) return { csv: [], html: '<p class="panel empty">No se ha encontrado la geometría municipal.</p>' };
    const [medida, nombreIndicador, metric, n, fijos] = indicadoresMapa.find(([id]) => id === state.mapaMedida) ?? indicadoresMapa[2];
    const variacion = !!n, mejoraSubiendo = metric !== 0;
    // Solo meses en los que el indicador elegido puede calcularse: las variaciones necesitan el mes de comparación.
    const todos = meses(metric);
    const periodos = variacion ? todos.filter(m => todos.includes(M.mesAnterior(m, n))) : todos;
    const p = periodos.includes(state.mesMapa) ? state.mesMapa : periodos[0];
    if (!p) return {csv: [], html: '<p class="panel empty">No hay meses para este indicador.</p>'};
    const previo = variacion ? M.mesAnterior(p, n) : null;
    const comparacion = n === 1 ? "el mes anterior" : "un año antes";
    const unidad = (valor, municipal) => {
      const r = V.analizar(valor);
      return V.formato(valor, metric, { municipal }) + " " + unidadesMapa[metric][r?.tipo === "exacto" && r.min === 1 ? 0 : 1];
    };
    // Texto con cifras absolutas: «51 parados (nov 2026) · 42 un año antes · +9 · +21,4 %».
    const detalle = (dato, base, cambio, municipal = false) => menos([unidad(dato, municipal) + " (" + M.fecha(p) + ")",
      V.formato(base, metric, { municipal }) + " " + comparacion,
      cambio.noCalculable ? "no calculable" : V.formatoCambio(cambio.cambio, cambio.cota, metric, { municipal, aproximada: cambio.aproximada }),
      cambio.noCalculable ? "" : V.formatoCambio(cambio.porcentaje, cambio.cotaPorcentaje, metric, { porcentaje: true, aproximada: cambio.aproximada })]
      .filter(Boolean).join(" · "));
    const lista = M.municipios.map(([c, nombre]) => {
      const dato = M.valor(c, metric, p);
      if (!variacion) return { c, nombre, v: esNumero(dato) ? dato : null, texto: V.formato(dato, metric),
        detalle: menos(unidad(dato) + " (" + M.fecha(p) + ")"), csv: [C.datoCSV(dato)] };
      const base = M.valor(c, metric, previo), rango = V.analizar(base);
      // En afiliación municipal se estiman (≈) las cifras no exactas, como en el resto de la aplicación.
      const cambio = V.variacion(dato, base, metric === 2);
      const exacto = esNumero(cambio.porcentaje) && !cambio.cotaPorcentaje && !cambio.aproximada;
      const pequena = !!rango && rango.max < BASE_PEQUENA;
      return { c, nombre, v: exacto ? cambio.porcentaje * 100 : null, pequena,
        texto: cambio.noCalculable ? "no calculable" : menos(V.formatoCambio(cambio.porcentaje, cambio.cotaPorcentaje, 0, { porcentaje: true, aproximada: cambio.aproximada })),
        detalle: detalle(dato, base, cambio, metric === 2),
        csv: [C.cambioCSV(cambio, { porcentaje: true }), C.datoCSV(dato), C.datoCSV(base), previo, C.cambioCSV(cambio), pequena ? "Sí" : "No"] };
    });
    const exactos = lista.map(d => d.v).filter(esNumero).sort((a,b) => a-b);
    const min = Math.min(...exactos), max = Math.max(...exactos);
    // Variaciones: cortes fijos y simétricos, para que un municipio extremo no comprima la escala. Absolutos: quintiles.
    const cortes = variacion ? [-fijos[1], -fijos[0], fijos[0], fijos[1]] : !exactos.length || min === max ? []
      : [...new Set([1,2,3,4].map(i => Number(exactos[Math.floor((exactos.length - 1) * i / 5)].toFixed(2))))];
    const signo = v => menos((variacion && v > 0 ? "+" : "") + numeros.format(v)) + (variacion ? " %" : "");
    const clase = ({v, texto}) => !esNumero(v) ? texto === "—" ? "mapa-vacio" : "mapa-cota"
      : "mapa-" + cortes.filter(b => v > b).length;
    const actual = lista.find(x => x.c === state.mapaMunicipio);
    const sentidos = mejoraSubiendo ? ["descenso intenso", "descenso", "estabilidad", "aumento", "aumento intenso"]
      : ["bajada intensa del paro", "bajada del paro", "estabilidad", "subida del paro", "subida intensa del paro"];
    const leyenda = (idx, b) => {
      const rango = idx === 0 ? "≤ " + signo(b) : idx === cortes.length ? "> " + signo(cortes[idx-1])
        : "> " + signo(cortes[idx-1]) + " a " + signo(b);
      return rango + (variacion ? " · " + sentidos[idx] : "");
    };
    const niveles = cortes.length ? [...cortes, null].map((b, idx) => ["mapa-" + idx, leyenda(idx, b)]) :
      exactos.length ? [["mapa-0", signo(min)]] : [];
    // Referencia provincial calculada con la serie «provincia».
    const provincia = M.valor("provincia", metric, p);
    const cambioProvincia = variacion ? V.variacion(provincia, M.valor("provincia", metric, previo)) : null;
    const media = metric === 2 ? " (afiliación media mensual)" : "";
    const referencia = provincia == null ? "—" : variacion
      ? menos(V.formatoCambio(cambioProvincia.porcentaje, cambioProvincia.cotaPorcentaje, 0, { porcentaje: true }))
      : menos(unidad(provincia));
    const detalleProvincia = provincia != null && variacion ? detalle(provincia, M.valor("provincia", metric, previo), cambioProvincia) : "";
    const notaProvincia = metric !== 2 ? "" : variacion
      ? "La variación provincial usa la afiliación media mensual y la municipal, la del último día del mes: sirve como referencia orientativa."
      : "La cifra provincial es la afiliación media del mes y la municipal, la del último día del mes: no son comparables y la suma de los municipios no coincide con ella.";
    const pequenos = lista.filter(d => d.pequena && geo.caminos[d.c]);
    const sentido = variacion ? `<p class="body-note mapa-sentido">Azul: mejora (${mejoraSubiendo ? "sube " + (metric === 1 ? "la contratación" : "la afiliación") : "baja el paro"}). Teja: empeora (${mejoraSubiendo ? "baja " + (metric === 1 ? "la contratación" : "la afiliación") : "sube el paro"}).</p>` : "";
    const textosLeyenda = [...niveles, ["mapa-cota", metric === 2 ? "Cifra no exacta o estimada (secreto estadístico)" : "Cifra no exacta (secreto estadístico)"],
      ["mapa-vacio", "Sin dato"], ...(variacion ? [["mapa-base", `Base pequeña: menos de ${BASE_PEQUENA} ${unidadesMapa[metric][1]} ${comparacion} (porcentaje poco fiable)`]] : []),
      ["mapa-borde", "Municipio seleccionado"]];
    const cabecera = ["Código INE", "Municipio", "Periodo", nombreIndicador, ...(variacion ? [M.indicador("14021", metric) + " · periodo",
      M.indicador("14021", metric) + " · periodo de comparación", "Periodo de comparación", "Diferencia absoluta", `Base pequeña (menos de ${BASE_PEQUENA})`] : [])];
    const titulo = d => d.nombre + " · " + (variacion ? d.detalle : d.texto) + (d.pequena ? " · Base pequeña: porcentaje poco fiable" : "");
    return { csv: [cabecera, ...lista.map(({c,nombre,csv}) => [c,nombre,p,...csv])], html: `<section class="panel filters"><div class="controls controles-informes">
      ${filtro("mapaMedida", "Indicador", indicadoresMapa.map(([id, nombre]) => [id, nombre]), medida)}${filtroMes("mesMapa", periodos, p)}
      ${filtro("mapaMunicipio", "Municipio", [["","Selecciona un municipio"], ...M.municipios], actual?.c ?? "")}</div></section>
      <section class="panel mapa-panel${variacion ? " mapa-divergente" : ""}${variacion && mejoraSubiendo ? " mapa-invertida" : ""}"><div class="mapa-datos">
      ${actual ? `<div class="mapa-seleccion"><small>Municipio seleccionado</small><h2 id="mapa-nombre">${esc(actual.nombre)}</h2>
      <p id="mapa-dato">${esc(actual.texto)}</p>${variacion ? `<p id="mapa-detalle">${esc(actual.detalle)}</p>` : ""}
      ${actual.pequena ? `<p class="mapa-aviso">Base pequeña (menos de ${BASE_PEQUENA} ${unidadesMapa[metric][1]} ${comparacion}): el porcentaje es poco fiable.</p>` : ""}
      <button class="button" data-ficha="${esc(actual.c)}" data-ficha-mes="${esc(p)}">Abrir ficha municipal</button></div>` :
      '<p class="body-note">Selecciona un municipio en el mapa o en el desplegable para ver su dato.</p>'}
      <div class="mapa-provincia"><small>Referencia provincial · ${esc(M.fecha(p))}</small>
      <p id="mapa-provincia">Provincia de Córdoba${esc(media)}: <b>${esc(referencia)}</b></p>${detalleProvincia ? `<p class="mapa-provincia-detalle">${esc(detalleProvincia)}</p>` : ""}
      ${notaProvincia ? `<p class="body-note">${notaProvincia}</p>` : ""}</div>
      <p class="mapa-titulo-leyenda">${esc(nombreIndicador)} · ${esc(M.fecha(p))}</p>${sentido}
      <ul aria-label="Leyenda del mapa: ${esc(nombreIndicador)}">${textosLeyenda.map(([c,t]) =>
        `<li><span class="${c}" aria-hidden="true"></span>${esc(t)}</li>`).join("")}</ul>
      ${metric === 2 && !variacion ? '<p class="body-note">Afiliación del último día del mes en cada municipio.</p>' : ""}
      ${variacion ? `<p class="body-note">Escala fija: ±${numeros.format(fijos[0])} % y ±${numeros.format(fijos[1])} %, igual para todos los meses, para poder comparar mapas de distintos periodos. Los porcentajes se colorean solo con cifras exactas en los dos meses.</p>` : '<p class="body-note">Cada color agrupa aproximadamente una quinta parte de los municipios con dato exacto.</p>'}
      ${C.leyenda([actual?.detalle, detalleProvincia, referencia].filter(Boolean).join(" "))}</div>
      <svg class="mapa-municipios" viewBox="${geo.viewBox}" role="img" aria-label="Mapa temático de los municipios de Córdoba: ${esc(nombreIndicador)}, ${esc(M.fecha(p))}. Selecciona un municipio en el desplegable o en el mapa.">
      <defs><pattern id="mapa-rayas" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0,5L5,0"/></pattern>
      <pattern id="mapa-puntos" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.1"/></pattern></defs>
      ${lista.map(d => geo.caminos[d.c] ? `<path class="${clase(d)}" data-municipio-mapa="${d.c}" fill-rule="evenodd" d="${geo.caminos[d.c]}"><title>${esc(titulo(d))}</title></path>` : "").join("")}
      ${pequenos.map(d => `<path class="mapa-base-pequena" aria-hidden="true" fill-rule="evenodd" d="${geo.caminos[d.c]}"/>`).join("")}
      ${actual && geo.caminos[actual.c] ? `<path class="mapa-activo" aria-hidden="true" d="${geo.caminos[actual.c]}"/>` : ""}
      </svg><p class="body-note mapa-fuente"><a href="https://centrodedescargas.cnig.es/CentroDescargas/catalogo.do?Serie=LILIM">Geometría simplificada · IGN/CNIG · CC BY 4.0</a></p></section>` };
  }

  const mediana = datos => {
    const serie = [...datos].sort((a,b) => a-b), mitad = Math.floor(serie.length / 2);
    return serie.length % 2 ? serie[mitad] : (serie[mitad - 1] + serie[mitad]) / 2;
  };
  function alertas(state) {
    // Hacen falta 24 variaciones interanuales previas: el primer mes evaluable es 36 meses posterior al primer dato.
    const primero = meses(0).at(-1);
    const periodos = primero ? meses(0).filter(m => m >= M.mesAnterior(primero, -36)) : [];
    const p = periodos.includes(state.mesAlerta) ? state.mesAlerta : periodos[0];
    if (!p) return {csv: [], html: '<p class="panel empty">No hay datos para calcular variaciones atípicas.</p>'};
    const historial = window.GraficosLaborales.periodos(M.mesAnterior(p,60), M.mesAnterior(p,1));
    let evaluados = 0;
    const lista = M.municipios.flatMap(([c,nombre]) => {
      const variacion = mes => V.variacion(M.valor(c,0,mes), M.valor(c,0,M.mesAnterior(mes,12)));
      const { cambio, porcentaje, cotaPorcentaje } = variacion(p);
      const anteriores = historial.map(variacion).filter(v => esNumero(v.porcentaje) && !v.cotaPorcentaje).map(v => v.porcentaje);
      if (!esNumero(porcentaje) || cotaPorcentaje || anteriores.length < 24) return [];
      evaluados++;
      const habitual = mediana(anteriores);
      const distancia = porcentaje - habitual;
      const umbral = Math.max(.05, 3 * 1.4826 * mediana(anteriores.map(v => Math.abs(v - habitual))));
      return Math.abs(distancia) > umbral && Math.abs(cambio) >= 3
        ? [{c,nombre,cambio,porcentaje,habitual,distancia,umbral,meses:anteriores.length}] : [];
    }).sort((a,b) => Math.abs(b.distancia/b.umbral) - Math.abs(a.distancia/a.umbral));
    const porcentajeTexto = new Intl.NumberFormat("es-ES", { style:"percent", maximumFractionDigits:1 });
    const sentido = a => a.distancia < 0 ? "Mejor de lo habitual" : "Peor de lo habitual";
    const frase = a => {
      const cambio = a.porcentaje === 0 ? "El paro se mantiene respecto a hace un año" :
        `El paro ${a.porcentaje < 0 ? "baja" : "sube"} un ${porcentajeTexto.format(Math.abs(a.porcentaje))} respecto a hace un año`;
      return `${cambio}. En ${a.nombre}, la variación interanual habitual de los 5 años anteriores fue del ${porcentajeTexto.format(a.habitual).replace("-", "−")}.`;
    };
    const nombre = lista.length === 1 ? "municipio con variación atípica" : "municipios con variación atípica";
    return { csv: [["Periodo","Municipio","Sentido","Cambio en personas","Variación interanual (%)","Mediana histórica (%)","Desviación (pp)","Umbral (pp)","Meses de referencia"],
      ...lista.map(a => [p,a.nombre,sentido(a),a.cambio,a.porcentaje*100,a.habitual*100,a.distancia*100,a.umbral*100,a.meses])],
      html: `<section class="panel filters"><div class="controls controles-informes">${filtroMes("mesAlerta",periodos,p)}</div></section>
      <section class="panel"><h2>${lista.length} ${nombre} · ${evaluados} evaluados</h2>
      <p class="body-note">Señala los municipios cuyo paro ha evolucionado en el último año de forma muy distinta a lo normal en ellos. «Mejor de lo habitual»: el paro baja más (o sube menos) que de costumbre. «Peor de lo habitual»: sube más (o baja menos). Son avisos para revisar, no conclusiones.</p>
      ${lista.length ? `${rango}<table class="tabla-atipicas"><thead><tr><th scope="col">Municipio</th><th scope="col">Sentido</th>
      <th scope="col">Qué ha cambiado en el paro</th></tr></thead><tbody>${lista.map(a =>
        `<tr><th scope="row"><button class="text-button" data-ficha="${a.c}" data-ficha-mes="${p}">${esc(a.nombre)}</button></th>
        <td><span class="sentido ${a.distancia < 0 ? "sentido-bajo" : "sentido-alto"}">${sentido(a)}</span></td>
        <td>${esc(frase(a))}</td></tr>`).join("")}</tbody></table></div>` : ""}
      <details class="metodo-atipicas"><summary>Cómo se detectan las variaciones atípicas</summary>
      <p class="body-note">Para cada municipio se compara la variación del paro respecto a hace un año con su variación habitual, que es la mediana de las variaciones de los 5 años anteriores. Hacen falta al menos 24 meses con cifras exactas. Un municipio aparece si se cumplen tres condiciones: el paro ha cambiado en 3 personas o más, la diferencia con lo habitual supera 5 puntos porcentuales y, además, es mucho mayor que las oscilaciones normales de ese municipio (más de tres veces su dispersión habitual, medida con la desviación absoluta mediana).</p>
      ${lista.length ? `<p class="body-note">Diferencia mínima exigida a cada municipio este mes</p><ul>${lista.map(a =>
        `<li>${esc(a.nombre)} · ${esc(V.formatoCambio(a.umbral*100,null,3,{distancia:true}))}</li>`).join("")}</ul>` : ""}</details></section>` };
  }
  return { filtro, filtroMes, cargarOficinas, zonas, mapa, alertas };
})();
