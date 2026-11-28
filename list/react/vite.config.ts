import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: '../static',
  },
  base: '/list/static/',
  server: {
    proxy: {
      '/events': {
        target: 'http://127.0.0.1:23535',
        changeOrigin: true,
      },
    },
  },
})
