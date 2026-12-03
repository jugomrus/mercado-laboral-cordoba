"use strict";
window.EstadoExcel = (() => {
  const hoja = "Control de actualización";
  const etiqueta = "Listo para generar la app";

  function lector(control, extraer) {
    return (fila, celdas) => {
      if (fila < 6) return;
      const leer = extraer(celdas, hoja + ", fila " + fila);
      const [serie, periodo, esperados, encontrados, estado] = [0, 1, 2, 3, 4].map(leer);
      if (fila === 6 && /^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)) control.periodo = periodo;
      if (serie === etiqueta || serie === "Resultado de la prueba") {
        control.moderno = serie === etiqueta;
        // «\b» no sirve tras «í» (no es un carácter ASCII): se comprueba «Sí» seguido de espacio o fin de texto.
        control.listo = ["Sí", "Completo"].includes(estado) || /^Sí(\s|$)/.test(estado ?? "");
        control.parcial = /^Sí ·/.test(estado ?? "");
      } else if (serie && estado && /^Aún no publicado/.test(estado)) {
        // Normal: el último mes aún no se ha publicado y el anterior está completo. No bloquea.
        (control.noPublicados ??= []).push([serie, periodo].filter(Boolean).join(" · "));
      } else if (serie && estado && !["Completo", "Sin incidencias"].includes(estado)) {
        const cobertura = esperados && encontrados ? " · " + encontrados + " de " + esperados : "";
        control.pendientes.push([serie, periodo, estado].filter(Boolean).join(" · ") + cobertura);
      }
    };
  }

  return { hoja, lector };
})();
