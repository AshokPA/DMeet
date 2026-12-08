// ESLint 9 flat config for every workspace. `npm run lint` checks; type errors are tsc's job (npm run typecheck).
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: ['**/node_modules/**', '**/dist/**', 'streamhub/**', 'apps/web/src/routeTree.gen.ts', 'packages/db/drizzle/**', 'tests/e2e/shots/**', 'frontend/**', '**/*.config.*'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      // Unused values are an error, except ones named _like_this on purpose (e.g. a removed key in a rest spread).
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_' }],
      // console is for scripts and tests only: apps use the Notifier, servers use pino, the SDK its logger.
      'no-console': 'error',
      eqeqeq: ['error', 'smart'],
    },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}', 'packages/react/src/**/*.{ts,tsx}', 'packages/shared/src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    files: ['apps/web/src/**/*.tsx'],
    ...jsxA11y.flatConfigs.recommended,
    rules: {
      ...jsxA11y.flatConfigs.recommended.rules,
      // Focus goes to the first field of a dialog or a one-field page on purpose (what people type into next).
      'jsx-a11y/no-autofocus': 'off',
      // Video tiles are live camera feeds: there is no caption track to give them.
      'jsx-a11y/media-has-caption': 'off',
    },
  },
  {
    // The SDK's logger writes to the console it was given.
    files: [
      'packages/core/src/logger.ts',
      'packages/db/src/migrate.ts',
      '.claude/**',
      '**/scripts/**',
      'tests/**',
      '**/test/**',
      'deploy/**',
      'setup/**',
      'services/api/src/scripts/**',
    ],
    rules: { 'no-console': 'off' },
  },
);
