# Manual de uso

Como instalar, usar e cuidar dos dados do programa. A visão geral está no [README](../README.md).

## Baixar e abrir (Windows)

1. Baixe o [`ContagemDeTrafego-Windows.zip`](https://github.com/vBaggio/contagem-trafego/releases/latest/download/ContagemDeTrafego-Windows.zip), que sempre traz a versão mais nova (na página [Releases](https://github.com/vBaggio/contagem-trafego/releases), é o arquivo da lista _Assets_).
2. **Descompacte a pasta inteira** (abra o zip e clique em _Extrair tudo_, no topo da janela) num lugar seu, como Documentos ou a Área de Trabalho. Não abra de dentro do zip.
3. Abra o **`Contagem.exe`**. O Windows pode mostrar o aviso do **SmartScreen** ("O Windows protegeu o computador"), porque o programa não é assinado: clique em **Mais informações** e depois em **Executar assim mesmo**.
4. Na primeira vez o Windows pergunta se o Node.js pode usar a rede: permita em **redes privadas**. Sem isso, os outros computadores não conseguem acessar.
5. Aparece um **ícone na bandeja** (perto do relógio; pode estar em "^", os ícones ocultos), o navegador abre na página inicial e um balão mostra o **endereço para a rede**, por exemplo `http://192.168.15.28:8080`. Mande esse endereço a quem vai contar junto. O endereço também fica no botão de rede, no topo da página.

Clique com o botão direito no ícone para: **Abrir no navegador** (ou duplo clique), **Copiar endereço para a rede**, **Abrir pasta dos dados**, **Fazer cópia de segurança agora**, **Ver registro (log)** e **Sair**. Deixe o programa rodando enquanto estiverem contando; ao escolher **Sair**, o servidor encerra com segurança.

Não precisa instalar nada, nem ter Node.js: tudo vem na pasta (`app`). Use Chrome ou Edge. Se a porta 8080 estiver ocupada, o programa usa a 8081 (até 8090) e o balão mostra o endereço certo.

## Dados e cópia de segurança

Tudo fica na pasta **`dados`**, ao lado do `Contagem.exe` (use **Abrir pasta dos dados** no ícone):

- `contagem.db`: o banco com projetos e contagens;
- `copias\`: cópias de segurança (`contagem-2026-10-17-153045.db`), as 20 mais recentes. O programa faz uma sozinho ao iniciar, se a última tem mais de 24 horas (menos na primeira vez, com o banco ainda vazio); **Fazer cópia de segurança agora** faz na hora;
- `logs\servidor.log`: o registro do servidor.

Para restaurar uma cópia, feche o programa (**Sair**), copie o arquivo da cópia por cima de `contagem.db` e abra de novo.

## Atualizar para uma versão nova

Feche o programa (**Sair**), descompacte a versão nova e **copie a pasta `dados` da versão antiga para dentro da nova**. Ao abrir, o programa atualiza o banco sozinho, se for preciso.

Se aparecer o aviso de que não dá para gravar em `dados`, mova a pasta para Documentos ou para a Área de Trabalho.

## Mudar de computador

Feche o programa e leve a pasta inteira (`dados` inclusive) ou apenas `dados/contagem.db`. No outro computador, copie os vídeos para qualquer pasta, abra o `Contagem.exe` e, na aba _Vídeos_ do projeto, escolha a pasta nova e clique em _Ler vídeos da pasta_: os vídeos são reconhecidos pelo **nome e tamanho do arquivo** e as contagens já feitas continuam ligadas a eles.

Use o programa em um computador por vez: dois bancos copiados não se juntam depois.

## Rodar pelo código (`iniciar.bat`)

Alternativa para desenvolvimento e para quem já usa a pasta do projeto: dê dois cliques em **`iniciar.bat`** (na primeira vez ele instala as dependências). A janela mostra os endereços (`http://localhost:8080` neste computador e `http://<ip>:8080` na rede) e deve ficar aberta; para parar: `Ctrl+C`. Os dados ficam em `dados/contagem.db`, na pasta do projeto; um `Contagem.exe` colocado nessa pasta usa os mesmos dados.

Requisitos: a pasta `runtime` traz o Node.js; sem ela é preciso ter o Node.js 24 ou mais novo instalado. Opções: `iniciar.bat --porta=8081` muda a porta; `--banco=D:\outro.db` usa outro arquivo de banco.

## Como funciona

- **Projeto**: um levantamento (local + dia). Na página inicial aparece o andamento de todos.
- **Vídeos**: ficam numa pasta **deste computador**. Ao criar o projeto, clique em _Escolher pasta…_ (ou cole o caminho): o programa mostra os vídeos encontrados e o **Período** da contagem (começa com o 1º vídeo ou num horário; termina com o último vídeo, após uma duração ou num horário). Ao criar, já lê todos os vídeos, grava o período e abre a aba _Vídeos_ na linha do tempo das câmeras. Depois, a aba _Vídeos_ do projeto permite ler a pasta de novo ou trocar de pasta. O botão _Escolher pasta…_ só aparece no computador onde o programa está rodando; nos outros, cole o caminho. O servidor lê o horário de início de cada arquivo e transmite os vídeos pela rede, então ninguém precisa copiar nada.
  - Ordem do horário de início: **ajuste à mão** → **data e hora no nome do arquivo** (celulares: `20261016_163831.mp4` = início às 16:38:31) → **horário gravado no arquivo**. Drones DJI gravam a **hora local** no arquivo, mesmo marcada como UTC; celulares Samsung gravam o horário do **fim** da gravação, por isso o nome vale mais. Dá para mudar vídeo a vídeo ou ajustar o início à mão (por exemplo, para alinhar câmeras). Detalhes em [ADR 0006](decisoes/0006-horario-dos-videos.md).
- **Período da contagem** (aba _Vídeos_ do projeto, cartão _Período da contagem_; também na criação do projeto): data, início (com o 1º vídeo ou num horário) e fim (com o último vídeo, após uma duração, por exemplo 60 min, ou num horário). Só dá para contar dentro dele, mesmo que o vídeo continue; o que estiver fora não entra nos totais nem no Excel. As faixas podem começar no início do período (16:37:26, 16:52:26…) ou nas horas cheias (16:45, 17:00…).
- **Origens e destinos**: cada origem (aproximação, acesso, calçada) tem de 0 a N destinos. Cada par **origem → destino** é um **movimento** e é contado separadamente. O tipo (veículos ou pedestres e ciclistas) é definido na origem.
- **Contagem**: em _Nova contagem_, escolha o movimento, o vídeo e o trecho. Se nada do vídeo foi contado, ele vem inteiro. Se o vídeo cobre um horário já contado (por exemplo, o celular cobrindo o período do drone), aparecem os **trechos que faltam** nesse vídeo: cada trecho é uma contagem separada, e no fim de um o programa oferece _Salvar e contar o próximo buraco_. O player fica só no trecho escolhido, com 10 s de margem de cada lado para ver quem está chegando, sem contar na margem.
- **Vídeo com problema**: na aba _Vídeos_, marque **⚠ Com problema** o vídeo que não dá para assistir direito. Ao escolher outro vídeo que cobre o mesmo horário, o que foi contado no vídeo com problema aparece como sugestão para **recontar e substituir**.
- **Salvar ou descartar**: cada contagem começa **em andamento** (rascunho); no fim você **salva** ou **descarta**. Só as contagens salvas entram nos totais e no Excel. Cada item contado guarda quem contou e o segundo exato do vídeo.

## Regras contra contagem em dobro

O horário é conferido no **relógio** e não por vídeo, então vale também entre vídeos que se sobrepõem (drone × celular):

- Uma contagem em andamento **reserva** aquele horário daquele movimento: ninguém começa outra que se sobreponha, nem por outro vídeo.
- No modo **Contar só o que falta**, o que já foi contado e salvo fica bloqueado e o vídeo pula esses pedaços.
- No modo **Recontar e substituir**, você conta o trecho de novo. **Ao salvar**, o que existia naquele horário é trocado pela sua contagem; se você descartar, nada muda.
- Uma janela por vez: enquanto alguém está com a contagem aberta, ninguém mais abre nem conta nela. Depois que a pessoa sai, qualquer um pode abri-la para **revisar e corrigir**; cada item guarda quem o contou, e alterar uma contagem já salva aparece nas atividades do projeto.
- Salvar ou descartar a contagem de outra pessoa pede confirmação (e não é possível enquanto ela está com a contagem aberta). Mais em [ADR 0008](decisoes/0008-regras-de-colaboracao.md).
- Desfeitos, descartes e substituições não apagam nada: os itens ficam marcados no banco, com quem fez e por quê.

## Teclas na tela de contagem

| Veículos  |                             | Pedestres e ciclistas |                                                       |
| --------- | --------------------------- | --------------------- | ----------------------------------------------------- |
| Espaço    | Leves                       | Espaço / Z / X / C    | Adulto / PNE / Idoso / Criança                        |
| Z / X / C | Caminhão / Ônibus / Carreta | V / B / N / M         | Ciclista montado / empurrando / esporte / trabalhador |
| M         | Motos                       |                       |                                                       |

`K` ou `Enter` play/pausa · `←` `→` 5 s (com Shift, 1 s) · `,` `.` quadro a quadro · `↑` `↓` velocidade · `Backspace` desfaz a sua última contagem.

## Resultados

A aba _Resultados_ do projeto mostra o que as contagens salvas produziram, sem abrir o Excel:

- **Filtros**: tipo (veículos ou pedestres e ciclistas, que nunca se somam), movimento ou origem inteira, categoria, horário (do início de uma faixa ao fim de outra) e _Motos no total_. Os filtros ficam no endereço da página: copie o link para ver a mesma tela em outro lugar.
- **Quem contou**, **Vídeo** e **Estimados** (incluir ou tirar os itens marcados como estimados) filtram os itens e os trechos assistidos antes de qualquer conta, então faixas, hora pico e origem × destino ficam coerentes. Tirar os estimados não tira o trecho assistido. A tela consulta o servidor ao abrir a aba e a cada filtro mudado; use **Atualizar** para ver contagens novas.
- **Total de veículos** = leves + pesados; as motos ficam de fora, a menos que _Motos no total_ esteja marcado.
- **Hora pico**: a maior soma em 60 min seguidos de faixas completas, sem buraco entre elas. Com menos de 1 h seguida, aparece "—" e o motivo. Se algum movimento ainda não foi todo contado, a tela avisa.
- **FHP** = volume da hora ÷ (4 × maior volume de 15 min). Só com faixas de 15 ou 5 min; com outros tamanhos (10, 30, 60 min), muda-se na aba _Vídeos_ (cartão _Período da contagem_).
- Gráfico por faixa, tabela por movimento (com subtotal por origem), composição, origem × destino e o detalhe da hora pico, com o FHP por origem.
- **Conferência** (no fim da aba): pontos de atenção e tabelas por pessoa (itens, tempo assistido e movimentos) e por vídeo (itens e horário). Avisos:
  - faixa cheia com menos de 60 % da média das duas vizinhas (só com média das vizinhas de 10 itens ou mais, e nunca em faixa parcial), com quem contou;
  - movimento com mais de 3 % de itens estimados (a partir de 20 itens);
  - vídeo marcado com problema, com o que já foi recontado dele.
- **Excel com estes filtros** baixa a planilha com os mesmos filtros (pessoa, vídeo, estimados e horário valem em todas as abas; tipo, movimento, categoria e motos valem na aba Hora pico).
- **Imprimir** abre a impressão do navegador, sem o topo e os controles; escolha _Salvar como PDF_ para gerar o arquivo.

## Excel

Botão **Exportar Excel** no projeto. Abas geradas:

- **Resumo**: um movimento por linha.
- **Hora pico**: as faixas da hora, o volume, o maior volume de 15 min, o FHP, e o volume e o FHP por aproximação e por movimento. Veículos e pedestres ficam em blocos separados. Sem hora pico (menos de 1 h seguida), uma linha explica o motivo.
- **Origem x destino**: a matriz O/D.
- **Matriz**: total de cada movimento por faixa de horário.
- **Vídeos**: horários de cada arquivo.
- **Por pessoa**: o que cada pessoa contou.
- **Uma aba por movimento**: faixas de horário com início e fim reais, vídeo, quem contou e cada categoria.

O botão **Excel com estes filtros** da aba _Resultados_ gera a mesma planilha com os filtros aplicados: a aba _Resumo_ ganha o bloco "Filtros aplicados" e o nome do arquivo termina em `_contagem_filtrada_` com a data.

O tamanho da faixa (15 min por padrão) fica na aba _Vídeos_ do projeto, no cartão _Período da contagem_.
