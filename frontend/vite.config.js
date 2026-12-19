import { defineConfig, loadEnv } from 'vite'
import { appIdentityPlugin } from './appIdentity.js'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { resolve } from 'path'
import { demoBuildEnabled } from './src/demo/gate.js'
import { demoCoversPlugin } from './demoCoversPlugin.js'

function rewriteRootToApp() {
  return {
    name: 'rewrite-root-to-app',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const [path, qs] = (req.url || '').split('?')
        if (path === '/' || path.startsWith('/#') || path.startsWith('/auth/')) {
          req.url = '/app.html' + (qs ? '?' + qs : '')
        }
        next()
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const demoMode = demoBuildEnabled({ ...loadEnv(mode, process.cwd(), ''), ...process.env })
  return {
    plugins: [react(), tailwindcss(), rewriteRootToApp(), appIdentityPlugin(), demoCoversPlugin(demoMode)],
    resolve: {
      alias: {
        '@': resolve(__dirname, './src'),
      },
    },
    define: {
      // Demo mode: preview builds with VITE_DEMO_MODE=true only (src/demo/gate.js).
      __DEMO_MODE__: JSON.stringify(demoMode),
      __APP_VERSION__: JSON.stringify(
        process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'dev'
      ),
    },
    build: {
      rollupOptions: {
        input: {
          app: resolve(__dirname, 'app.html'),
          landing: resolve(__dirname, 'landing.html'),
        },
      },
    },
    test: {
      environment: 'jsdom',
      environmentOptions: {
        jsdom: {
          url: 'http://localhost',
        },
      },
      setupFiles: ['./src/test/setup.js'],
      globals: true,
      exclude: ['**/node_modules/**', '**/e2e/**'],
    },
  }
})
