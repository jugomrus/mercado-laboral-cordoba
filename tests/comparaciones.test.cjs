"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");

const context = vm.createContext({ window: {}, structuredClone, atob, btoa, Blob, Response, CompressionStream, DecompressionStream });
const app = resolve(__dirname, "..");
for (const archivo of ["js/valores.js", "js/carga.js", "datos/datos.js", "js/modelo.js",
  "js/comparaciones.js", "datos/poblacion.js", "actualizador/plausibilidad.js", "actualizador/desgloses.js", "actualizador/conversor.js", "actualizador/control.js"]) {
  vm.runInContext(readFileSync(resolve(app, archivo), "utf8"), context);
}
const { Comparaciones: C, CargaMercado, MERCADO, Plausibilidad, Desgloses, ConvertirMercado, ControlVolcado } = context.window;

test("variaciones exactas, cero y récord estacional", () => {
  const info = C.estadisticas([["2025-03", 10], ["2026-02", 0], ["2026-03", 5]], 0, "2026-03");
  assert.equal(info.anterior.cambio, 5);
  assert.equal(info.anterior.porcentaje, null);
  assert.equal(info.interanual.cambio, -5);
  assert.equal(info.interanual.porcentaje, -.5);
  assert.equal(info.general.record[1], 0);
  assert.equal(info.estacional.record[0], "2026-03");
  assert.equal(info.estacional.distancia, 0);
});

test("límite publicado y cotas con signo seguro", () => {
  const info = C.estadisticas([["2026-01", 100], ["2026-02", "≥479"]], 2, "2026-02");
  assert.equal(info.anterior.cota.min, 379);
  assert.equal(info.anterior.cota.max, Infinity);
  assert.equal(info.anterior.cambio, 379);
  assert.equal(info.anterior.porcentaje, 3.79);
  assert.equal(C.datoVisible(info.dato, 2), "≥479");
  assert.equal(C.filaCSV(info)[0], "≥479");
  assert.equal(C.filaCSV(info)[2], "≥ +379");
  assert.equal(info.general.record[1], "≥479");
  const ejemplo = C.estadisticas([["2026-01", 5], ["2026-02", "≥10"]], 2, "2026-02").anterior;
  assert.match(C.cambioVisible(ejemplo, 2, true), /^≥ \+5 \(≥ \+100\s%\)$/);
  const descenso = C.estadisticas([["2026-01", "≥10"], ["2026-02", 5]], 2, "2026-02").anterior;
  assert.match(C.cambioVisible(descenso, 2, true), /^≤ -5 \(-100 a -50\s%\)$/);
  assert.equal(info.general.distancia, 0);
});

test("intervalos solapados, empate posible y límites abiertos quedan sin signo ni color", () => {
  for (const valores of [["<5", 3], ["100–110", 110], ["≥300", "≥500"]]) {
    const info = C.estadisticas([["2026-01", valores[0]], ["2026-02", valores[1]]], 2, "2026-02");
    assert.equal(info.anterior.cambio, null);
    assert.equal(info.anterior.noCalculable, true);
    assert.equal(C.filaCSV(info)[2], "no calculable");
    assert.match(C.valor(info, "anterior", 2), /no calculable/);
    assert.doesNotMatch(C.valor(info, "anterior", 2), /cambio-positivo|cambio-negativo/);
  }
  assert.equal(C.datoVisible("<5", 2), "&lt;5");
});

test("descenso mínimo confirmado y orden por porcentaje", () => {
  const info = C.estadisticas([["2026-01", "10–14"], ["2026-02", "<5"]], 2, "2026-02");
  assert.equal(info.anterior.cambio, -6);
  assert.equal(C.orden(info, C.columnas(2)[1]), -.6);
  assert.equal(C.cambioVisible(info.anterior, 2), "-14 a -6");
  const baseCero = C.estadisticas([["2026-01", "<5"], ["2026-02", 8]], 2, "2026-02");
  assert.equal(baseCero.anterior.cambio, 4);
  assert.equal(baseCero.anterior.porcentaje, null);
});

test("distingue ausencia de censura y compara trimestres equivalentes", () => {
  const info = C.estadisticas(new Map([["2025T3", 12], ["2026T1", 10], ["2026T3", 11]]), 3, "2026T3");
  assert.equal(info.anterior.dato, null);
  assert.equal(info.anterior.noCalculable, undefined);
  assert.equal(info.interanual.cambio, -1);
  assert.equal(info.estacional.record[0], "2026T3");
  assert.equal(info.maximo[0], "2025T3");
});

