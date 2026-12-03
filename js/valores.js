"use strict";
window.Valores = (() => {
  const esNumero = n => typeof n === "number" && Number.isFinite(n);
  const entero = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 });
  const afiliados = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0, useGrouping: "always" });
  const decimal = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });
  const formatoPorcentaje = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2, style: "percent" });
  const escape = value => String(value ?? "—")
    .replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  function analizar(value) {
    if (esNumero(value)) return { min: value, max: value, tipo: "exacto" };
    const match = String(value).replace(/[.\s]/g, "").match(/^(<|≤|≥)?(\d+)(?:[–-](\d+))?$/);
    if (!match) return null;
    const [, signo, a, b] = match, n = Number(a);
    if (signo && b != null) return null;
    if (signo === "<" && n > 0) return { min: 0, max: n - 1, tipo: "<", limite: n };
    if (signo === "≤") return { min: 0, max: n, tipo: "≤", limite: n };
    if (signo === "≥") return { min: n, max: Infinity, tipo: "≥", limite: n };
    if (b != null && Number(b) >= n) return { min: n, max: Number(b), tipo: "intervalo" };
    return null;
  }
  const estimacion = rango => Number.isFinite(rango.max) ? Math.round((rango.min + rango.max) / 2) : rango.min;
  function formato(value, metric, { delta = false, csv = false, divisor = 0, municipal = false, aproximada = false } = {}) {
    if (value == null) return csv ? "" : "—";
    const numero = csv ? n => String(Number(n.toFixed(6))).replace(".", ",")
      : n => (metric === 3 || divisor ? decimal : municipal ? afiliados : entero).format(n);
    const fmt = (n, redondear = Math.round) => numero(divisor ? redondear(n * 10000 / divisor) / 100 : n);
    const unidad = csv || (!divisor && metric !== 3) ? "" : (delta ? " pp" : " %");
    if (esNumero(value)) return (aproximada ? "≈ " : "") + (!csv && delta && value > 0 ? "+" : "") + fmt(value) + unidad;
    const dato = analizar(value);
    if (!dato) return value;
    if (municipal) return "≈ " + fmt(estimacion(dato)) + unidad;
    return (dato.tipo === "intervalo" ? fmt(dato.min, Math.floor) + "–" + fmt(dato.max, Math.ceil)
      : dato.tipo + fmt(dato.limite, dato.tipo === "≥" ? Math.floor : Math.ceil)) + unidad;
  }
  function variacion(actual, previo, municipal = false) {
    const a = analizar(actual), b = analizar(previo);
    const info = { dato: previo, cambio: null, porcentaje: null };
    if (!a || !b) return info;
    if (municipal && (a.tipo !== "exacto" || b.tipo !== "exacto")) {
      const cambio = estimacion(a) - estimacion(b);
      return { ...info, cambio, porcentaje: b.min > 0 ? cambio / estimacion(b) : null, aproximada: true };
    }
    const min = a.min - b.max, max = a.max - b.min;
    if (min !== max && min <= 0 && max >= 0) return { ...info, noCalculable: true };
    const cambio = min >= 0 ? min : max;
    const relativo = b.min > 0 ? { min: Number.isFinite(b.max) ? min / b.max : -1, max: max / b.min } : null;
    return {
      ...info, cambio, cota: min === max ? null : { min, max },
      porcentaje: relativo ? (cambio >= 0 ? relativo.min : relativo.max) : null,
      cotaPorcentaje: relativo && relativo.min !== relativo.max ? relativo : null
    };
  }
  function formatoCambio(valor, cota, metric, { porcentaje = false, distancia = false, csv = false, municipal = false, aproximada = false } = {}) {
    if (valor == null) return csv ? "" : "—";
    const unidad = csv ? "" : porcentaje ? " %" : metric === 3 ? " pp" : "";
    const escala = porcentaje ? 100 : 1;
    const precision = csv ? 1e6 : (porcentaje || metric === 3 ? 100 : 1);
    const numero = n => {
      const fmt = csv ? String(n).replace(".", ",") : (precision === 1 ? (municipal ? afiliados : entero) : decimal).format(n);
      return (!distancia && n > 0 && (!csv || cota) ? "+" : "") + fmt;
    };
    const marca = aproximada ? "≈ " : "";
    if (!cota) {
      if (!csv && porcentaje) return marca + (!distancia && valor > 0 ? "+" : "") + formatoPorcentaje.format(valor);
      return marca + numero(Number((valor * escala).toFixed(6))) + unidad;
    }
    const desde = () => numero(Math.floor(cota.min * escala * precision + 1e-7) / precision);
    const hasta = () => numero(Math.ceil(cota.max * escala * precision - 1e-7) / precision);
    if (!Number.isFinite(cota.max)) return "≥ " + desde() + unidad;
    if (!Number.isFinite(cota.min)) return "≤ " + hasta() + unidad;
    return desde() + " a " + hasta() + unidad;
  }
  return { analizar, estimacion, formato, formatoCambio, variacion, escape, esNumero };
})();
