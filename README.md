# Contagem de Tráfego

Programa para contar veículos e pedestres **por movimento (origem → destino)** a partir de vídeos (drone, celular), com várias pessoas contando ao mesmo tempo na rede local.

## Como rodar

1. Dê dois cliques em **`iniciar.bat`** (na primeira vez ele instala as dependências).
2. A janela mostra os endereços, por exemplo:
   - neste computador: `http://localhost:8080`
   - na rede local: `http://192.168.15.28:8080` ← mande este para quem vai contar junto
3. Deixe a janela aberta enquanto estiverem contando. Para parar: `Ctrl+C`.

Na primeira vez, o Windows pode perguntar se o **Node.js** pode usar a rede: permita em **redes privadas**. Sem isso, os outros computadores não conseguem acessar.

Requisitos: nenhum para instalar se a pasta `runtime` vier junto (ela traz o Node.js). Sem ela: Node.js 22.13 ou mais novo instalado. Use Chrome ou Edge.

Opções: `iniciar.bat --porta=8081` muda a porta; `--banco=D:\outro.db` usa outro arquivo de banco.

## Como funciona

- **Projeto**: um levantamento (local + dia). Na página inicial aparece o andamento de todos.
- **Vídeos**: ficam numa pasta **deste computador**. Ao criar o projeto, clique em *Escolher pasta…* (ou cole o caminho): o programa mostra os vídeos encontrados e, ao criar, já lê todos e abre a linha do tempo das câmeras. Depois, a aba *Vídeos* do projeto permite ler a pasta de novo ou trocar de pasta. O botão *Escolher pasta…* só aparece no computador onde o programa está rodando; nos outros, cole o caminho. O servidor lê o horário de início de cada arquivo e transmite os vídeos pela rede, então ninguém precisa copiar nada.
  - Ordem do horário de início: **ajuste à mão** → **data e hora no nome do arquivo** (celulares: `20261016_163831.mp4` = início às 16:38:31) → **horário gravado no arquivo**. Drones DJI gravam a **hora local** no arquivo, mesmo marcada como UTC; celulares Samsung gravam o horário do **fim** da gravação, por isso o nome vale mais. Dá para mudar vídeo a vídeo ou ajustar o início à mão (por exemplo, para alinhar câmeras).
- **Período da contagem** (Configurações do projeto): data, início (com o 1º vídeo ou num horário) e fim (com o último vídeo, após uma duração — ex.: 60 min — ou num horário). Só dá para contar dentro dele, mesmo que o vídeo continue; o que estiver fora não entra nos totais nem no Excel. As faixas podem começar no início do período (16:37:26, 16:52:26…) ou nas horas cheias (16:45, 17:00…).
- **Origens e destinos**: cada origem (aproximação, acesso, calçada) tem de 0 a N destinos. Cada par **origem → destino** é um **movimento** e é contado separadamente. O tipo (veículos ou pedestres e ciclistas) é definido na origem.
- **Contagem**: em *Nova contagem*, escolha o movimento, o vídeo e o trecho. Se nada do vídeo foi contado, ele vem inteiro. Se o vídeo cobre um horário já contado (por exemplo, o celular cobrindo o período do drone), aparecem os **trechos que faltam** nesse vídeo: cada trecho é uma contagem separada, e no fim de um o programa oferece *Salvar e contar o próximo buraco*. O player fica só no trecho escolhido, com 10 s de margem de cada lado para ver quem está chegando, sem contar na margem.
- **Vídeo com problema**: na aba *Vídeos*, marque **⚠ Com problema** o vídeo que não dá para assistir direito. Ao escolher outro vídeo que cobre o mesmo horário, o que foi contado no vídeo com problema aparece como sugestão para **recontar e substituir**. Cada contagem começa **em andamento** (rascunho); no fim você **salva** ou **descarta**. Só as contagens salvas entram nos totais e no Excel. Cada item contado guarda quem contou e o segundo exato do vídeo.

### Regras contra contagem em dobro

O horário é conferido no **relógio** e não por vídeo, então vale também entre vídeos que se sobrepõem (drone × celular):

