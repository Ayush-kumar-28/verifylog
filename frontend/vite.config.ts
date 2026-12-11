import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        ws: true,
        configure: (proxy) => {
          proxy.on('proxyReqWs', (_proxyReq, _req, socket) => {
            socket.on('error', (err: NodeJS.ErrnoException) => {
              if (err.code !== 'ECONNRESET' && err.code !== 'ECONNABORTED') {
                console.error('[vite] ws socket error:', err);
              }
            });
          });
          proxy.on('error', (err: NodeJS.ErrnoException) => {
            if (err.code !== 'ECONNRESET' && err.code !== 'ECONNABORTED') {
              console.error('[vite] proxy error:', err);
            }
          });
        },
      },
    },
  },
});
