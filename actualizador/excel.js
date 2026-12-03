/* Lectura de XLSX por fragmentos; usa valores guardados, no calcula fórmulas. */
(function (g) {
  'use strict';
  const relationship = attrs => attrs['r:id'] || Object.entries(attrs).find(([key]) => key.endsWith(':id'))?.[1];
  function rutaParte(origen, destino) {
    const carpeta = origen.slice(0, origen.lastIndexOf('/') + 1);
    const segments = (destino.startsWith('/') ? destino.slice(1) : carpeta + destino).split('/'), result = [];
    for (const segment of segments) { if (segment === '..') result.pop(); else if (segment && segment !== '.') result.push(segment); }
    return result.join('/');
  }
  function columna(letras) {
    let numero = 0;
    for (const letra of letras) numero = numero * 26 + letra.charCodeAt(0) - 64;
    return numero;
  }
  async function read(buffer, lectores, progress = () => {}, opcionales = [], tablaSolicitada, elegirLectores) {
    const zip = ZipLocal.read(buffer), sheets = [], targets = {}, strings = [];
    await XmlLocal.scan(zip, 'xl/workbook.xml', { open(name, attrs) { if (name === 'sheet') sheets.push({ name: attrs.name, id: relationship(attrs) }); } });
    await XmlLocal.scan(zip, 'xl/_rels/workbook.xml.rels', { open(name, attrs) {
      if (name === 'Relationship' && attrs.TargetMode !== 'External') targets[attrs.Id] = rutaParte('xl/workbook.xml', attrs.Target);
    } });
    if (zip.has('xl/sharedStrings.xml')) {
      let inString = false, inText = false, phonetic = false, value = '';
      progress('Leyendo textos del libro…');
      await XmlLocal.scan(zip, 'xl/sharedStrings.xml', {
        open(name) { if (name === 'si') { inString = true; value = ''; } if (name === 'rPh') phonetic = true; if (name === 't') inText = true; },
        text(text) { if (inString && inText && !phonetic) value += text; },
        close(name) { if (name === 't') inText = false; if (name === 'rPh') phonetic = false; if (name === 'si') { strings.push(value); inString = false; } }
      });
    }
    async function rows(sheet, callback) {
      let row = null, cell = null, capture = '', rowNumber = 0, lastRow = 0, phonetic = false;
      await XmlLocal.scan(zip, targets[sheet.id], {
        open(name, attrs) {
          if (name === 'row') {
            rowNumber = Number(attrs.r || lastRow + 1); if (!Number.isInteger(rowNumber) || rowNumber <= lastRow) throw Error('La numeración de filas del Excel no es válida.');
            lastRow = rowNumber; row = [];
          }
          if (name === 'c' && row) {
            const match = /^([A-Z]+)\d+$/.exec(attrs.r || ''); if (!match) throw Error('Una celda del Excel no tiene una referencia válida.');
            const index = columna(match[1]);
            if (row[index - 1]) throw Error('El Excel contiene celdas repetidas.');
            cell = { index: index - 1, type: attrs.t || 'n', value: '', formula: false, hasValue: false };
          }
          if (name === 'f' && cell) cell.formula = true;
          if (name === 'rPh') phonetic = true;
          if ((name === 'v' || name === 't') && cell) { capture = name; cell.hasValue = true; }
        },
        text(text) { if (cell && capture && !phonetic) cell.value += text; },
        close(name) {
          if (name === 'rPh') phonetic = false;
          if (name === capture) capture = '';
          if (name === 'c' && cell) {
            if (cell.type === 's') {
              const index = Number(cell.value);
              if (!/^\d+$/.test(cell.value) || index >= strings.length) throw Error('Una celda apunta a un texto inexistente.');
              cell.value = strings[index];
            }
            row[cell.index] = cell; cell = null;
          }
          if (name === 'row' && row) { callback(rowNumber, row); row = null; }
        }
      });
    }
    if (elegirLectores) lectores = elegirLectores(sheets.map(hoja => hoja.name));
    for (const [name, callback] of Object.entries(lectores)) {
      const sheet = sheets.find(item => item.name === name);
      const path = sheet && targets[sheet.id];
      if (!sheet && opcionales.includes(name)) continue;
      if (!path || !zip.has(path)) throw Error('Falta la hoja «' + name + '». Selecciona el libro completo.');
      progress('Leyendo «' + name + '»…');
      await rows(sheet, callback);
    }
    if (!tablaSolicitada) return;
    const { nombre, lector } = tablaSolicitada;
    for (const sheet of sheets) {
      const origen = targets[sheet.id];
      if (!origen) continue;
      const separador = origen.lastIndexOf('/') + 1;
      const relaciones = origen.slice(0, separador) + '_rels/' + origen.slice(separador) + '.rels';
      if (!zip.has(relaciones)) continue;
      const partes = [];
      await XmlLocal.scan(zip, relaciones, { open(etiqueta, attrs) {
        if (etiqueta === 'Relationship' && attrs.Type?.endsWith('/table') && attrs.TargetMode !== 'External')
          partes.push(rutaParte(origen, attrs.Target));
      } });
      for (const parte of partes) {
        let tabla;
        await XmlLocal.scan(zip, parte, { open(etiqueta, attrs) {
          if (etiqueta === 'table' && (attrs.name === nombre || attrs.displayName === nombre)) tabla = attrs;
        } });
        if (!tabla) continue;
        const rango = /^([A-Z]+)([1-9]\d*):([A-Z]+)([1-9]\d*)$/.exec(tabla.ref || '');
        if (!rango || tabla.headerRowCount === '0') throw Error('La tabla «' + nombre + '» no tiene un rango válido.');
        const primeraFila = Number(rango[2]), ultimaFila = Number(rango[4]) - Number(tabla.totalsRowCount || 0);
        const primeraColumna = columna(rango[1]) - 1, ultimaColumna = columna(rango[3]);
        if (ultimaFila < primeraFila || ultimaColumna <= primeraColumna)
          throw Error('La tabla «' + nombre + '» no tiene un rango válido.');
        progress('Leyendo la tabla «' + nombre + '»…');
        await rows(sheet, (fila, celdas) => {
          if (fila >= primeraFila && fila <= ultimaFila)
            lector(fila - primeraFila + 1, celdas.slice(primeraColumna, ultimaColumna), fila);
        });
        return;
      }
    }
  }
  const valoresFila = celdas => celdas.map(celda => celda.type === 'e' ? null :
    celda.type === 'n' && celda.value !== '' ? Number(celda.value) : celda.value);
  async function primeraHoja(buffer, procesar) {
    await read(buffer, {}, undefined, [], undefined, ([nombre]) => {
      if (!nombre) throw Error('El XLSX no contiene hojas.');
      return { [nombre]: (fila, celdas) => procesar(valoresFila(celdas), fila) };
    });
  }
  async function hojas(buffer, escoger) {
    const resultado = new Map();
    await read(buffer, {}, undefined, [], undefined, nombres =>
      Object.fromEntries(escoger(nombres).map(nombre => {
        const filas = [];
        resultado.set(nombre, filas);
        return [nombre, (fila, celdas) => {
          filas[fila - 1] = valoresFila(celdas);
        }];
      })));
    return resultado;
  }
  g.ExcelLocal = { read, hojas, primeraHoja };
})(globalThis);
