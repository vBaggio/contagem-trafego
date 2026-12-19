# Changelog

As mudanças de cada versão, da mais nova para a mais antiga. O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e as versões seguem o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [Não lançado]

### Mudanças

- **Sem o painel _Primeiros passos_** no projeto.
- **O zip não traz mais a pasta `dados` vazia**: o programa cria a pasta na primeira vez que abre.
- **README reescrito para quem não é técnico**: o que o programa faz, um passo a passo curto de instalação e, separada, a parte para desenvolvedores.

## [0.2.1] - 2026-12-18

### Mudanças

- **Menu da pessoa no topo.** O nome abre um menu com a troca de tema e a troca de pessoa; o botão da rede continua ao lado.
- **Zip com nome fixo na Release** (`ContagemDeTrafego-Windows.zip`), com link direto no README que sempre baixa a versão mais nova.
- **README com o passo a passo da instalação**, com prints: baixar, extrair, abrir e sair pela bandeja.
- **Período da contagem ao criar o projeto.** Depois de escolher a pasta, a janela _Novo projeto_ mostra o período (começa e termina com os vídeos, num horário ou após uma duração) com a prévia das faixas. O campo Observações saiu da criação e continua em Configurações.
- **Período na aba Vídeos.** Data, começo, fim e faixas passam de Configurações para a aba _Vídeos_, junto dos vídeos; fuso e horário gravado nos arquivos ficam em _Ajustes de horário_. A Visão ganhou o link _alterar_ no indicador do período.
- **Menos texto explicando o óbvio** nas telas (pasta dos vídeos, contagens, origens e destinos, configurações); as dicas que sobraram aparecem ao passar o mouse.
- **Contagens:** a coluna do número de itens agora se chama _Itens_, e trecho e pessoa não quebram de linha. As mensagens da atividade chamam de _itens_ o que foi contado.
- **Janela de escolher pasta mais rápida.** Na versão em zip, o próprio `Contagem.exe` abre a janela, sem passar pelo PowerShell, e o botão muda para _Abrindo a janela…_ assim que é clicado.

### Correções

- A primeira execução não faz mais cópia de segurança do banco recém-criado e vazio.
- Ícones dos botões do topo centralizados.

## [0.2.0] - 2026-12-18

Primeira versão para distribuir: um zip portátil para Windows, sem instalar nada.

### Novidades

- **Versão portátil em zip.** Basta descompactar e abrir o `Contagem.exe`: o Node, o servidor e os dados ficam na mesma pasta.
- **Ícone na bandeja.**
  - Sobe o servidor escondido e abre o navegador sozinho.
  - No menu: abrir, copiar o endereço da rede, pasta dos dados, cópia de segurança e log.
  - Abrir o programa de novo só traz a página de volta.
- **Endereço da rede na barra do topo**, com botão para copiar e enviar aos colegas.
- **Tema claro ou escuro** por um botão no topo. Sem escolha, segue o tema do sistema.
- **Cópia de segurança do banco**:
  - automática ao iniciar, se a última tiver mais de 24 h;
  - pelo menu, a qualquer hora;
  - guarda as 20 mais recentes.
- **Pasta dos vídeos escolhida pela janela do Windows**, com os vídeos lidos sem depender do `ffprobe`.
- **Aba Resultados no projeto.**
  - Volume por faixa de horário, hora pico, fator de hora pico (FHP), por movimento, composição por categoria e origem × destino, sem abrir o Excel.
  - Filtros por tipo (veículos ou pedestres), movimento ou origem, categoria, horário e motos no total; ficam no endereço da página, então o link leva a mesma visão.
  - Filtros por quem contou, vídeo e itens estimados (incluir ou tirar), calculados no servidor ao abrir a aba ou mudar um filtro (botão **Atualizar**, sem atualização automática).
  - Seção **Conferência**: pontos de atenção (faixa bem abaixo das vizinhas, mais de 3 % de estimados num movimento, vídeo marcado com problema e o que já foi recontado) e tabelas por pessoa e por vídeo.
  - Botão **Excel com estes filtros** e aba **Hora pico** em todo Excel (faixas da hora, FHP e volume por aproximação e por movimento); o Excel filtrado traz o bloco "Filtros aplicados" e "filtrada" no nome do arquivo.
  - Botão **Imprimir**, que também serve para salvar em PDF.
