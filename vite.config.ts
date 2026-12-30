import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
const gen = 'public/runtime'
const copy = (from: string, to: string) => {
  if (!existsSync(to)) copyFileSync(from, to)
}
mkdirSync(gen, { recursive: true })
for (const file of ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs']) {
  copy(join('node_modules/onnxruntime-web/dist', file), join(gen, file))
}
if (!existsSync(join(gen, 'cmaps')))
  cpSync('node_modules/pdfjs-dist/cmaps', join(gen, 'cmaps'), { recursive: true })
export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    {
      name: 'local-dev-csp',
      apply: 'serve',
      transformIndexHtml(html, ctx) {
        if (!ctx.server) return html
        return html
          .replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")
          .replace("connect-src 'self'", "connect-src 'self' ws://localhost:* ws://127.0.0.1:*")
      },
    },
  ],
  base: './',
  define: {
    __CATALOG_SHA__: JSON.stringify(
      createHash('sha256').update(readFileSync('public/evidence.json')).digest('hex'),
    ),
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 700,
    ...(mode === 'widget'
      ? { copyPublicDir: false, emptyOutDir: false, rollupOptions: { input: 'verify.html' } }
      : {}),
  },
  optimizeDeps: { exclude: ['onnxruntime-web', 'pdfjs-dist'] },
  server: { strictPort: true },
  preview: { strictPort: true },
}))
