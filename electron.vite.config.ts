import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import type { Plugin } from 'vite'
import { PRODUCTION_META_CSP } from './src/shared/csp'

const aliases = {
  '@shared': resolve('src/shared'),
  '@renderer': resolve('src/renderer/src')
}

/**
 * The built app is served from file:// so the CSP is injected at build time
 * as a belt-and-braces measure. The main process also applies it as a header.
 */
function productionCspPlugin(): Plugin {
  return {
    name: 'onyk:production-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return {
        html,
        tags: [
          {
            tag: 'meta',
            attrs: {
              'http-equiv': 'Content-Security-Policy',
              content: PRODUCTION_META_CSP
            },
            injectTo: 'head-prepend'
          }
        ]
      }
    }
  }
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: aliases }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: aliases }
  },
  renderer: {
    root: resolve('src/renderer'),
    resolve: { alias: aliases },
    plugins: [react(), productionCspPlugin()],
    build: {
      minify: true,
      rollupOptions: {
        input: resolve('src/renderer/index.html')
      }
    }
  }
})
