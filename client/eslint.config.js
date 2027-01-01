import globals from 'globals';
import tseslint from 'typescript-eslint';

const correctnessRules = {
  'no-async-promise-executor': 'error',
  'no-constant-condition': 'error',
  'no-dupe-args': 'error',
  'no-duplicate-case': 'error',
  'no-redeclare': 'error',
  'no-undef': 'error',
  'no-unreachable': 'error',
  'no-unsafe-finally': 'error',
  'valid-typeof': 'error'
};

export default [
  {
    ignores: ['dist*/**', 'coverage/**', '.playwright-cli/**', 'test-results/**', 'playwright-report/**']
  },
  {
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
        ...globals.serviceworker,
        __APP_VERSION__: 'readonly',
        __CACHE_VERSION__: 'readonly',
        __PRECACHE_URLS__: 'readonly'
      }
    },
    rules: correctnessRules
  },
  {
    files: ['**/*.ts'],
    languageOptions: { parser: tseslint.parser },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      ...correctnessRules,
      // TypeScript reports unknown names itself.
      'no-undef': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }]
    }
  }
];
