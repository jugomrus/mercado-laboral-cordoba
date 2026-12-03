"use strict";
(() => {
  const C = window.ConvertirMercado, V = window.ControlVolcado;
  const id = name => document.getElementById(name);
  const archivo = id("libro"), revision = id("revision"), mesDescarga = id("mes-descarga");
  const botonDirecto = id("buscar-fuentes"), sepeOficial = id("sepe-oficial");
  const ineOficial = id("ine-oficial"), tgssOficial = id("tgss-oficial"), padronOficial = id("padron-oficial");
  let estado = id("estado"), ocupado = false;
  const enlacesDescarga = id("archivos-descarga");
  let resultados = null, verificados = null;
  function mostrarEstado(mensaje, error = false) {
    estado.textContent = mensaje;
    estado.classList.toggle("error", error);
  }
  function bloquear(valor) {
    ocupado = valor;
    for (const elemento of [archivo, botonDirecto, sepeOficial, ineOficial, tgssOficial, padronOficial, mesDescarga, id("comprobar"), id("generar")])
      elemento.disabled = valor;
  }
  function reiniciar() {
    resultados = verificados = null;
    limpiarDescargas();
    id("resultado-fuentes").hidden = true;
    for (const mensaje of [id("estado"), id("estado-libro"), id("estado-actualizar")]) {
      mensaje.textContent = "";
      mensaje.classList.toggle("error", false);
    }
    revision.hidden = true;
    id("instalacion").hidden = true;
    id("confirmar").checked = false;
    id("fecha").value = "";
    mostrarEstado("");
  }
  function mostrarControl() {
    if (!resultados) return;
    const periodo = id("mes-control").value;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)) return;
    V.mostrarCobertura(id("cobertura-control"), V.cobertura(resultados, resultados.desgloses, periodo));
    if (verificados) V.mostrarCobertura(id("cobertura-verificada"), V.cobertura(verificados.general, verificados.dem, periodo));
  }
  id("mes-control").addEventListener("input", mostrarControl);
  function mostrar(resultados, nombre) {
    id("origen").textContent = nombre + " · " + Object.keys(resultados.nombres).length +
      " municipios · " + resultados.totalMunicipal.toLocaleString("es-ES") + " filas municipales";
    const municipales = Object.entries(resultados.series).filter(([key]) => key !== "provincia")
      .flatMap(([, filas]) => filas);
    const directo = Boolean(resultados.fuentes);
    const filas = resultados.informe.map(({ indicador, periodos }) =>
      [indicador, periodos[0] ?? "—", periodos.at(-1) ?? "—", periodos.length]);
    ["Paro municipal", "Contratos municipales", "Afiliación municipal"].forEach((indicador, i) => {
      const periodos = municipales.filter(r => r[i + 1] != null).map(r => r[0]).sort();
      filas.push([indicador, periodos[0] || "—", periodos.at(-1) || "—", periodos.length]);
    });
    const regimenes = Object.values(resultados.regimenes ?? {}).flat().map(([p]) => p).sort();
    filas.push(["Afiliación por régimen", regimenes[0] ?? "—", regimenes.at(-1) ?? "—", regimenes.length]);
    id("cobertura").replaceChildren(...filas.map(valores => {
      const tr = document.createElement("tr");
      valores.forEach((valor, i) => {
        const celda = document.createElement(i === 0 ? "th" : "td");
        if (i === 0) celda.scope = "row";
        celda.textContent = valor;
        tr.append(celda);
      });
      return tr;
    }));
    const anterior = window.CargaMercado.general(window.MERCADO) ? window.MERCADO : null;
    const ausentes = anterior && !directo ? C.coberturaPerdida(anterior, resultados) : 0;
    const paraRevisar = directo && anterior ? C.conservarHistorico(anterior, resultados) : resultados;
    const avisos = [...(directo ? [] : resultados.control.pendientes), ...window.Plausibilidad.revisar(anterior, paraRevisar)];
    const { moderno, listo } = resultados.control;
    const anos = Object.keys(resultados.poblacion.totales);
    id("estado-excel").textContent = directo
      ? "Las cifras descargadas se combinan con los datos ya instalados."
      : moderno
      ? "Control del Excel · Listo para generar la app: " + (listo ? (resultados.control.parcial
          ? "Sí. Algunas series aún no tienen publicado el último mes (" + (resultados.control.noPublicados?.length ?? 0) + "); es normal."
          : "Sí") : "No. Hay series con retraso o avisos: revísalos en el libro.")
      : listo == null ? "El Excel no incluye un resultado de control guardado." : "Control del Excel anterior · " +
        (listo ? "Completo." : "Hay comprobaciones pendientes.");
    id("origen-poblacion").textContent = anos.length
      ? "Población del INE · " + anos[0] + "–" + anos.at(-1) + " · " + Object.keys(resultados.nombres).length + " municipios."
      : "Se usará la población ya instalada.";
    const padron = window.PadronExcel.elegir(window.PADRON_INE, resultados.padron, resultados.nombres);
    id("origen-padron").textContent = padron
      ? "Padrón del ranking · 1 de enero de " + padron.ano + (padron === resultados.padron ? " · fuente consultada." : " · se conserva el instalado.")
      : "Falta el Padrón del ranking. Descárgalo desde las fuentes oficiales o carga su CSV.";
    id("texto-confirmacion").textContent = resultados.control.pendientes.length
      ? "He revisado los pendientes y quiero actualizar con la cobertura disponible."
      : "He revisado la cobertura.";
    const hoy = new Date();
    id("fecha").value = new Date(hoy.getTime() - hoy.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    if (ausentes) avisos.unshift("El libro deja fuera " + ausentes + " valores presentes en el aplicativo. Se conservarán al generar el archivo.");
    if (!anterior) avisos.unshift("No se ha podido leer la carga instalada. Las comprobaciones se limitan al libro seleccionado.");
    id("aviso").hidden = !avisos.length;
    id("aviso").replaceChildren(...avisos.map(texto => {
      const li = document.createElement("li");
      li.textContent = texto;
      return li;
    }));
    const traeDesgloses = Object.keys(resultados.desgloses).length > 0;
    if (traeDesgloses) {
      const dem = window.CargaMercado.resumenDemografia(resultados.desgloses);
      id("origen-demografia").textContent = "Sexo y edad: " + dem.filas.toLocaleString("es-ES") +
        " observaciones hasta " + dem.periodo + ". Se incorporarán los cambios al histórico instalado.";
    } else {
      id("origen-demografia").textContent = "Se conservan los desgloses instalados. Puedes añadir observaciones con un CSV.";
    }
    id("mes-control").value = resultados.control.periodo ?? resultados.informe[0].periodos.at(-1);
    id("origen-control").textContent = directo
      ? "Cobertura descargada antes de añadir el histórico instalado."
      : "Cobertura del Excel seleccionado antes de añadir el histórico y los archivos complementarios.";
    mostrarControl();
    revision.hidden = false;
  }
  const hoy = new Date();
  mesDescarga.value = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1)
    .toLocaleDateString("sv-SE").slice(0, 7);
  function cambiarEntradaDirecta() {
    if (resultados?.fuentes) reiniciar();
  }
  mesDescarga.addEventListener("change", cambiarEntradaDirecta);
  // Avisa si el mes elegido aún puede no estar publicado.
  function avisarMes() {
    const K = window.Calendario, p = mesDescarga.value;
    id("aviso-mes").textContent = K && /^\d{4}-\d{2}$/.test(p) && K.aunNoPublicado("sepe", p)
      ? "Puede que " + K.nombrePeriodo(p) + " aún no esté publicado: el SEPE y la Seguridad Social lo publican el 2.º-4.º día hábil del mes siguiente y los datos municipales de afiliación, hacia mediados de mes. Si una fuente no lo tiene, se indicará como «Aún no publicado» y se conservará el histórico."
      : "";
  }
  mesDescarga.addEventListener("input", avisarMes);
  avisarMes();
  sepeOficial.addEventListener("change", cambiarEntradaDirecta);
  tgssOficial.addEventListener("change", cambiarEntradaDirecta);
  ineOficial.addEventListener("change", cambiarEntradaDirecta);
  padronOficial.addEventListener("change", cambiarEntradaDirecta);
  id("directa").addEventListener("submit", async evento => {
    evento.preventDefault();
    if (ocupado) return;
    estado = id("estado");
    reiniciar();
    bloquear(true);
    try {
      mostrarEstado("Consultando las fuentes oficiales…");
      const archivosOficiales = { sepe: sepeOficial.files[0], poblacion: ineOficial.files[0], tgss: tgssOficial.files[0], padron: padronOficial.files[0] };
      const fuente = await window.DescargaMercado.descargar(mesDescarga.value, window.MERCADO, archivosOficiales,
        (hechas, total) => mostrarEstado("Fuentes consultadas: " + hechas + " de " + total + "…"));
      const lista = id("resultado-fuentes");
      lista.replaceChildren(...fuente.fuentes.map(({ etiqueta, estado, ok, normal }) => {
        const li = document.createElement("li");
        const titulo = document.createElement("strong");
        titulo.textContent = etiqueta;
        li.append(titulo, " · " + estado);
        li.classList.toggle("error", !ok && !normal);
        li.classList.toggle("normal", Boolean(normal));
        return li;
      }));
      lista.hidden = false;
      if (!fuente.fuentes.some(f => f.ok)) {
        mostrarEstado(fuente.fuentes.some(f => f.normal)
          ? "Ese mes aún no está publicado en las fuentes. Elige el mes anterior o vuelve a intentarlo cuando se publique."
          : "Ninguna fuente ha aportado datos verificables. Revisa los resultados de descarga.", true);
        return;
      }
      resultados = fuente;
      mostrar(resultados, "Fuentes oficiales · " + mesDescarga.value);
      mostrarEstado("Datos preparados. Revisa la cobertura y pulsa «Actualizar».");
    } catch (error) {
      mostrarEstado(error.message, true);
    } finally {
      bloquear(false);
    }
  });
  archivo.addEventListener("change", () => {
    if (ocupado) return;
    estado = id("estado-libro");
    reiniciar();
  });
  id("seleccion").addEventListener("submit", async evento => {
    evento.preventDefault();
    if (ocupado) return;
    estado = id("estado-libro");
    reiniciar();
    const libro = archivo.files[0];
    if (!libro) return;
    if (!/\.xlsx$/i.test(libro.name)) return mostrarEstado("Selecciona un libro .xlsx.", true);
    bloquear(true);
    try {
      mostrarEstado("Comprobando el libro…");
      resultados = await C.convertir(await libro.arrayBuffer(), mostrarEstado);
      mostrar(resultados, libro.name);
      mostrarEstado("Libro comprobado.");
    } catch (error) {
      mostrarEstado(error.message, true);
    } finally {
      bloquear(false);
    }
  });
  function limpiarDescargas() {
    for (const enlace of enlacesDescarga.querySelectorAll("a")) {
      const url = enlace.href;
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
    enlacesDescarga.replaceChildren();
  }
  function prepararDescargas(archivos) {
    for (const [nombre, codigo] of Object.entries(archivos)) {
      const enlace = document.createElement("a");
      enlace.href = URL.createObjectURL(new Blob([codigo], { type: "text/javascript;charset=utf-8" }));
      enlace.download = nombre;
      enlace.textContent = nombre;
      const elemento = document.createElement("li");
      elemento.append(enlace);
      enlacesDescarga.append(elemento);
    }
  }
  async function descargar() {
    const enlaces = [...enlacesDescarga.querySelectorAll("a")];
    for (const [indice, enlace] of enlaces.entries()) {
      if (indice) await new Promise(resolve => setTimeout(resolve, 600));
      enlace.click();
    }
  }
  id("generacion").addEventListener("submit", async evento => {
    evento.preventDefault();
    if (!resultados || !id("confirmar").checked || id("generar").disabled) return;
    const fuente = resultados;
    estado = id("estado-actualizar");
    verificados = null;
    limpiarDescargas();
    bloquear(true);
    id("instalacion").hidden = true;
    try {
      const fecha = id("fecha").value;
      mostrarEstado("Comprobando el histórico y las observaciones nuevas…");
      const instalada = window.MERCADO;
      const valida = window.CargaMercado.general(instalada);
      const antigua = window.CargaMercado.general(instalada, { antiguo: true });
      const consolidada = valida || antigua ? C.conservarHistorico(instalada, fuente) : fuente;
      const demografia = await window.Desgloses.preparar(fuente.desgloses, null, consolidada.nombres);
      const anterior = { totales: window.POBLACION_INE ?? {}, grupos: window.POBLACION_GRUPOS ?? {} };
      const poblacion = { totales: { ...anterior.totales, ...fuente.poblacion.totales },
        grupos: { ...anterior.grupos, ...fuente.poblacion.grupos } };
      if (!Object.keys(poblacion.totales).length) throw Error("Falta la población del INE en las fuentes y en la aplicación.");
      const P = window.PoblacionExcel;
      const mismoGeneral = (valida || antigua) && C.mismosDatos(instalada, consolidada);
      const mismaPoblacion = P.codigo(poblacion, "") === P.codigo(anterior, "");
      const idAnterior = instalada?.carga?.id;
      const mismaCarga = valida && mismoGeneral && mismaPoblacion && !demografia.cambia &&
        demografia.idAnterior === idAnterior && (!window.POBLACION_CARGA || window.POBLACION_CARGA === idAnterior);
      const idCarga = mismaCarga ? idAnterior : "cordoba-" + fecha + "-" + Array.from(
        crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, "0")).join("");
      const esperado = mismoGeneral ? instalada : consolidada;
      const datos = C.codigo(esperado, fecha, idCarga);
      const desgloses = await demografia.generar(idCarga);
      const codigoPoblacion = P.codigo(poblacion, idCarga);
      const padron = window.PadronExcel.elegir(window.PADRON_INE, fuente.padron, consolidada.nombres);
      const R = window.RegimenesExcel;
      const regimenes = R.fusionar(window.AFILIACION_REGIMENES ?? {}, fuente.regimenes ?? {});
      mostrarEstado("Verificando el volcado de cada observación…");
      V.verificarEntradasGenerales(esperado, fuente, valida || antigua ? instalada : null);
      const cifras = V.verificarGeneral(datos, esperado);
      const grupos = await V.verificarDesgloses(desgloses, demografia.esperado);
      verificados = { general: esperado, dem: demografia.esperado };
      mostrarControl();
      id("resultado-control").textContent = "Volcado verificado. " + cifras.toLocaleString("es-ES") +
        " cifras generales y " + grupos.toLocaleString("es-ES") + " registros desglosados comprobados.";
      prepararDescargas({
        "datos.js": datos, "datos-demografia.js": desgloses, "poblacion.js": codigoPoblacion, "afiliacion-regimenes.js": R.codigo(regimenes),
        ...(padron ? { "padron.js": window.PadronExcel.codigo(padron) } : {})
      });
      id("instalacion").hidden = false;
      id("resultado-demografia").textContent = demografia.mensaje +
        (mismaCarga ? " Se conserva el identificador de la carga." : " Los datos generales, de sexo y edad y de población llevan el mismo identificador nuevo.");
      mostrarEstado("Iniciando las descargas…");
      await descargar();
      mostrarEstado("Consulta los archivos en Descargas.");
      id("instalacion").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      mostrarEstado("No se han generado los archivos. " + error.message, true);
    } finally {
      bloquear(false);
    }
  });
  id("repetir-descarga").addEventListener("click", async () => {
    if (ocupado) return;
    bloquear(true);
    try {
      await descargar();
    } finally {
      bloquear(false);
    }
  });
})();
