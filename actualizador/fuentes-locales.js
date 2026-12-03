"use strict";
window.FuentesMercado = (() => {
  const mensual = /^\d{4}-(0[1-9]|1[0-2])$/;
  const trimestral = /^\d{4}T[1-4]$/;
  const sexos = { "Ambos sexos": "T", Hombres: "H", Mujeres: "M" };
  const normal = s => String(s ?? "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const codigo = valor => String(valor ?? "").trim().match(/^(14\d{3})(?:\s|$)/)?.[1];
  const general = (territorio, periodo, columna, valor) => [territorio, periodo, columna, valor];

  function cifra(valor) {
    if (typeof valor === "number" && Number.isFinite(valor) && valor >= 0) return valor;
    const texto = String(valor ?? "").trim().replace(/\s/g, "");
    if (/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?$/.test(texto))
      return Number(texto.replaceAll(".", "").replace(",", "."));
    const canonico = texto.replace(/^<=/, "≤").replace(/^>=/, "≥");
    if (window.Valores.analizar(canonico)) return canonico;
    throw Error("Cifra publicada no válida: «" + texto + "».");
  }
  function numero(valor) {
    const n = cifra(valor);
    if (typeof n !== "number") throw Error("Se esperaba una cifra exacta.");
    return n;
  }
  function recuento(valor) {
    const n = cifra(valor);
    if (typeof n === "number" && !Number.isSafeInteger(n)) throw Error("Se esperaba un recuento entero.");
    return n;
  }
  function csv(texto, separador = ";") {
    const filas = [];
    let fila = [], campo = "", entreComillas = false;
    texto = texto.replace(/^\uFEFF/, "");
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (c === '"') {
        if (entreComillas && texto[i + 1] === '"') { campo += c; i++; }
        else entreComillas = !entreComillas;
        continue;
      }
      if (!entreComillas && (c === separador || c === "\n" || c === "\r")) {
        fila.push(campo.trim());
        campo = "";
        if (c !== separador) {
          if (c === "\r" && texto[i + 1] === "\n") i++;
          if (fila.some(Boolean)) filas.push(fila);
          fila = [];
        }
      } else campo += c;
    }
    if (entreComillas) throw Error("CSV incompleto.");
    fila.push(campo.trim());
    if (fila.some(Boolean)) filas.push(fila);
    return filas;
  }
  function columnas(fila, esperadas) {
    const indices = esperadas.map(nombre => fila.findIndex(c => normal(c) === normal(nombre)));
    if (indices.some(i => i < 0)) throw Error("Han cambiado las columnas de la publicación.");
    return indices;
  }
  function cobertura(datos, nombres, etiqueta) {
    if (datos.length !== Object.keys(nombres).length || new Set(datos.map(([c]) => c)).size !== datos.length)
      throw Error(etiqueta + " debe incluir una fila por cada uno de los 77 municipios.");
  }
  function cota(valor, vacioCero = false) {
    const rango = window.Valores.analizar(vacioCero && (valor == null || valor === "") ? 0 : recuento(valor));
    if (!rango || !Number.isFinite(rango.max)) throw Error("No se puede sumar una cifra protegida sin máximo.");
    return [rango.min, rango.max];
  }
  const suma = intervalos => intervalos.reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0]);
  function publicar([min, max]) {
    if (min > max) throw Error("Desglose incompatible con el total publicado.");
    return min === max ? min : min === 0 && max === 4 ? "<5" : min + "–" + max;
  }
  const ajustar = ([a, b], [c, d], [min, max]) => [Math.max(a, min - d), Math.min(b, max - c)];

  async function sepe(buffer, periodo, nombres) {
    const hojas = await XlsOficial.leer(buffer, disponibles => ["PARO", "CONTRATOS"].map(
      nombre => disponibles.find(hoja => normal(hoja) === nombre) ?? nombre));
    const datos = [], detalle = [], avisos = [];
    for (const [nombre, filas] of hojas) {
      const esParo = normal(nombre) === "PARO";
      const indicador = esParo ? "paro" : "contratos", posicion = esParo ? 1 : 2;
      const municipios = filas.filter(f => Object.hasOwn(nombres, codigo(f[0])));
      cobertura(municipios.map(f => [codigo(f[0])]), nombres, "El SEPE");
      const provincia = filas.filter(f => !f[0] && normal(f[1]) === "CORDOBA" && f[2] != null && f[2] !== "");
      if (provincia.length !== 1) throw Error("No se encontró el total provincial en la hoja " + nombre + ".");
      for (const f of [...municipios, provincia[0]]) {
        const c = f === provincia[0] ? "provincia" : codigo(f[0]);
        datos.push(general(c, periodo, posicion, c === "provincia" ? numero(f[2]) : recuento(f[2])));
      }
      const subtotales = [];
      const registrar = (c, indicador, s, e, intervalo) => subtotales.push([c, indicador, s, e, periodo, publicar(intervalo)]);
      try {
        const tipos = ["INIC. INDEF.", "INIC. TEMPORAL", "CONVERT. INDEF."];
        const cabecera = esParo ? filas.some(f => /25/.test(normal(f[3])) && /44/.test(normal(f[4])) && /45/.test(normal(f[5])) &&
          /25/.test(normal(f[6])) && /44/.test(normal(f[7])) && /45/.test(normal(f[8])))
          : filas.some(f => [...tipos, ...tipos].every((c, i) => normal(f[3 + i]) === c));
        if (!cabecera) throw Error("Cabecera de desglose inesperada.");
        for (const f of [...municipios, provincia[0]]) {
          const c = f === provincia[0] ? "provincia" : codigo(f[0]);
          const h = [3, 4, 5].map(i => cota(f[i], true)), m = [6, 7, 8].map(i => cota(f[i], true));
          const total = cota(f[2]);
          if (esParo) {
            ["U25", "25-44", "45+"].forEach((edad, i) => {
              registrar(c, indicador, "H", edad, h[i]);
              registrar(c, indicador, "M", edad, m[i]);
              registrar(c, indicador, "T", edad, suma([h[i], m[i]]));
            });
            registrar(c, indicador, "H", "T", suma(h));
            registrar(c, indicador, "M", "T", suma(m));
          } else {
            registrar(c, indicador, "H", "T", ajustar(suma(h), suma(m), total));
            registrar(c, indicador, "M", "T", ajustar(suma(m), suma(h), total));
            const indefinidos = suma([h[0], h[2], m[0], m[2]]);
            const temporales = suma([h[1], m[1]]);
            registrar(c, "indefinidos", "T", "T", ajustar(indefinidos, temporales, total));
            registrar(c, "temporales", "T", "T", ajustar(temporales, indefinidos, total));
          }
          registrar(c, indicador, "T", "T", total);
        }
        detalle.push(...subtotales);
      } catch (error) {
        avisos.push("SEPE · desglose de " + indicador + ": " + error.message + " Se conserva el histórico.");
      }
    }
    return { datos, detalle, avisos };
  }

  async function tgssMunicipal(buffer, periodo, nombres, fechaEsperada) {
    const hojas = await XlsOficial.leer(buffer, disponibles => disponibles.slice(0, 1));
    const filas = hojas.values().next().value;
    if (fechaEsperada && !filas?.some(f => normal(f[0]).startsWith("FECHA DE DATOS:") &&
        normal(f[0]).endsWith(fechaEsperada))) throw Error("El fichero no corresponde a " + periodo + ".");
    const cabecera = filas?.find(f => normal(f[0]) === "PROVINCIA" && normal(f[1]) === "MUNICIPIO");
    if (!cabecera) throw Error("Cabecera de afiliación municipal inesperada.");
    const indices = ["GENERAL", "AUTONOMOS", "AGRARIO", "HOGAR", "TOTAL"]
      .map(nombre => cabecera.findIndex(c => normal(c).includes(nombre)));
    if (indices.includes(-1)) throw Error("Han cambiado las columnas de afiliación por régimen.");
    const datos = [], regimenes = {};
    for (const fila of filas) {
      if (!normal(fila[0]).startsWith("14 ")) continue;
      const territorio = normal(fila[1]) === "PROVINCIAL" ? "provincia" : codigo(fila[1]);
      if (territorio !== "provincia" && !Object.hasOwn(nombres, territorio)) continue;
      if (Object.hasOwn(regimenes, territorio)) throw Error("Territorio repetido en afiliación por régimen.");
      const valores = indices.map(i => window.RegimenesExcel.recuento(fila[i]));
      regimenes[territorio] = [[periodo, ...valores]];
      if (territorio !== "provincia") {
        const total = valores.at(-1);
        const compatible = typeof total === "string" && total.startsWith(">") ? "≥" + (Number(total.slice(1)) + 1) : total;
        datos.push(general(territorio, periodo, 3, compatible));
      }
    }
    if (!regimenes.provincia || datos.length < 75) throw Error("El fichero de afiliación de Córdoba está incompleto.");
    const avisos = datos.length < Object.keys(nombres).length
      ? ["TGSS · " + periodo + " publica afiliación para " + datos.length + " municipios de Córdoba."] : [];
    return { datos, regimenes, avisos };
  }

  async function tgssProvincial(buffer, periodo) {
    const hojas = await XlsOficial.leer(buffer, disponibles => [
      disponibles.find(n => normal(n) === "TABLA_3_6") ?? "DATOS PEST1"
    ]);
    const filas = hojas.values().next().value.filter(Boolean);
    const cabecera = filas.find(f => f.some(c => normal(c) === "PROVINCIA") && f.some(c => normal(c) === "SALDOS"));
    const [provincia, mes, saldo] = columnas(cabecera ?? [], ["PROVINCIA", "PERIODO", "SALDOS"]);
    const totales = new Map();
    for (const f of filas) {
      if (String(f[provincia]).trim() !== "14" || f[saldo] == null || f[saldo] === "") continue;
      const p = String(f[mes]).trim().replace(/^(\d{4})(\d{2})$/, "$1-$2");
      if (!mensual.test(p)) throw Error("Periodo de afiliación media no válido.");
      if (p.slice(0, 4) !== periodo.slice(0, 4) || p > periodo) continue;
      totales.set(p, (totales.get(p) ?? 0) + numero(f[saldo]));
    }
    if (!totales.has(periodo)) throw Error("El fichero anual aún no incluye " + periodo + ".");
    return { datos: [...totales].map(([p, n]) => general("provincia", p, 3, n)) };
  }

  // Afiliación media provincial desde PXWeb (Seguridad Social): sale el mismo día que la nota de prensa.
  function tgssMediasPX(texto, periodo) {
    const filas = csv(texto);
    const cabecera = filas.find(f => normal(f[0]) === "PERIODO" && normal(f[1]) === "PROVINCIA");
    if (!cabecera || !/^TODOS LOS REGIMENES/.test(normal(cabecera[2])) || !normal(cabecera[2]).endsWith("TOTAL SEXO"))
      throw Error("Cabecera de afiliación media de PXWeb inesperada.");
    const totales = new Map();
    for (const f of filas) {
      if (normal(f[1]) !== "14. CORDOBA" || !/^\d{6}$/.test(f[0] ?? "")) continue;
      const p = f[0].slice(0, 4) + "-" + f[0].slice(4);
      if (p.slice(0, 4) !== periodo.slice(0, 4) || p > periodo) continue;
      if (!/^\d+(?:\.\d+)?$/.test(f[2] ?? "")) throw Error("Cifra de afiliación media no válida en PXWeb.");
      totales.set(p, Number(f[2]));
    }
    if (!totales.has(periodo)) throw Error("PXWeb aún no incluye " + periodo + ".");
    return { datos: [...totales].map(([p, n]) => general("provincia", p, 3, n)) };
  }

  async function tgssSexoMunicipal(buffer, periodo, nombres) {
    const grupos = new Map();
    const claves = ["FECHA", "COD PROVINCIA", "COD MUNICIPIO", "COD SEXO", "AFILIADOS"];
    const marca = periodo.replace("-", "");
    let indices;
    await ExcelLocal.primeraHoja(buffer, (fila, n) => {
      if (n === 1) { indices = columnas(fila, claves); return; }
      const [fecha, provincia, municipio, sexo, afiliados] = indices.map(i => fila[i]);
      if (Number(provincia) !== 14 || !Object.hasOwn(nombres, String(municipio))) return;
      if (String(fecha) !== marca) throw Error("El fichero no corresponde a " + periodo + ".");
      const sexoId = { 1: "H", 2: "M" }[sexo];
      if (!sexoId) return;
      const clave = municipio + "|" + sexoId;
      grupos.set(clave, suma([grupos.get(clave) ?? [0, 0], cota(afiliados)]));
    });
    if (!grupos.size) throw Error("No se encontraron desgloses municipales de Córdoba.");
    return { detalle: [...grupos].map(([clave, n]) => {
      const [c, sexo] = clave.split("|");
      return [c, "afiliacion", sexo, "T", periodo, publicar(n)];
    }) };
  }

  function tgssEdades(texto, periodo) {
    const filas = csv(texto);
    const cabecera = filas.find(f => normal(f[0]) === "PERIODO" && normal(f[1]) === "PROVINCIA");
    const edades = ["T", "16-19", "20-24", "25-29", "30-34", "35-39", "40-44", "45-49", "50-54", "55-59", "60-64", "65+"];
    const sexos = ["T", "M", "H"];
    const titulo = e => e === "T" ? "TOTAL EDAD" : "ENTRE " + e.replace("-", " Y ") + " ANOS";
    if (!cabecera || cabecera.length !== 38 || edades.slice(0, -1).some((e, i) =>
        !normal(cabecera[2 + i * 3]).startsWith(titulo(e))) ||
        !edades.every((_, i) => ["TOTAL SEXO", "MUJER", "VARON"].every((s, j) => normal(cabecera[2 + i * 3 + j]).endsWith(s))))
      throw Error("Cabecera de afiliación por edad inesperada.");
    if (!/^MAS DE 64 ANOS|^65/.test(normal(cabecera[35]))) throw Error("Falta el tramo de 65 o más.");
    const marca = periodo.replace("-", "");
    const registros = filas.filter(f => f[0] === marca && normal(f[1]) === "14. CORDOBA");
    if (registros.length !== 1) throw Error("No se encontró el mes de Córdoba en PXWeb.");
    const f = registros[0];
    const detalle = [];
    for (const [i, sexo] of sexos.entries()) {
      const valores = edades.map((_, j) => {
        const n = f[2 + 3 * j + i];
        if (!/^\d+(?:\.\d+)?$/.test(n ?? "")) throw Error("Cifra de afiliación por edad no válida.");
        return Number(n);
      });
      edades.forEach((e, j) => detalle.push(["provincia", "afiliacion", sexo, e, periodo, valores[j]]));
      for (const [e, a, b] of [["U25", 1, 3], ["25-44", 3, 7], ["45+", 7, 12]]) {
        const n = Number(valores.slice(a, b).reduce((x, y) => x + y, 0).toFixed(2));
        detalle.push(["provincia", "afiliacion", sexo, e, periodo, n]);
      }
    }
    return { detalle };
  }

  function epa(texto, medida, desde, periodo, separador) {
    const [cab, ...filas] = csv(texto, separador);
    const [prov, sexo, categoria, fecha, dato] = columnas(cab ?? [], ["Provincias", "Sexo", medida.campo, "Periodo", "Total"]);
    const datos = [], detalle = [];
    const ultimo = periodo.slice(0, 4) + "T" + Math.ceil(Number(periodo.slice(-2)) / 3);
    for (const f of filas) {
      if (normal(f[prov]) !== "14 CORDOBA" || normal(f[categoria]) !== normal(medida.categoria) || !Object.hasOwn(sexos, f[sexo])) continue;
      const p = f[fecha], s = sexos[f[sexo]];
      if (!trimestral.test(p)) throw Error("Periodo de la EPA no válido.");
      if (p < desde || p > ultimo || !f[dato] || f[dato] === "..") continue;
      const n = Number((numero(f[dato]) * medida.factor).toFixed(6));
      if (s === "T") datos.push(general("provincia", p, medida.posicion, n));
      detalle.push(["provincia", medida.indicador, s, "T", p, n]);
    }
    if (!datos.length) throw Error("La publicación no aporta datos de Córdoba para el intervalo solicitado.");
    return { datos, detalle };
  }

  function poblacion(texto, nombres, hasta, separador) {
    const [cab, ...filas] = csv(texto, separador);
    const [municipio, sexo, edad, periodo, dato] = columnas(cab ?? [], ["Municipios", "Sexo", "Edad", "Periodo", "Total"]);
    const anos = {}, P = window.PoblacionExcel;
    const lector = P.lector(anos, nombres, celdas => i => celdas[i]);
    let fila = 1;
    for (const f of filas) {
      const c = codigo(f[municipio]), s = sexos[f[sexo]], e = parseInt(f[edad], 10);
      if (!Object.hasOwn(nombres, c) || !["H", "M"].includes(s) || !(e >= 16 && e <= 100)
          || !/^\d{4}$/.test(f[periodo]) || f[periodo] < "2021" || f[periodo] > hasta) continue;
      lector(++fila, [f[periodo], c, s, String(e), String(numero(f[dato]))], fila);
    }
    if (!Object.keys(anos).length) throw Error("El INE no devolvió población válida de Córdoba.");
    return { poblacion: P.preparar(anos, nombres) };
  }

  return { sepe, tgssMunicipal, tgssProvincial, tgssMediasPX, tgssSexoMunicipal, tgssEdades, epa, poblacion, csv, columnas, cifra, normal };
})();
