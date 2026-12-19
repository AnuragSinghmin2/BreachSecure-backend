import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@breachradar/shared': path.resolve(__dirname, '../shared/src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      // Trailing slash ensures SPA route "/api-access" is served by Vite rather than proxied to backend.
      '/api/': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
});
