# Contagem de Tráfego

Programa para fazer **contagem de tráfego a partir de vídeos**: quantos carros, motos, caminhões, ônibus, pedestres e ciclistas passam por um cruzamento, separados por **movimento** (de onde vieram e para onde foram) e por faixa de horário. Várias pessoas podem contar ao mesmo tempo, cada uma no seu computador, na mesma rede.

**Para usar no Windows, vá direto para [Como instalar](#como-instalar).**

## O que o programa faz

Numa pesquisa de tráfego, alguém grava o cruzamento (com drone ou celular) e depois a equipe assiste aos vídeos anotando cada veículo que faz cada movimento. Com vários vídeos e várias pessoas, é fácil contar o mesmo horário duas vezes, deixar um pedaço sem contar ou se perder ao juntar as planilhas no fim.

O programa organiza esse trabalho num só lugar:

- **Um computador guarda os vídeos** e os outros assistem pelo navegador, sem copiar arquivos.
- **Cada pessoa escolhe um movimento e conta pelo teclado**, com uma tecla para cada tipo de veículo.
- **Ninguém conta o mesmo horário duas vezes**, mesmo com câmeras que gravaram ao mesmo tempo, e o programa mostra o que ainda falta.
- **Os resultados saem prontos**: volume por faixa de horário, hora pico, fator de hora pico (FHP) e planilha do Excel.

O programa nasceu para um trabalho de conclusão de curso de engenharia. O passo a passo de uso está no [manual](docs/manual.md).

<details>
<summary>Ver as telas do programa</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/imagens/visao-geral-escuro.png">
  <img src="docs/imagens/visao-geral-claro.png" alt="Visão geral: projetos, quem está contando agora e atividade recente">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/imagens/projeto-escuro.png">
  <img src="docs/imagens/projeto-claro.png" alt="Projeto: progresso e linha do tempo por movimento, colorida por pessoa">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/imagens/resultados-escuro.png">
  <img src="docs/imagens/resultados-claro.png" alt="Resultados: filtros, volume, hora pico, fator de hora pico e gráfico por faixa de horário">
</picture>

<sub>Telas com dados fictícios.</sub>

</details>

## Como instalar

Funciona no Windows 10 e 11. Não precisa de internet depois de baixar.

**1. Baixe o programa:** [ContagemDeTrafego-Windows.zip](https://github.com/vBaggio/contagem-trafego/releases/latest/download/ContagemDeTrafego-Windows.zip) (47 MB).

**2. Extraia o zip** numa pasta sua, como Documentos: clique com o botão direito no arquivo baixado, escolha **Extrair tudo** e depois **Extrair**.

**3. Abra o `Contagem.exe`** que está na pasta extraída. O programa abre sozinho no navegador.

<img src="docs/imagens/instalar-abrir.png" width="640" alt="Pasta extraída com o arquivo Contagem.exe destacado">

Na primeira vez, o Windows pode mostrar dois avisos:

- **"O Windows protegeu o computador"**: clique em **Mais informações** e depois em **Executar assim mesmo**. O aviso aparece porque o programa não tem assinatura digital.
- **Acesso à rede**: permita em **redes privadas**, para os colegas conseguirem entrar.

**4. Para fechar o programa**, use o ícone dele ao lado do relógio do Windows. Fechar o navegador não basta: o programa continua aberto, para os colegas poderem contar.

Clique na setinha ao lado do relógio para ver os ícones escondidos. O do programa é o azul, com uma seta.

<img src="docs/imagens/instalar-bandeja-icone.png" width="462" alt="Setinha ao lado do relógio aberta, com o ícone azul do programa destacado">

Clique no ícone com o botão direito e escolha **Sair**. Pelo mesmo menu dá para abrir o programa de novo no navegador.

<img src="docs/imagens/instalar-bandeja-sair.png" width="560" alt="Menu do ícone do programa com a opção Sair destacada">

**Para contar junto**, os colegas não instalam nada: basta abrirem no navegador o endereço que aparece no botão de rede, no topo da página. Eles precisam estar na mesma rede (o mesmo Wi-Fi, por exemplo).

**Para atualizar** para uma versão nova sem perder as contagens, veja o [manual](docs/manual.md#atualizar-para-uma-versão-nova).

---

## Para desenvolvedores

Esta parte é para quem quer entender o código ou rodar o projeto a partir dele.

[![CI](https://github.com/vBaggio/contagem-trafego/actions/workflows/ci.yml/badge.svg)](https://github.com/vBaggio/contagem-trafego/actions/workflows/ci.yml)
[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-green.svg)](LICENSE)
![Node 24](https://img.shields.io/badge/node-24-339933.svg)

### Funcionalidades

- **Contagem por movimento** (origem → destino):
  - veículos: leves, caminhões, ônibus, carretas e motos;
  - pedestres e ciclistas.
- **Várias pessoas ao mesmo tempo**, cada uma em seu navegador, na rede local. Ninguém precisa copiar vídeos: o servidor os transmite.
- **Vários vídeos do mesmo local**, com linha do tempo das câmeras e alinhamento pelo horário de relógio.
- **Sem contagem em dobro e sem buracos.** Vídeos que se sobrepõem não contam o mesmo horário duas vezes, e o programa mostra os trechos que faltam.
- **Leitura automática dos vídeos MP4/MOV**, inclusive de drones DJI: duração, resolução e horário de início.
- **Player próprio**, sem som, com velocidades, quadro a quadro e lupa.
- **Histórico de quem fez o quê.** Uma contagem é salva ou descartada, e a descartada continua guardada para conferência. Excluir um movimento, uma origem ou o projeto inteiro é definitivo, mas fica registrado quem excluiu e quanto foi apagado.
- **Aba Resultados**: volume por faixa, hora pico, FHP, por movimento, composição e origem × destino, com filtros (inclusive por quem contou, vídeo e estimados), conferência, Excel filtrado e impressão.
- **Exportação para Excel**: resumo, matriz O/D, faixas de horário e o que cada pessoa contou.

### Destaques técnicos

- **Sem dependência nativa nem serviço externo.**
  - O banco é o `node:sqlite` embutido no Node 24.
  - Os metadados de MP4/MOV são lidos por um parser próprio de caixas ISO-BMFF, sem `ffprobe`.
  - O Excel sai do ExcelJS.
- **Regras de negócio puras em `src/domain`.** Faixas, trechos, cobertura e presença são calculados sem banco, HTTP ou relógio. As mesmas funções rodam no servidor e no navegador, servidas em `/domain`.
- **Concorrência na rede local.**
  - Uma contagem em andamento reserva o horário pelo relógio, então a reserva vale também entre vídeos diferentes.
  - O navegador manda os itens por uma fila de envio que tolera queda de rede. Cada item tem um id gerado no navegador, então reenviar é idempotente.
  - Cada caso de uso grava numa só transação, com o registro na atividade junto.
  - As regras de colaboração estão no [ADR 0008](docs/decisoes/0008-regras-de-colaboracao.md).
- **Camadas por funcionalidade** (`routes → service → repository`):
  - o formato da entrada é validado na borda, com Zod, e os serviços usam os tipos derivados dos schemas;
  - SQL só nos repositórios;
  - erros HTTP tipados;
  - JSDoc checado pelo `tsc`.
- **Migrações versionadas** pelo `user_version` do SQLite. Elas são congeladas (não importam código atual) e têm teste próprio.
- **Regras de arquitetura conferidas pelo lint**: o domínio não importa banco nem Node, as migrações não importam `src/` e as rotas não falam com repositórios.
- **Servidor local protegido do navegador**: só aceita os endereços da própria rede (contra DNS rebinding), recusa pedidos de outros sites e manda uma Content-Security-Policy restrita.
- **O zip é testado antes de publicar**: a CI empacota com a versão exata do Node e sobe o servidor de dentro do pacote.
- **Testes com `node:test`.**
  - Os de unidade cobrem domínio, HTTP e as partes puras do front.
  - Os de API sobem o app real com banco em memória.
  - A CI no GitHub Actions roda lint, formatação, tipos e testes no Windows.
- **Front sem framework e sem build**: módulos ES, componentes pequenos e acessibilidade básica.
- **Distribuição portátil para quem não é técnico.**
  - O zip traz o `node.exe` e um lançador de bandeja em C#, compilado com o `csc` do .NET Framework que já vem no Windows, sem SDK.
  - A release sai de uma tag, com o hash SHA-256 do zip e as notas do [CHANGELOG](CHANGELOG.md).
- **Decisões registradas** em [ADRs](docs/decisoes/) e um [modelo de ameaça](SECURITY.md) explícito: rede de colegas, sem autenticação.

### Rodar pelo código

Requisitos: Node.js 24 ou mais novo, porque o programa usa o `node:sqlite` embutido. O seletor de pasta do Windows só funciona no Windows; nos outros sistemas, a página pede o caminho digitado.

```bash
npm install
npm run dev      # servidor com recarga automática, em http://localhost:8080
npm run check    # lint + formatação + tipos (tsc) + testes
```

Outros scripts:

| Script                   | O que faz                    |
| ------------------------ | ---------------------------- |
| `npm start`              | inicia o servidor            |
| `npm test`               | roda os testes               |
| `npm run test:coverage`  | roda os testes com cobertura |
| `npm run lint`           | roda o ESLint                |
| `npm run format`         | formata com o Prettier       |
| `npm run typecheck`      | confere os tipos (`tsc`)     |
| `npm run build:launcher` | compila o `Contagem.exe`     |
| `npm run package`        | monta o zip portátil em `build/` |

O workflow `release.yml` publica o zip no GitHub Releases quando se cria uma tag `v*`. Detalhes em [ADR 0007](docs/decisoes/0007-lancador-na-bandeja-e-zip-portatil.md) e em [launcher/README.md](launcher/README.md).

Estrutura resumida:

```
server.js                servidor: opções, banco e porta
migrations/              esquema do banco, versionado (user_version)
src/app.js               monta o Express: repositórios → serviços → rotas
src/config.js            constantes de infraestrutura e limites dos textos
src/domain/              regras puras; parte é servida ao navegador em /domain
src/http/                validação (Zod), erros e middlewares
src/lib/                 MP4, arquivos de vídeo, janela de pasta do Windows, rede
src/modules/<recurso>/   *.routes.js, *.schemas.js, *.service.js e *.repository.js
public/                  páginas (visão geral, projeto, contagem), em JavaScript puro
launcher/                lançador da bandeja (C#); scripts/ gera ícones e o zip
test/                    api (app real, banco em memória), unit e migrations
docs/                    manual, arquitetura, convenções e decisões
```

A documentação técnica está em [docs/](docs/README.md): [arquitetura](docs/arquitetura.md), [convenções](docs/convencoes.md) e [decisões](docs/decisoes/).

## In English

Desktop-friendly web app for **classified traffic counts per movement** (origin → destination) from drone and phone videos. It started as a weekend project for an engineering thesis. One Windows machine runs a local Node.js server that streams the videos, and several people count at the same time from their browsers on the LAN, using the keyboard.

The server reserves clock-time ranges, which prevents double counting across overlapping cameras. The app also shows the gaps still left to count and exports Excel reports.

Stack:

- Node 24 with the built-in `node:sqlite`, Express 5 and Zod;
- vanilla ES modules on the front end, with no build step;
- pure domain rules shared by server and browser;
- `node:test` with CI on GitHub Actions;
- a portable zip with a small C# tray launcher.

The code and docs are in Portuguese, as are the users.

## Licença

[MIT](LICENSE)
