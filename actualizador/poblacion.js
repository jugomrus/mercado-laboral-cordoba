"use strict";
window.PoblacionExcel = (() => {
  const tabla = "Poblacion_INE";
  const cabeceras = ["Año", "Código INE", "Sexo", "Edad", "Valor"];
  const tramos = { T: [16, 64], U25: [16, 24], "25-44": [25, 44],
    "25-29": [25, 29], "30-44": [30, 44], "45+": [45, 100] };

  function lector(anos, nombres, extraer) {
    return (fila, celdas, filaExcel) => {
      const lugar = tabla + ", fila " + filaExcel, leer = extraer(celdas, lugar);
      if (fila === 1) {
        if (cabeceras.some((nombre, i) => leer(i) !== nombre)) throw Error(lugar + ". Cabecera de población inesperada.");
        return;
      }
      const [ano, codigo, sexo, edad, valor] = cabeceras.map((_, i) => leer(i));
      if (![ano, codigo, sexo, edad, valor].some(Boolean)) return;
      if (!/^\d{4}$/.test(ano) || +ano < 2021 || !Object.hasOwn(nombres, codigo) ||
          !["H", "M"].includes(sexo) || !/^\d{2,3}$/.test(edad) || +edad < 16 || +edad > 100 ||
          !/^\d+$/.test(valor) || !Number.isSafeInteger(+valor)) {
        throw Error(lugar + ". Año, código INE, sexo, edad o población incorrectos.");
      }
      const grupo = ((anos[ano] ??= {})[codigo] ??= {})[sexo] ??= new Map();
      if (grupo.has(+edad)) throw Error(lugar + ". Observación de población repetida.");
      grupo.set(+edad, +valor);
    };
  }

  function preparar(anos, nombres) {
    const totales = {}, grupos = {};
    const periodos = Object.keys(anos).sort();
    if (periodos.length && Object.keys(nombres).length !== 77)
      throw Error("Se esperaban los 77 municipios de Córdoba en el libro.");
    if (periodos.some((ano, i) => +ano !== 2021 + i)) throw Error("Falta un año en la hoja Población desde 2021.");
    for (const [ano, municipios] of Object.entries(anos)) {
      const provincia = Object.fromEntries(Object.keys(tramos).map(tramo => [tramo, [0, 0]]));
      const anual = grupos[ano] = {};
      const total = totales[ano] = {};
      for (const codigo of Object.keys(nombres).sort()) {
        const { H, M } = municipios[codigo] ?? {};
        if (H?.size !== 85 || M?.size !== 85) {
          throw Error("Faltan edades o sexos en Población para " + nombres[codigo] + " · " + ano + ".");
        }
        anual[codigo] = Object.fromEntries(Object.entries(tramos).map(([tramo, [desde, hasta]]) => {
          const pareja = [H, M].map((sexo, i) => {
            let suma = 0;
            for (let edad = desde; edad <= hasta; edad++) suma += sexo.get(edad);
            provincia[tramo][i] += suma;
            return suma;
          });
          return [tramo, pareja];
        }));
        total[codigo] = anual[codigo].T[0] + anual[codigo].T[1];
      }
      anual.provincia = provincia;
      total.provincia = provincia.T[0] + provincia.T[1];
    }
    return { totales, grupos };
  }

  function codigo({ totales, grupos }, id) {
    const salida = { POBLACION_INE: totales, POBLACION_GRUPOS: grupos, POBLACION_CARGA: id };
    return Object.entries(salida).map(([variable, valor]) =>
      "window." + variable + " = " + JSON.stringify(valor) + ";\n").join("");
  }

  return { tabla, lector, preparar, codigo };
})();
