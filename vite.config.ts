/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    host: true,
    port: 3000,
    proxy: {
      '/mailihome': 'http://localhost:28930',
      '/v3/api-docs': 'http://localhost:28930/',
    },
  },
  test: { environment: 'happy-dom' },
})
