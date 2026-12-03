"use strict";
window.AnalisisLaboral = (() => {
  const M = window.Modelo, T = window.TerritoriosVista, G = window.GraficosLaborales, I = window.Informes;
  const { escape: esc, esNumero } = window.Valores;
  const modos = [["individual", "Serie individual"], ["base", "Comparar · Base 100"], ["absoluto", "Comparar · Valores publicados"]];
  const state = {};
  const claves = ["municipioFicha","mesFicha","tipo","medida","mesZona","mapaMedida","mesMapa","mapaMunicipio",
    "mesAlerta","modoSerie","municipio1","municipio2","municipio3","media","mesComparado"];
  const propias = { zonas:T.zonas, mapa:T.mapa, alertas:T.alertas, ficha };
  // Meses en los que el municipio tiene paro, contratos o afiliación.
  const periodos = codigo => [...new Set([0,1,2].flatMap(i => M.datos(codigo,i).map(([p]) => p)))].sort().reverse();
  let csv, comparacionActual;

  function ficha(scope) {
    const existe = c => M.municipios.some(([codigo]) => codigo === c);
    const codigo = [state.municipioFicha, scope, "14021"].find(existe) ?? M.municipios[0][0];
    const meses = periodos(codigo), periodo = meses.includes(state.mesFicha) ? state.mesFicha : meses[0];
    return { html: `<section class="panel filters"><div class="controls controles-informes">
      ${T.filtro("municipioFicha", "Municipio", M.municipios, codigo)}${T.filtroMes("mesFicha", meses, periodo)}
      </div></section>${I.ficha(codigo, periodo)}`, csv: [] };
  }
  function mostrar(view, scope) {
    const resultado = propias[view](view === "ficha" ? scope : state);
    csv = resultado.csv;
    return resultado.html;
  }
  function seleccionarFicha(c, p) {
    state.municipioFicha = c;
    state.mesFicha = p;
  }
  const modo = () => modos.some(([id]) => id === state.modoSerie) ? state.modoSerie : "individual";
  const comparar = () => modo() !== "individual";
  const suavizar = () => state.media === "1";
  function filtrosDiagrama(metric = 0) {
    const comparado = comparar();
    const seleccion = municipioComparado();
    const controles = [T.filtro("modoSerie", "Visualización", modos, modo())];
    if (comparado) for (let i = 0; i < 3; i++) {
      const opcionales = i > 0 ? [[ "", "Sin municipio adicional" ]] : [];
      const valores = M.municipios.filter(([c]) => c === seleccion[i] || !seleccion.includes(c));
      controles.push(T.filtro("municipio"+(i+1), "Municipio " + (i+1), [...opcionales,...valores], seleccion[i]));
    }
    return `<section class="panel filters"><div class="controls controles-informes">${controles.join("")}</div>
      ${metric < 3 || comparado ? `<label class="activar-media"><input type="checkbox" id="media" data-territorial="media"${suavizar() ? " checked" : ""}> Mostrar media móvil de 12 meses</label>` : ""}</section>`;
  }
  function municipioComparado() {
    const existe = c => M.municipios.some(([codigo]) => codigo === c);
    const lista = [state.municipio1 ?? "14021", state.municipio2 ?? "14038", state.municipio3 ?? ""];
    return lista.map((c,i) => existe(c) && lista.indexOf(c) === i ? c : i ? "" : M.municipios.find(([id]) => !lista.includes(id))?.[0]);
  }
  function detalleGrafico(fechas) {
    if (!fechas.length) return "";
    const p = fechas.includes(state.mesComparado) ? state.mesComparado : fechas.at(-1);
    return `<div class="detalle-comparado">
      <div class="controls controles-informes">${T.filtroMes("mesComparado", fechas.slice().reverse(), p, false)}</div>
      <dl></dl>
      </div>`;
  }
  function grafico(metric, desde, hasta) {
    const tipo = modo(), ids = municipioComparado().filter(Boolean);
    const result = G.comparar(ids, metric, tipo, desde, hasta, suavizar());
    comparacionActual = { result, tipo };
    const { fechas, datos, base } = result;
    const etiqueta = metric === 2 && tipo !== "absoluto" ? "Afiliación" : M.indicador("14021", metric);
    const notaBase = tipo === "base" && (base ? "Base 100: cada serie vale 100 en " + M.fecha(base) + " y el resto de meses muestra su evolución desde entonces (110 = un 10 % más). Es el primer mes con cifra exacta en todos los territorios elegidos."
      : "No se puede calcular la base 100: en el periodo elegido no hay ningún mes con cifra exacta en todos los territorios.");
    const notaAfiliacion = metric === 2 && (tipo === "absoluto"
      ? "La provincia es la suma de la afiliación de los municipios a fin de mes, para poder compararla con ellos. Puede ser un mínimo si algún municipio no publica su cifra exacta."
      : "Para la provincia se usa la afiliación media mensual oficial y para los municipios, la del último día del mes, que es la única que se publica por municipio.");
    const notaMedia = suavizar() && "Línea discontinua: media de 12 meses consecutivos con datos exactos.";
    const numeroCSV = v => esNumero(v) ? String(Number(v.toFixed(6))).replace(".", ",") : v;
    csv = [["Periodo", ...datos.flatMap(({codigo}) => [M.nombre(codigo), ...(suavizar() ? [M.nombre(codigo)+" · Media 12 meses"] : [])])],
      ...fechas.map((p, i) => [p, ...datos.flatMap(({valores,medias}) => [
        numeroCSV(valores[i]), ...(suavizar() ? [numeroCSV(medias[i])] : [])])])];
    return `<section class="panel"><h2>${esc(etiqueta)} · ${esc(modos.find(([id]) => id === tipo)[1].split(" · ")[1])}</h2>
      ${G.combinado(result, tipo)}${detalleGrafico(fechas)}
      ${[notaBase,notaAfiliacion,notaMedia].filter(Boolean).map(n => '<p class="body-note">'+esc(n)+'</p>').join("")}
      </section>`;
  }
  function activarGrafico(panel, guardarURL) {
    const { result, tipo } = comparacionActual;
    G.activarComparado(panel, result, tipo, (mes, guardar) => {
      state.mesComparado = mes;
      if (guardar) guardarURL();
    });
  }
  function actualizar(campo) {
    state[campo.dataset.territorial] = campo.type === "checkbox" ? campo.checked ? "1" : "0" : campo.value;
  }
  function restaurar(params) {
    for (const key of claves) {
      const valor = params.get("a-"+key);
      if (valor === null) delete state[key];
      else state[key] = key === "tipo" && valor === "ate" ? "mancomunidad" : valor;
    }
  }
  function guardar(params) {
    for (const key of claves) if (Object.hasOwn(state,key)) params.set("a-"+key,state[key]);
  }
  // Periodos con dato en alguno de los territorios del gráfico comparado.
  function periodosComparados(metric) {
    const territorios = ["provincia", ...municipioComparado().filter(Boolean)];
    return [...new Set(territorios.flatMap(c => M.datos(c, metric).map(([p]) => p)))].sort();
  }
  return { esPropia: view => Object.hasOwn(propias,view), mostrar, seleccionarFicha, comparar, suavizar, periodosComparados,
    filtrosDiagrama, grafico, activarGrafico, actualizar, restaurar, guardar, csv: () => csv };
})();
