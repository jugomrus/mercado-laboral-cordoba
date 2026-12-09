// Actualización automática de los datos del visor, sin navegador.
//
// Ejecuta en Node.js los mismos módulos que usa actualizar.html («Descargar y
// preparar datos» + «Actualizar») y escribe los archivos de datos/ solo cuando
// hay cifras nuevas o revisadas. Lo usa el flujo de GitHub Actions, pero también
// funciona en local:
//
//   npm install
//   npm run actualizar                  # mes cerrado anterior (y el previo si le falta afiliación municipal)
//   PERIODOS=2026-10,2026-11 npm run actualizar
//
// Código de salida: 0 = correcto (con o sin cambios), 2 = alguna fuente con retraso
// o fallo fuera de plazo (los datos obtenidos se escriben igualmente), 1 = error.

import { readFileSync, writeFileSync, appendFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { DOMParser } from "linkedom";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ruta = archivo => resolve(raiz, archivo);

// --- Entorno de navegador mínimo -------------------------------------------
globalThis.window = globalThis;
globalThis.DOMParser = DOMParser;
const cargar = archivo => vm.runInThisContext(readFileSync(ruta(archivo), "utf8"), { filename: archivo });

const modulos = [
  "js/valores.js", "js/carga.js",
  "actualizador/regimenes.js", "actualizador/desgloses.js", "actualizador/zip.js", "actualizador/xml.js",
  "actualizador/excel.js", "actualizador/poblacion.js", "actualizador/estado-excel.js", "actualizador/conversor.js",
  "actualizador/plausibilidad.js", "actualizador/control.js", "actualizador/xls.js", "actualizador/fuentes-locales.js",
  "actualizador/padron.js", "js/calendario.js", "actualizador/descarga-directa.js"
];
const archivosDatos = {
  "datos.js": ["MERCADO"],
  "afiliacion-regimenes.js": ["AFILIACION_REGIMENES"],
  "padron.js": ["PADRON_INE"],
  "poblacion.js": ["POBLACION_INE", "POBLACION_GRUPOS", "POBLACION_CARGA"],
  "datos-demografia.js": ["DATOS_DEMOGRAFIA"]
};
function cargarDatos() {
  for (const [archivo, variables] of Object.entries(archivosDatos)) {
    for (const v of variables) delete globalThis[v];
    if (existsSync(ruta("datos/" + archivo))) cargar("datos/" + archivo);
  }
}
for (const m of modulos) cargar(m);
cargarDatos();
// fetch de Node: cabeceras de navegador (algunos portales rechazan clientes desconocidos)
// y errores de red con su causa real (DNS, conexión cortada, certificado…).
const fetchNativo = globalThis.fetch;
globalThis.fetch = async (url, opciones = {}) => {
  try {
    // Sin la prisa de un navegador: hasta 3 minutos por fichero y 10 para la tabla de población
    // del INE (68542: unos 86 MB, que el INE sirve en unos 4,5 minutos).
    const limite = /\/68542\.csv$/.test(new URL(url).pathname) ? 600000 : 180000;
    return await fetchNativo(url, { ...opciones, signal: AbortSignal.timeout(limite), headers: {
      "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,text/csv,*/*;q=0.8",
      "Accept-Language": "es-ES,es;q=0.9", ...opciones.headers } });
  } catch (error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") throw error;
    const causa = error.cause;
    throw Error("Fallo de red en " + new URL(url).host + ": " +
      [causa?.code, causa?.message ?? error.message].filter(Boolean).join(" · ") + ".");
  }
};
// En el navegador el histórico de Sexo y edad se lee con una etiqueta <script>.
window.CargaMercado.leerPaquete = async () => {
  if (!window.DATOS_DEMOGRAFIA?.gzip) throw Error("El archivo de desgloses está incompleto.");
  return window.DATOS_DEMOGRAFIA;
};

// --- Utilidades -------------------------------------------------------------
const hoyMadrid = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date());
const mesAnterior = (p, n = 1) => {
  const [a, m] = p.split("-").map(Number), d = new Date(Date.UTC(a, m - 1 - n, 1));
  return d.toISOString().slice(0, 7);
};
const resumen = [];
const log = (texto = "") => { console.log(texto); resumen.push(texto); };
function aleatorio() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, "0")).join("");
}

