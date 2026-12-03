"use strict";
window.dibujarSerie = function(canvas, rows, metric, media = null) {
  const M = window.Modelo, V = window.Valores, ctx = canvas.getContext("2d");
  const tooltip = canvas.parentElement.querySelector("#tooltip");
  if (rows.length > 1) {
    const byPeriod = new Map(rows);
    const last = rows.at(-1)[0], first = rows[0][0];
    const regular = [];
    for (let i = 0, p = last; p >= first; p = M.mesAnterior(last, ++i)) {
      regular.push([p, byPeriod.get(p) ?? null]);
    }
    rows = regular.reverse();
  }
  const rangos = rows.map(([, dato]) => V.analizar(dato));
  const exactos = rangos.filter(r => r?.tipo === "exacto");
  const valores = rangos.flatMap(r => !r ? [] : Number.isFinite(r.max) ? [r.min, r.max] : [r.min]);
  if (media) valores.push(...rows.map(([p]) => media.get(p)).filter(V.esNumero));
  tooltip.hidden = true;
  const width = canvas.clientWidth, height = canvas.clientHeight, ratio = window.devicePixelRatio || 1;
  if (width <= 84 || height <= 85) return;
  canvas.width = width*ratio; canvas.height = height*ratio;
  ctx.scale(ratio,ratio);
  ctx.font = "12px Segoe UI, sans-serif";
  if (!valores.length) {ctx.fillStyle="#556960";ctx.fillText("Sin datos en este periodo.",10,36);return;}
  const margen = {izq:67,der:17,arr:52,ab:33};
  const w = width-margen.izq-margen.der, h = height-margen.arr-margen.ab;
  const min = Math.min(...valores), max = Math.max(...valores);
  const amplitud = max-min || Math.max(1,max*.1);
  const big = Math.pow(10,Math.floor(Math.log10(amplitud/4)));
  const paso = [1,2,2.5,5,10].map(x=>x*big).find(x=>x>=amplitud/4);
  let y0 = Math.max(0, Math.floor((min-amplitud*.08)/paso)*paso);
  let y1 = Math.ceil((max+amplitud*.08)/paso)*paso;
  if(y0===y1)y1+=paso;
  const X = i => margen.izq + (rows.length<=1 ? w/2 : i*w/(rows.length-1));
  const Y = v => margen.arr+(y1-v)*h/(y1-y0);
  for(let tick=y0;tick<=y1+paso/100;tick+=paso){
    const y=Y(tick);
    ctx.strokeStyle="#e0ebe4";ctx.beginPath();ctx.moveTo(margen.izq,y);ctx.lineTo(width-margen.der,y);ctx.stroke();
    ctx.fillStyle="#556960";ctx.textAlign="right";ctx.fillText(M.formato(tick,metric),margen.izq-9,y+4);
  }
  const cantidad=Math.min(rows.length, width<480?3:6);
  for(let i=0;i<cantidad;i++){
    const pos = cantidad===1?0:Math.round(i*(rows.length-1)/(cantidad-1));
    ctx.fillStyle="#556960";ctx.textAlign=i===0&&cantidad>1?"left":i===cantidad-1&&cantidad>1?"right":"center";
    ctx.fillText(M.fecha(rows[pos][0]),X(pos),height-10);
  }
  ctx.strokeStyle="#00853b";ctx.lineWidth=2.4;ctx.beginPath();
  let conectado=false;
  rows.forEach(([p,v],i)=>{
    if(!M.esNumero(v)){conectado=false;return;}
    if(conectado)ctx.lineTo(X(i),Y(v));else ctx.moveTo(X(i),Y(v));
    conectado=i+1<rows.length && M.mesAnterior(rows[i+1][0],1)===p;
  });
  ctx.stroke();ctx.fillStyle="#00853b";
  if(rows.length<=70 || exactos.length<3)rows.forEach(([,v],i)=>{
    if(M.esNumero(v)){ctx.beginPath();ctx.arc(X(i),Y(v),rows.length<=16?3:2,0,Math.PI*2);ctx.fill();}
  });
  if (media) {
    ctx.strokeStyle = "#255c9b"; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); ctx.beginPath();
    let enlazado = false;
    rows.forEach(([p], i) => {
      const v = media.get(p);
      if (!V.esNumero(v)) { enlazado = false; return; }
      if (enlazado) ctx.lineTo(X(i), Y(v)); else ctx.moveTo(X(i), Y(v));
      enlazado = true;
    });
    ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.strokeStyle = "#885300";
  ctx.lineWidth = 2;
  rangos.forEach((rango, i) => {
    if (!rango || rango.tipo === "exacto") return;
    const x = X(i), arriba = Y(Number.isFinite(rango.max) ? rango.max : rango.min);
    const abajo = Y(rango.min);
    ctx.beginPath();
    if (rango.tipo === "≥") {
      ctx.moveTo(x - 4, arriba + 3); ctx.lineTo(x, arriba - 4); ctx.lineTo(x + 4, arriba + 3);
    } else {
      ctx.moveTo(x - 3, arriba); ctx.lineTo(x + 3, arriba);
      ctx.moveTo(x, arriba); ctx.lineTo(x, abajo);
      ctx.moveTo(x - 3, abajo); ctx.lineTo(x + 3, abajo);
    }
    ctx.stroke();
  });
  let index = rows.length - 1;
  function mostrar(i) {
    index = Math.max(0, Math.min(rows.length - 1, i));
    const [periodo, dato] = rows[index];
    tooltip.textContent = M.fecha(periodo) + " · " + V.formato(dato, metric);
    const promedio = media?.get(periodo);
    if (V.esNumero(promedio)) tooltip.textContent += " · Media 12 meses: " + M.formato(promedio, metric);
    tooltip.hidden = false;
  }
  function desdePuntero(event) {
    const px = event.clientX - canvas.getBoundingClientRect().left;
    mostrar(Math.round((px - margen.izq) * (rows.length - 1) / w));
  }
  canvas.onpointermove = event => { if (event.pointerType !== "touch") desdePuntero(event); };
  canvas.onpointerdown = desdePuntero;
  canvas.onpointerleave = event => {
    if (event.pointerType !== "touch" && document.activeElement !== canvas) tooltip.hidden = true;
  };
  canvas.onfocus = () => mostrar(index);
  canvas.onblur = () => { tooltip.hidden = true; };
  canvas.onkeydown = event => {
    const movimientos = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: rows.length - 1 };
    if (Object.hasOwn(movimientos, event.key)) {
      event.preventDefault();
      mostrar(movimientos[event.key]);
    }
    if (event.key === "Escape") tooltip.hidden = true;
  };
};
