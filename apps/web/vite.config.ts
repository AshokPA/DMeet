import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';

const pkg = (path: string) => fileURLToPath(new URL(`../../packages/${path}`, import.meta.url));

export default defineConfig({
  plugins: [
    // Must come before react(): generates src/routeTree.gen.ts from src/routes.
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: [
      { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
      // Use the workspace packages' source for instant HMR while developing them.
      { find: /^@dmeet\/core$/, replacement: pkg('core/src/index.ts') },
      { find: /^@dmeet\/core\/errors$/, replacement: pkg('core/src/error-ids.ts') },
      { find: /^@dmeet\/react$/, replacement: pkg('react/src/index.ts') },
    ],
  },
  // Pre-bundle deps the workspace packages pull in (zod via @dmeet/contracts), so Vite never
  // re-optimizes mid-session and serves two copies of React.
  optimizeDeps: { include: ['zod', 'zustand', 'zustand/middleware', 'react', 'react-dom', 'react-dom/client', 'react-i18next', 'i18next'] },
  server: {
    port: 5173,
    // The DMeet API (npm run dev:api). Same origin, so the refresh cookie just works.
    proxy: { '/api': 'http://localhost:4100' },
  },
  preview: { proxy: { '/api': 'http://localhost:4100' } },
});
