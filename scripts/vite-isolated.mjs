import { mergeConfig } from 'vite'
import base from '../vite.config.mjs'
export default mergeConfig(base, {
  server: {
    // Keep dependency discovery and file changes from reloading a live QA run.
    ...(process.env.LOKAL_TEST_PHASE ? { hmr: false, watch: null } : {}),
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/api': { target: 'http://127.0.0.1:19421', changeOrigin: true, xfwd: true } },
  },
})
