# Mercado laboral · Provincia de Córdoba

Visor del paro registrado, los contratos, la afiliación y la EPA de la provincia de Córdoba
y sus 77 municipios. Funciona sin servidor: basta con abrir `index.html`.

## Actualización automática

El flujo [`.github/workflows/actualizar-y-publicar.yml`](.github/workflows/actualizar-y-publicar.yml)
se ejecuta los días laborables a las 09:37 y a las 12:37 (hora de Córdoba en invierno; una hora más en verano). Hace lo mismo que
`actualizar.html` («Descargar y preparar datos» y «Actualizar»), pero sin navegador:

1. Consulta el SEPE, la Seguridad Social y el INE para el último mes cerrado. Si al mes anterior
   aún le falta la afiliación municipal, también lo consulta. Las fuentes que ya están al día no se
   consultan (☑️). La EPA solo se consulta cuando falta el último trimestre. La población del INE
   (tabla 68542, unos 86 MB) solo se consulta cuando falta el año, y en ese caso solo los lunes.
   El paro y los contratos provinciales del día de publicación salen de los avances provinciales del SEPE.
2. Combina las cifras con el histórico de `datos/` y verifica el volcado.
3. Si hay cifras nuevas o revisadas, guarda los archivos de `datos/` en el repositorio.
4. Publica la web en GitHub Pages.

Cada ejecución deja un resumen con el estado de cada fuente: ✅ datos, ⏳ aún en plazo, ⚠️ retraso o fallo.
Si una fuente se retrasa o falla fuera de su plazo, la ejecución se marca como fallida y GitHub avisa por correo.
Los datos que sí se han podido descargar se guardan igualmente.

Para lanzarlo a mano: pestaña **Actions → Actualizar datos y publicar → Run workflow**.
Puedes indicar meses concretos, por ejemplo `2026-10,2026-11`, y marcar «Consultar todas las fuentes»
para descargarlas aunque ya estén al día. El flujo «Medir descargas del INE» mide el tamaño y el tiempo
de las tablas del INE.

En local:

```
npm install
npm run actualizar
```

## Pruebas

```
node --test tests/*.test.cjs
```
