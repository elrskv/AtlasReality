// Lint rules of the sky. Code quality is a principle here (constitution, articles 23 and 27; section 82),
// so the rules are strict and the layer boundaries of docs/code-design/frontend.ru.md are enforced, not agreed.
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const RENDERING = ['three', 'three/*'];
// `@preact/signals-core` is not markup: game state is built on it, the windows read it through `@preact/signals`.
const MARKUP = ['preact', 'preact/*', '@preact/signals', '@preact/preset-vite'];

/**
 * Imports a layer may not make: `patterns` of no-restricted-imports.
 * @param {string} message
 * @param {...string[]} groups
 */
const forbid = (message, ...groups) => ({
  'no-restricted-imports': ['error', { patterns: groups.map((group) => ({ group, message })) }],
});

export default defineConfig(
  { ignores: ['dist/', 'coverage/', 'node_modules/'] },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ['eslint.config.js'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      '@typescript-eslint/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
      eqeqeq: 'error',
      'max-lines': ['error', { max: 300, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['error', { max: 50, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    // Browser and Node globals in game are caught by tsconfig.game.json, which has no DOM.
    files: ['src/game/**'],
    rules: {
      ...forbid(
        'game is pure: no rendering, markup or service code (frontend standard, section 4).',
        RENDERING,
        MARKUP,
        ['**/engine/**', '**/ui/**', '**/api/**', '**/dev/**'],
      ),
      'no-restricted-globals': [
        'error',
        'window',
        'document',
        'navigator',
        'fetch',
        'localStorage',
        'sessionStorage',
      ],
    },
  },
  {
    files: ['src/engine/**'],
    languageOptions: { globals: globals.browser },
    rules: forbid('engine draws the game state; it does not know windows or the service.', MARKUP, [
      '**/ui/**',
      '**/api/**',
    ]),
  },
  {
    files: ['src/ui/**'],
    languageOptions: { globals: globals.browser },
    rules: forbid('ui reads the game state; it does not draw the scene or call the service.', RENDERING, [
      '**/engine/**',
      '**/api/**',
    ]),
  },
  {
    files: ['src/api/**'],
    languageOptions: { globals: globals.browser },
    rules: forbid('api implements the game port; nothing else.', RENDERING, MARKUP, [
      '**/engine/**',
      '**/ui/**',
    ]),
  },
  {
    files: ['src/main.ts', 'src/main.tsx'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['**/*.test.ts', '**/*.test.tsx'],
    rules: { 'max-lines-per-function': 'off' },
  },
  {
    files: ['dev/**', 'vite.config.ts', 'eslint.config.js'],
    languageOptions: { globals: globals.node },
  },
);
