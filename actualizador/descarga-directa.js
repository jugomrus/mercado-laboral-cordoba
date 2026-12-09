"use strict";
window.DescargaMercado = (() => {
  const F = window.FuentesMercado;
  // Los lectores de fuentes (L.sepe, L.epa…) marcan con «lectura» los errores al leer un fichero ya
  // descargado: el dato está publicado pero no se ha podido incorporar. Los mensajes que indican
  // que el fichero aún no trae el mes pedido no se marcan, porque equivalen a «aún no publicado».
  const aunNoDisponible = /no entregó un archivo|corresponde a|aún no|no aporta datos|no se encontró el mes/i;
  const L = new Proxy(F, { get: (f, nombre) => typeof f[nombre] !== "function" ? f[nombre] : async (...argumentos) => {
    try { return await f[nombre](...argumentos); }
    catch (error) { if (!aunNoDisponible.test(error.message)) error.lectura = true; throw error; }
  } });
  const meses = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
    "septiembre", "octubre", "noviembre", "diciembre"];
  const sepe = "https://www.sepe.es", tgss = "https://www.seg-social.es";
  const estadisticas = "/wps/portal/wss/internet/EstadisticasPresupuestosEstudios/Estadisticas/";
  const portalMedias = tgss + estadisticas + "EST8/EST10/EST290/EST291";
  const ine = "https://www.ine.es/jaxiT3/files/t/";
  const mensual = /^\d{4}-(0[1-9]|1[0-2])$/;
  const medidas = [
    { id: 72989, etiqueta: "INE · Tasa de paro EPA", campo: "Tasas", categoria: "Tasa de paro de la población",
      indicador: "tasa", posicion: 4, factor: 1 },
    { id: 65345, etiqueta: "INE · Ocupación EPA", campo: "Relación con la actividad económica", categoria: "Ocupados",
      indicador: "ocupacion", posicion: 5, factor: 1000 }
  ];

  async function pedir(url, tipo) {
    let respuesta;
    try {
      respuesta = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(22000) });
      if (!respuesta.ok) throw Error("HTTP " + respuesta.status);
      if (tipo === "arrayBuffer") return await respuesta.arrayBuffer();
      return await respuesta.text();
    } catch (error) {
      if (error.name === "TimeoutError" || error.name === "AbortError") throw Error("Tiempo de espera agotado.");
      if (error instanceof TypeError) throw Error("El navegador no pudo acceder a la fuente (red o permiso CORS).");
      throw error;
    }
  }
  async function intentar(opciones) {
    const errores = new Set();
    let lectura = false;
    for (const opcion of opciones) {
      try { return await opcion(); }
      catch (error) { errores.add(error.message); lectura ||= Boolean(error.lectura); }
    }
    const error = Error([...errores].join(" "));
    error.lectura = lectura;
    throw error;
  }
  function enlaces(html, base) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    return [...doc.querySelectorAll("a[href]")].flatMap(a => {
      let url;
      // Algunos portales incluyen enlaces mal formados: se ignoran en lugar de detener la búsqueda.
      try { url = new URL(a.getAttribute("href").trim(), base); } catch { return []; }
      return url.origin === new URL(base).origin ? [{ url, titulo: a.title + " " + a.textContent }] : [];
    });
  }
  function sepePagina(periodo) {
    const nombre = meses[Number(periodo.slice(-2)) - 1];
    return sepe + "/HomeSepe/que-es-el-sepe/estadisticas/datos-estadisticos/municipios/" +
      periodo.slice(0, 4) + "/" + nombre[0].toUpperCase() + nombre.slice(1) + ".html";
  }
  async function libroSepe(periodo, archivo) {
    const marca = periodo.slice(-2) + periodo.slice(2, 4);
    const patron = new RegExp("MUNI_CORDOBA_" + marca + "\\.xlsx?$", "i");
    if (archivo) {
      if (!patron.test(archivo.name)) throw Error("Selecciona el fichero MUNI_CORDOBA_" + marca + ".xls o .xlsx.");
      return archivo.arrayBuffer();
    }
    const pagina = sepePagina(periodo);
    const base = pagina.slice(0, pagina.lastIndexOf("/") + 1);
    const mes = meses[Number(periodo.slice(-2)) - 1];
    const opciones = [pagina, base + mes + ".html", base + mes + "-" + periodo.slice(0, 4) + ".html"];
    const enPagina = async url => {
      const html = await pedir(url);
      const halladas = [...new Set(enlaces(html, url).filter(({ url }) => patron.test(url.pathname)).map(({ url }) => url.href))];
      if (!halladas.length) throw Error("La página mensual aún no enlaza el fichero de Córdoba.");
      return halladas;
    };
    // Si cambia la dirección de la página mensual, se busca su enlace en el índice de municipios.
    const indice = async () => {
      const url = sepe + "/HomeSepe/que-es-el-sepe/estadisticas/datos-estadisticos/municipios.html";
      const todos = enlaces(await pedir(url), url);
      const directos = [...new Set(todos.filter(e => patron.test(e.url.pathname)).map(e => e.url.href))];
      if (directos.length) return directos;
      const ano = periodo.slice(0, 4), clave = F.normal(mes);
      const paginas = [...new Set(todos.filter(e => {
        const texto = F.normal(decodeURIComponent(e.url.pathname) + " " + e.titulo);
        return texto.includes(clave) && (texto.includes(ano) || e.url.pathname.includes("/" + ano + "/"));
      }).map(e => e.url.href))].filter(u => !opciones.includes(u));
      if (!paginas.length) throw Error("El índice de municipios del SEPE no enlaza " + mes + " de " + ano + ".");
      return intentar(paginas.map(u => () => enPagina(u)));
    };
    const rutas = await intentar([...opciones.map(url => () => enPagina(url)), indice]);
    // Como en el Excel: los enlaces /descarga/en/ se piden también en su versión /descarga/es/.
    const variantes = [...new Set(rutas.flatMap(url => [url.replace("/descarga/en/", "/descarga/es/"), url]))];
    return intentar(variantes.map(url => () => pedir(url, "arrayBuffer")));
  }
  async function libroMunicipal(periodo, archivo) {
    if (archivo) return archivo.arrayBuffer();
    const marca = periodo.slice(-2) + periodo.slice(2, 4), larga = periodo.slice(-2) + periodo.slice(0, 4);
    const portal = tgss + estadisticas +
      "EST8/EST10/EST305/c43ad8ea-fe79-4329-ac8e-e5758f3c4d7a/6609c55f-65e4-4e64-b1ab-8917fce27a84?changeLanguage=es";
    return intentar([async () => {
      const titulo = F.normal(meses[Number(periodo.slice(-2)) - 1] + " " + periodo.slice(0, 4));
      const enlace = enlaces(await pedir(portal), portal).find(e =>
        F.normal(e.titulo).includes("DESCARGAR DOCUMENTO " + titulo) && !F.normal(e.titulo).includes("GRAFICO"));
      if (!enlace) throw Error("El portal aún no muestra el fichero municipal de " + periodo + ".");
      return pedir(enlace.url.href, "arrayBuffer");
    }, ...[marca, larga].map(m => () => pedir(tgss + "/descarga/es/Muni" + m, "arrayBuffer"))]);
  }
  async function libroMedias(periodo) {
    const ano = periodo.slice(0, 4);
    const fijo = tgss + "/wps/wcm/connect/wss/5c0b48bd-a31d-4fad-a4d4-e0ad3a3decbe/Afiliaci%C3%B3n%2B2026_CNAE25.xlsx?MOD=AJPERES";
    const portal = async () => {
      const url = portalMedias + "?changeLanguage=es";
      const html = await pedir(url);
      const enlace = enlaces(html, url).find(e => new RegExp("Afiliados Medios " + ano, "i").test(e.titulo) &&
        /\.(xlsx?|xlsb)$/i.test(e.url.pathname));
      if (!enlace) throw Error("No se encontró el fichero anual " + ano + " de afiliación media.");
      return pedir(enlace.url.href, "arrayBuffer");
    };
    const leer = async obtener => L.tgssProvincial(await obtener(), periodo);
    // Primero PXWeb (mismo día que la nota de prensa); si falla, el fichero anual.
    const pxweb = async () => L.tgssMediasPX(new TextDecoder("windows-1252").decode(
      await pedir("https://w6.seg-social.es/PXWeb/sq/a3c32b16-4574-47bd-9b86-67cbe6278766", "arrayBuffer")), periodo);
    return intentar([pxweb, ...(ano === "2026" ? [() => pedir(fijo, "arrayBuffer"), portal] : [portal]).map(obtener => () => leer(obtener))]);
  }
  async function leerINE(id, procesar) {
    return intentar([["csv_bdsc", ";"], ["csv_bd", "\t"]].map(([ruta, separador]) =>
      async () => procesar(await pedir(ine + ruta + "/" + id + ".csv"), separador)));
  }
  function validarFechaMunicipal(buffer, periodo, nombres) {
    return L.tgssMunicipal(buffer, periodo, nombres, F.normal(meses[Number(periodo.slice(-2)) - 1] +
      " DE " + periodo.slice(0, 4)));
  }
  const datoCSV = n => typeof n === "number" ? String(n).replace(".", ",") : n;
  const etiquetaGeneral = ["Paro registrado", "Contratos registrados", "Afiliación media", "EPA · Tasa de paro", "EPA · Ocupación"];

  // opciones.omitir: Map etiqueta → motivo, para no consultar fuentes que ya están al día (uso desde Node).
  async function descargar(periodo, instalada, archivos, progreso = () => {}, opciones = {}) {
    if (!mensual.test(periodo)) throw Error("Selecciona el mes que quieres actualizar.");
    if (!(window.CargaMercado.general(instalada) || window.CargaMercado.general(instalada, { antiguo: true })) ||
        Object.keys(instalada.nombres).length !== 77)
      throw Error("Falta una carga instalada con los 77 municipios de Córdoba.");
    const { nombres } = instalada;
    // Fuente del calendario de publicación de cada consulta (sin clave: no tiene calendario mensual).
    const calendario = { "SEPE · Paro y contratos": "sepe", "SEPE · Avance provincial de paro": "sepe",
      "SEPE · Avance provincial de contratos": "sepe", "Seguridad Social · Afiliación municipal": "municipal",
      "Seguridad Social · Afiliación media": "afiliacion", "Seguridad Social · Sexo y edad provincial": "municipal",
      "Seguridad Social · Sexo municipal": "municipal" };
    const aunNoPublicado = etiqueta => Boolean(calendario[etiqueta] && window.Calendario?.aunNoPublicado(calendario[etiqueta], periodo));
    const consultas = [
      ["SEPE · Paro y contratos", async () => L.sepe(await libroSepe(periodo, archivos.sepe), periodo, nombres)],
      ["SEPE · Avance provincial de paro", async () => L.sepeAvanceParo(
        await pedir(sepe + "/SiteSepe/contenidos/que_es_el_sepe/estadisticas/datos_avance/xls/paro_prov/parosectores_Andalucia.xls", "arrayBuffer"), periodo)],
      ["SEPE · Avance provincial de contratos", async () => L.sepeAvanceContratos(
        await pedir(sepe + "/SiteSepe/contenidos/que_es_el_sepe/estadisticas/datos_avance/xls/contratos_prov/contratos_sexedadsec_Andalucia.xls", "arrayBuffer"), periodo)],
      ["Seguridad Social · Afiliación municipal", async () => validarFechaMunicipal(await libroMunicipal(periodo, archivos.tgss), periodo, nombres)],
      ["Seguridad Social · Afiliación media", () => libroMedias(periodo)],
      ["Seguridad Social · Sexo y edad provincial", async () => {
        const url = "https://w6.seg-social.es/PXWeb/sq/7e49490a-8508-451a-b2c4-c204fe7c1451";
        return L.tgssEdades(new TextDecoder("windows-1252").decode(await pedir(url, "arrayBuffer")), periodo);
      }],
      ["Seguridad Social · Sexo municipal", async () => {
        const marca = periodo.slice(-2) + periodo.slice(2, 4);
        const buffer = await pedir(tgss + "/descargas/STAT/MUNCNAE" + marca + ".xlsx", "arrayBuffer");
        return L.tgssSexoMunicipal(buffer, periodo, nombres);
      }],
      ...medidas.map(m => [m.etiqueta, () => {
        const ultimo = instalada.series.provincia.findLast(f => f[m.posicion] != null)?.[0];
        const elegido = periodo.slice(0, 4) + "T" + Math.ceil(Number(periodo.slice(-2)) / 3);
        const desde = ultimo && ultimo <= elegido ? ultimo : periodo.slice(0, 4) + "T1";
        return leerINE(m.id, (texto, separador) => L.epa(texto, m, desde, periodo, separador));
      }]),
      ["INE · Padrón municipal para el ranking", async () => {
        const leer = (texto, separador) => window.PadronExcel.leer(texto, separador, nombres);
        if (!archivos.padron) return { padron: await leerINE(2901, leer) };
        const texto = await archivos.padron.text();
        return { padron: leer(texto, texto.split(/\r?\n/, 1)[0].includes("\t") ? "\t" : ";") };
      }],
      ["INE · Población municipal", async () => {
        const procesar = (texto, separador) => L.poblacion(texto, nombres, periodo.slice(0, 4), separador);
        if (!archivos.poblacion) return leerINE(68542, procesar);
        const texto = await archivos.poblacion.text();
        const cabecera = texto.split(/\r?\n/, 1)[0];
        return procesar(texto, cabecera.includes("\t") ? "\t" : ";");
      }]
    ];
    const omitir = opciones.omitir ?? new Map();
    const activas = consultas.filter(([etiqueta]) => !omitir.has(etiqueta));
    let terminadas = 0;
    const respuestas = await Promise.all(activas.map(async ([etiqueta, consultar]) => {
      const inicio = Date.now();
      let fallo = null;
      try { return { etiqueta, resultado: await consultar() }; }
      catch (error) { fallo = error.message; return { etiqueta, error: error.message, lectura: Boolean(error.lectura) }; }
      finally { progreso(++terminadas, activas.length, etiqueta, Date.now() - inicio, fallo); }
    }));
    const omitidas = consultas.filter(([etiqueta]) => omitir.has(etiqueta))
      .map(([etiqueta]) => ({ etiqueta, ok: false, normal: true, omitida: true, estado: omitir.get(etiqueta) }));
    const registros = Object.fromEntries(["provincia", ...Object.keys(nombres)].map(c => [c, new Map()]));
    const desgloses = {}, regimenes = {}, pendientes = [], fuentes = [];
    let poblacion = { totales: {}, grupos: {} }, padron;
    for (const { etiqueta, resultado, error, lectura } of respuestas) {
      const aciertos = resultado?.datos ?? [];
      let detalle = {};
      try {
        const observaciones = resultado?.detalle ?? [];
        if (observaciones.length) {
          detalle = window.Desgloses.csv(["Territorio;Indicador;Sexo;Edad;Periodo;Valor",
            ...observaciones.map(f => [...f.slice(0, 5), datoCSV(f[5])].join(";"))].join("\n"), nombres);
        }
      } catch (error) {
        pendientes.push(etiqueta + " · desglose: " + error.message + " Se conserva el histórico.");
      }
      if (error) {
        // Un mes que aún está dentro de su plazo de publicación no es un fallo: se informa sin bloquear.
        if (aunNoPublicado(etiqueta)) {
          const K = window.Calendario, clave = calendario[etiqueta];
          fuentes.push({ etiqueta, ok: false, normal: true, detalle: error, estado: "Aún no publicado: " + K.nombrePeriodo(periodo) +
            " se publica " + K.reglas[clave].habitual + ". Es normal hasta el " + K.plazo(clave, periodo).split("-").reverse().join("/") +
            ". Se conserva el histórico." });
          continue;
        }
        fuentes.push({ etiqueta, detalle: error, ok: false, lectura, estado: (lectura ? "Fallo de lectura (publicado, pero no se ha podido incorporar): "
          : "Retraso o fallo de descarga: ") + error + " Se conserva el histórico." });
        pendientes.push(etiqueta + ": " + error + " Se conserva el histórico.");
        continue;
      }
      const nDetalle = resultado.detalle?.length ?? 0;
      const detalleValido = Object.keys(detalle).length > 0;
      const periodos = [...new Set([...aciertos.map(f => f[1]),
        ...(detalleValido ? resultado.detalle.map(f => f[4]) : [])])].sort();
      if (resultado.padron) {
        padron = resultado.padron;
        fuentes.push({ etiqueta, ok: true, estado: "1 de enero de " + padron.ano + " · 77 municipios" });
        continue;
      }
      const anos = Object.keys(resultado.poblacion?.totales ?? {}).sort();
      const cifras = [
        aciertos.length ? aciertos.length.toLocaleString("es-ES") + " cifras generales" : "",
        detalleValido ? nDetalle.toLocaleString("es-ES") + " desgloses" : "",
        anos.length ? anos.length + " años" : ""
      ].filter(Boolean);
      fuentes.push({ etiqueta, estado: cifras.length ? (periodos.at(-1) ?? anos.at(-1)) + " · " + cifras.join(" · ") :
        "Sin cifras verificables. Se conserva el histórico.", ok: cifras.length > 0 });
      pendientes.push(...(resultado.avisos ?? []));
      if (resultado.regimenes) Object.assign(regimenes, resultado.regimenes);
      if (resultado.poblacion) poblacion = resultado.poblacion;
      window.Desgloses.fusionar(desgloses, detalle);
      for (const [c, p, i, v] of aciertos) {
        const fila = registros[c].get(p) ?? Array(c === "provincia" ? 6 : 4).fill(null);
        // El avance provincial cede ante el fichero municipal del mismo mes si ambos llegan a la vez.
        if (fila[i] != null && fila[i] !== v && etiqueta.startsWith("SEPE · Avance")) {
          pendientes.push(etiqueta + ": el total (" + v + ") difiere del fichero municipal (" + fila[i] + "). Se usa el municipal.");
          continue;
        }
        if (fila[i] != null && fila[i] !== v) throw Error(etiqueta + ": valores incompatibles para " + c + " · " + p + ".");
        fila[0] = p;
        fila[i] = v;
        registros[c].set(p, fila);
      }
    }
    const series = Object.fromEntries(Object.entries(registros).map(([c, mapa]) =>
      [c, [...mapa.values()].sort((a, b) => Number(a[0].includes("T")) - Number(b[0].includes("T")) || a[0].localeCompare(b[0]))]));
    const informe = etiquetaGeneral.map((indicador, i) => ({
      indicador, periodos: series.provincia.filter(f => f[i + 1] != null).map(f => f[0])
    }));
    const totalMunicipal = Object.keys(nombres).reduce((n, c) => n + series[c].length, 0);
    fuentes.push(...omitidas);
    return { nombres, series, informe, totalMunicipal, desgloses, regimenes, poblacion, padron,
      control: { periodo, pendientes }, fuentes };
  }

  return { descargar };
})();
