import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { loadEnv } from 'vite'
import path from 'node:path'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, path.resolve(import.meta.dirname, '..'), '')
  const target = 'http://127.0.0.1:' + (env.PORT || '3001')
  return {
    plugins: [react(), tailwindcss()],
    optimizeDeps: {
      include: [
        '@react-three/fiber',
        '@react-three/drei',
        'three',
        'socket.io-client',
        'howler',
        'framer-motion',
      ],
    },
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: { '/socket.io': { target, ws: true }, '/api': { target } },
    },
    build: {
      chunkSizeWarningLimit: 1150,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('/node_modules/three/')) return 'three'
            if (id.includes('/node_modules/@react-three/')) return 'renderer'
          },
        },
      },
    },
  }
})
