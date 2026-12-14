import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const proxy = {
    '/api': { target: env.API_TARGET || 'http://127.0.0.1:18080', changeOrigin: true },
  };
  return {
    build: {
      rollupOptions: { output: { manualChunks: { fluent: ['@fluentui/react-components'] } } },
    },
    plugins: [react()],
    server: { port: 5173, strictPort: true, proxy },
    preview: { port: 4173, strictPort: true, proxy },
    test: { include: ['tests/**/*.test.ts'] },
  };
});
