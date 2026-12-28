import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const serverUrl = process.env.CARIOCA_SERVER_URL ?? 'http://127.0.0.1:8787';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/rooms': {
        target: serverUrl,
        changeOrigin: true,
        ws: true,
      },
    },
  },
});
