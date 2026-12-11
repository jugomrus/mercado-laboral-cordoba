"use strict";
// Calendario aproximado de publicación de cada fuente. Distingue un dato que aún no se ha publicado
// (normal) de uno que ya debería estar disponible (retraso o fallo de descarga).
// Los plazos dejan margen sobre la fecha habitual y coinciden con la hoja «Control de actualización» del Excel.
window.Calendario = (() => {
  const reglas = {
    sepe: { nombre: "Paro y contratos provinciales (SEPE)", corto: "paro y contratos provinciales", habitual: "2.º-4.º día hábil del mes siguiente", habiles: 5 },
    sepeMunicipal: { nombre: "Paro y contratos municipales (SEPE)", corto: "paro y contratos municipales", habitual: "2.º-4.º día hábil del mes siguiente", habiles: 5 },
    afiliacion: { nombre: "Afiliación media (Seguridad Social)", corto: "afiliación media", habitual: "2.º-4.º día hábil del mes siguiente", habiles: 5 },
    municipal: { nombre: "Afiliación municipal y por sexo (Seguridad Social)", corto: "afiliación municipal (total y por sexo)", habitual: "hacia mediados del mes siguiente", dia: 20 },
    regimenMunicipal: { nombre: "Afiliación municipal por régimen (Seguridad Social)", corto: "afiliación municipal por régimen", habitual: "hacia mediados del mes siguiente", dia: 20 },
    argos: { nombre: "Informes de contratación de Argos (SAE)", corto: "Argos", habitual: "a lo largo del mes siguiente", dia: 20 },
    afiliacionEdad: { nombre: "Afiliación provincial por sexo y edad (Seguridad Social)", corto: "afiliación por edad", habitual: "hacia mediados del mes siguiente", dia: 20 },
    epa: { nombre: "EPA (INE)", corto: "EPA", habitual: "final del mes siguiente al trimestre", trimestral: true }
  };
  const dosCifras = n => String(n).padStart(2, "0");
  const iso = d => d.getUTCFullYear() + "-" + dosCifras(d.getUTCMonth() + 1) + "-" + dosCifras(d.getUTCDate());
  const hoyISO = (hoy = new Date()) => hoy.getFullYear() + "-" + dosCifras(hoy.getMonth() + 1) + "-" + dosCifras(hoy.getDate());
  const finMes = (ano, mes) => new Date(Date.UTC(ano, mes, 0));
  const trimestral = p => /T[1-4]$/.test(p);

  function siguiente(p) {
    const ano = Number(p.slice(0, 4));
    if (trimestral(p)) { const t = Number(p.slice(-1)); return t === 4 ? (ano + 1) + "T1" : ano + "T" + (t + 1); }
    const mes = Number(p.slice(5, 7));
    return mes === 12 ? (ano + 1) + "-01" : ano + "-" + dosCifras(mes + 1);
  }
  // Último periodo cerrado en la fecha indicada: el mes anterior o el trimestre anterior.
  function cerrado(clave, hoy = new Date()) {
    const ano = hoy.getFullYear(), mes = hoy.getMonth() + 1;
    if (reglas[clave].trimestral) {
      const t = Math.ceil(mes / 3) - 1;
      return t === 0 ? (ano - 1) + "T4" : ano + "T" + t;
    }
    return mes === 1 ? (ano - 1) + "-12" : ano + "-" + dosCifras(mes - 1);
  }
  // Fecha (AAAA-MM-DD) hasta la que es normal que el periodo aún no esté publicado.
  function plazo(clave, p) {
    const regla = reglas[clave];
    const ano = Number(p.slice(0, 4));
    if (regla.trimestral) return iso(finMes(ano, Number(p.slice(-1)) * 3 + 1));
    const fin = finMes(ano, Number(p.slice(5, 7)));
    if (regla.dia) return iso(new Date(fin.getTime() + regla.dia * 86400000));
    const d = new Date(fin);
    for (let n = regla.habiles; n > 0;) {
      d.setUTCDate(d.getUTCDate() + 1);
      if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) n--;
    }
    return iso(d);
  }
  // Estado de una fuente según su último periodo disponible.
  // «al-dia»: tiene el último periodo cerrado. «pendiente»: le falta solo el siguiente, que aún no ha vencido.
  // «retraso»: le falta un periodo cuyo plazo de publicación ya ha pasado.
  function estado(clave, ultimo, hoy = new Date()) {
    const objetivo = cerrado(clave, hoy);
    if (!ultimo) return { clave, tipo: "retraso", ultimo: null, falta: objetivo, plazo: null };
    if (ultimo >= objetivo) return { clave, tipo: "al-dia", ultimo };
    const falta = siguiente(ultimo), limite = plazo(clave, falta);
    return { clave, tipo: hoyISO(hoy) <= limite ? "pendiente" : "retraso", ultimo, falta, plazo: limite };
  }
  // ¿Es normal que el periodo aún no esté publicado?
  const aunNoPublicado = (clave, p, hoy = new Date()) => hoyISO(hoy) <= plazo(clave, p);

  const meses = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  function nombrePeriodo(p) {
    if (trimestral(p)) return ["1.er", "2.º", "3.er", "4.º"][Number(p.slice(-1)) - 1] + " trimestre de " + p.slice(0, 4);
    return meses[Number(p.slice(5, 7)) - 1] + " de " + p.slice(0, 4);
  }
  const nombreFecha = f => Number(f.slice(8, 10)) + " de " + meses[Number(f.slice(5, 7)) - 1];
  function texto(e) {
    if (e.tipo === "al-dia") return "Al día: último dato de " + nombrePeriodo(e.ultimo) + ".";
    if (e.tipo === "pendiente")
      return "Normal: " + nombrePeriodo(e.falta) + " aún no está publicado. Se publica " + reglas[e.clave].habitual +
        " (plazo: " + nombreFecha(e.plazo) + ").";
    return "Retraso: " + (e.plazo ? nombrePeriodo(e.falta) + " debería estar publicado desde el " + nombreFecha(e.plazo)
      : "no hay datos") + ".";
  }

  // Resumen en una frase para el pie del visor.
  function resumen(estados) {
    const lista = xs => xs.map(e => reglas[e.clave].corto).join(", ").replace(/, ([^,]*)$/, " y $1");
    const retrasos = estados.filter(e => e.tipo === "retraso"), pendientes = estados.filter(e => e.tipo === "pendiente");
    if (retrasos.length)
      return "Faltan datos que ya deberían estar publicados (" + retrasos.map(e => reglas[e.clave].corto + ": " +
        (e.falta ? nombrePeriodo(e.falta) : "sin datos")).join("; ") + ").";
    if (pendientes.length) {
      const plazos = pendientes.map(e => e.plazo).sort();
      return "Datos al día con lo publicado. " + nombrePeriodo(pendientes[0].falta).replace(/^./, c => c.toUpperCase()) +
        " aún no está publicado en " + lista(pendientes) + " (es normal: su plazo habitual termina " +
        (plazos[0] === plazos.at(-1) ? "el " + nombreFecha(plazos[0]) : "entre el " + nombreFecha(plazos[0]).replace(/ de .*/, "") +
        " y el " + nombreFecha(plazos.at(-1))) + ").";
    }
    return "Datos al día.";
  }
  return { reglas, resumen, cerrado, plazo, estado, aunNoPublicado, texto, nombrePeriodo, siguiente };
})();