test("un mayor valor posible impide certificar el máximo", () => {
  const info = C.estadisticas([["2026-01", "≥499"], ["2026-02", 500]], 2, "2026-02");
  assert.equal(info.maximo, null);
  assert.equal(info.general.record, null);
});

test("detecta pérdida de filas, nuevos huecos, cambios de municipio y saltos", () => {
  const filas = MERCADO.series["14001"];
  const truncado = { ...MERCADO, series: { ...MERCADO.series, "14001": filas.slice(1) } };
  assert.equal(CargaMercado.general(MERCADO), true);
  assert.equal(CargaMercado.general(truncado), false);
  const base = { nombres: { "14001": "Adamuz" }, series: { "14001": [["2026-01", 10], ["2026-02", 11]] } };
  const nueva = { nombres: { "14001": "Adamuz", "14002": "Aguilar de la Frontera" },
    series: { "14001": [["2026-01", 10], ["2026-02", 111], ["2026-04", 12]], "14002": [["2026-04", 10]] } };
  const avisos = Plausibilidad.revisar(base, nueva).join("\n");
  assert.match(avisos, /de 1 a 2 municipios/);
  assert.match(avisos, /Periodos ausentes.*2026-03/);
  assert.match(avisos, /Saltos.*2026-02/);
});

test("identifica datos generales antiguos separadamente de los incompletos", () => {
  const { carga, ...antiguo } = MERCADO;
  assert.equal(CargaMercado.general(antiguo), false);
  assert.equal(CargaMercado.general(antiguo, { antiguo: true }), true);
  assert.equal(CargaMercado.general({ ...antiguo, series: {} }, { antiguo: true }), false);
  assert.equal(CargaMercado.general({ ...antiguo, carga: {} }, { antiguo: true }), false);
});

test("avisa de un salto de Córdoba capital y aplica el umbral provincial", () => {
  const nombres = { "14021": "Córdoba", "14001": "Adamuz" };
  const nueva = { nombres, series: {
    "14021": [["2026-09", 23746], ["2026-10", 30000]],
    "14001": [["2026-09", 200], ["2026-10", 252]],
    provincia: [["2026-09", 45000], ["2026-10", 52400]]
  } };
  const avisos = Plausibilidad.revisar(null, nueva).join("\n");
  assert.match(avisos, /Córdoba · paro/);
  assert.match(avisos, /Provincia · paro/);
  assert.doesNotMatch(avisos, /Adamuz · paro/);
});

test("los avisos de Argos se muestran y el desglose sigue importándose", () => {
  const datos = {}, avisos = [];
  const leer = Desgloses.lectorHoja(datos, MERCADO.nombres,
    celdas => columna => celdas[columna]?.value ?? "", avisos);
  const celdas = valores => valores.map(value => ({ value }));
  leer(1, celdas(["Serie", "", "", "", "", "", "", "Periodos de la serie", "", "Valores de la serie"]));
  leer(2, celdas(["Avisos de fuente|Argos", "2026-10", "2026-11", "2", "aviso_argos",
    "T", "T", "2026-10", "2026-11", "PDF no disponible", "Formato inesperado"]));
  leer(3, celdas(["Avisos de fuente|Argos", "", "", "1", "aviso_argos"]));
  leer(4, celdas(["Adamuz|Contratos", "2026-10", "2026-10", "1", "indefinidos",
    "T", "T", "2026-10", "", "48"]));
  assert.deepEqual(avisos.slice(0, 2), ["PDF no disponible", "Formato inesperado"]);
  assert.match(avisos[2], /incidencia sin detalle/);
  assert.equal(datos["14001"].indefinidos.T.T["2026-10"], 48);
  assert.deepEqual(Object.keys(datos), ["14001"]);
});

test("el CSV incorpora periodos nuevos sin borrar el histórico y rechaza duplicados", () => {
  const fila = "14021;paro;M;U25;2026-11;≥ 479";
  const texto = "\ufeff" + Desgloses.cabecera + "\r\n" + fila;
  const base = { "14021": { paro: { M: { U25: { "2026-10": 470 } } } } };
  const cambios = Desgloses.csv(texto, MERCADO.nombres);
  assert.equal(Desgloses.fusionar(base, cambios).altas, 1);
  assert.equal(base["14021"].paro.M.U25["2026-10"], 470);
  assert.equal(base["14021"].paro.M.U25["2026-11"], "≥ 479");
  assert.equal(Desgloses.fusionar(base, cambios).revisiones, 0);
  assert.throws(() => Desgloses.csv(texto + "\n" + fila, MERCADO.nombres), /repetidos/);
});

