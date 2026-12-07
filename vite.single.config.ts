import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Versión en un solo archivo HTML: se abre con doble clic, sin servidor.
export default defineConfig({
  define: { __BUILD_ID__: JSON.stringify('archivo') },
  plugins: [react(), viteSingleFile()],
  build: { outDir: 'dist-un-archivo', assetsInlineLimit: 100000000 },
})
