// ESLint (audit C5): the recommended rules, plus React's and the rules of hooks.
import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  { ignores: ['node_modules/', 'dist/', 'coverage/'] },
  js.configs.recommended,
  react.configs.flat.recommended,
  react.configs.flat['jsx-runtime'],
  {
    files: ['**/*.{js,jsx}'],
    plugins: { 'react-hooks': reactHooks },
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.browser, ...globals.node },
      parserOptions: { ecmaFeatures: { jsx: true } } },
    settings: { react: { version: '18.3' } },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none', ignoreRestSiblings: true }],
      'react/prop-types': 'off', // plain JavaScript project: no prop-types package
      'react/no-unescaped-entities': 'off', // UK English text uses apostrophes freely
      // Off: label/value pairs such as [['Closes', <When />]] are not lists; Details renders them keyed by label
      'react/jsx-key': 'off',
    },
  },
];
