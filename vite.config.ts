import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// En GitHub Pages la app vive en /vende-de-todo/
export default defineConfig({
  base: process.env.GITHUB_PAGES ? '/vende-de-todo/' : '/',
  plugins: [react()],
})
