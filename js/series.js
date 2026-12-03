"use strict";
window.GraficosLaborales = (() => {
  const M = window.Modelo, V = window.Valores;
  const { escape: esc, esNumero } = V;
  const colores = ["#007638", "#255c9b", "#a8461c", "#754c94"];
  const fmt = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });
  const periodos = (desde, hasta) => {
    if (!desde || !hasta) return [];
    const fechas = [];
    for (let p = hasta, i = 0; p >= desde; p = M.mesAnterior(hasta, ++i)) fechas.push(p);
    return fechas.reverse();
  };
  function media12(filas) {
    const mapa = new Map(filas);
    return new Map(filas.map(([p]) => {
      const valores = Array.from({ length: 12 }, (_, i) => mapa.get(M.mesAnterior(p, i)));
      return [p, valores.every(esNumero) ? valores.reduce((a, b) => a + b, 0) / 12 : null];
    }));
  }
  function trayecto(valores, x, y) {
    let previo = false;
    return valores.map((v, i) => {
      const segmento = esNumero(v) ? (previo ? " L" : " M") + x(i).toFixed(1) + "," + y(v).toFixed(1) : "";
      previo = esNumero(v);
      return segmento;
    }).join("");
  }
  function marcas(valores, x, y, incluirExactos) {
    return valores.map((v, i) => {
      const rango = V.analizar(v), px = x(i);
      if (!rango) return "";
      const { min, max, tipo } = rango;
      const py = y(min);
      if (tipo === "exacto") return incluirExactos ? `<circle cx="${px}" cy="${py}" r="2.4"/>` : "";
      if (!Number.isFinite(max)) return `<path d="M${px-3},${py+3}l3,-4 3,4"/>`;
      const superior = y(max);
      return `<path d="M${px},${py}V${superior} M${px-3},${py}h6 M${px-3},${superior}h6"/>`;
    }).join("");
  }
  function limites(series) {
    const valores = series.flatMap(serie => serie.map(V.analizar).filter(Boolean)
      .flatMap(({ min, max }) => Number.isFinite(max) ? [min, max] : [min]));
    if (!valores.length) return null;
    const min = Math.min(...valores), max = Math.max(...valores);
    const margen = (max - min || Math.max(1, Math.abs(max) / 8)) * .1;
    return [min - margen, max + margen];
  }
  function mini(filas, p) {
    const fechas = periodos(M.mesAnterior(p, 11), p);
    const mapa = new Map(filas);
    const valores = fechas.map(fecha => mapa.get(fecha));
    const limitesY = limites([valores]);
    if (!limitesY) return '<p class="body-note">Sin datos para dibujar la evolución.</p>';
    const [min, max] = limitesY;
    const x = i => 8 + i * 584 / 11, y = v => 49 - (v - min) * 40 / (max - min);
    return `<svg class="mini-serie" viewBox="0 0 600 68" role="img" aria-label="Evolución municipal de los últimos doce meses">
      <path class="linea-guia" d="M8,52H592"/><path class="linea-serie" d="${trayecto(valores, x, y)}"/>
      <g class="marcas-serie">${marcas(valores, x, y, true)}</g>
      <text x="8" y="65">${esc(M.fecha(fechas[0]))}</text><text x="592" y="65" text-anchor="end">${esc(M.fecha(p))}</text></svg>`;
  }

  function comparar(codigos, metric, modo, desde, hasta, suavizar) {
    const codigosSerie = ["provincia", ...codigos];
    const series = codigosSerie.map(c => [c, new Map(metric === 2 && c === "provincia" && modo === "absoluto" ?
      window.Informes.provincia(2) : M.datos(c, metric))]);
    const disponibles = [...new Set(series.flatMap(([, s]) => [...s.keys()]))].sort();
    const fechas = disponibles.length ? periodos(
      desde > disponibles[0] ? desde : disponibles[0],
      hasta && hasta < disponibles.at(-1) ? hasta : disponibles.at(-1)) : [];
    const base = modo === "base" ? fechas.find(p => series.every(([, s]) => esNumero(s.get(p)) && s.get(p) > 0)) : null;
    return { base, fechas, datos: series.map(([codigo, serie]) => {
      function escala(v, p) {
        if (modo === "absoluto" || v == null) return v;
        return esNumero(v) && base && p >= base ? v * 100 / serie.get(base) : null;
      }
      const ajustada = new Map([...serie].map(([p, v]) => [p, escala(v, p)]));
      const media = suavizar ? media12([...serie]) : null;
      return { codigo, valores: fechas.map(p => ajustada.get(p)), medias: suavizar ?
        fechas.map(p => escala(media.get(p), p)) : [] };
    }) };
  }
  function formato(v, modo) {
    if (!esNumero(v)) return V.formato(v, 0);
    return fmt.format(v);
  }
  function ejesComparados({ fechas, datos }) {
    const bounds = limites(datos.flatMap(({ valores, medias }) => [valores, medias]));
    if (!bounds) return null;
    const [min, max] = bounds;
    const x = i => 68 + (fechas.length === 1 ? 345 : i * 690 / (fechas.length - 1));
    const y = v => 210 - (v - min) * 192 / (max - min);
    const indice = px => Math.max(0, Math.min(fechas.length - 1, Math.round((px - 68) * (fechas.length - 1) / 690)));
    return { min, max, x, y, indice };
  }
  function combinado(result, modo) {
    const { fechas, datos } = result;
    const ejes = ejesComparados(result);
    if (!ejes) return '<p class="empty">Sin datos comparables para el periodo elegido.</p>';
    const { min, max, x, y } = ejes;
    const lineas = Array.from({ length: 5 }, (_, i) => {
      const valor = min + (max - min) * i / 4, py = y(valor);
      return `<path class="linea-guia" d="M68,${py}H758"/><text x="60" y="${py + 4}" text-anchor="end">${esc(formato(valor, modo))}</text>`;
    }).join("");
    const cantidad = Math.min(6, fechas.length);
    const etiquetas = Array.from({ length: cantidad }, (_, i) => {
      const posicion = cantidad === 1 ? 0 : Math.round((fechas.length - 1) * i / (cantidad - 1));
      return `<text text-anchor="middle" x="${x(posicion)}" y="233">${esc(M.fecha(fechas[posicion]))}</text>`;
    }).join("");
    return `<div class="leyenda-series">${datos.map(({ codigo }, i) => `<span class="serie-${i}">${esc(M.nombre(codigo))}</span>`).join("")}</div>
      <div class="grafico-comparado">
      <svg class="series-combinadas" viewBox="0 0 800 243" tabindex="0" role="img" aria-label="Evolución comparada por territorio" aria-describedby="ayuda-comparada">
      ${lineas}${etiquetas}${datos.map(({ valores, medias }, i) => `<g data-linea-comparada stroke="${colores[i]}" fill="${colores[i]}">
      <path class="linea-serie" d="${trayecto(valores, x, y)}"/><path class="linea-serie media-movil" d="${trayecto(medias, x, y)}"/>
      ${marcas(valores, x, y, fechas.length < 32)}</g>`).join("")}
      <line class="cursor-comparado" y1="16" y2="211" hidden/>
      </svg>
      <div class="recuadro-comparado" hidden></div><p class="solo-lectores" data-comparado-lectura aria-live="polite"></p>
      </div>
      <p id="ayuda-comparada" class="body-note">Pasa el cursor, toca el gráfico o usa las flechas con el gráfico enfocado para consultar un mes.</p>`;
  }
  function activarComparado(panel, result, modo, cambiarMes) {
    const select = panel.querySelector("#mesComparado");
    const svg = panel.querySelector(".series-combinadas");
    if (!select) return;
    const ejes = svg && ejesComparados(result);
    const { fechas, datos } = result;
    const puntero = svg?.closest(".grafico-comparado");
    const detalle = panel.querySelector(".detalle-comparado dl");
    const tooltip = puntero?.querySelector(".recuadro-comparado");
    const guia = svg?.querySelector(".cursor-comparado");
    const series = [...(svg?.querySelectorAll("[data-linea-comparada]") ?? [])];
    let indice = fechas.indexOf(select.value), resaltada = -1;

    function cercania(i, py) {
      let masCercana = -1, distancia = Infinity;
      for (const [j, { valores, medias }] of datos.entries()) {
        const rango = V.analizar(valores[i]);
        const bordes = rango ? [ejes.y(rango.min), ejes.y(Number.isFinite(rango.max) ? rango.max : rango.min)] : [];
        const diferencia = rango ? Math.max(bordes[1] - py, py - bordes[0], 0) : Infinity;
        const distanciaMedia = esNumero(medias[i]) ? Math.abs(ejes.y(medias[i]) - py) : Infinity;
        const d = Math.min(diferencia, distanciaMedia);
        if (d < distancia) { distancia = d; masCercana = j; }
      }
      return masCercana;
    }
    function mostrar(i, py, visible, guardar) {
      indice = i;
      select.value = fechas[i];
      const valores = datos.map(({ codigo, valores, medias }) => ({
        nombre: M.nombre(codigo), dato: formato(valores[i], modo),
        media: medias.length ? formato(medias[i], modo) : null
      }));
      const filas = valores.map(({ nombre, dato, media }, j) => `<div class="serie-${j}">
        <dt>${esc(nombre)}</dt><dd>${esc(dato)}${media !== null ? "<small>Media móvil: " + esc(media) + "</small>" : ""}</dd></div>`).join("");
      detalle.innerHTML = filas;
      cambiarMes(fechas[i], guardar);
      if (!svg) return;
      const candidata = py == null ? -1 : cercania(i, py);
      if (candidata !== resaltada) {
        if (resaltada >= 0) series[resaltada].classList.remove("linea-destacada");
        if (candidata >= 0) series[candidata].classList.add("linea-destacada");
        resaltada = candidata;
        svg.classList.toggle("con-linea-destacada", candidata >= 0);
      }
      const x = ejes.x(i);
      guia.setAttribute("x1", x);
      guia.setAttribute("x2", x);
      guia.removeAttribute("hidden");
      tooltip.hidden = !visible;
      if (visible) {
        tooltip.innerHTML = `<strong>${esc(M.fecha(fechas[i]))}</strong><dl>${filas}</dl>`;
        tooltip.classList.toggle("recuadro-izquierda", x > 400);
      }
      if (guardar) puntero.querySelector("[data-comparado-lectura]").textContent = M.fecha(fechas[i]) + ". " +
        valores.map(({ nombre, dato, media }) => nombre + ": " + dato + (media !== null ? ", media móvil: " + media : "")).join(". ");
    }
    select.addEventListener("change", () => mostrar(fechas.indexOf(select.value), null, false, true));
    if (!svg) return;
    const ocultar = () => {
      tooltip.hidden = true;
      if (resaltada >= 0) series[resaltada].classList.remove("linea-destacada");
      resaltada = -1;
      svg.classList.remove("con-linea-destacada");
    };
    const desdePuntero = (event, guardar) => {
      const matriz = svg.getScreenCTM();
      if (!matriz) return;
      const punto = new DOMPoint(event.clientX, event.clientY).matrixTransform(matriz.inverse());
      if (punto.x < 68 || punto.x > 758 || punto.y < 16 || punto.y > 211) { ocultar(); return; }
      const i = ejes.indice(punto.x);
      if (guardar || tooltip.hidden || indice !== i || resaltada !== cercania(i, punto.y)) mostrar(i, punto.y, true, guardar);
    };
    svg.addEventListener("pointermove", e => { if (e.pointerType !== "touch") desdePuntero(e, false); });
    svg.addEventListener("pointerdown", e => desdePuntero(e, true));
    svg.addEventListener("pointerleave", () => { if (document.activeElement !== svg) ocultar(); });
    svg.addEventListener("blur", ocultar);
    svg.addEventListener("focus", () => { if (tooltip.hidden) mostrar(indice, null, true, false); });
    svg.addEventListener("keydown", e => {
      const movimientos = { ArrowLeft: indice - 1, ArrowRight: indice + 1, Home: 0, End: fechas.length - 1 };
      if (!Object.hasOwn(movimientos, e.key)) { if (e.key === "Escape") ocultar(); return; }
      e.preventDefault();
      mostrar(Math.max(0, Math.min(fechas.length - 1, movimientos[e.key])), null, true, true);
    });
    mostrar(indice, null, false, false);
  }
  return { mini, periodos, media12, comparar, combinado, activarComparado, formato };
})();
