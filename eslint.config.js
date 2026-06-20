// @ts-check
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import reactPlugin from 'eslint-plugin-react';
import reactHooksPlugin from 'eslint-plugin-react-hooks';

export default [
  // Main source files
  {
    files: ['src/**/*.ts', 'src/**/*.tsx'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 2020,
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
      },
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
      react: reactPlugin,
      'react-hooks': reactHooksPlugin,
    },
    rules: {
      // ESLint recommended
      'no-console': 'off',
      'no-var': 'error',
      'prefer-const': 'error',

      // TypeScript recommended
      ...tsPlugin.configs['recommended'].rules,

      // React recommended
      ...reactPlugin.configs.recommended.rules,
      'react/react-in-jsx-scope': 'off',

      // React Hooks recommended
      ...reactHooksPlugin.configs.recommended.rules,

      // Custom overrides
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
    },
    settings: {
      react: {
        version: 'detect',
      },
    },
  },

  // Config/tooling files (Node, not browser)
  {
    files: ['*.config.*', 'scripts/**'],
    rules: {
      'no-undef': 'off',
      '@typescript-eslint/no-require-imports': 'off',
    },
  },

  // Ignored paths
  {
    ignores: ['dist/**', 'node_modules/**', 'vite-env.d.ts'],
  },
];
