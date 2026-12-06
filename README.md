# Vende de Todo

**Usala acá:** https://daneart22-byte.github.io/vende-de-todo/

Organizá tus ventas por WhatsApp. App web (React + TypeScript + Vite) que guarda todo en el navegador con IndexedDB.

- `npm install` y `npm run dev` para trabajar.
- `npm run build` genera `dist/` para publicar en cualquier hosting estático.
- Cada cambio en `main` se publica solo en GitHub Pages (`.github/workflows/deploy.yml`).
- `npx vite build -c vite.single.config.ts` genera `dist-un-archivo/index.html`, un solo archivo que se abre con doble clic.

Supuestos de esta primera versión:
- Recordatorios: lista de Vencidos / Hoy / Próximos 7 días en Seguimientos, sin notificaciones push.
- Abrir WhatsApp no cambia estados; solo anota los artículos elegidos como «Por contactar».
- «Marcar como contactado» pasa «Por contactar» a «Sin respuesta», guarda la fecha y ofrece un recordatorio (3 días por defecto).
- «Venta concretada» marca el artículo como Vendido; «Venta concretada» y «No le interesa» quitan el recordatorio.
- Un número de 8 dígitos se toma como Honduras (+504); para otro país se escribe con + o 00.
