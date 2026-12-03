"use strict";
window.Plausibilidad = (() => {
  const indicadores = ["paro", "contratos", "afiliación", "tasa EPA", "ocupación EPA"];
  const umbrales = [[25, .5], [50, 3], [50, .5], [5, .35], [10, .35]];
  const indice = p => Number(p.slice(0, 4)) * (p.includes("T") ? 4 : 12) + Number(p.slice(p.includes("T") ? -1 : -2)) - 1;
  const etiqueta = (n, trimestre) => trimestre ? Math.floor(n / 4) + "T" + (n % 4 + 1) :
    Math.floor(n / 12) + "-" + String(n % 12 + 1).padStart(2, "0");
  function revisar(anterior, nueva) {
    const avisos = [];
    const previos = Object.keys(anterior?.nombres ?? {}), nuevos = Object.keys(nueva.nombres);
    const altas = nuevos.filter(c => !previos.includes(c)), bajas = previos.filter(c => !nuevos.includes(c));
    if (anterior && (altas.length || bajas.length)) {
      const cambios = [altas.length ? "altas " + altas.join(", ") : "", bajas.length ? "bajas " + bajas.join(", ") : ""].filter(Boolean);
      avisos.push("El listado pasa de " + previos.length + " a " + nuevos.length + " municipios (" + cambios.join("; ") + ").");
    }
    const huecos = [], saltos = [];
    const poblacion = window.POBLACION_INE ?? {};
    const ultimoAno = Object.keys(poblacion).sort().at(-1);
    for (const [codigo, filas] of Object.entries(nueva.series)) {
      const lugar = nueva.nombres[codigo] ?? "Provincia";
      indicadores.forEach((indicador, i) => {
        const posicion = i + 1, trimestre = i >= 3;
        const serie = filas.filter(row => row[posicion] != null);
        const historico = (anterior?.series[codigo] ?? []).filter(row => row[posicion] != null);
        const antes = new Map(historico.map(row => [row[0], row[posicion]]));
        const inicioAnterior = historico[0]?.[0], finAnterior = historico.at(-1)?.[0];
        const nuevosPeriodos = new Set(serie.map(row => row[0]));
        if (serie.length) {
          const inicio = indice(serie[0][0]), fin = indice(serie.at(-1)[0]);
          for (let n = inicio; n <= fin; n++) {
            const p = etiqueta(n, trimestre);
            const faltaNueva = !inicioAnterior || p < inicioAnterior || p > finAnterior || antes.has(p);
            if (!nuevosPeriodos.has(p) && faltaNueva) huecos.push(lugar + " · " + indicador + " · " + p);
          }
        }
        const [minimo, factor] = i === 0 && codigo === "provincia" ? [100, .15] :
          i === 0 && poblacion[ultimoAno]?.[codigo] >= 10000 ? [100, .20] : umbrales[i];
        serie.forEach(([p, ...valores], j) => {
          const actual = valores[i], prev = serie[j - 1], anteriorGuardado = antes.get(p);
          if (actual === anteriorGuardado && prev?.[posicion] === antes.get(prev?.[0])) return;
          const consecutivo = prev && indice(p) - indice(prev[0]) === 1 ? prev[posicion] : undefined;
          for (const [tipo, base] of [["revisión", anteriorGuardado], ["periodo anterior", consecutivo]]) {
            const a = window.Valores.analizar(actual), b = window.Valores.analizar(base);
            if (!a || !b) continue;
            const distancia = Math.max(a.min - b.max, b.min - a.max, 0);
            const referencia = a.min > b.max ? b.max : b.min;
            if (distancia >= minimo && distancia > referencia * factor)
              saltos.push(lugar + " · " + indicador + " · " + p + " (" + tipo + ")");
          }
        });
      });
    }
    function incluir(listado, titulo) {
      if (listado.length) avisos.push(titulo + " (" + listado.length + "). " + listado.slice(0, 8).join("; ") +
        (listado.length > 8 ? "; entre otros." : "."));
    }
    incluir(huecos, "Periodos ausentes en la nueva cobertura");
    incluir(saltos, "Saltos que conviene comprobar");
    return avisos;
  }
  return { revisar };
})();