function periodosObjetivo() {
  if (process.env.PERIODOS?.trim()) return process.env.PERIODOS.split(/[,\s]+/).filter(Boolean);
  const actual = hoyMadrid().slice(0, 7), ultimo = mesAnterior(actual), previo = mesAnterior(actual, 2);
  // Si al mes previo aún le falta la afiliación municipal (se publica hacia el día 20), se vuelve a consultar.
  const series = window.MERCADO?.series ?? {};
  const faltaAfiliacion = Object.entries(series).some(([c, filas]) =>
    c !== "provincia" && !filas.some(f => f[0] === previo && f[3] != null));
  return faltaAfiliacion ? [previo, ultimo] : [ultimo];
}

// Fuentes que ya están al día para el periodo: no se consultan (FORZAR=1 las consulta todas).
async function fuentesAlDia(periodo) {
  const omitir = new Map();
  if (process.env.FORZAR === "1" || process.env.FORZAR === "true") return omitir;
  const series = window.MERCADO?.series ?? {}, municipios = Object.keys(window.MERCADO?.nombres ?? {});
  const fila = (c, p) => series[c]?.find(f => f[0] === p);
  const provincia = i => fila("provincia", periodo)?.[i] != null;
  const todos = i => municipios.length > 0 && municipios.every(c => fila(c, periodo)?.[i] != null);
  const regimen = c => (window.AFILIACION_REGIMENES?.[c] ?? []).some(f => f[0] === periodo);
  let dem = {};
  try { dem = await window.CargaMercado.descomprimir(window.DATOS_DEMOGRAFIA); } catch {}
  const desglose = (c, s) => Object.hasOwn(dem[c]?.afiliacion?.[s]?.T ?? {}, periodo);
  const mes = window.Calendario.nombrePeriodo(periodo);
  const yaEsta = "Al día: " + mes + " ya está instalado. No se consulta.";
  if (todos(1) && todos(2)) omitir.set("SEPE · Paro y contratos", yaEsta);
  if (provincia(1)) omitir.set("SEPE · Avance provincial de paro", yaEsta);
  if (provincia(2)) omitir.set("SEPE · Avance provincial de contratos", yaEsta);
  if (todos(3) && regimen("provincia") && municipios.every(regimen)) omitir.set("Seguridad Social · Afiliación municipal", yaEsta);
  if (provincia(3)) omitir.set("Seguridad Social · Afiliación media", yaEsta);
  if (desglose("provincia", "H") && desglose("provincia", "M")) omitir.set("Seguridad Social · Sexo y edad provincial", yaEsta);
  if (municipios.length && municipios.every(c => desglose(c, "H") || desglose(c, "M")))
    omitir.set("Seguridad Social · Sexo municipal", yaEsta);
  // EPA: trimestral. Se consulta solo si falta el último trimestre cerrado.
  const trimestre = window.Calendario.cerrado("epa");
  const epa = i => fila("provincia", trimestre)?.[i] != null;
  const epaAlDia = "Al día: el " + window.Calendario.nombrePeriodo(trimestre) + " ya está instalado. No se consulta.";
  if (epa(4)) omitir.set("INE · Tasa de paro EPA", epaAlDia);
  if (epa(5)) omitir.set("INE · Ocupación EPA", epaAlDia);
  // Población (tabla grande y anual): solo si falta el año del periodo, y como mucho una vez por semana (lunes).
  const ano = periodo.slice(0, 4), ultimoAno = Object.keys(window.POBLACION_INE ?? {}).sort().at(-1);
  const lunes = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Madrid", weekday: "short" }).format(new Date()) === "Mon";
  if (ultimoAno >= ano) omitir.set("INE · Población municipal", "Al día: población a 1 de enero de " + ultimoAno + " ya instalada. No se consulta.");
  else if (!lunes) omitir.set("INE · Población municipal", "Falta " + ano + ". Tabla anual de unos 86 MB: se consulta los lunes.");
  // El Padrón del ranking (tabla 2901) pesa unos 50 KB: se consulta siempre.
  return omitir;
}

