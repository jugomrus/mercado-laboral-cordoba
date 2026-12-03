// Diagnóstico: lista los enlaces de la página de municipios del SEPE para localizar
// la página mensual cuando cambie su dirección. Se añade plegado al resumen de Actions.
import { appendFileSync } from "node:fs";
import { DOMParser } from "linkedom";

const indice = "https://www.sepe.es/HomeSepe/que-es-el-sepe/estadisticas/datos-estadisticos/municipios.html";
const ano = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date()).slice(0, 4);
let lineas;
try {
  const respuesta = await fetch(indice, { headers: {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
    "Accept-Language": "es-ES,es;q=0.9" }, signal: AbortSignal.timeout(20000) });
  const html = await respuesta.text();
  const doc = new DOMParser().parseFromString(html, "text/html");
  const enlaces = [...doc.querySelectorAll("a[href]")].flatMap(a => {
    try { return [{ texto: a.textContent.replace(/\s+/g, " ").trim(), href: new URL(a.getAttribute("href").trim(), indice).href }]; }
    catch { return [{ texto: "ENLACE NO VÁLIDO: " + a.textContent.replace(/\s+/g, " ").trim(), href: a.getAttribute("href") + " MUNI_" }]; }
  })
    .filter(e => /municipios|MUNI_/i.test(e.href) && (e.href.includes(ano) || e.href.includes(String(Number(ano) - 1)) || /MUNI_/i.test(e.href)));
  lineas = ["HTTP " + respuesta.status + " · " + enlaces.length + " enlaces relevantes", "",
    ...enlaces.slice(0, 60).map(e => "- " + (e.texto || "(sin texto)") + " → " + e.href)];
} catch (error) {
  lineas = ["No se pudo leer el índice: " + (error.cause?.code ?? "") + " " + (error.cause?.message ?? error.message)];
}
const texto = "\n<details><summary>Diagnóstico · índice de municipios del SEPE</summary>\n\n" + lineas.join("\n") + "\n\n</details>\n";
console.log(texto);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, texto);
