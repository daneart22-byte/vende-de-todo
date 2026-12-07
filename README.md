# Vende de Todo

**Usala acá:** https://daneart22-byte.github.io/vende-de-todo/

Organizá tus ventas por WhatsApp. App web (React + TypeScript + Vite) que guarda todo en el navegador con IndexedDB.

- `npm install` y `npm run dev` para trabajar.
- `npm run build` genera `dist/` para publicar en cualquier hosting estático.
- Cada cambio en `main` se publica solo en GitHub Pages (`.github/workflows/deploy.yml`).
- `npx vite build -c vite.single.config.ts` genera `dist-un-archivo/index.html`, un solo archivo que se abre con doble clic.

Fotos y catálogo:
- Cada artículo admite hasta 6 fotos (cámara o galería). Se achican a 1280 px en JPEG antes de guardarse, y entran en el respaldo.
- Categorías libres por artículo (sugeridas: Médico y Laboratorio) para elegir un grupo de una vez al escribir a un contacto o al armar el catálogo.
- «Adjuntar solo estos artículos» (al escribir a un contacto y en la ficha del artículo) arma un PDF o junta las fotos de los artículos marcados. En el celular usa el menú Compartir (se elige WhatsApp y el chat). En la computadora los descarga para adjuntarlos en WhatsApp Web, porque el menú Compartir de Windows no siempre le pasa las fotos a WhatsApp. `wa.me` no permite adjuntar archivos, por eso es un paso aparte del mensaje.
- «Catálogo» (en Artículos) arma páginas de 1080×1350 con 4 artículos cada una (portada, nombre, precio, detalles) y las comparte como fotos o como PDF. Los vendidos no salen.

Aviso de versión nueva:
- Cada `vite build` genera `version.json` con un número de versión que también queda dentro de la app (`__BUILD_ID__`). La app publicada lo revisa al abrirse, al volver a ella y cada 30 minutos. Si cambió, muestra «Hay una versión nueva» con el botón Actualizar, que recarga la página sin tocar los datos.

Supuestos de esta primera versión:
- Recordatorios: lista de Vencidos / Hoy / Próximos 7 días en Seguimientos, sin notificaciones push.
- Abrir WhatsApp no cambia estados; solo anota los artículos elegidos como «Por contactar».
- «Marcar como contactado» pasa «Por contactar» a «Sin respuesta», guarda la fecha y ofrece un recordatorio (3 días por defecto).
- «Venta concretada» marca el artículo como Vendido; «Venta concretada» y «No le interesa» quitan el recordatorio.
- Un número de 8 dígitos se toma como Honduras (+504); para otro país se escribe con + o 00.
