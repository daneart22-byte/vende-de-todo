import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Cada publicación lleva un número de versión. La app lo compara con version.json
// para avisar «Hay una versión nueva» cuando se publica otra.
const BUILD_ID = new Date().toISOString()

function versionFile(): Plugin {
  return {
    name: 'version-file',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: BUILD_ID }) })
    },
  }
}

// https://vite.dev/config/
// En GitHub Pages la app vive en /vende-de-todo/
export default defineConfig({
  base: process.env.GITHUB_PAGES ? '/vende-de-todo/' : '/',
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  plugins: [react(), versionFile()],
})