test("un compacto idéntico conserva su identificador y un CSV nuevo genera otro", async () => {
  const base = { "14021": { paro: { M: { U25: { "2026-10": 470 } } } } };
  const original = await CargaMercado.comprimir(base, "anterior");
  const paquete = JSON.parse(original.slice(original.indexOf("{"), original.lastIndexOf("}") + 1));
  CargaMercado.leerPaquete = async () => paquete;
  const mismo = await Desgloses.preparar({}, { name: "datos-demografia.js", text: async () => original },
    MERCADO.nombres);
  assert.equal(mismo.cambia, false);
  assert.equal(mismo.idAnterior, "anterior");
  assert.match(await mismo.generar(mismo.idAnterior), /"id":"anterior"/);
  const archivo = { name: "cambios.csv", text: async () => Desgloses.cabecera + "\n14021;paro;M;U25;2026-11;479" };
  const resultado = await Desgloses.preparar({}, archivo, MERCADO.nombres);
  assert.equal(resultado.cambia, true);
  const codigo = await resultado.generar("nueva");
  assert.match(codigo, /"id":"nueva"/);
  assert.match(codigo, /"filas":2/);
  assert.equal(resultado.periodo, "2026-11");
});

test("tolera el redondeo de la afiliación media provincial sin ocultar cambios de datos", () => {
  const datos = (afiliacion, paro = 45000, municipal = 400) => ({
    nombres: { "14001": "Adamuz" },
    series: {
      provincia: [["2025-02", paro, 32000, afiliacion, null, null]],
      "14001": [["2025-02", 20, 30, municipal]]
    }
  });
  const instalado = datos(297447.1818181818);
  const mismo = 297447.18181818177;
  assert.equal(ConvertirMercado.mismosDatos(instalado, datos(mismo)), true);
  assert.equal(ConvertirMercado.mismosDatos(datos(mismo), instalado), true);
  assert.equal(ConvertirMercado.mismosDatos(instalado, datos(297447.18)), true);
  assert.equal(ConvertirMercado.mismosDatos(datos(294318.0869565217), datos(294318.08)), true);
  assert.equal(ConvertirMercado.mismosDatos(datos(297447.18), datos(297447.19)), false);
  assert.equal(ConvertirMercado.mismosDatos(datos(294318.0869565217), datos(294318.07)), false);
  assert.equal(ConvertirMercado.mismosDatos(instalado, datos(mismo + 0.00001)), false);
  assert.equal(ConvertirMercado.mismosDatos(instalado, datos(null)), false);
  assert.equal(ConvertirMercado.mismosDatos(instalado, datos(mismo, 45001)), false);
  assert.equal(ConvertirMercado.mismosDatos(instalado, datos(mismo, 45000, 401)), false);
});

test("el CSV distingue los miles con punto de los decimales con coma", () => {
  const filas = [
    "14021;paro;M;U25;2026-11;1.338",
    "14021;paro;M;U25;2026-12;≥1.338",
    "provincia;tasa;T;T;2026T4;14,42",
    "provincia;ocupacion;T;T;2026T4;1.000,75"
  ];
  const datos = Desgloses.csv([Desgloses.cabecera, ...filas].join("\n"), MERCADO.nombres);
  assert.equal(datos["14021"].paro.M.U25["2026-11"], 1338);
  assert.equal(datos["14021"].paro.M.U25["2026-12"], "≥1.338");
  assert.equal(datos.provincia.tasa.T.T["2026T4"], 14.42);
  assert.equal(datos.provincia.ocupacion.T.T["2026T4"], 1000.75);
});

