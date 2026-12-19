# Arquitetura

## Visão geral

O programa é um **servidor local** (Node.js + Express) que roda no computador onde estão os vídeos. Os navegadores, no mesmo computador ou em outros da rede local, abrem as páginas, chamam a API e assistem aos vídeos transmitidos pelo servidor. Não há conta nem senha: a pessoa digita o nome e o navegador o guarda; as chamadas levam o identificador no cabeçalho `X-Pessoa`. Os dados ficam num único arquivo SQLite (`dados/contagem.db`).

```mermaid
flowchart LR
  subgraph PC["Computador do servidor"]
    S["server.js<br/>Express + SQLite"]
    V[("Pasta de vídeos")]
    D[("dados/contagem.db")]
    S --- V
    S --- D
  end
  N1["Navegador<br/>(mesmo PC)"] -->|HTTP| S
  N2["Navegador<br/>(outro PC da rede)"] -->|HTTP| S
  N3["Navegador<br/>(outro PC da rede)"] -->|HTTP| S
```

Motivos da escolha em [ADR 0005](decisoes/0005-servidor-local-com-navegador-em-vez-de-app-desktop.md).

## Lançador e distribuição

O servidor é o mesmo em todos os modos; muda quem o inicia. Motivos em [ADR 0007](decisoes/0007-lancador-na-bandeja-e-zip-portatil.md).

```mermaid
flowchart LR
  L["Contagem.exe<br/>ícone na bandeja (C#)"] -->|"inicia escondido<br/>--porta --banco --parar-com-stdin"| N["app/runtime/node.exe<br/>app/server.js"]
  L -->|"fecha o stdin"| N
  L -->|"GET /api/servidor<br/>POST /api/sistema/copia-de-seguranca"| N
  N --- D[("dados/contagem.db<br/>dados/copias/")]
  L --- G[("dados/logs/servidor.log")]
```

- **Lançador** (`launcher/*.cs`): instância única (mutex), porta 8080 ou a primeira livre até 8090, balão com o endereço da rede (vindo de `GET /api/servidor`), log do servidor com rotação em 5 MB e cópia de segurança automática ao iniciar se a última tem mais de 24 h. Recusa rodar de dentro de um zip ou de pasta sem permissão de gravação. Compila com `launcher/build.ps1`.
- **Encerramento limpo**: com `--parar-com-stdin`, o `server.js` encerra (fecha o HTTP e o banco, código 0) quando o stdin fecha, o que o lançador faz em "Sair" e no logoff; também responde a SIGINT/SIGTERM. Se o servidor não sair em 5 s, o lançador o finaliza.
- **Cópia de segurança**: `POST /api/sistema/copia-de-seguranca` (só do próprio computador) faz `VACUUM INTO` em `copias/contagem-AAAA-MM-DD-HHMMSS.db`, ao lado do banco, e mantém as 20 mais recentes. A pasta é injetada em `createApp({ pastaCopias })`, o que também permite testar com banco em memória.

**Layout do zip** (pasta raiz `Contagem de Trafego`):

```
Contagem.exe
LEIA-ME.txt
dados\                 banco, copias\ e logs\ (sempre ao lado do exe)
app\runtime\node.exe
app\server.js, package.json, src\, migrations\, public\, node_modules\ (só produção)
```

Na raiz do repositório (desenvolvimento) o lançador também funciona: procura `runtime\node.exe` e `server.js` ao lado do exe.

**Distribuição**: `scripts/package.ps1` monta `build/stage` (cópia do necessário, `npm ci --omit=dev`, `node.exe` oficial com SHA-256 conferido ou `-NodeExe`, lançador compilado) e gera `build/ContagemDeTrafego-<versão>.zip`. O workflow `.github/workflows/release.yml` roda isso numa tag `v*` e publica no GitHub Releases com o nome fixo `ContagemDeTrafego-Windows.zip`, para o link `releases/latest/download/...` do README sempre baixar a versão mais nova. Atualizar é copiar `dados\` da versão antiga para a nova.

## Camadas do servidor

Cada pedido atravessa as camadas em um só sentido. Quem está acima conhece quem está abaixo, nunca o contrário.

```mermaid
flowchart TD
  R["routes<br/>HTTP: valida com Zod e chama o serviço"] --> SV["services<br/>regras de negócio e transações"]
  SV --> DM["domain<br/>regras puras, sem banco nem relógio"]
  SV --> RP["repositories<br/>só SQL"]
  RP --> DB[("SQLite")]
