"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");

const context = vm.createContext({ window: {}, Blob, Response, DecompressionStream, atob });
const archivos = ["js/valores.js", "js/carga.js", "datos/datos.js", "js/modelo.js", "js/comparaciones.js",
  "datos/poblacion.js", "js/poblacion.js", "datos/territorios.js", "datos/mapa.js", "js/series.js",
  "js/informes.js", "datos/datos-demografia.js", "js/territorios.js"];
for (const archivo of archivos) {
  vm.runInContext(readFileSync(resolve(__dirname, "..", archivo), "utf8"), context);
}
const { Modelo: M, Valores: V, GraficosLaborales: G, Poblacion: P, Informes: I,
  Comparaciones: C, TerritoriosVista: T, TERRITORIOS, MAPA_CORDOBA, CargaMercado, DATOS_DEMOGRAFIA } = context.window;

test("ambas agrupaciones y el SVG cubren los 77 códigos una vez", () => {
  const codigos = Array.from(M.municipios, ([codigo]) => codigo).sort();
  for (const zonas of Object.values(TERRITORIOS)) {
    const lista = Array.from(zonas).flatMap(([, ids]) => Array.from(ids, n => String(14000 + n))).sort();
    assert.deepEqual(lista, codigos);
  }
  assert.deepEqual(Object.keys(MAPA_CORDOBA.caminos).sort(), codigos);
});

test("la Vega incluye los diez municipios de la comarca y se exporta bajo Mancomunidades", () => {
  const vega = TERRITORIOS.mancomunidad.find(([nombre]) => nombre.startsWith("Vega del Guadalquivir"));
  assert.deepEqual(Array.from(vega[1]), [5,17,21,30,33,36,49,53,65,901]);
  const { csv, html } = T.zonas({ medida: "0", mesZona: "2026-10" });
  const fila = csv.find(([grupo, nombre]) => grupo === "Mancomunidades" && nombre === vega[0]);
  assert.equal(fila[csv[0].indexOf("Municipios asignados")], 10);
  const total = vega[1].reduce((suma, codigo) => suma + M.valor(String(14000 + codigo), 0, "2026-10"), 0);
  assert.equal(fila[4], String(total));
  assert.match(html, /Córdoba/);
});

test("la afiliación agregada mantiene cotas y constancia de quién aporta datos", () => {
  const codigos = ["14021", "14038", "14901"];
  const { filas, cobertura, miembros } = C.agregarMunicipios(codigos, 2);
  for (const [p, v] of filas) {
    const disponibles = codigos.filter(c => V.analizar(M.valor(c, 2, p)));
    assert.equal(cobertura.get(p), disponibles.length);
    assert.equal(miembros.get(p), disponibles.join(","));
    if (disponibles.length < codigos.length) assert.equal(V.analizar(v).tipo, "≥");
  }
});

test("base 100 común y media móvil que respeta huecos y cifras acotadas", () => {
  const resultado = G.comparar(["14038", "14054"], 0, "base", "2025-10", "2026-10", false);
  assert.equal(resultado.base, "2025-10");
  assert.deepEqual(Array.from(resultado.datos, fila => fila.valores[0]), [100, 100, 100]);
  const meses = Array.from(G.periodos("2025-01", "2025-12"), p => [p, 8]);
  assert.equal(G.media12(meses).get("2025-12"), 8);
  meses[4][1] = "<5";
  assert.equal(G.media12(meses).get("2025-12"), null);
});

test("denominador por sexo, grupo de edad y fecha de referencia", () => {
  const [mujeres, hombres, ambos] = ["M","H","T"].map(s => P.porGrupo("14038", "2026-10", 100, s, "U25"));
  const ultimo = Object.keys(context.window.POBLACION_GRUPOS).filter(ano => ano <= "2026").sort().at(-1);
  assert.equal(mujeres.ano, ultimo);
  assert.ok(mujeres.habitantes > 0 && hombres.habitantes > 0);
  assert.equal(ambos.habitantes, mujeres.habitantes + hombres.habitantes);
  assert.equal(P.porGrupo("14038","2020-10",100,"M","U25").ano, undefined);
});

