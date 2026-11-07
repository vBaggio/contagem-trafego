# Contagem de Tráfego

Programa para contar veículos e pedestres **por movimento (origem → destino)** a partir de vídeos (drone, celular), com várias pessoas contando ao mesmo tempo na rede local.

## Como rodar

1. Dê dois cliques em **`iniciar.bat`** (na primeira vez ele instala as dependências).
2. A janela mostra os endereços, por exemplo:
   - neste computador: `http://localhost:3000`
   - na rede local: `http://192.168.15.28:3000` ← mande este para quem vai contar junto
3. Deixe a janela aberta enquanto estiverem contando. Para parar: `Ctrl+C`.

Na primeira vez, o Windows pode perguntar se o **Node.js** pode usar a rede: permita em **redes privadas**. Sem isso, os outros computadores não conseguem acessar.

Requisitos: Node.js 22.13 ou mais novo e FFmpeg (`ffprobe`) instalado, para ler duração e horário dos vídeos. Use Chrome ou Edge.

Opções: `iniciar.bat --porta=8080` muda a porta; `--banco=D:\outro.db` usa outro arquivo de banco.

## Como funciona

- **Projeto**: um levantamento (local + dia). Na página inicial aparece o andamento de todos.
- **Vídeos**: ficam numa pasta **deste computador**. Na aba *Vídeos* do projeto, informe a pasta e clique em *Ler vídeos da pasta*. O servidor lê o horário de início de cada arquivo e transmite os vídeos pela rede, então ninguém precisa copiar nada.
  - Drones costumam gravar o horário em **UTC**; celulares, na **hora local**. Quando o nome do arquivo tem data e hora (celular), o programa descobre sozinho. Dá para mudar vídeo a vídeo ou ajustar o início à mão (por exemplo, para alinhar câmeras).
- **Origens e destinos**: cada origem (aproximação, acesso, calçada) tem de 0 a N destinos. Cada par **origem → destino** é um **movimento** e é contado separadamente. O tipo (veículos ou pedestres e ciclistas) é definido na origem.
- **Contagem**: em *Nova contagem*, escolha o movimento, o vídeo e o trecho. O programa sugere o trecho livre e mostra o que já foi contado. Cada contagem começa **em andamento** (rascunho); no fim você **salva** ou **descarta**. Só as contagens salvas entram nos totais e no Excel. Cada item contado guarda quem contou e o segundo exato do vídeo.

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

## Estrutura

```
server.js              servidor (Express): páginas, API e transmissão dos vídeos
src/db.js              esquema do banco (SQLite, módulo node:sqlite)
src/ocupacao.js        o que já está contado/reservado em cada movimento (relógio)
src/relatorio.js       totais, faixas e matrizes a partir das contagens salvas
src/exportar.js        planilha Excel (exceljs)
src/videos.js          leitura dos vídeos com ffprobe
public/                páginas (visão geral, projeto, contagem)
public/js/faixas.js    regras de horário e faixas (usadas no navegador e no servidor)
public/js/categorias.js categorias e teclas
legado/                versão antiga em HTML único
```
