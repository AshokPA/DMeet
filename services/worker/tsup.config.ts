import { defineConfig } from 'tsup';

// One Node bundle. Workspace packages (@dmeet/*) ship TypeScript source, so they are bundled in;
// npm dependencies stay external and load from node_modules.
export default defineConfig({
  entry: { index: 'src/index.ts', 'mail-test': 'scripts/mail-test.ts' },
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  sourcemap: true,
  clean: true,
  noExternal: [/^@dmeet\//],
});