test("texto provincial de octubre y contratos del SEPE coherentes con los totales", async () => {
  assert.match(I.datoMes("2026-10"), /45.620 personas y bajó en 583 personas/);
  const datos = await CargaMercado.descomprimir(DATOS_DEMOGRAFIA);
  for (const [c, indicadores] of Object.entries(datos)) for (const [p, v] of Object.entries(indicadores.indefinidos.T.T)) {
    const i = V.analizar(v), t = V.analizar(indicadores.temporales.T.T[p]), total = V.analizar(M.valor(c, 1, p));
    assert.ok(total && i.min + t.min <= total.max && i.max + t.max >= total.min, c + " · " + p);
  }
  assert.equal(datos.provincia.indefinidos.T.T["2026-10"], 11341);
  assert.equal(datos.provincia.temporales.T.T["2026-10"], 18555);
});

test("las variaciones de afiliación comparan los mismos municipios exactos y distinguen la cobertura", () => {
  const { csv } = T.zonas({ medida: "2", mesZona: "2026-09" });
  const [cabecera, ...zonas] = csv;
  const datos = zonas.find(fila => fila[1] === "Alto Guadalquivir");
  const zona = Object.fromEntries(Array.from(cabecera, (titulo, i) => [titulo, datos[i]]));
  const miembros = TERRITORIOS.mancomunidad[0][1].map(c => String(c + 14000));
  const exactos = miembros.filter(c => V.esNumero(M.valor(c, 2, "2026-09"))).length;
  assert.equal(zona["Municipios exactos"], exactos);
  assert.equal(zona["Municipios con límite o intervalo"], miembros.length - exactos);
  assert.equal(zona["Municipios sin dato"], 0);
  for (const [periodo, etiqueta, valor] of [["2026-08", "Mensual", "Variación mensual"], ["2025-09", "Interanual", "Variación interanual"]]) {
    const pares = Array.from(miembros, codigo => [M.valor(codigo, 2, "2026-09"), M.valor(codigo, 2, periodo)])
      .filter(par => par.every(V.esNumero));
    const [actual, anterior] = pares.reduce(([a,b], [x,y]) => [a+x,b+y], [0,0]);
    const cuota = Number(zona["Cuota de la afiliación del mes elegido (%) · " + etiqueta].replace(",", "."));
    assert.equal(zona["Municipios comparados · " + etiqueta], pares.length);
    assert.equal(Number(zona[valor]), actual - anterior);
    assert.equal(zona["Tipo de cuota · " + etiqueta], "Máxima");
    assert.ok(cuota >= actual / V.analizar(zona.Dato).min * 100 - 1e-9);
  }
});

test("las variaciones atípicas conservan la selección por mes y el sentido relativo", () => {
  const octubre = T.alertas({ mesAlerta: "2026-10" }).csv;
  assert.deepEqual(Array.from(octubre.slice(1), fila => [fila[1],fila[2]]),
    [["Montilla","Mejor de lo habitual"]]);
  const agosto = T.alertas({ mesAlerta: "2026-08" }).csv;
  assert.deepEqual(Array.from(agosto.slice(1), fila => fila[1]).sort(), ["Belmez", "Montilla"]);
});

test("agrupaciones: con paro se muestra la población de cada zona, que suma la de la provincia, y ningún porcentaje", () => {
  const { csv, html } = T.zonas({ tipo: "mancomunidad", medida: "0", mesZona: "2026-10" });
  const cab = csv[0], filas = csv.slice(1);
  const iPob = cab.indexOf("Población de 16 a 64 años");
  assert.ok(iPob > 0);
  const total = Array.from(M.municipios, ([c]) => P.consultar(c, "2026-10").habitantes).reduce((a, b) => a + b, 0);
  assert.equal(filas.reduce((n, f) => n + f[iPob], 0), total);
  assert.doesNotMatch(html, /sobre población|por cada 100/);
  assert.ok(!cab.some(c => /sobre población/.test(c)));
  assert.match(html, /<tfoot>.*Provincia de Córdoba/s);
});

