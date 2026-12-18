import js from '@eslint/js';
import globals from 'globals';
import prettier from 'eslint-config-prettier';

const compartilhados = [
  'src/domain/faixas.js',
  'src/domain/categorias.js',
  'src/domain/rotulos.js',
];

export default [
  { ignores: ['node_modules/**', 'runtime/**', 'dados/**', 'build/**'] },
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
  // Tamanho e complexidade (docs/convencoes.md): função grande demais é função com mais de uma tarefa.
  {
    files: ['server.js', 'src/**/*.js', 'public/js/**/*.js'],
    rules: {
      complexity: ['error', 15],
      'max-lines-per-function': ['error', { max: 80, skipBlankLines: true, skipComments: true }],
    },
  },
  // Só ligam eventos, rotas ou dependências, sem regra de negócio: podem ser mais longas.
  {
    files: [
      'src/app.js',
      'src/modules/**/*.routes.js',
      'public/js/pages/inicio.js',
      'public/js/pages/contar/player.js',
      'public/js/pages/projeto/movimentos.js',
      'public/js/pages/projeto/videos.js',
    ],
    rules: {
      'max-lines-per-function': ['error', { max: 130, skipBlankLines: true, skipComments: true }],
    },
  },
  // Regras de arquitetura (docs/convencoes.md): o lint confere as três.
  {
    files: ['src/domain/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['node:*', '../**'],
              message: 'src/domain é puro e roda no navegador: só importa de ./',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['migrations/0*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/src/**'],
              message: 'Migração é congelada: não importa de src/ (copie a função)',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/modules/**/*.routes.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['**/*.repository.js'], message: 'Rota chama o serviço, não o repositório' },
          ],
        },
      ],
    },
  },
  prettier,
];
