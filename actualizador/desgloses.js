"use strict";
window.Desgloses = (() => {
  const carga = window.CargaMercado, valores = window.Valores;
  const hoja = "Datos demografía";
  const cabecera = "Territorio;Indicador;Sexo;Edad;Periodo;Valor";
  const indicadores = ["paro", "contratos", "indefinidos", "temporales", "afiliacion", "tasa", "ocupacion"];
  const normal = texto => texto.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  const enteroCSV = "(?:\\d+|[1-9]\\d{0,2}(?:\\.\\d{3})+)";
  const numeroCSV = new RegExp("^" + enteroCSV + "(?:,\\d+)?$");
  const limiteCSV = new RegExp("^(?:[<≤≥]\\s*" + enteroCSV + "|" + enteroCSV + "\\s*[–-]\\s*" + enteroCSV + ")$");
  function interpretarCSV(texto) {
    if (numeroCSV.test(texto)) return Number(texto.replaceAll(".", "").replace(",", "."));
    return limiteCSV.test(texto) ? texto : null;
  }

  function registrar(datos, claves, texto, lugar, desdeCSV = false) {
    const [codigo, indicador, sexo, edad, periodo] = claves;
    const error = (campo, detalle) => Error(lugar + ". Campo «" + campo + "»: " + detalle);
    if (!/^(provincia|14\d{3})$/.test(codigo)) throw error("Territorio", "usa un código INE de Córdoba o provincia.");
    if (!indicadores.includes(indicador)) throw error("Indicador", "usa paro, contratos, indefinidos, temporales, afiliacion, tasa u ocupacion.");
    const esEPA = indicador === "tasa" || indicador === "ocupacion";
    if (esEPA && codigo !== "provincia") {
      throw error("Territorio", "la EPA (" + indicador + ") solo admite provincia.");
    }
    if (!["T", "H", "M"].includes(sexo)) throw error("Sexo", "usa T, H o M.");
    if (!carga.edadValida(edad)) throw error("Edad", "usa un tramo de edad disponible, por ejemplo T, U25, 25-44 o 45+.");
    const patron = esEPA ? /^\d{4}T[1-4]$/ : /^\d{4}-(0[1-9]|1[0-2])$/;
    if (!patron.test(periodo)) throw error("Periodo", esEPA ? "usa AAAATn, por ejemplo 2026T4." : "usa AAAA-MM, por ejemplo 2026-11.");
    const valor = desdeCSV ? interpretarCSV(texto)
      : /^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(texto) ? Number(texto) : texto;
    const rango = valores.analizar(valor);
    if (!rango || rango.min < 0 || !Number.isFinite(rango.min) ||
        (rango.tipo !== "≥" && !Number.isFinite(rango.max)) ||
        (typeof valor === "number" && valor > Number.MAX_SAFE_INTEGER)) {
      throw error("Valor", desdeCSV
        ? "usa un número como 1.338 o 14,42, o un límite como <5, ≥1.338 o 1.330–1.338."
        : "usa un número, un límite o un intervalo válido.");
    }
    const serie = ((((datos[codigo] ??= {})[indicador] ??= {})[sexo] ??= {})[edad] ??= {});
    if (Object.hasOwn(serie, periodo)) throw error("Periodo", "el grupo y el periodo están repetidos.");
    serie[periodo] = valor;
  }

  function lectorHoja(datos, nombres, extraer, avisos = []) {
    let primeraColumnaValores, codigos;
    return (fila, celdas) => {
      const lugar = hoja + ", fila " + fila, leer = extraer(celdas, lugar);
      if (fila === 1) {
        primeraColumnaValores = celdas.findIndex(celda => celda?.value === "Valores de la serie");
        if (leer(0) !== "Serie" || leer(7) !== "Periodos de la serie" || primeraColumnaValores < 8)
          throw Error(lugar + ". La cabecera no coincide con la del Excel de mercado laboral.");
        return;
      }
      if (leer(4) === "aviso_argos") {
        const cuenta = Number(celdas[3]?.value);
        const total = Number.isInteger(cuenta) ? Math.min(cuenta, primeraColumnaValores - 7) : 0;
        const mensajes = celdas.slice(primeraColumnaValores, primeraColumnaValores + Math.max(0, total))
          .filter(celda => celda?.type !== "e" && celda?.value?.trim()).map(celda => celda.value.trim())
          // Un informe de Argos del último mes que aún está en plazo no es una incidencia.
          .filter(texto => { const m = /^Argos (\d{4}-\d{2}): No se encontró el informe/.exec(texto);
            return !(m && window.Calendario?.aunNoPublicado("municipal", m[1])); });
        if (cuenta && !mensajes.length && celdas.slice(primeraColumnaValores).some(c => /^Argos \d{4}-\d{2}: No se encontró/.test(c?.value ?? ""))) return;
        avisos.push(...(mensajes.length ? mensajes : ["Argos comunicó una incidencia sin detalle en «Datos demografía»."]));
        return;
      }
      const serie = leer(0);
      if (!serie) return;
      codigos ??= new Map(Object.entries(nombres).map(([codigo, nombre]) => [normal(nombre), codigo]));
      const municipio = normal(serie.split("|")[0]);
      const codigo = municipio === "provincia de cordoba" ? "provincia" : codigos.get(municipio);
      const n = Number(leer(3));
      if (!primeraColumnaValores || !Number.isInteger(n) || n <= 0 || n > primeraColumnaValores - 7)
        throw Error(lugar + ". Número de periodos no válido.");
      if (leer(1) !== leer(7) || leer(2) !== leer(6 + n))
        throw Error(lugar + ". Las fechas de inicio y fin no coinciden con los periodos.");
      const [indicador, sexo, edad] = [4, 5, 6].map(leer);
      for (let i = 0; i < n; i++) {
        registrar(datos, [codigo, indicador, sexo, edad, leer(7 + i)], leer(primeraColumnaValores + i), lugar);
      }
    };
  }

  function csv(texto, nombres) {
    const datos = {};
    // Las seis columnas tienen códigos y cifras sin saltos de línea ni separadores internos.
    const campos = linea => linea.split(";").map(valor => valor.trim().replace(/^"([^"]*)"$/, "$1").trim());
    const [cab, ...filas] = texto.replace(/^\uFEFF/, "").split(/\r?\n/);
    if (campos(cab).join(";") !== cabecera) throw Error("El CSV debe empezar con: " + cabecera);
    filas.forEach((linea, i) => {
      if (!linea.trim()) return;
      const valores = campos(linea), lugar = "CSV de Sexo y edad, línea " + (i + 2);
      if (valores.length !== 6) throw Error(lugar + ". Se esperaban seis columnas, separadas por punto y coma.");
      const codigo = valores[0];
      if (codigo !== "provincia" && !Object.hasOwn(nombres, codigo)) {
        throw Error(lugar + ". Campo «Territorio»: usa un código INE de Córdoba o provincia.");
      }
      registrar(datos, valores.slice(0, 5), valores[5], lugar, true);
    });
    carga.resumenDemografia(datos);
    return datos;
  }

  function fusionar(destino, entrada) {
    let altas = 0, revisiones = 0;
    for (const [codigo, indicadores] of Object.entries(entrada)) {
      const territorio = destino[codigo] ??= {};
      for (const [indicador, sexos] of Object.entries(indicadores)) {
        const grupos = territorio[indicador] ??= {};
        for (const [sexo, edades] of Object.entries(sexos)) {
          const tramos = grupos[sexo] ??= {};
          for (const [edad, serie] of Object.entries(edades)) {
            const actual = tramos[edad] ??= {};
            for (const [periodo, valor] of Object.entries(serie)) {
              if (!Object.hasOwn(actual, periodo)) altas++;
              else {
                const a = valores.analizar(actual[periodo]), b = valores.analizar(valor);
                if (a.min === b.min && a.max === b.max) continue;
                revisiones++;
              }
              actual[periodo] = valor;
            }
          }
        }
      }
    }
    return { altas, revisiones };
  }

  async function preparar(excel, archivo, nombres) {
    let entrada = excel;
    let paquete;
    if (archivo) {
      const texto = await archivo.text();
      if (/\.csv$/i.test(archivo.name)) {
        const cambios = csv(texto, nombres);
        entrada = structuredClone(excel);
        fusionar(entrada, cambios);
      } else {
        const origen = JSON.parse(texto.replace(/^\s*window\.DATOS_DEMOGRAFIA\s*=\s*/, "").replace(/;\s*$/, ""));
        if (origen?.formato) paquete = origen;
        else {
          carga.resumenDemografia(origen);
          entrada = structuredClone(excel);
          fusionar(entrada, origen);
        }
      }
    }
    const instalado = await carga.leerPaquete().catch(() => null);
    if (!instalado && !paquete) throw Error("No se puede leer el histórico instalado de Sexo y edad. Recupera datos/datos-demografia.js para incorporar los cambios.");
    const anterior = instalado ? await carga.descomprimir(instalado) : {};
    const esperado = structuredClone(anterior);
    const adicional = paquete ? await carga.descomprimir(paquete) : {};
    const desdeExcel = fusionar(esperado, entrada);
    const desdeCompacto = fusionar(esperado, adicional);
    window.ControlVolcado?.verificarEntradasDesgloses(esperado, [anterior, excel, entrada, adicional]);
    const resumen = carga.resumenDemografia(esperado);
    const altas = desdeExcel.altas + desdeCompacto.altas;
    const revisiones = desdeExcel.revisiones + desdeCompacto.revisiones;
    const cambia = !instalado || altas > 0 || revisiones > 0;
    const generar = id => {
      if (!cambia) return "window.DATOS_DEMOGRAFIA = " + JSON.stringify({ ...instalado, id }) + ";\n";
      return carga.comprimir(esperado, id);
    };
    return { esperado, cambia, generar, idAnterior: instalado?.id, periodo: resumen.periodo,
      mensaje: "Sexo y edad · " + altas + " observaciones nuevas y " + revisiones + " revisadas." };
  }
  return { hoja, cabecera, lectorHoja, csv, fusionar, preparar };
})();