test("los selectores de mes solo ofrecen periodos con dato para lo consultado", () => {
  const interanual = T.mapa({ mapaMedida: "interanual", mesMapa: "2026-10" });
  assert.doesNotMatch(interanual.html, /value="2006-12"/);
  assert.match(interanual.html, /value="2007-01"/);
  assert.doesNotMatch(interanual.html, /sobre población/);
  assert.equal(T.mapa({ mapaMedida: "ratio" }).csv[0][3], "Variación interanual del paro (%)");
  const mensual = T.mapa({ mapaMedida: "paroMensual" });
  assert.doesNotMatch(mensual.html, /value="2006-01"/);
  assert.match(mensual.html, /value="2006-02"/);
  const alertas = T.alertas({ mesAlerta: "2026-10" });
  assert.doesNotMatch(alertas.html, /value="2008-12"/);
  assert.match(alertas.html, /value="2009-01"/);
});

test("el mapa ofrece cifras absolutas, referencia provincial y escala fija en las variaciones", () => {
  const ids = ["paro", "paroMensual", "interanual", "contratos", "contratosInteranual", "afiliacionInteranual", "afiliacion"];
  for (const id of ids) {
    const { csv, html } = T.mapa({ mapaMedida: id, mapaMunicipio: "14021" });
    const variacion = /Variación/.test(csv[0][3]);
    assert.equal(csv.length, M.municipios.length + 1, id);
    assert.equal(csv[0].length, variacion ? 9 : 4, id);
    assert.equal(html.includes("mapa-divergente"), variacion, id);
    assert.equal(html.includes("mapa-invertida"), variacion && !id.startsWith("paro") && id !== "interanual", id);
    assert.match(html, /id="mapa-provincia">Provincia de Córdoba/, id);
    assert.doesNotMatch(html, /sobre población|16 a 64/, id);
    assert.match(html, new RegExp('<option value="' + id + '" selected>'), id);
  }
  const { csv, html } = T.mapa({ mapaMedida: "interanual", mesMapa: "2026-10", mapaMunicipio: "14021" });
  const [actual, anterior] = ["2026-10", "2025-10"].map(p => M.valor("14021", 0, p));
  const fila = csv.find(([c]) => c === "14021");
  assert.deepEqual(Array.from(fila.slice(4, 8)), [String(actual), String(anterior), "2025-10", String(actual - anterior)]);
  assert.match(html, new RegExp('id="mapa-detalle">[^<]*parados \\(oct 2026\\) · [^<]* un año antes · [+−]'));
  // Escala fija: los cortes no dependen del mes ni de los valores extremos.
  for (const mes of ["2026-10", "2010-10"]) assert.match(T.mapa({ mapaMedida: "interanual", mesMapa: mes }).html,
    />≤ −15 % · bajada intensa del paro<[\s\S]*&gt; −5 % a \+5 % · estabilidad</);
  assert.match(T.mapa({ mapaMedida: "paroMensual" }).html, />≤ −6 %/);
  // Municipios con base pequeña: marcados en el CSV, el mapa y el tooltip.
  const pequenos = csv.slice(1).filter(f => f[8] === "Sí").map(([c]) => c);
  assert.ok(pequenos.length > 0);
  for (const c of pequenos) assert.ok(V.analizar(M.valor(c, 0, "2025-10")).max < 50, c);
  assert.equal((html.match(/class="mapa-base-pequena"/g) || []).length, pequenos.length);
  assert.match(html, /Base pequeña: porcentaje poco fiable<\/title>/);
  // La afiliación provincial es media mensual y se advierte de que no es comparable con la municipal.
  const afiliacion = T.mapa({ mapaMedida: "afiliacion" }).html;
  assert.match(afiliacion, /Provincia de Córdoba \(afiliación media mensual\)/);
  assert.match(afiliacion, /no son comparables/);
});