- **Excluir projeto.**
- **Alterar uma contagem já salva aparece nas atividades do projeto**, uma vez por janela.
- **Exclusões registradas.** Excluir uma origem ou um movimento aparece nas atividades com quem excluiu e quanto foi apagado (por exemplo "2 contagens, 120 itens"). Excluir um projeto fica no log do servidor.
- **Selo "sem conexão" no topo** quando a visão geral ou o projeto não conseguem falar com o servidor; some sozinho quando ele volta.

### Mudanças

- **Salvar a contagem de outra pessoa pede confirmação**, como já acontecia ao descartar. Não é possível enquanto ela estiver com a contagem aberta. As regras estão no [ADR 0008](docs/decisoes/0008-regras-de-colaboracao.md).
- **Página que não consegue carregar mostra o motivo**, com "Tentar de novo", em vez de uma tela quebrada.
- **Erros internos não mostram mais detalhes técnicos** para quem está usando. Eles ficam no log.
- **Falha de rede explicada em português**, em vez de "Failed to fetch".
- **O servidor só responde pelos endereços da rede local** e recusa pedidos que alteram dados vindos de outros sites. Abrir por um endereço desconhecido mostra como abrir o programa. Ver [SECURITY.md](SECURITY.md).

### Correções

- O programa não fica "pendurado" quando a porta já está em uso.
- Um item com identificador já usado em outra contagem não some mais em silêncio: o servidor recusa e avisa.
- Pedidos que demoram demais deixam de esperar para sempre.
- O navegador avisa antes de fechar a página com itens ainda não enviados.
- Um item recém-contado ou desfeito não volta mais a aparecer (nem some) por causa de uma atualização da tela que chegou atrasada.
- Salvar logo depois de contar não falha mais com "Verifique a conexão" enquanto o último item ainda está a caminho do servidor.
- Ler a pasta de vídeos grava tudo ou nada: uma falha no meio não deixa metade dos vídeos cadastrados.

### Por dentro

- **Servidor reorganizado:**
  - módulos por funcionalidade;
  - regras de negócio puras em `src/domain`;
  - validação com Zod;
  - migrações versionadas e testadas;
  - cada caso de uso numa transação.
- **Front dividido em módulos sem etapa de build**, com componentes compartilhados e acessibilidade básica.
- **Testes de unidade e de API (Node) e CI no GitHub Actions**: lint, formatação, tipos e testes.
- **Regras de arquitetura no lint**: domínio puro, migrações congeladas e rotas sem acesso a repositório.
- **Funções curtas e com uma tarefa**: o relatório, os resultados, o Excel, o período e o teclado da contagem foram divididos em etapas com nome; o lint barra função com complexidade acima de 15 ou mais de 80 linhas.
- **Zip reproduzível e testado**: versão exata do Node no `.node-version`, e um teste de fumaça sobe o servidor de dentro do pacote antes de publicar.
- **Documentação nova:** arquitetura, convenções e decisões registradas em ADRs.

## [0.1.0] - 2026-11-08

Versão usada no TCC: contagem por movimento (origem → destino) em vídeos de drone e celular, com várias pessoas contando ao mesmo tempo pela rede local.

[Não lançado]: https://github.com/vBaggio/contagem-trafego/compare/v0.2.1...HEAD
[0.2.1]: https://github.com/vBaggio/contagem-trafego/releases/tag/v0.2.1
[0.2.0]: https://github.com/vBaggio/contagem-trafego/releases/tag/v0.2.0
