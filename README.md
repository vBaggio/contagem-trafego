# Contagem de Tráfego

Programa para contar veículos e pedestres **por movimento (origem → destino)** a partir de vídeos de drone ou celular, com várias pessoas contando ao mesmo tempo na rede local.

> **[Baixar para Windows](https://github.com/vBaggio/contagem-trafego/releases/latest/download/ContagemDeTrafego-Windows.zip)** (zip de 46 MB, não precisa instalar nada) · [Como instalar](#como-instalar) · [Manual](docs/manual.md)

[![CI](https://github.com/vBaggio/contagem-trafego/actions/workflows/ci.yml/badge.svg)](https://github.com/vBaggio/contagem-trafego/actions/workflows/ci.yml)
[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-green.svg)](LICENSE)
![Node 24](https://img.shields.io/badge/node-24-339933.svg)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/imagens/contar-escuro.png">
  <img src="docs/imagens/contar-claro.png" alt="Tela de contagem: vídeo do cruzamento, teclas por categoria e totais da faixa de horário">
</picture>

<details>
<summary>Mais telas: visão geral, projeto e resultados</summary>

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

</details>

<sub>Telas com dados fictícios.</sub>

## Como instalar

**1. Baixe o programa** pelo link **[ContagemDeTrafego-Windows.zip](https://github.com/vBaggio/contagem-trafego/releases/latest/download/ContagemDeTrafego-Windows.zip)**, que sempre traz a versão mais nova. Na página [Releases](https://github.com/vBaggio/contagem-trafego/releases), o arquivo certo é esse mesmo, na lista _Assets_; os outros (_Source code_ e `.sha256`) são para desenvolvedores.

<img src="docs/imagens/instalar-baixar.png" width="640" alt="Lista Assets da Release, com o arquivo ContagemDeTrafego-Windows.zip destacado">

**2. Extraia o zip.** Abra o arquivo baixado, clique em **Extrair tudo** no topo da janela e escolha uma pasta sua, como Documentos. De dentro do zip o programa não abre.

<img src="docs/imagens/instalar-extrair.png" width="640" alt="Zip aberto no Explorador de Arquivos, com o botão Extrair tudo destacado">

**3. Abra o `Contagem.exe`** na pasta extraída. O navegador abre sozinho com o programa.

<img src="docs/imagens/instalar-abrir.png" width="640" alt="Pasta extraída com as pastas app e dados e o arquivo Contagem.exe destacado">

Na primeira vez, o Windows pode avisar que protegeu o computador, porque o programa não é assinado: clique em **Mais informações** e depois em **Executar assim mesmo**. Se ele perguntar sobre a rede, permita em **redes privadas**, para os colegas conseguirem acessar.

**4. O programa fica rodando na bandeja**, ao lado do relógio (se não aparecer, procure na setinha **^**). Fechar o navegador não fecha o programa: para isso, clique com o botão direito no ícone e escolha **Sair**. No mesmo menu dá para abrir a página de novo e fazer uma cópia de segurança.

<img src="docs/imagens/instalar-bandeja.png" width="290" alt="Menu do ícone na bandeja, com a opção Sair destacada">

Quem vai contar junto, em outro computador da mesma rede, não instala nada: basta abrir no navegador o endereço do botão de rede, no topo da página. Para atualizar de versão, sem perder as contagens, veja o [manual](docs/manual.md#atualizar-para-uma-versão-nova).

## O problema

Pesquisas de tráfego (contagem volumétrica classificada) costumam ser feitas assistindo a vídeos e anotando à mão quantos veículos fazem cada movimento do cruzamento: de qual aproximação entram e para qual saem. Quando há vários vídeos do mesmo local (um drone e alguns celulares, por exemplo) e várias pessoas contando, aparecem problemas práticos:

- contar o mesmo horário duas vezes;
- perder um pedaço;
- somar vídeos com relógios diferentes;
- juntar as planilhas no fim.

O programa nasceu para um trabalho de conclusão de curso de engenharia e resolve isso num só lugar. Um computador roda o servidor, onde estão os vídeos. Cada pessoa abre uma página no navegador, escolhe um movimento e conta com o teclado. O programa controla quem está contando o quê, impede contagem em dobro e gera as planilhas no fim.

## Funcionalidades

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

## Destaques técnicos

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

## Para desenvolvedores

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
