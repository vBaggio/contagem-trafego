# Convenções

## Nomenclatura

A regra: **nomes técnicos em inglês, nomes do domínio em português**. O vocabulário da engenharia de tráfego brasileira (movimento, sessão, trecho, cobertura, faixa) é o mesmo do banco, da API e da interface; traduzi-lo criaria dois idiomas para a mesma coisa. Ver [ADR 0003](decisoes/0003-nomes-de-dominio-em-portugues.md).

| Inglês (técnico)                                    | Português (domínio)                                        |
| --------------------------------------------------- | ---------------------------------------------------------- |
| `SqliteRepository`, `AppError`, `NotFoundError`     | `Sessao`, `Movimento`, `Cobertura`, `Presenca`             |
| `createApp`, `runMigrations`, `openDatabase`        | `contarPorFaixa`, `montarFaixas`, `conferirTomadaDeJanela` |
| `transaction`, `validate`, `errorHandler`           | tabelas `sessoes`, `coberturas`, `movimentos`, `projetos`  |
| `readMp4Metadata`, `pickFolder`, `canPickFolder`    | rotas `/api/sessoes`, `/api/projetos/:id/origens`          |
| arquivos `sqlite-repository.js`, `video-files.js`   | arquivos `faixas.js`, `periodo.js`, `substituicao.js`      |

Detalhes:

- Arquivos de módulo: `<funcionalidade>.routes.js`, `.schemas.js`, `.service.js`, `.repository.js`. A funcionalidade usa o nome do domínio (`sessoes`, `projetos`).
- Rotas são funções `create<Recurso>Router` que recebem os serviços (`createSessoesRouter`, `createSystemRouter`): a palavra técnica (`create`, `Router`) em inglês e o recurso no nome do domínio, como em `createApp`; serviços e repositórios são classes (`SessoesService`, `SessoesRepository`).
- Constantes de regra ficam em `UPPER_SNAKE_CASE` (`PRESENCA_VALIDADE`, `COBERTURA_COMPLETA`) e têm o valor e a unidade explicados num comentário.
- Textos de interface, mensagens de erro e comentários em português do Brasil.

### No front (`public/js`)

- A infraestrutura e os componentes usam nomes técnicos em inglês (`api`, `polling`, `storage`, `toast`, `topbar`, `sync-queue`, `keyboard`, `player`, `state`, `render`). Funções, variáveis e arquivos que falam do domínio ou da tela usam português (`estado`, `sessao`, `trecho`, `cobertura`, `divisor`, `navegacao`, `assistente`, `salvar`), como no [ADR 0003](decisoes/0003-nomes-de-dominio-em-portugues.md).
- Verbos de ciclo de vida: `iniciar<Coisa>` liga os _listeners_, `render<Coisa>` redesenha e `html<Coisa>` devolve uma string de HTML.
- Todo texto vindo do servidor passa por `esc()` antes de entrar num `innerHTML`.
- Preferências do navegador usam `lib/storage.js`; avisos de erro usam `avisarErro`; um `catch` que ignora o erro de propósito é escrito `catch {` com um comentário dizendo por quê.

## Formatação

- **Prettier** formata tudo (aspas simples, 100 colunas, vírgula final); **ESLint** cuida dos erros. `npm run format` aplica; `npm run format:check` só confere.
- `.editorconfig` e `.gitattributes` fixam fim de linha LF (`.bat` fica CRLF).
- **Espaçamento vertical**: uma linha em branco entre blocos de ideias; antes de `return` quando há código antes dele; comentário de uma linha explica o porquê, não o quê.
- **SQL só em repositórios**, sempre em _template literal_ numa constante `sql`, com as cláusulas alinhadas:

  ```js
  const sql = `
    SELECT id, nome
      FROM pessoas
     WHERE id = ?`;

  return this.get(sql, id);
  ```

  Serviços e rotas nunca montam SQL. Parâmetros sempre por `?`, nunca por concatenação.
- Tipos em **JSDoc**, checados pelo `tsc --checkJs`. Os tipos compartilhados ficam em `src/types.js`.
- **Tamanho**: o lint barra função com complexidade acima de 15 ou mais de 80 linhas de código (130 nas que só ligam eventos, rotas ou dependências: `createApp`, `create<X>Router`, `iniciar<Coisa>` listados em `eslint.config.js`). Passou do limite, é sinal de mais de uma tarefa: extraia funções privadas do módulo com nome do que fazem.
- O lint (`no-restricted-imports`, em `eslint.config.js`) confere três regras de arquitetura: `src/domain` só importa de `./` (sem `node:*` nem `../`), as migrações não importam nada de `src/` e as rotas (`*.routes.js`) não importam repositórios.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/) em português: `tipo(escopo): descrição no imperativo ou no passado curto`, sem ponto final.

