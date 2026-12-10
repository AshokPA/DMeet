import { defineConfig } from 'tsup';

export default defineConfig([
  // npm package: ES modules + CommonJS + type definitions
  {
    entry: { index: 'src/index.ts', protocol: 'src/protocol.ts', errors: 'src/error-ids.ts' },
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
    target: 'es2020', // runs on Hermes (React Native) and all current browsers
    outExtension: ({ format }) => ({ js: format === 'cjs' ? '.cjs' : '.js' }),
  },
  // <script> tag build: exposes window.DMeetSDK
  {
    entry: { dmeet: 'src/index.ts' },
    format: ['iife'],
    globalName: 'DMeetSDK',
    minify: true,
    sourcemap: true,
    target: 'es2020',
    outExtension: () => ({ js: '.global.js' }),
  },
]);
