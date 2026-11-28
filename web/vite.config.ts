import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// A porta vem do `npm run up` (VITE_PORT), uma por cópia; 5173 só quando o Vite roda sozinho.
export default defineConfig({
  plugins: [react()],
  server: {
    port: Number(process.env.VITE_PORT) || 5173,
    strictPort: true,
  },
})
