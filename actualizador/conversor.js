"use strict";
window.ConvertirMercado = (() => {
  const mensual = /^\d{4}-(0[1-9]|1[0-2])$/;
  const trimestral = /^\d{4}T[1-4]$/;
  const municipal = "Series municipales";
  const fuentes = [
    { hoja: "Paro_SEPE", columnas: ["Paro"], destinos: [1], periodo: mensual, indicador: "Paro registrado" },
    { hoja: "Contratos_SEPE", columnas: ["Contratos"], destinos: [2], periodo: mensual, indicador: "Contratos registrados" },
    { hoja: "Afiliacion_IECA", columnas: ["Afiliados"], destinos: [3], periodo: mensual, indicador: "Afiliación media" },
    { hoja: "Fuente EPA INE", columnas: ["Tasa", "Ocupados"], destinos: [4, 5], periodo: trimestral, indicador: "EPA · Tasa de paro y ocupación" }
  ];
  const texto = celda => celda?.value?.trim() || "";
  const extraer = (fila, ubicacion) => (columna) => {
    const celda = fila[columna];
    if (celda?.type === "e" || (celda?.formula && !celda.hasValue)) {
      throw Error(ubicacion + ", columna " + String.fromCharCode(65 + columna) +
        " contiene un error o una fórmula sin resultado guardado. Recalcula y guarda el libro en Excel.");
    }
    return texto(celda);
  };
  function comprobarCabecera(leer, cabeceras, ubicacion) {
    if (cabeceras.some((columna, i) => leer(i) !== columna)) {
      throw Error(ubicacion + ". Cabeceras esperadas: " + cabeceras.join(", ") + ".");
    }
  }
  function numero(valor, ubicacion, limites = false) {
    if (!valor) return null;
    if (limites && window.Valores.analizar(valor)) return valor;
    if (/^\d+(?:\.\d+)?(?:e[+\-]?\d+)?$/i.test(valor) && Number.isFinite(Number(valor))) return Number(valor);
    throw Error(ubicacion + ". Valor numérico o límite no válido: " + valor);
  }
  const ascendente = (a, b) => a[0].localeCompare(b[0]);
  const { fechaValida } = window.CargaMercado;

  async function convertir(buffer, progreso) {
    const nombres = {}, series = { provincia: [] }, provinciales = new Map(), municipios = new Map();
    const informe = [], lectores = {};
    for (const fuente of fuentes) {
      const vistos = new Set(), periodos = [];
      informe.push({ indicador: fuente.indicador, periodos });
      lectores[fuente.hoja] = (fila, celdas) => {
        const lugar = fuente.hoja + ", fila " + fila;
        const leer = extraer(celdas, lugar);
        if (fila === 1) return comprobarCabecera(leer, ["Periodo", ...fuente.columnas], lugar);
        const periodo = leer(0);
        const valores = fuente.columnas.map((_, i) => numero(leer(i + 1), lugar));
        if (!periodo && valores.every(v => v === null)) return;
        if (!fuente.periodo.test(periodo) || vistos.has(periodo)) throw Error(lugar + ". Periodo no válido o repetido.");
        if (valores.every(v => v === null)) throw Error(lugar + ". Falta el dato del periodo " + periodo + ".");
        vistos.add(periodo);
        periodos.push(periodo);
        const registro = provinciales.get(periodo) || [periodo, null, null, null, null, null];
        valores.forEach((valor, i) => { registro[fuente.destinos[i]] = valor; });
        provinciales.set(periodo, registro);
      };
    }
    lectores[municipal] = (fila, celdas) => {
      if (fila < 5) return;
      const lugar = municipal + ", fila " + fila, leer = extraer(celdas, lugar);
      if (fila === 5) return comprobarCabecera(leer, ["Código INE", "Municipio", "Periodo",
        "Paro registrado", "Contratos", "Afiliación fin de mes"], lugar);
      const [codigo, nombre, periodo] = [0, 1, 2].map(leer);
      const valores = [3, 4, 5].map(col => numero(leer(col), lugar, true));
      if (!codigo && !nombre && !periodo && valores.every(v => v === null)) return;
      if (!/^14\d{3}$/.test(codigo) || !nombre || !mensual.test(periodo)) {
        throw Error(lugar + ". Comprueba el código INE, el nombre de municipio y el periodo.");
      }
      if (nombres[codigo] && nombres[codigo] !== nombre) throw Error(lugar + ". El código INE tiene dos nombres.");
      nombres[codigo] = nombre;
      if (!municipios.has(codigo)) municipios.set(codigo, new Map());
      const registros = municipios.get(codigo);
      if (registros.has(periodo)) throw Error(lugar + ". El municipio y el periodo están repetidos.");
      registros.set(periodo, [periodo, ...valores]);
    };
    const desgloses = {}, D = window.Desgloses;
    const R = window.RegimenesExcel, regimenes = {};
    lectores[R.hoja] = R.lector(regimenes, extraer);
    const poblacion = {}, control = { pendientes: [] };
    lectores[D.hoja] = D.lectorHoja(desgloses, nombres, extraer, control.pendientes);
    const P = window.PoblacionExcel, E = window.EstadoExcel;
    lectores[E.hoja] = E.lector(control, extraer);
    await ExcelLocal.read(buffer, lectores, progreso, [D.hoja, E.hoja, R.hoja], {
      nombre: P.tabla, lector: P.lector(poblacion, nombres, extraer)
    });
    if (control.moderno && !Object.keys(poblacion).length)
      throw Error("Falta la tabla «" + P.tabla + "» con datos. Selecciona el libro completo.");
    for (const item of informe) {
      if (!item.periodos.length) throw Error("La serie «" + item.indicador + "» está vacía.");
      item.periodos.sort();
    }
    if (!municipios.size) throw Error("La hoja «Series municipales» está vacía.");
    for (const [codigo, filas] of [...municipios].sort()) series[codigo] = [...filas.values()].sort(ascendente);
    series.provincia = [...provinciales.values()].sort((a, b) => Number(a[0].includes("T")) - Number(b[0].includes("T")) || ascendente(a,b));
    if (Object.keys(regimenes).some(c => c !== "provincia" && !Object.hasOwn(nombres, c)))
      throw Error("Hay un código INE desconocido en «" + R.hoja + "».");
    const totalMunicipal = [...municipios.values()].reduce((n, filas) => n + filas.size, 0);
    return { nombres, series, informe, totalMunicipal, desgloses, regimenes, control, poblacion: P.preparar(poblacion, nombres) };
  }
  function coberturaPerdida(anterior, nueva) {
    let ausentes = 0;
    for (const [codigo, filas] of Object.entries(anterior.series)) {
      const porPeriodo = new Map((nueva.series[codigo] || []).map(r => [r[0], r]));
      for (const [periodo, ...valores] of filas) {
        const actual = porPeriodo.get(periodo);
        ausentes += valores.filter((v, i) => v != null && actual?.[i + 1] == null).length;
      }
    }
    return ausentes;
  }
  function conservarHistorico(instalado, nuevo) {
    const nombres = { ...instalado.nombres, ...nuevo.nombres };
    const series = {};
    for (const codigo of ["provincia", ...Object.keys(nombres).sort()]) {
      const anteriores = new Map((instalado.series[codigo] ?? []).map(fila => [fila[0], fila]));
      for (const fila of nuevo.series[codigo] ?? []) {
        const previa = anteriores.get(fila[0]);
        anteriores.set(fila[0], fila.map((valor, i) => valor ?? previa?.[i] ?? null));
      }
      series[codigo] = [...anteriores.values()].sort((a, b) =>
        Number(a[0].includes("T")) - Number(b[0].includes("T")) || ascendente(a,b));
    }
    return { ...nuevo, nombres, series };
  }
  function valorEquivalente(c, p, i, valor, previo) {
    if (valor === previo) return true;
    if (valor == null || previo == null) return false;
    if (c === "provincia" && i === 3 && mensual.test(p) &&
        window.Valores.esNumero(valor) && window.Valores.esNumero(previo)) {
      const dosDecimales = n => Math.round(n * 100) / 100 === n;
      const diferencia = Math.abs(valor - previo);
      return diferencia <= 1e-6 || (dosDecimales(valor) !== dosDecimales(previo) && diferencia < 0.01);
    }
    const a = window.Valores.analizar(valor), b = window.Valores.analizar(previo);
    return !!a && !!b && a.min === b.min && a.max === b.max;
  }
  function mismosDatos(anterior, nueva) {
    const codigos = Object.keys(nueva.nombres);
    return codigos.length === Object.keys(anterior.nombres).length &&
      codigos.every(c => anterior.nombres[c] === nueva.nombres[c]) &&
      ["provincia", ...codigos].every(c => {
        const filas = anterior.series[c], valores = nueva.series[c];
        if (filas.length !== valores.length) return false;
        const porPeriodo = new Map(filas.map(fila => [fila[0], fila]));
        return valores.every(fila => {
          const previa = porPeriodo.get(fila[0]);
          return previa && fila.every((valor, i) => i === 0 ? valor === previa[i] :
            valorEquivalente(c, fila[0], i, valor, previa[i]));
        });
      });
  }
  function codigo(resultados, fecha, id) {
    if (!fechaValida(fecha)) throw Error("Introduce la fecha real de actualización.");
    const carga = { id, ...window.CargaMercado.resumenGeneral(resultados.nombres, resultados.series) };
    const lineas = Object.entries(resultados.series).map(([id, filas]) =>
      JSON.stringify(id) + ":" + JSON.stringify(filas));
    return "window.MERCADO = {\"fecha\":" + JSON.stringify(fecha) +
      ",\"carga\":" + JSON.stringify(carga) + ",\"nombres\":" + JSON.stringify(resultados.nombres) + ",\"series\":{\n" +
      lineas.join(",\n") + "\n}};\n";
  }
  return { convertir, coberturaPerdida, conservarHistorico, valorEquivalente, mismosDatos, codigo, fechaValida };
})();