test("el CSV identifica la línea y el campo que impiden importar los datos", () => {
  const casos = [
    ["14021;tasa;T;T;2026T4;14,42", /«Territorio».*EPA \(tasa\).*provincia/],
    ["14021;ocupacion;T;T;2026T4;1000", /«Territorio».*EPA \(ocupacion\).*provincia/],
    ["14999;paro;M;U25;2026-11;1338", /«Territorio»/],
    ["14021;otro;M;U25;2026-11;1338", /«Indicador»/],
    ["14021;paro;X;U25;2026-11;1338", /«Sexo»/],
    ["14021;paro;M;U20;2026-11;1338", /«Edad»/],
    ["14021;paro;M;U25;2026-13;1338", /«Periodo»/],
    ["14021;paro;M;U25;2026-11;1.33", /«Valor»/],
    ["14021;paro;M;U25;2026-11;≥1.33", /«Valor»/],
    ["14021;paro;M;U25;2026-11;", /«Valor»/]
  ];
  for (const [fila, mensaje] of casos) {
    assert.throws(() => Desgloses.csv(Desgloses.cabecera + "\n\n" + fila, MERCADO.nombres), error => {
      assert.match(error.message, /línea 3/);
      assert.match(error.message, mensaje);
      return true;
    });
  }
});

test("el actualizador conserva periodos y valores instalados que el Excel omite", () => {
  const instalado = { nombres: { "14001": "Adamuz" }, series: {
    provincia: [["2025-09", 100, 85, 195, null, null]],
    "14001": [["2025-09", 20, 30, "≥100"], ["2025-10", 19, 28, 114]]
  } };
  const excel = { nombres: { "14001": "Adamuz" }, series: {
    provincia: [["2025-09", 104, null, 195, null, null]],
    "14001": [["2025-09", 21, null, null], ["2025-11", 18, 26, 116]]
  } };
  const consolidada = ConvertirMercado.conservarHistorico(instalado, excel);
  assert.equal(ConvertirMercado.coberturaPerdida(instalado, consolidada), 0);
  assert.deepEqual(Array.from(consolidada.series["14001"], fila => Array.from(fila)),
    [["2025-09", 21, 30, "≥100"], ["2025-10", 19, 28, 114], ["2025-11", 18, 26, 116]]);
  assert.equal(consolidada.series.provincia[0][2], 85);
});

test("un compacto parcial incorpora sus datos y conserva el Excel y lo instalado", async () => {
  const datos = (...registros) => ({ "14021": { paro: { M: { U25: Object.fromEntries(registros) } } } });
  const instalado = await CargaMercado.comprimir(datos(["2026-08", 450]), "anterior");
  const archivo = await CargaMercado.comprimir(datos(["2026-10", 470]), "parcial");
  const paquete = texto => JSON.parse(texto.slice(texto.indexOf("{"), texto.lastIndexOf("}") + 1));
  CargaMercado.leerPaquete = async () => paquete(instalado);
  const resultado = await Desgloses.preparar(datos(["2026-09", 460]), { name: "datos-demografia.js", text: async () => archivo },
    MERCADO.nombres);
  const generado = paquete(await resultado.generar("combinada"));
  assert.equal(generado.id, "combinada");
  const final = await CargaMercado.descomprimir(generado);
  assert.equal(final["14021"].paro.M.U25["2026-08"], 450);
  assert.equal(final["14021"].paro.M.U25["2026-09"], 460);
  assert.equal(final["14021"].paro.M.U25["2026-10"], 470);
});

test("el control detecta una cifra o un periodo perdido en el archivo general", () => {
  const esperado = { nombres: { "14001": "Adamuz" }, series: {
    provincia: [["2026-10", 50, 30, null, null, null]],
    "14001": [["2026-10", 15, 0, "≥11"]]
  } };
  const codigo = ConvertirMercado.codigo(esperado, "2026-11-23", "prueba");
  assert.equal(ControlVolcado.verificarGeneral(codigo, esperado), 5);
  assert.throws(() => ControlVolcado.verificarGeneral(codigo.replace("≥11", "≥12"), esperado), /difiere/);
  const antiguo = { ...esperado, series: { ...esperado.series,
    "14001": [["2026-09", 10, 0, 11]] } };
  assert.throws(() => ControlVolcado.verificarEntradasGenerales(esperado, esperado, antiguo), /queda fuera/);
  ControlVolcado.verificarEntradasGenerales(esperado, esperado, null);
});

test("el control detecta una observación de sexo y edad omitida antes o después de comprimir", async () => {
  const grupo = valores => ({ provincia: { paro: { H: { U25: valores } } } });
  const base = grupo({ "2026-09": 0 });
  const esperado = grupo({ "2026-09": 0, "2026-10": "<5" });
  const codigo = await CargaMercado.comprimir(esperado, "prueba");
  assert.equal(await ControlVolcado.verificarDesgloses(codigo, esperado), 2);
  assert.throws(() => ControlVolcado.verificarEntradasDesgloses(base, [esperado]), /queda fuera/);
  const incompleto = await CargaMercado.comprimir(base, "incompleto");
  await assert.rejects(() => ControlVolcado.verificarDesgloses(incompleto, esperado), /difiere/);
});

