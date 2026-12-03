import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    // 路径别名：@/xxx → src/xxx（与 tsconfig.app.json 的 paths 必须同步）
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    // 产物直接落到插件自己的静态目录，由 loader 收集、server 挂到 /ilina-todolist/static/*
    outDir: '../static',
    // outDir 在工程根（react/）之外，vite 默认不清理 → 每次 build 都会多留一个 ~1.5MB 的旧 hash 包。
    // 与 frontend/ 保持同一约定：显式清空。
    // ⚠️ 清空意味着 static/ 下非构建产物会被删掉；要保留的静态文件放进 react/public/（构建时自动拷贝）。
    emptyOutDir: true,
  },
  // 必须与插件目录名一致：plugins/ilina-todolist/static/ → /ilina-todolist/static/*
  base: '/ilina-todolist/static/',
  server: {
    proxy: {
      '/events': {
        target: 'http://127.0.0.1:7326',
        changeOrigin: true,
      },
    },
  },
})
