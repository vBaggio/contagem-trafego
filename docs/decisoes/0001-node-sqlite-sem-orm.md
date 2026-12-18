# 0001. `node:sqlite` sem ORM

Status: aceita · Data: 2026-12-17

## Contexto

O programa guarda projetos, vídeos, contagens e presenças num banco local. Roda num só processo, no computador de quem tem os vídeos, e é distribuído a pessoas pouco técnicas no Windows. Instalar um servidor de banco ou compilar módulos nativos estava fora de questão. As regras de contagem exigem consultas específicas (sobreposição de trechos, transações que checam e gravam sem interferência de outro pedido), que um ORM tende a esconder.

## Decisão

Usar o módulo `node:sqlite`, embutido no Node.js, sem ORM e sem construtor de consultas. O SQL é escrito à mão, em _template literals_, e só existe nos repositórios (classes que herdam de `SqliteRepository`, que guarda os _statements_ preparados por texto do SQL). Transações com `BEGIN IMMEDIATE` ficam nos serviços. O esquema muda por migrações numeradas (`PRAGMA user_version`).

## Consequências

- Nenhuma dependência de banco para instalar nem módulo nativo para compilar; o banco é um arquivo (`dados/contagem.db`) fácil de copiar.
- O SQL é visível e revisável, e as consultas de regra ficam exatas.
- Exige Node 24 ou mais novo, e o módulo ainda emite um aviso experimental (silenciado com `--disable-warning=ExperimentalWarning`). A API pode mudar em versões futuras do Node.
- Não há mapeamento automático de linhas para objetos: os tipos das linhas são descritos à mão em JSDoc (`src/types.js`).
- Um único escritor por vez: adequado para algumas pessoas contando, não para muitos acessos concorrentes.

## Alternativas consideradas

- **better-sqlite3**: API madura e rápida, mas módulo nativo, o que complica a distribuição portátil.
- **ORM (Prisma, Sequelize, Drizzle)**: mais abstração e dependências do que o problema pede, com build e geração de código.
- **Arquivos JSON**: simples, mas sem transações nem consultas, e frágil com várias pessoas gravando.
