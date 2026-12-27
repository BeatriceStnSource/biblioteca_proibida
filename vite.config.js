import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Em desenvolvimento o app fica em http://localhost:5173/
// No build, usa GITHUB_PAGES_BASE ('/nome-do-repo/'), definida pelo workflow.
export default defineConfig(({ command, isPreview }) => ({
  plugins: [react()],
  base: command === 'serve' && !isPreview ? '/' : process.env.GITHUB_PAGES_BASE || '/biblioteca_proibida/',
}))
