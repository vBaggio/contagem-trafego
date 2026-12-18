import js from '@eslint/js';
import globals from 'globals';
import prettier from 'eslint-config-prettier';

const compartilhados = [
  'src/domain/faixas.js',
  'src/domain/categorias.js',
  'src/domain/rotulos.js',
];

export default [
  { ignores: ['node_modules/**', 'runtime/**', 'dados/**', 'legado/**', 'build/**'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'prefer-const': 'error',
      'no-var': 'error',
    },
  },
  {
    files: [
      'server.js',
      'scripts/**/*.mjs',
      'src/**/*.js',
      'migrations/**/*.js',
      'test/**/*.js',
      'eslint.config.js',
    ],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['public/js/**/*.js'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: compartilhados,
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
  prettier,
];