// Reproduce el botón «Actualizar» de actualizador/interfaz.js.
async function actualizarPeriodo(periodo, fecha) {
  const C = window.ConvertirMercado, V = window.ControlVolcado;
  log("### " + periodo);
  const omitir = await fuentesAlDia(periodo);
  if (omitir.size) console.log("  " + omitir.size + " fuentes ya están al día y no se consultan.");
  const fuente = await window.DescargaMercado.descargar(periodo, window.MERCADO, {},
    (hechas, n, etiqueta, ms, fallo) => console.log("  [" + hechas + "/" + n + "] " + (fallo ? "✗ " : "✓ ") + etiqueta +
      " · " + (ms / 1000).toLocaleString("es-ES", { maximumFractionDigits: 1 }) + " s" + (fallo ? " · " + fallo : "")),
    { omitir });
  let retraso = false;
  for (const { etiqueta, estado, ok, normal, detalle, omitida } of fuente.fuentes) {
    log("- " + (ok ? "✅" : omitida ? "☑️" : normal ? "⏳" : "⚠️") + " **" + etiqueta + "** · " + estado);
    if (normal && detalle) log("  - Detalle: " + detalle);
    if (!ok && !normal) retraso = true;
  }
  for (const aviso of fuente.control.pendientes.filter(a => !fuente.fuentes.some(f => a.startsWith(f.etiqueta + ": "))))
    log("- 🔎 " + aviso);
  if (!fuente.fuentes.some(f => f.ok)) {
    log(fuente.fuentes.every(f => f.omitida || f.normal) ? "Nada nuevo que consultar para " + periodo + "."
      : "Ninguna fuente ha aportado datos para " + periodo + ". No se modifica nada.");
    return { cambios: [], retraso, fuentes: fuente.fuentes };
  }
  const instalada = window.MERCADO;
  const valida = window.CargaMercado.general(instalada);
  const antigua = window.CargaMercado.general(instalada, { antiguo: true });
  const consolidada = valida || antigua ? C.conservarHistorico(instalada, fuente) : fuente;
  for (const aviso of window.Plausibilidad.revisar(valida || antigua ? instalada : null, consolidada))
    log("- 🔎 Revisar: " + aviso);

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
  const R = window.RegimenesExcel;
  const regimenes = R.fusionar(window.AFILIACION_REGIMENES ?? {}, fuente.regimenes ?? {});
  const padron = window.PadronExcel.elegir(window.PADRON_INE, fuente.padron, consolidada.nombres);

  const salida = {};
  if (!mismaCarga) {
    const idCarga = "cordoba-" + fecha + "-" + aleatorio();
    const esperado = mismoGeneral ? instalada : consolidada;
    const datos = C.codigo(esperado, fecha, idCarga);
    const desgloses = await demografia.generar(idCarga);
    V.verificarEntradasGenerales(esperado, fuente, valida || antigua ? instalada : null);
    const cifras = V.verificarGeneral(datos, esperado);
    const grupos = await V.verificarDesgloses(desgloses, demografia.esperado);
    log("- Volcado verificado: " + cifras.toLocaleString("es-ES") + " cifras generales y " +
      grupos.toLocaleString("es-ES") + " registros desglosados. " + demografia.mensaje);
    Object.assign(salida, { "datos.js": datos, "datos-demografia.js": desgloses, "poblacion.js": P.codigo(poblacion, idCarga) });
  }
  salida["afiliacion-regimenes.js"] = R.codigo(regimenes);
  if (padron) salida["padron.js"] = window.PadronExcel.codigo(padron);

  const cambios = [];
  for (const [nombre, codigo] of Object.entries(salida)) {
    const destino = ruta("datos/" + nombre);
    if (existsSync(destino) && readFileSync(destino, "utf8") === codigo) continue;
    writeFileSync(destino, codigo);
    cambios.push(nombre);
  }
  log(cambios.length ? "- Archivos actualizados: " + cambios.join(", ") : "- Sin cifras nuevas: no se modifica ningún archivo.");
  cargarDatos();
  return { cambios, retraso, fuentes: fuente.fuentes };
}

