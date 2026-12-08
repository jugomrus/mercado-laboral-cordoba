"use strict";
// Adaptación a pantallas estrechas.
// 1. Las tablas que no caben a lo ancho se muestran como fichas (una por fila):
//    cada celda lleva el nombre de su columna (data-label) y la tabla recibe la clase
//    «tabla-fichas», que solo tiene efecto en la hoja de estilos para móvil.
// 2. El botón de la sección activa se desplaza hasta quedar visible en la barra del menú.
(() => {
  const ESTRECHA = window.matchMedia("(max-width: 640px)");
  const panel = document.getElementById("panel");
  if (!panel) return;

  const texto = el => el.textContent.replace(/[↕↑↓▲▼]/g, "").replace(/\s+/g, " ").trim();

  function etiquetar(tabla) {
    const cabecera = tabla.tHead?.rows[tabla.tHead.rows.length - 1];
    if (!cabecera) return false;
    const nombres = [];
    for (const th of cabecera.cells) for (let i = 0; i < (th.colSpan || 1); i++) nombres.push(texto(th));
    for (const cuerpo of [...tabla.tBodies, tabla.tFoot].filter(Boolean))
      for (const fila of cuerpo.rows) {
        let col = 0;
        for (const celda of fila.cells) {
          if (!celda.hasAttribute("data-label") && nombres[col]) celda.setAttribute("data-label", nombres[col]);
          col += celda.colSpan || 1;
        }
      }
    return true;
  }

  function revisar() {
    for (const tabla of panel.querySelectorAll("table")) {
      if (!etiquetar(tabla)) continue;
      tabla.classList.remove("tabla-fichas");
      if (!ESTRECHA.matches) continue;
      const caja = tabla.parentElement;
      if (tabla.scrollWidth > caja.clientWidth + 4) tabla.classList.add("tabla-fichas");
    }
  }

  function centrarMenu() {
    if (!ESTRECHA.matches) return;
    const activo = document.querySelector("nav button[aria-current]");
    const nav = activo?.closest("nav");
    if (!activo || !nav) return;
    nav.scrollLeft = activo.offsetLeft - (nav.clientWidth - activo.offsetWidth) / 2;
  }

  let pendiente = 0;
  const programar = () => {
    if (pendiente) return;
    pendiente = requestAnimationFrame(() => { pendiente = 0; revisar(); centrarMenu(); });
  };
  new MutationObserver(programar).observe(panel, { childList: true, subtree: true });
  new MutationObserver(programar).observe(document.querySelector("nav") ?? panel, { attributes: true, subtree: true, attributeFilter: ["aria-current"] });
  ESTRECHA.addEventListener("change", programar);
  let espera;
  window.addEventListener("resize", () => { clearTimeout(espera); espera = setTimeout(programar, 150); });
  programar();
})();