- Uma contagem em andamento **reserva** aquele horário daquele movimento: ninguém começa outra que se sobreponha, nem por outro vídeo.
- No modo **Contar só o que falta**, o que já foi contado e salvo fica bloqueado e o vídeo pula esses pedaços.
- No modo **Recontar e substituir**, você conta o trecho de novo. **Ao salvar**, o que existia naquele horário é trocado pela sua contagem; se você descartar, nada muda.
- Só quem começou a contagem pode contar nela. Os outros podem abrir para ver (revisar).
- Desfeitos, descartes e substituições não apagam nada: os itens ficam marcados no banco, com quem fez e por quê.

### Teclas na tela de contagem

| Veículos | | Pedestres e ciclistas | |
|---|---|---|---|
| Espaço | Leves | Espaço / Z / X / C | Adulto / PNE / Idoso / Criança |
| Z / X / C | Caminhão / Ônibus / Carreta | V / B / N / M | Ciclista montado / empurrando / esporte / trabalhador |
| M | Motos | | |

`K` ou `Enter` play/pausa · `←` `→` 5 s (com Shift, 1 s) · `,` `.` quadro a quadro · `↑` `↓` velocidade · `Backspace` desfaz a sua última contagem.

## Excel

Botão **Exportar Excel** no projeto. Abas geradas:

- **Resumo**: um movimento por linha.
- **Origem x destino**: a matriz O/D.
- **Matriz**: total de cada movimento por faixa de horário.
- **Vídeos**: horários de cada arquivo.
- **Por pessoa**: o que cada pessoa contou.
- **Uma aba por movimento**: faixas de horário com início e fim reais, vídeo, quem contou e cada categoria.

O tamanho da faixa (15 min por padrão) fica em *Configurações* do projeto.

## Dados e cópia de segurança

Tudo fica em `dados/contagem.db` (SQLite). Para fazer uma cópia de segurança, **pare o servidor** e copie a pasta `dados` inteira.

## Levar para outro computador (versão portátil)

A pasta do programa já leva tudo o que precisa: a pasta `runtime` tem o **Node.js** (`node.exe`) e a pasta `node_modules` tem as bibliotecas. No outro computador **não é preciso instalar nada nem ter internet**.

1. **Pare o servidor** (`Ctrl+C`) e copie a pasta do programa **inteira**: `runtime`, `node_modules`, `dados` e o resto. São uns 150 MB.
2. Copie os vídeos para qualquer pasta da nova máquina, sem renomear os arquivos.
3. Dê dois cliques no `iniciar.bat`. Na primeira vez, o Windows pergunta se o `node.exe` pode usar a rede: permita em **redes privadas**.
4. No projeto, aba *Vídeos*, escolha a pasta nova e clique em *Ler vídeos da pasta*. Os vídeos são reconhecidos pelo **nome e tamanho do arquivo**, e as contagens já feitas continuam ligadas a eles.

Se a pasta `runtime` não estiver lá, o `iniciar.bat` usa o Node.js instalado no computador.

Use o programa em um computador por vez: dois servidores com cópias do banco não se juntam depois.

## Estrutura

```
server.js                servidor: opções, banco e porta
migrations/              esquema do banco, versionado (user_version)
src/app.js               monta o Express: repositórios → serviços → rotas
src/config.js            constantes de infraestrutura e limites dos textos (LIMITES)
src/domain/              regras puras (sem banco, HTTP ou relógio), com testes em test/unit/domain
  faixas, categorias, rotulos   também servidos ao navegador em /domain/*.js (não importam nada do Node)
  intervalo, contagem, substituicao, presenca, periodo, progresso, exportacao, relatorio
src/http/                validate (Zod), campos dos schemas, erros e middlewares
src/lib/                 MP4, arquivos de vídeo, janela de pasta do Windows, rede
src/modules/<recurso>/   *.routes.js, *.schemas.js (Zod), *.service.js e *.repository.js
src/types.js             tipos (JSDoc) das linhas do banco e do domínio; `npm run typecheck`
public/                  páginas (visão geral, projeto, contagem)
test/                    api (app real, banco em memória) e unit
legado/                  versão antiga em HTML único
```
