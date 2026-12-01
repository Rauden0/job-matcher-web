import path from 'node:path'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

const THEME_SCRIPT = 'src/features/theme/applyStoredTheme.ts'

// The colour theme picked in the account applies before the first paint: a classic script at the
// top of <head> runs before the stylesheet loads and the app starts. The CSP allows no inline
// script, so it is a file of its own, built into assets/ with a hashed name like the bundle.
function themeScript(): Plugin {
  let build = false
  return {
    name: 'theme-script',
    configResolved(config) {
      build = config.command === 'build'
    },
    buildStart() {
      if (build) this.emitFile({ type: 'chunk', id: THEME_SCRIPT, name: 'theme' })
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle }) {
        let src = `/${THEME_SCRIPT}`
        if (bundle) {
          const chunk = Object.values(bundle).find((file) => file.type === 'chunk' && file.name === 'theme')
          if (!chunk) throw new Error(`${THEME_SCRIPT} is missing from the bundle`)
          src = `/${chunk.fileName}`
        }
        return [{ tag: 'script', attrs: { src }, injectTo: 'head-prepend' }]
      },
    },
  }
}

// In development /api is proxied to a JobMatcher API (the local staging stack by default),
// so the browser talks to one origin, exactly as behind nginx in production.
export default defineConfig({
  plugins: [react(), themeScript()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  server: {
    proxy: {
      '/api': {
        target: process.env.JOBMATCHER_API ?? 'http://localhost:8100',
        changeOrigin: true,
        rewrite: (url) => url.replace(/^\/api/, ''),
      },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: true,
    unstubGlobals: true,
  },
})
