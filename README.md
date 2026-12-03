# Mercado laboral · Provincia de Córdoba

Visor del paro registrado, los contratos, la afiliación y la EPA de la provincia de Córdoba
y sus 77 municipios. Funciona sin servidor: basta con abrir `index.html`.

## Actualización automática

El flujo [`.github/workflows/actualizar-y-publicar.yml`](.github/workflows/actualizar-y-publicar.yml)
se ejecuta los días laborables a las 09:37 y a las 12:37 (hora de Córdoba en invierno; una hora más en verano). Hace lo mismo que
`actualizar.html` («Descargar y preparar datos» y «Actualizar»), pero sin navegador:

1. Consulta el SEPE, la Seguridad Social y el INE para el último mes cerrado. Si al mes anterior
   aún le falta la afiliación municipal, también lo consulta.
2. Combina las cifras con el histórico de `datos/` y verifica el volcado.
3. Si hay cifras nuevas o revisadas, guarda los archivos de `datos/` en el repositorio.
4. Publica la web en GitHub Pages.

Cada ejecución deja un resumen con el estado de cada fuente: ✅ datos, ⏳ aún en plazo, ⚠️ retraso o fallo.
Si una fuente se retrasa o falla fuera de su plazo, la ejecución se marca como fallida y GitHub avisa por correo.
Los datos que sí se han podido descargar se guardan igualmente.

Para lanzarlo a mano: pestaña **Actions → Actualizar datos y publicar → Run workflow**.
Puedes indicar meses concretos, por ejemplo `2026-10,2026-11`.

En local:

```
npm install
npm run actualizar
```

## Pruebas

```
node --test tests/*.test.cjs
```
