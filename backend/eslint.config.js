// ESLint (audit C5): the recommended rules, for the back end, its tests and the system-test scripts.
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/', 'public/', 'data/', 'coverage/'] },
  js.configs.recommended,
  {
    files: ['**/*.{js,mjs}'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.node } },
    rules: { 'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none', ignoreRestSiblings: true }] },
  },
  { files: ['test/**'], languageOptions: { globals: { ...globals.jest } } },
  // Puppeteer runs some functions inside the page
  { files: ['system-test/**'], languageOptions: { globals: { ...globals.browser } } },
];