test("marca la afiliación municipal estimada y deja las cifras exactas en formato español", () => {
  const { Modelo } = context.window;
  const periodo = "2026-10";
  const adamuz = C.estadisticas(Modelo.datos("14001", 2), 2, periodo, "14001");
  assert.equal(C.valor(adamuz, "dato", 2), "1.370");
  assert.match(C.valor(adamuz, "anterior", 2), /≈ 1\.338.*≈ \+32 \(≈ \+2,39\s%\)/);
  assert.doesNotMatch(C.valor(adamuz, "anterior", 2), /cambio-positivo|cambio-negativo/);
  assert.equal(C.filaCSV(adamuz)[1], "≈ 1338");
  assert.equal(C.filaCSV(adamuz)[2], "≈ 32");
  assert.match(C.valor(adamuz, "general", 2), /≈ 2\.270<small>dic 2010<\/small><small>Diferencia: ≈ 900/);
  assert.match(C.valor(adamuz, "estacional", 2), /≈ 1\.943<small>oct 2010<\/small><small>Diferencia: ≈ 573/);
  assert.deepEqual(Array.from(C.filaCSV(adamuz).slice(7, 10)), ["≈ 2270", "2010-12", "≈ 2270"]);
  assert.equal(Modelo.calcular("14001", 2, periodo)[1].aproximada, true);

  const cordoba = C.estadisticas(Modelo.datos("14021", 2), 2, periodo, "14021");
  assert.match(C.valor(cordoba, "anterior", 2), /\+2\.701 \(\+1,78\s%\)/);
  assert.doesNotMatch(C.valor(cordoba, "anterior", 2), /≈/);

  const sinReferencia = C.estadisticas([["2026-10", 20]], 2, periodo, "14001");
  assert.equal(C.cambioVisible(sinReferencia.interanual, 2, true), "—");
  assert.equal(C.datoVisible("10–13", 2, true), "≈ 12");
});

test("elige el récord municipal estimado por el punto medio y respeta el récord verificable", () => {
  const periodo = "2026-10";
  const filas = [["2025-10", "100–160"], ["2026-09", 125], [periodo, 110]];
  const info = C.estadisticas(filas, 2, periodo, "14001");
  assert.equal(C.orden(info, C.columnas(2)[3]), 130);
  assert.equal(info.general.record[0], "2025-10");
  assert.equal(info.general.distancia, 20);
  assert.equal(info.general.aproximada, true);

  const destinoEstimado = C.estadisticas([["2025-10", "100–140"], ["2026-09", 125], [periodo, 110]], 2, periodo, "14001");
  assert.match(C.valor(destinoEstimado, "general", 2), /≈ 125.*Diferencia: ≈ 15/);

  const verificable = C.estadisticas([...filas, ["2026-08", 161]], 2, periodo, "14001");
  assert.match(C.valor(verificable, "general", 2), /^161.*Diferencia: 51/);
  assert.doesNotMatch(C.valor(verificable, "general", 2), /≈/);
});

test("el color de la variación indica mejora: en paro, bajar es verde; en afiliación, subir", () => {
  const paro = C.estadisticas([["2025-11", 26239], ["2026-10", 23746], ["2026-11", 23247]], 0, "2026-11");
  assert.match(C.valor(paro, "anterior", 0), /cambio-positivo/);
  assert.match(C.valor(paro, "interanual", 0), /cambio-positivo/);
  const subeParo = C.estadisticas([["2026-10", 100], ["2026-11", 120]], 0, "2026-11");
  assert.match(C.valor(subeParo, "anterior", 0), /cambio-negativo/);
  const afiliacion = C.estadisticas([["2026-10", 100], ["2026-11", 120]], 2, "2026-11");
  assert.match(C.valor(afiliacion, "anterior", 2), /cambio-positivo/);
  const bajaAfiliacion = C.estadisticas([["2026-10", 120], ["2026-11", 100]], 2, "2026-11");
  assert.match(C.valor(bajaAfiliacion, "anterior", 2), /cambio-negativo/);
});
