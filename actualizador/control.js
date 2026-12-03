"use strict";
window.ControlVolcado = (() => {
  const indicadores = ["Paro registrado", "Contratos", "Afiliación", "Tasa EPA", "Ocupación EPA"];
  const desgloses = { paro: 0, contratos: 1, afiliacion: 2, tasa: 3, ocupacion: 4,
    indefinidos: 5, temporales: 6 };
  const etiquetas = [...indicadores, "Contratos indefinidos", "Contratos temporales"];
  const formato = new Intl.NumberFormat("es-ES");

  function leerCodigo(codigo, variable) {
    const prefijo = "window." + variable + " = ";
    const texto = codigo.trim();
    if (!texto.startsWith(prefijo) || !texto.endsWith(";")) throw Error("Formato generado incorrecto.");
    return JSON.parse(texto.slice(prefijo.length, -1));
  }

  function verificarGeneral(codigo, esperado) {
    const resultado = leerCodigo(codigo, "MERCADO");
    if (!window.CargaMercado.general(resultado) || JSON.stringify(resultado.nombres) !== JSON.stringify(esperado.nombres)) {
      throw Error("La lista de territorios del archivo general no coincide.");
    }
    let cifras = 0;
    for (const [territorio, filas] of Object.entries(esperado.series)) {
      const salida = new Map(resultado.series[territorio].map(fila => [fila[0], fila]));
      if (salida.size !== filas.length) throw Error("Los periodos del archivo general no coinciden en " + territorio + ".");
      for (const [periodo, ...valores] of filas) {
        const actual = salida.get(periodo);
        if (!actual || valores.some((valor, i) => valor !== actual[i + 1])) {
          throw Error("El archivo general difiere en " + territorio + " · " + periodo + ".");
        }
        cifras += valores.filter(valor => valor != null).length;
      }
    }
    return cifras;
  }

  function verificarEntradasGenerales(esperado, fuente, instalado) {
    const equivalentes = window.ConvertirMercado.valorEquivalente;
    for (const [codigo, filas] of Object.entries(esperado.series)) {
      const anteriores = new Map((instalado?.series[codigo] ?? []).map(f => [f[0], f]));
      const nuevas = new Map((fuente.series[codigo] ?? []).map(f => [f[0], f]));
      const actuales = new Map(filas.map(f => [f[0], f]));
      for (const periodo of new Set([...anteriores.keys(), ...nuevas.keys()])) {
        const entrada = nuevas.get(periodo), previa = anteriores.get(periodo), salida = actuales.get(periodo);
        for (let i = 1; i < (entrada ?? previa).length; i++) {
          if (!equivalentes(codigo, periodo, i, entrada?.[i] ?? previa?.[i] ?? null, salida?.[i])) {
            throw Error("Una cifra de la fuente o del histórico general queda fuera en " + codigo + " · " + periodo + ".");
          }
        }
      }
    }
    if (Object.keys({ ...instalado?.series, ...fuente.series }).some(codigo => !esperado.series[codigo]))
      throw Error("Un territorio de la fuente o del histórico general queda fuera.");
  }

  function verificarEntradasDesgloses(esperado, entradas) {
    const en = (datos, {codigo, indicador, sexo, edad}) => datos[codigo]?.[indicador]?.[sexo]?.[edad];
    entradas.forEach((entrada, i) => {
      for (const serie of seriesDemografia(entrada)) {
        const salida = en(esperado, serie);
        const posteriores = entradas.slice(i + 1).map(datos => en(datos, serie));
        for (const [periodo, valor] of Object.entries(serie.valores)) {
          const final = posteriores.reduce((v, datos) => datos?.[periodo] ?? v, valor);
          if (!window.ConvertirMercado.valorEquivalente(serie.codigo, periodo, 0, final, salida?.[periodo]))
            throw Error("Una observación de sexo y edad queda fuera en " + [serie.codigo, serie.indicador, serie.sexo, serie.edad, periodo].join(" · ") + ".");
        }
      }
    });
  }

  function* seriesDemografia(datos) {
    for (const [codigo, clases] of Object.entries(datos)) {
      for (const [indicador, sexos] of Object.entries(clases)) {
        for (const [sexo, edades] of Object.entries(sexos)) {
          for (const [edad, valores] of Object.entries(edades)) yield { codigo, indicador, sexo, edad, valores };
        }
      }
    }
  }

  async function verificarDesgloses(codigo, esperado) {
    const paquete = leerCodigo(codigo, "DATOS_DEMOGRAFIA");
    const salida = await window.CargaMercado.descomprimir(paquete);
    let cifras = 0;
    for (const { codigo, indicador, sexo, edad, valores } of seriesDemografia(esperado)) {
      const actual = salida[codigo]?.[indicador]?.[sexo]?.[edad];
      for (const [periodo, valor] of Object.entries(valores)) {
        if (actual?.[periodo] !== valor) {
          throw Error("El archivo de desgloses difiere en " + [codigo, indicador, sexo, edad, periodo].join(" · ") + ".");
        }
        cifras++;
      }
    }
    if (cifras !== paquete.filas) throw Error("Hay observaciones adicionales en el archivo de desgloses.");
    return cifras;
  }

  function cobertura(generales, demografia, periodo) {
    const trimestre = periodo.slice(0, 4) + "T" + Math.ceil(Number(periodo.slice(5)) / 3);
    const grupos = new Map();
    const para = (tipo, i, provincia) => {
      const clave = [tipo, i, provincia].join("|");
      if (!grupos.has(clave)) grupos.set(clave, { tipo, indicador: etiquetas[i],
        ambito: provincia ? "Provincia" : "Municipios", periodo: i === 3 || i === 4 ? trimestre : periodo, conDato: 0, faltan: [] });
      return grupos.get(clave);
    };
    const nombre = codigo => generales.nombres[codigo] ?? "Provincia de Córdoba";
    for (const [codigo, filas] of Object.entries(generales.series)) {
      const provincia = codigo === "provincia";
      const porPeriodo = new Map(filas.map(fila => [fila[0], fila]));
      indicadores.slice(0, provincia ? 5 : 3).forEach((_, i) => {
        const grupo = para("General", i, provincia);
        if (porPeriodo.get(grupo.periodo)?.[i + 1] != null) grupo.conDato++;
        else grupo.faltan.push(nombre(codigo));
      });
    }
    for (const { codigo, indicador, sexo, edad, valores } of seriesDemografia(demografia)) {
      const i = desgloses[indicador];
      if (sexo === "T" && edad === "T" && i < 5) continue; // El total ya se comprueba en las series generales.
      const grupo = para("Desglose", i, codigo === "provincia");
      if (valores[grupo.periodo] != null) grupo.conDato++;
      else {
        const ultimo = Object.keys(valores).sort().at(-1);
        grupo.faltan.push([nombre(codigo), { H: "Hombres", M: "Mujeres", T: "Ambos sexos" }[sexo],
          edad === "T" ? "todas las edades" : edad === "U25" ? "menores de 25" : edad,
          ultimo ? "último dato " + ultimo : "sin histórico"].join(" · "));
      }
    }
    return [...grupos.values()];
  }

  function mostrarCobertura(cuerpo, grupos) {
    const filas = grupos.map(({ tipo, indicador, ambito, periodo, conDato, faltan }) => {
      const tr = document.createElement("tr");
      [tipo, indicador, ambito, periodo, formato.format(conDato), formato.format(faltan.length)].forEach((texto, i) => {
        const celda = document.createElement(i === 1 ? "th" : "td");
        if (i === 1) celda.scope = "row";
        celda.textContent = texto;
        tr.append(celda);
      });
      const detalle = document.createElement("td");
      if (faltan.length) {
        const desplegable = document.createElement("details");
        const resumen = document.createElement("summary"), lista = document.createElement("ul");
        resumen.textContent = "Ver sin dato";
        lista.replaceChildren(...faltan.map(texto => Object.assign(document.createElement("li"), { textContent: texto })));
        desplegable.append(resumen, lista);
        detalle.append(desplegable);
      }
      tr.append(detalle);
      return tr;
    });
    cuerpo.replaceChildren(...filas);
  }

  return { verificarGeneral, verificarDesgloses, verificarEntradasGenerales, verificarEntradasDesgloses, cobertura, mostrarCobertura };
})();
