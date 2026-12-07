# Vende de Todo

**Usala acá:** https://daneart22-byte.github.io/vende-de-todo/

Organizá tus ventas por WhatsApp. App web (React + TypeScript + Vite) que guarda todo en el navegador con IndexedDB.

- `npm install` y `npm run dev` para trabajar.
- `npm run build` genera `dist/` para publicar en cualquier hosting estático.
- Cada cambio en `main` se publica solo en GitHub Pages (`.github/workflows/deploy.yml`).
- `npx vite build -c vite.single.config.ts` genera `dist-un-archivo/index.html`, un solo archivo que se abre con doble clic.

Fotos y catálogo:
- Cada artículo admite hasta 6 fotos (cámara o galería). Se achican a 1280 px en JPEG antes de guardarse, y entran en el respaldo.
- «Enviar fotos» usa el menú Compartir del celular (Web Share API): se elige WhatsApp y el chat. `wa.me` no permite adjuntar fotos, por eso es un paso aparte. En la computadora, si el navegador no puede compartir archivos, se descargan y se puede copiar la portada para pegarla en WhatsApp Web.
- «Catálogo» (en Artículos) arma páginas de 1080×1350 con 4 artículos cada una (portada, nombre, precio, detalles) y las comparte como fotos o como PDF. Los vendidos no salen.

Supuestos de esta primera versión:
- Recordatorios: lista de Vencidos / Hoy / Próximos 7 días en Seguimientos, sin notificaciones push.
- Abrir WhatsApp no cambia estados; solo anota los artículos elegidos como «Por contactar».
- «Marcar como contactado» pasa «Por contactar» a «Sin respuesta», guarda la fecha y ofrece un recordatorio (3 días por defecto).
- «Venta concretada» marca el artículo como Vendido; «Venta concretada» y «No le interesa» quitan el recordatorio.
- Un número de 8 dígitos se toma como Honduras (+504); para otro país se escribe con + o 00.