// --- Estado para el aviso del visor ------------------------------------------
// datos/estado-actualizacion.js recoge las fuentes que han fallado fuera de su plazo normal, para que el
// visor distinga ante el público «aún no publicado» de «publicado, pero no se ha podido incorporar».
// No lleva la hora de la comprobación: el archivo solo cambia (y se guarda) cuando cambia el estado.
const claveCalendario = {
  "SEPE · Paro y contratos": "sepeMunicipal", "SEPE · Avance provincial de paro": "sepe",
  "SEPE · Avance provincial de contratos": "sepe", "Seguridad Social · Afiliación media": "afiliacion",
  "Seguridad Social · Afiliación municipal": "municipal", "Seguridad Social · Sexo municipal": "municipal",
  "Seguridad Social · Sexo y edad provincial": "afiliacionEdad", "INE · Tasa de paro EPA": "epa", "INE · Ocupación EPA": "epa"
};
function escribirEstado(fallos) {
  const destino = ruta("datos/estado-actualizacion.js");
  let previos = [];
  try { previos = JSON.parse(readFileSync(destino, "utf8").match(/=\s*(\{[\s\S]*\});/)[1]).fallos ?? []; } catch {}
  const clave = f => f.fuente + "|" + f.periodo + "|" + f.tipo;
  const lista = fallos.map(f => ({ ...f, desde: previos.find(p => clave(p) === clave(f))?.desde ?? fecha }));
  writeFileSync(destino, "// Generado por scripts/actualizar.mjs: fuentes que han fallado fuera de su plazo normal.\n" +
    "window.ESTADO_ACTUALIZACION = " + JSON.stringify({ fallos: lista }, null, 1) + ";\n");
}

const fecha = process.env.FECHA || hoyMadrid();
let codigoSalida = 0;
const fallos = [];
try {
  const periodos = periodosObjetivo();
  log("## Actualización del " + fecha.split("-").reverse().join("/") + " · " + periodos.join(", "));
  const todos = new Set();
  for (const periodo of periodos) {
    const { cambios, retraso, fuentes } = await actualizarPeriodo(periodo, fecha);
    cambios.forEach(c => todos.add(c));
    for (const f of fuentes.filter(f => !f.ok && !f.normal && !f.omitida))
      fallos.push({ fuente: f.etiqueta, clave: claveCalendario[f.etiqueta] ?? null, periodo,
        tipo: f.lectura ? "lectura" : "descarga", detalle: f.detalle ?? f.estado });
    if (retraso) codigoSalida = 2;
  }
  log();
  log(todos.size ? "**Datos actualizados:** " + [...todos].join(", ") : "**No hay datos nuevos.**");
  if (codigoSalida === 2) log("⚠️ Alguna fuente tiene retraso o ha fallado fuera de su plazo. Se conserva su histórico.");
} catch (error) {
  log("❌ No se han generado los archivos. " + (error?.stack ?? error));
  codigoSalida = 1;
  fallos.push({ fuente: "Actualización automática", clave: null, periodo: null, tipo: "lectura", detalle: String(error?.message ?? error) });
}
try { escribirEstado(fallos); } catch (error) { log("- No se pudo escribir el estado para el visor: " + error.message); }
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, resumen.join("\n") + "\n");
process.exit(codigoSalida);
