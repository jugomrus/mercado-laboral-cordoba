/* Lector ZIP local para XLSX. */
(function (g) {
  'use strict';
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  const crc = (bytes, value = 0xffffffff) => {
    for (const b of bytes) value = crcTable[(value ^ b) & 255] ^ (value >>> 8);
    return value >>> 0;
  };
  function escribir(archivos) {
    const encoder = new TextEncoder(), partes = [], central = [];
    let desplazamiento = 0, tamanoCentral = 0;
    const registro = longitud => new DataView(new ArrayBuffer(longitud));
    const u16 = (vista, lugar, valor) => vista.setUint16(lugar, valor, true);
    const u32 = (vista, lugar, valor) => vista.setUint32(lugar, valor, true);
    for (const [ruta, contenido] of Object.entries(archivos)) {
      const nombre = encoder.encode(ruta), datos = encoder.encode(contenido);
      const firma = (crc(datos) ^ 0xffffffff) >>> 0;
      const local = registro(30), entrada = registro(46);
      u32(local, 0, 0x04034b50);
      u16(local, 4, 20);
      u16(local, 12, 33); // Fecha DOS mínima válida.
      u32(local, 14, firma);
      u32(local, 18, datos.length);
      u32(local, 22, datos.length);
      u16(local, 26, nombre.length);
      u32(entrada, 0, 0x02014b50);
      u16(entrada, 4, 20);
      new Uint8Array(entrada.buffer).set(new Uint8Array(local.buffer, 4, 26), 6);
      u32(entrada, 42, desplazamiento);
      partes.push(local.buffer, nombre, datos);
      central.push(entrada.buffer, nombre);
      desplazamiento += local.byteLength + nombre.length + datos.length;
      tamanoCentral += entrada.byteLength + nombre.length;
    }
    const fin = registro(22), cantidad = Object.keys(archivos).length;
    u32(fin, 0, 0x06054b50);
    u16(fin, 8, cantidad);
    u16(fin, 10, cantidad);
    u32(fin, 12, tamanoCentral);
    u32(fin, 16, desplazamiento);
    return new Blob([...partes, ...central, fin.buffer], { type: "application/zip" });
  }
  function read(buffer) {
    const bytes = new Uint8Array(buffer), v = new DataView(buffer);
    let end = bytes.length - 22;
    while (end >= Math.max(0, bytes.length - 65557) && v.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0 || end < bytes.length - 65557) throw Error('El archivo no es un Excel XLSX válido.');
    if (v.getUint16(end + 4, true) || v.getUint16(end + 6, true)) throw Error('No se admiten archivos ZIP divididos.');
    const count = v.getUint16(end + 10, true), entries = new Map();
    let pos = v.getUint32(end + 16, true);
    for (let n = 0; n < count; n++) {
      if (v.getUint32(pos, true) !== 0x02014b50) throw Error('El archivo Excel está incompleto.');
      const flags = v.getUint16(pos + 8, true), method = v.getUint16(pos + 10, true);
      const size = v.getUint32(pos + 24, true), packed = v.getUint32(pos + 20, true);
      const length = v.getUint16(pos + 28, true), extra = v.getUint16(pos + 30, true), comment = v.getUint16(pos + 32, true);
      const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + length));
      const offset = v.getUint32(pos + 42, true), checksum = v.getUint32(pos + 16, true);
      if (flags & 1 || ![0, 8].includes(method) || size === 0xffffffff || entries.has(name)) throw Error('El Excel utiliza un formato no admitido o está protegido.');
      if (v.getUint32(offset, true) !== 0x04034b50) throw Error('El archivo Excel está dañado.');
      const start = offset + 30 + v.getUint16(offset + 26, true) + v.getUint16(offset + 28, true);
      if (start + packed > bytes.length) throw Error('El archivo Excel está incompleto.');
      entries.set(name, { method, size, checksum, data: bytes.subarray(start, start + packed) });
      pos += 46 + length + extra + comment;
    }
    async function scan(name, consume) {
      const e = entries.get(name);
      if (!e) throw Error('Falta una parte del Excel: ' + name);
      if (e.size > 600 * 1024 * 1024) throw Error('Una hoja supera el tamaño admitido (600 MB).');
      let stream = new Blob([e.data]).stream();
      if (e.method === 8) {
        try { stream = stream.pipeThrough(new DecompressionStream('deflate-raw')); }
        catch { throw Error('Usa una versión reciente de Chrome, Edge o Firefox para abrir este Excel.'); }
      }
      const reader = stream.getReader(), decode = new TextDecoder('utf-8', { fatal: true });
      let actual = 0, checksum = 0xffffffff, chunks = 0;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          actual += value.length;
          if (actual > e.size || actual > 600 * 1024 * 1024) throw Error('El tamaño de una hoja no es válido.');
          checksum = crc(value, checksum);
          consume(decode.decode(value, { stream: true }));
          if (++chunks % 100 === 0) await new Promise(resolve => setTimeout(resolve, 0));
        }
        consume(decode.decode());
      } catch (error) { await reader.cancel().catch(() => {}); throw error; }
      if (actual !== e.size || ((checksum ^ 0xffffffff) >>> 0) !== e.checksum) throw Error('El Excel está dañado: no coincide su comprobación de integridad.');
    }
    async function text(name) { let result = ''; await scan(name, part => { result += part; }); return result; }
    return { has: name => entries.has(name), scan, text };
  }
  g.ZipLocal = { read, escribir };
})(globalThis);
