import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: { port: 3000 },
  build: {
    outDir: 'dist',
    rollupOptions: {
      output: {
        manualChunks: {
          mammoth: ['mammoth'],
          docx: ['docx'],
          xlsx: ['xlsx'],
        },
      },
    },
  },
  optimizeDeps: {
    include: ['mammoth', 'docx', 'file-saver'],
  },
})