```

- **routes** (`*.routes.js`): funções que criam um `Router`. Validam params, query e corpo com os schemas Zod do módulo (`*.schemas.js`) e entregam o resultado ao serviço. Não têm regra de negócio.
- **services** (`*.service.js`): classes que recebem suas dependências pelo construtor. Aplicam as regras, abrem as transações e lançam erros de domínio. Chamam `src/domain` para decisões que não precisam de banco.
- **domain** (`src/domain`): funções puras. Recebem os dados e devolvem a decisão (por exemplo, "esta janela pode tomar a contagem?" devolve `null` ou o conflito). O relógio entra como parâmetro.
- **repositories** (`*.repository.js`): classes que herdam de `SqliteRepository`, que guarda os _statements_ preparados. É o único lugar com SQL.

`src/app.js` é a raiz de composição: cria os repositórios, depois os serviços (na ordem das dependências, sem ciclos) e por fim as rotas. Recebe o banco e o relógio prontos, então `server.js` e os testes montam exatamente o mesmo app.

## Organização por funcionalidade

Cada pasta em `src/modules/` reúne tudo de uma funcionalidade:

| Módulo      | Responsabilidade                                                   |
| ----------- | ------------------------------------------------------------------ |
| `pessoas`   | quem está usando o programa, cores, presença na visão geral        |
| `projetos`  | levantamentos, período da contagem, configurações                  |
| `cadastro`  | origens e movimentos (origem → destino)                            |
| `videos`    | leitura da pasta, horário de início, vídeo com problema, transmissão |
| `sessoes`   | contagens (rascunho, itens, coberturas, salvar, descartar, presença) |
| `relatorio` | totais, faixas de horário, ocupação por relógio e Excel            |
| `eventos`   | histórico de quem fez o quê                                        |
| `system`    | endereços do servidor, seletor de pasta, log de erros do navegador |

Fora dos módulos: `src/http` (erros, middlewares, `validate`), `src/database` (conexão, `SqliteRepository`), `src/lib` (MP4, arquivos de vídeo, seletor de pasta do Windows, rede) e `src/config.js` (limites e constantes).

## Fluxo de uma contagem

Uma contagem (sessão) nasce como **rascunho** (`andamento`) e termina **salva** ou **descartada**. Só as salvas entram nos totais e no Excel. Enquanto é rascunho, ela **reserva** o horário daquele movimento, para ninguém contar o mesmo trecho em paralelo.

```mermaid
stateDiagram-v2
  [*] --> andamento: POST /api/sessoes (reserva o trecho)
  andamento --> andamento: itens, trechos assistidos, sinal de presença
  andamento --> salva: salvar (substitui o que havia, se for recontagem)
  andamento --> descartada: descartar (nada muda nos totais)
  salva --> salva: revisar (tirar ou acrescentar itens; registrado na atividade)
  salva --> descartada: descartar (sai dos totais)
  salva --> [*]
  descartada --> [*]
```

A tela de contagem não conversa com o servidor a cada tecla. Ela guarda o que foi contado numa **fila de envio** (`public/js/pages/contar/sync-queue.js`) e a envia aos poucos:

```mermaid
sequenceDiagram
  participant P as Pessoa
  participant T as Tela de contagem
  participant F as Fila de envio
  participant A as API

  P->>T: tecla (item contado)
  T->>F: acrescenta o item
  F->>A: envia contagens e trechos assistidos
  Note over F,A: se falhar, mantém na fila e tenta de novo
  T->>A: abrir (esta janela passa a ser a que conta)
  loop enquanto a tela está aberta
    T->>A: sinal de presença
  end
  P->>T: salvar ou descartar
  T->>F: esvazia a fila
  F->>A: envia o que faltava
  T->>A: salvar / descartar
