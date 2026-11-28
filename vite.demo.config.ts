import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  root: 'demo',
  base: process.env.DEMO_BASE ?? '/',
  plugins: [vue()],
  server: { port: 5199 },
  build: { outDir: '../dist-demo', emptyOutDir: true },
})
