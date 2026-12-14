import { defineConfig } from 'tsup';

export default defineConfig([
  // The engine the app imports: small, loads the worker and assets on demand.
  {
    entry: { index: 'src/index.ts' },
    format: ['esm'],
    dts: true,
    sourcemap: true,
    target: 'es2022',
    external: ['@dmeet/core', '@dmeet/core/errors'],
  },
  // The worker: self-contained (MediaPipe bundled in), loaded with new Worker(url, { type: 'module' }).
  {
    entry: { worker: 'src/worker/worker.ts' },
    format: ['esm'],
    sourcemap: true,
    target: 'es2022',
    noExternal: [/.*/],
  },
]);
