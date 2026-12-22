import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react(), {
    name: 'desktop-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace("script-src 'self' 'unsafe-inline'", "script-src 'self'")
        .replace(' ws://127.0.0.1:* ws://localhost:*', '')
    },
  }],
  build: { target: 'es2022', chunkSizeWarningLimit: 1100 },
})