```

- **Presença por janela.** Cada janela do navegador tem um identificador. Ao abrir uma contagem, a janela avisa o servidor e depois manda um sinal periódico. Sem sinal por um tempo (`PRESENCA_VALIDADE`, em `src/config.js`), a janela deixa de "estar com" a contagem e o servidor apaga a presença vencida. A mesma pessoa só toma a contagem de outra janela sua se confirmar; outra pessoa nunca a toma. Ao fechar a página, o navegador libera a presença.
- **Fila de envio.** O item recebe um id gerado no navegador, então o reenvio após uma falha não duplica. Se a conexão cai, a tela avisa e continua guardando localmente.
- **Itens nunca são apagados.** Desfazer, descartar e substituir só marcam os itens, com quem fez e por quê.

## Por que `src/domain` é compartilhado com o navegador

O servidor expõe `src/domain` em `/domain`, e as páginas importam de lá (`import { juntar } from '/domain/faixas.js'`). Cálculos de faixas, trechos e horários são os mesmos no servidor (totais, Excel, validações) e no navegador (linha do tempo, trechos que faltam). Com um só arquivo, os dois lados não divergem e o mesmo teste cobre ambos. Por isso os arquivos compartilhados não importam nada do Node: só JavaScript puro. O custo é essa restrição e a ausência de empacotador; ver [ADR 0002](decisoes/0002-front-sem-framework-e-sem-build.md).

## Migrações versionadas

O esquema do banco é criado e alterado por arquivos numerados em `migrations/` (`0001-initial-schema.js`, `0002-…`). A versão aplicada fica em `PRAGMA user_version`. Na abertura do banco, `runMigrations` aplica as pendentes em ordem, cada uma numa transação junto com a gravação da nova versão. Migrações são **congeladas**: não se edita uma já publicada e elas não importam nada de `src/` (o lint confere), para continuarem fazendo o que faziam quando foram escritas. Como criar uma: [convenções](convencoes.md#criar-uma-migração).

## Tratamento de erros

Os serviços lançam subclasses de `AppError` (`BadRequestError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError`, `ConflictError`, `InternalError`). O `errorHandler`, em `src/http/middlewares.js`, converte a classe em status HTTP (400, 401, 403, 404, 409, 500) e responde JSON com a mensagem em português. O campo `extra` do erro vira campos adicionais no JSON (por exemplo `outra_janela`), que o navegador lê para decidir o que mostrar. A validação do Zod lança `BadRequestError` com a primeira mensagem. Erros do próprio navegador são enviados a `/api/log-erro` e aparecem na janela do servidor.

## Testes

`npm test` roda `node:test` sobre `test/`.

- **Unitários** (`test/unit`): funções puras de `src/domain`, leitura de MP4 com arquivos sintéticos, validação e os cálculos das páginas (separados do DOM para poderem ser testados).
- **API** (`test/api`): sobem o app real (`createApp`) numa porta livre, com banco SQLite em `:memory:`, **relógio falso** controlado pelo teste e vídeos MP4 sintéticos gravados numa pasta temporária. Os cenários exercitam o fluxo inteiro por HTTP (criar projeto, ler vídeos, contar, reservar, salvar, exportar).
- **Verificação de regressão.** Durante as refatorações, as respostas da API de uma versão para a outra foram comparadas, para garantir que a reorganização do código não mudou o comportamento. Os testes de API fazem esse papel no dia a dia.

Além dos testes, `npm run typecheck` roda o TypeScript sobre o JavaScript (`checkJs`, tipos em JSDoc) e `npm run lint` roda o ESLint. O CI executa tudo isso com `npm run check` em Windows.
