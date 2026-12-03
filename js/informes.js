"use strict";
window.Informes = (() => {
  const M = window.Modelo, C = window.Comparaciones, P = window.Poblacion, V = window.Valores;
  const { escape: esc, esNumero } = V;
  const meses = new Intl.DateTimeFormat("es-ES", { month: "long", timeZone: "UTC" });
  const numero = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1, useGrouping: "always" });
  const porcentaje = new Intl.NumberFormat("es-ES", { style: "percent", maximumFractionDigits: 1 });
  const ultimoMes = () => [0, 1, 2].map(metric => M.datos("provincia", metric).at(-1)?.[0]).filter(Boolean).sort().at(-1) ?? "";
  const mes = periodo => meses.format(new Date(periodo + "-01T00:00:00Z"));
  let afiliacion;
  const provincia = metric => metric === 2 ? (afiliacion ??= C.afiliacionProvincial()).filas : M.datos("provincia", metric);
  const celdas = (inf, i) => [C.datoVisible(inf.dato, i, inf.municipal), C.cambioVisible(inf.anterior, i, true, inf.municipal), C.cambioVisible(inf.interanual, i, true, inf.municipal)]
    .map(v => "<td>" + v + "</td>").join("");

  function tablaFicha(codigo, metric, solicitado) {
    const local = M.datos(codigo, metric), referencia = provincia(metric);
    const ultimoComparable = local.findLast(([periodo]) => periodo <= solicitado)?.[0];
    const p = ultimoComparable ?? solicitado;
    const fechaAnterior = p !== solicitado ? ` <small>· último dato disponible: ${esc(M.fecha(p))}</small>` : "";
    const cobertura = metric === 2 ? [0, 1, 12].map(n => afiliacion.cobertura.get(M.mesAnterior(p, n)) ?? 0) : [];
    const usarVariaciones = (datos, info) => {
      if (metric !== 2) return info;
      return { ...info, ...Object.fromEntries([["anterior", 1], ["interanual", 12]].map(([key, paso]) =>
        [key, datos.miembros.get(p) === datos.miembros.get(M.mesAnterior(p, paso)) ? info[key] : {}])) };
    };
    const infoMunicipal = C.estadisticas(local, metric, p, codigo);
    const infoProvincia = C.estadisticas(referencia, metric, p);
    const comparadas = usarVariaciones(afiliacion, infoProvincia);
    const total = M.municipios.length;
    const notaProvincia = metric !== 2 ? "" : (() => {
      const partes = ["El total provincial suma la afiliación de los municipios a fin de mes, por eso no coincide con la media mensual del Resumen."];
      if (V.analizar(infoProvincia.dato)?.tipo !== "exacto")
        partes.push(cobertura[0] < total ? `Solo hay dato de ${cobertura[0]} de ${total} municipios, así que el total es un mínimo (≥).`
          : "Se muestra como mínimo (≥) porque algún municipio no publica su cifra exacta.");
      const omitidas = [["anterior", "el mes anterior", cobertura[1]], ["interanual", "hace un año", cobertura[2]]]
        .filter(([key]) => !Object.keys(comparadas[key] ?? {}).length);
      if (omitidas.length) partes.push("No se compara con " + omitidas.map(([, texto, n]) => texto + ` (dato de ${n} municipios)`).join(" ni con ") +
        " porque los municipios con dato no son los mismos que este mes.");
      return "<p>" + partes.join(" ") + "</p>";
    })();
    return `<article class="ficha-indicador"><h3>${esc(M.indicador(codigo, metric))}${fechaAnterior}</h3>
      <table><thead><tr><th scope="col">Ámbito</th><th scope="col">Dato</th><th scope="col">Mes anterior</th><th scope="col">Interanual</th></tr></thead>
      <tbody><tr><th scope="row">${esc(M.nombre(codigo))}</th>${celdas(infoMunicipal, metric)}</tr>
      <tr><th scope="row">Provincia</th>${celdas(comparadas, metric)}</tr></tbody></table>
      ${window.GraficosLaborales.mini(local, p)}
      ${notaProvincia}
      </article>`;
  }

  function ficha(codigo, p) {
    if (!p) return '<p class="panel empty">No hay datos mensuales cargados.</p>';
    const contenido = [0, 1, 2].map(i => tablaFicha(codigo, i, p)).join("");
    return `<section class="panel ficha-municipal">
      <header><h2>${esc(M.nombre(codigo))}</h2><p>${esc(mes(p))} de ${esc(p.slice(0, 4))} · Código INE ${esc(codigo)}</p></header>
      ${contenido}
      ${C.leyenda((contenido.match(/<tbody>[\s\S]*?<\/tbody>/g) ?? []).join(" "), { grafico: true }).replace('class="body-note leyenda"', 'class="ficha-nota leyenda"')}
      <p class="ficha-nota">Cada gráfico muestra los 12 meses anteriores a la fecha del dato. Fuentes: SEPE (paro y contratos) y Seguridad Social (afiliación).</p>
      </section>`;
  }
  function datoMes(periodo) {
    const serie = M.datos("provincia", 0), nombreMes = mes(periodo);
    const info = C.estadisticas(serie, 0, periodo);
    if (!esNumero(info.dato)) return "";
    const cambio = ({ cambio: diferencia, porcentaje: ratio }, referencia) => {
      if (!esNumero(diferencia)) return "";
      const verbo = diferencia < 0 ? "bajó" : diferencia > 0 ? "subió" : "se mantuvo estable";
      const magnitud = diferencia ? ` en ${numero.format(Math.abs(diferencia))} personas` : "";
      const relativo = diferencia && esNumero(ratio) ? ` (${porcentaje.format(ratio).replace("-", "−")})` : "";
      return `${verbo}${magnitud}${relativo} respecto a ${referencia}`;
    };
    const mensual = cambio(info.anterior, mes(M.mesAnterior(periodo, 1)));
    const interanual = cambio(info.interanual, nombreMes + " del año anterior");
    const partes = [`En ${nombreMes} de ${periodo.slice(0, 4)}, el paro registrado en la provincia de Córdoba se situó en ${numero.format(info.dato)} personas${mensual ? " y " + mensual : ""}`];
    if (interanual) partes.push("En términos interanuales, " + interanual);
    const estacionales = serie.filter(([p]) => p <= periodo && p.slice(4) === periodo.slice(4));
    const anteriores = estacionales.slice(0, -1);
    if (anteriores.length && info.estacional.record?.[0] === periodo) {
      partes.push(`Fue la cifra más baja para un mes de ${nombreMes} desde ${estacionales[0][0].slice(0, 4)}, primer año disponible para ese mes`);
    } else if (anteriores.length && anteriores.every(([, v]) => esNumero(v) && v >= info.dato) && anteriores.some(([, v]) => v === info.dato)) {
      partes.push(`Igualó el mínimo para un mes de ${nombreMes} de la serie, que comienza en ${estacionales[0][0].slice(0, 4)}`);
    }
    return partes.join(". ") + ".";
  }
  function resumen() {
    const periodo = M.datos("provincia", 0).at(-1)?.[0];
    const texto = periodo && datoMes(periodo);
    if (!texto) return "";
    return `<section class="panel nota-mensual">
      <div class="panel-top"><h2>Dato del mes · Provincia</h2><button type="button" class="button" data-copiar-mes>Copiar texto</button></div>
      <p id="texto-mensual">${esc(texto)}</p><span class="body-note" id="estado-copia" role="status"></span></section>`;
  }
  async function copiar() {
    const texto = document.getElementById("texto-mensual");
    const estado = document.getElementById("estado-copia");
    try {
      await navigator.clipboard.writeText(texto.textContent);
      estado.textContent = "Texto copiado.";
    } catch {
      const rango = document.createRange();
      rango.selectNodeContents(texto);
      const seleccion = document.getSelection();
      seleccion.removeAllRanges();
      seleccion.addRange(rango);
      const copiado = document.execCommand?.("copy");
      if (copiado) seleccion.removeAllRanges();
      estado.textContent = copiado ? "Texto copiado." : "Texto seleccionado. Pulsa Ctrl+C para copiar.";
    }
  }
  return { ficha, ultimoMes, provincia, resumen, datoMes, copiar };
})();