```
feat(videos): escolher a pasta pelo Windows e ler os vídeos sem ffprobe
refactor(front): páginas divididas em módulos com cálculos puros testados
refactor(servidor): migrações versionadas e infraestrutura com nomes em inglês
test: testes unitários e de caracterização da API
build: ESLint, Prettier e EditorConfig
chore: remove a versão legada em arquivo único
docs: arquitetura e decisões
```

Tipos usados: `feat`, `fix`, `refactor`, `test`, `docs`, `style`, `build`, `ci`, `chore`. O escopo é a funcionalidade ou a camada (`videos`, `servidor`, `front`). Um commit por mudança lógica.

## Criar uma migração

1. Crie `migrations/0003-descricao-curta.js` (o próximo número da sequência), seguindo o formato das anteriores:

   ```js
   export const version = 3;
   export const description = 'O que esta migração faz';

   /** @param {import('node:sqlite').DatabaseSync} db */
   export function up(db) {
     db.exec(`ALTER TABLE sessoes ADD COLUMN exemplo TEXT`);
   }
   ```

2. Registre em `migrations/index.js` (importe e acrescente à lista `MIGRATIONS`).
3. **Nunca edite uma migração já existente**, nem a 0001: bancos reais já passaram por ela. Corrigir algo é uma migração nova.
4. A migração **não importa nada de `src/`** (ela é congelada: uma foto do código da época). Se precisar de uma função pura do domínio, copie-a para dentro da migração, com um comentário; assim mudar o domínio no futuro não altera o que a migração faz num banco antigo. A 0002 é o exemplo.
5. Rode `npm test`: os testes de API aplicam todas as migrações a um banco novo, e `test/migrations` monta um banco na versão anterior, com dados, e confere o efeito da migração. Acrescente um caso lá.

## Adicionar uma rota

Seguindo a ordem das camadas:

1. **Schema Zod** em `<modulo>.schemas.js`, com mensagens em português. Reuse `src/http/campos.js` (por exemplo `texto(limite)`) e os limites de `LIMITES` em `src/config.js`.

   ```js
   export const pessoasSchemas = {
     entrar: { body: z.object({ nome: texto(LIMITES.PESSOA_NOME) }) },
   };
   ```

   O schema recusa o que está mal formado (campo obrigatório vazio, número que não é finito, texto fora do formato), com a mensagem em português; `textoObrigatorio` e `numeroFinito` já fazem isso. Os campos básicos (`texto`, `numero`…) só normalizam. Assim, um corpo inválido responde 400 mesmo quando o recurso da rota não existe: o que depende do banco (existe? está aberto? choca com outro?) fica no serviço. Os tipos que o serviço recebe vêm do schema (`@typedef {import('zod').infer<typeof schemas.criar.body>} NovaX`), sem `any`.

2. **Rota** em `<modulo>.routes.js`: `router.post('/pessoas', validate(pessoasSchemas.entrar), handler)`. O handler lê `req.validated` e chama o serviço. Use `needsPerson` se a rota exige quem está chamando.
3. **Serviço** em `<modulo>.service.js`: a regra de negócio, a transação (quando faz mais de uma escrita; **o evento de atividade entra na mesma transação** da mudança que ele descreve, e nunca há `await` dentro dela) e os erros (`NotFoundError`, `ConflictError`…). Se a regra não precisa de banco, escreva-a como função pura em `src/domain`.
4. **Repositório** em `<modulo>.repository.js`: o SQL em template literal, usando `this.get`, `this.all` ou `this.run`.
5. Se for um serviço ou repositório novo, ligue-o em `src/app.js`.

## Testes

- Regra pura nova em `src/domain`: teste unitário em `test/unit/domain`, sem banco.
- A pasta `test/unit` espelha `src/` (`domain`, `http`, `lib`) mais `front`: o teste de `src/lib/mp4.js` fica em `test/unit/lib/mp4.test.js`.
- Rota ou fluxo novo: teste em `test/api`, usando `criarAmbiente` e `montarCenario` de `test/helpers/ambiente.js` (banco em memória, relógio falso, vídeos sintéticos). Avance o relógio pelo `relogio.avancar(ms)` em vez de esperar.
- Cálculo de tela: extraia para um módulo sem DOM (como `calculos.js`) e teste em `test/unit/front`.
- Antes de commitar, `npm run check`.
