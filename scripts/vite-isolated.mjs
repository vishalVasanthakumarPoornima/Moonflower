import { mergeConfig } from 'vite'
import base from '../vite.config.mjs'
export default mergeConfig(base, { server: { watch: { ignored: ['**/release-moonflower/**','**/dist/**','**/.git/**'] }, host: '127.0.0.1', port: 5173, strictPort: true, proxy: { '/api': { target: 'http://127.0.0.1:19421', changeOrigin: true, xfwd: true } } } })
