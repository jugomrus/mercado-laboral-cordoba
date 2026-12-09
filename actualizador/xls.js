"use strict";
window.XlsOficial = (() => {
  const utf16 = new TextDecoder("utf-16le", { ignoreBOM: true });
  const vista = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const juntar = partes => {
    const datos = new Uint8Array(partes.reduce((n, parte) => n + parte.length, 0));
    let inicio = 0;
    for (const parte of partes) {
      datos.set(parte, inicio);
      inicio += parte.length;
    }
    return datos;
  };

  function libroOle(bytes) {
    const cab = vista(bytes);
    const sector = 2 ** cab.getUint16(30, true), mini = 2 ** cab.getUint16(32, true);
    if (![512, 4096].includes(sector) || mini !== 64) throw Error("Contenedor XLS incompatible.");
    const total = Math.floor(bytes.length / sector) - 1;
    function bloque(id) {
      if (id < 0 || id >= total) throw Error("Sector fuera del archivo XLS.");
      return bytes.subarray((id + 1) * sector, (id + 2) * sector);
    }
    function cadena(inicio, tabla, leer, cantidad = total) {
      const partes = [], vistos = new Set();
      for (let id = inicio; id !== -2 && partes.length < cantidad; id = tabla[id]) {
        if (id == null || id < 0 || id >= tabla.length || vistos.has(id)) throw Error("Cadena XLS no válida.");
        vistos.add(id);
        partes.push(leer(id));
      }
      return juntar(partes);
    }
    const ids = [];
    for (let i = 0; i < 109; i++) ids.push(cab.getInt32(76 + i * 4, true));
    let siguiente = cab.getInt32(68, true);
    const nExtra = cab.getUint32(72, true);
    if (nExtra > total) throw Error("Índice XLS no válido.");
    for (let i = 0; i < nExtra; i++) {
      const extra = vista(bloque(siguiente));
      for (let k = 0; k < sector - 4; k += 4) ids.push(extra.getInt32(k, true));
      siguiente = extra.getInt32(sector - 4, true);
    }
    const enteros = datos => {
      const d = vista(datos);
      return Array.from({ length: datos.length / 4 }, (_, i) => d.getInt32(i * 4, true));
    };
    const nFat = cab.getUint32(44, true);
    if (nFat > total) throw Error("Tabla de sectores XLS no válida.");
    const fat = enteros(juntar(ids.filter(id => id >= 0).slice(0, nFat).map(bloque)));
    const entradas = cadena(cab.getInt32(48, true), fat, bloque);
    let raiz, libro;
    for (let i = 0; i + 128 <= entradas.length; i += 128) {
      const e = vista(entradas.subarray(i, i + 128));
      const tamNombre = e.getUint16(64, true);
      if (tamNombre < 2 || tamNombre > 64) continue;
      const nombre = utf16.decode(entradas.subarray(i, i + tamNombre - 2));
      const entrada = { inicio: e.getInt32(116, true), largo: e.getUint32(120, true) };
      if (e.getUint8(66) === 5) raiz = entrada;
      if (e.getUint8(66) === 2 && /^(Workbook|Book)$/i.test(nombre)) libro = entrada;
    }
    if (!libro || libro.largo > bytes.length) throw Error("Falta el libro dentro del archivo XLS.");
    if (libro.largo >= cab.getUint32(56, true))
      return cadena(libro.inicio, fat, bloque, Math.ceil(libro.largo / sector)).subarray(0, libro.largo);
    if (!raiz) throw Error("Falta el directorio raíz del XLS.");
    const flujo = cadena(raiz.inicio, fat, bloque, Math.ceil(raiz.largo / sector)).subarray(0, raiz.largo);
    const miniFat = enteros(cadena(cab.getInt32(60, true), fat, bloque, cab.getUint32(64, true)));
    return cadena(libro.inicio, miniFat, id => {
      if ((id + 1) * mini > flujo.length) throw Error("Minisector fuera del archivo XLS.");
      return flujo.subarray(id * mini, (id + 1) * mini);
    }, Math.ceil(libro.largo / mini)).subarray(0, libro.largo);
  }

  function* registros(bytes, inicio = 0) {
    const d = vista(bytes);
    for (let i = inicio; i + 4 <= d.byteLength;) {
      const tipo = d.getUint16(i, true), largo = d.getUint16(i + 2, true);
      if (i + 4 + largo > d.byteLength) throw Error("Registro XLS incompleto.");
      yield [tipo, bytes.subarray(i + 4, i + 4 + largo)];
      if (tipo === 0x000a) return;
      i += 4 + largo;
    }
  }

  function cadenas(partes) {
    if (!partes.length) return [];
    let p = 0, i = 8;
    const cantidad = vista(partes[0]).getUint32(4, true);
    if (cantidad > partes.reduce((suma, parte) => suma + parte.length, 0) / 3) throw Error("Tabla de textos XLS no válida.");
    function byte() {
      if (i === partes[p]?.length) { p++; i = 0; }
      if (!partes[p]?.length || i >= partes[p].length) throw Error("Texto XLS incompleto.");
      return partes[p][i++];
    }
    const corto = () => byte() | byte() << 8;
    return Array.from({ length: cantidad }, () => {
      const largo = corto(), opciones = byte();
      const estilos = opciones & 8 ? corto() : 0;
      const extra = opciones & 4 ? (corto() | corto() << 16) >>> 0 : 0;
      let unicode = opciones & 1, texto = "";
      for (let k = 0; k < largo; k++) {
        if (i === partes[p].length) unicode = byte() & 1;
        texto += String.fromCharCode(unicode ? corto() : byte());
      }
      for (let k = 0; k < estilos * 4 + extra; k++) byte();
      return texto;
    });
  }

  function rk(valor) {
    if (valor & 2) return (valor >> 2) / (valor & 1 ? 100 : 1);
    const d = new DataView(new ArrayBuffer(8));
    d.setInt32(4, valor & ~3, true);
    return d.getFloat64(0, true) / (valor & 1 ? 100 : 1);
  }

  function leer(buffer, escoger) {
    const bytes = new Uint8Array(buffer);
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) return ExcelLocal.hojas(buffer, escoger);
    if (bytes.length < 512 || vista(bytes).getBigUint64(0) !== 0xd0cf11e0a1b11ae1n)
      throw Error("La fuente no entregó un archivo XLS o XLSX.");
    const libro = libroOle(bytes), hojas = new Map(), sst = [];
    for (const [tipo, datos] of registros(libro)) {
      const d = vista(datos);
      if (tipo === 0x0809 && d.getUint16(0, true) !== 0x0600) throw Error("Versión XLS incompatible.");
      if (tipo === 0x0085 && datos[5] === 0) {
        const ancho = datos[7] & 1 ? 2 : 1, nombre = datos.subarray(8, 8 + datos[6] * ancho);
        hojas.set(ancho === 2 ? utf16.decode(nombre) : String.fromCharCode(...nombre), d.getUint32(0, true));
      }
      if (tipo === 0x00fc || (tipo === 0x003c && sst.length)) sst.push(datos);
    }
    const textos = cadenas(sst), salida = new Map();
    for (const nombre of escoger([...hojas.keys()])) {
      if (!hojas.has(nombre)) throw Error("Falta la hoja «" + nombre + "».");
      const filas = [];
      const guardar = (f, c, valor) => { (filas[f] ??= [])[c] = valor; };
      for (const [tipo, datos] of registros(libro, hojas.get(nombre))) {
        if (![0x0203, 0x027e, 0x00bd, 0x00fd, 0x0006, 0x0201, 0x00be].includes(tipo)) continue;
        const d = vista(datos), f = d.getUint16(0, true), c = d.getUint16(2, true);
        if (tipo === 0x0203) guardar(f, c, d.getFloat64(6, true));
        if (tipo === 0x0006 && d.getUint16(12, true) !== 0xffff) guardar(f, c, d.getFloat64(6, true));
        if (tipo === 0x027e) guardar(f, c, rk(d.getInt32(6, true)));
        if (tipo === 0x00fd) guardar(f, c, textos[d.getUint32(6, true)]);
        // Casillas que existen en el fichero pero están vacías (BLANK y MULBLANK): se guardan como "",
        // para distinguirlas de las casillas que no existen (que quedan sin definir).
        if (tipo === 0x0201) guardar(f, c, "");
        if (tipo === 0x00be) for (let k = 0; k < (datos.length - 6) / 2; k++) guardar(f, c + k, "");
        if (tipo === 0x00bd) {
          for (let k = 4; k + 6 <= datos.length - 2; k += 6)
            guardar(f, c + (k - 4) / 6, rk(d.getInt32(k + 2, true)));
        }
      }
      salida.set(nombre, filas);
    }
    return salida;
  }

  return { leer };
})();
