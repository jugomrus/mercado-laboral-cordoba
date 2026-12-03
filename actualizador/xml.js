/* Lector XML incremental del subconjunto OOXML. No evalúa código ni entidades externas. */
(function (g) {
  'use strict';
  function entities(text) {
    if (/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);)/i.test(text)) throw Error('El Excel contiene una entidad XML no válida.');
    return text.replace(/&([^;]+);/g, (_, value) => {
      const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
      if (Object.hasOwn(named, value)) return named[value];
      const point = value.startsWith('#x') ? parseInt(value.slice(2), 16) : Number(value.slice(1));
      if (!point || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) throw Error('El Excel contiene un carácter XML no válido.');
      return String.fromCodePoint(point);
    });
  }
  function parser(events = {}) {
    let pending = '', stack = [], root = false;
    const fail = () => { throw Error('La estructura XML del Excel no es válida.'); };
    const emitText = text => { if (!stack.length && text.trim()) fail(); events.text?.(entities(text)); };
    function feed(part, final = false) {
      pending += part;
      while (pending) {
        const start = pending.indexOf('<');
        if (start < 0) { if (final) { emitText(pending); pending = ''; } break; }
        if (start) { emitText(pending.slice(0, start)); pending = pending.slice(start); }
        if (pending.startsWith('<!--')) {
          const end = pending.indexOf('-->'); if (end < 0) break;
          pending = pending.slice(end + 3); continue;
        }
        if (pending.startsWith('<![CDATA[')) {
          const end = pending.indexOf(']]>'); if (end < 0) break;
          if (!stack.length) fail(); events.text?.(pending.slice(9, end)); pending = pending.slice(end + 3); continue;
        }
        if (pending.startsWith('<?')) {
          const end = pending.indexOf('?>'); if (end < 0) break;
          pending = pending.slice(end + 2); continue;
        }
        let end = -1, quote = '';
        for (let n = 1; n < pending.length; n++) {
          const char = pending[n];
          if (quote) { if (char === quote) quote = ''; }
          else if (char === '"' || char === "'") quote = char;
          else if (char === '>') { end = n; break; }
        }
        if (end < 0) break;
        const tag = pending.slice(1, end); pending = pending.slice(end + 1);
        if (tag.startsWith('!')) throw Error('El Excel contiene declaraciones XML no admitidas.');
        if (tag.startsWith('/')) {
          const name = tag.slice(1).trim(); if (stack.pop() !== name) fail(); events.close?.(name.split(':').pop()); continue;
        }
        const match = /^([\w:.-]+)([\s\S]*?)\/?$/.exec(tag); if (!match) fail();
        const name = match[1], attrs = {}, rest = match[2]; let used = 0;
        const pattern = /\s+([\w:.-]+)\s*=\s*("[^"]*"|'[^']*')/g; let attr;
        while ((attr = pattern.exec(rest))) {
          if (rest.slice(used, attr.index).trim() || Object.hasOwn(attrs, attr[1])) fail();
          attrs[attr[1]] = entities(attr[2].slice(1, -1)); used = pattern.lastIndex;
        }
        if (rest.slice(used).trim()) fail();
        if (!stack.length) { if (root) fail(); root = true; }
        stack.push(name); events.open?.(name.split(':').pop(), attrs);
        if (tag.endsWith('/')) { stack.pop(); events.close?.(name.split(':').pop()); }
      }
      if (pending.length > 8 * 1024 * 1024) throw Error('El Excel contiene una celda demasiado extensa.');
      if (final && (pending || stack.length || !root)) fail();
    }
    return { write: part => feed(part), end: () => feed('', true) };
  }
  async function scan(zip, path, events) { const p = parser(events); await zip.scan(path, p.write); p.end(); }
  g.XmlLocal = { parser, scan };
})(globalThis);
