import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // 产物直接落到插件自己的静态目录，由 loader 收集、server 挂到 /process_bar/static/*
    outDir: '../static',
  },
  // 必须与插件目录名一致：plugins/process_bar/static/ → /process_bar/static/*
  base: '/process_bar/static/',
  server: {
    // dev(5173) 时页面与接口不同源，靠这里转发到后端；
    // 正式环境页面本身就由后端直出，不经过 proxy。
    // ⚠️ 端口 = 工程根 global_config.json 里的 `port`（现在是 7326）。
    //    不是 23535 —— 那是 IlinaGUI-IV 那份的端口，两边同时跑会撞。
    //    改了 global_config.json 的 port，这里四条 target 也要跟着改。
    // ⚠️ 不能写成 '/process_bar'：本插件的静态资源挂在 /process_bar/static/* 下，
    //    那样会把页面自己的 JS/CSS 一起代理走 → 只列这几条 API 路径。
    proxy: {
      '/process_bar/data': {
        target: 'http://127.0.0.1:7326',
        changeOrigin: true,
      },
      '/process_bar/create': {
        target: 'http://127.0.0.1:7326',
        changeOrigin: true,
      },
      '/process_bar/update': {
        target: 'http://127.0.0.1:7326',
        changeOrigin: true,
      },
      '/process_bar/remove': {
        target: 'http://127.0.0.1:7326',
        changeOrigin: true,
      },
    },
  },
})
