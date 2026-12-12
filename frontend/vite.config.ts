import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In dev, /api is proxied to the Python server (backend/server.py).
export default defineConfig({
  plugins: [react()],
  // Vercel expects ./dist; locally the Python server serves ../static
  build: { outDir: process.env.VERCEL ? 'dist' : '../static', emptyOutDir: true },
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:8080', changeOrigin: true } },
  },
});
