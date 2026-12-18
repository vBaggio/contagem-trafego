# Changelog

As mudanças de cada versão, da mais nova para a mais antiga. O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e as versões seguem o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [0.2.0] - 2026-12-17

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
- **Excluir projeto.**
- **Alterar uma contagem já salva aparece nas atividades do projeto**, uma vez por janela.

### Mudanças

- **Salvar a contagem de outra pessoa pede confirmação**, como já acontecia ao descartar. Não é possível enquanto ela estiver com a contagem aberta. As regras estão no [ADR 0008](docs/decisoes/0008-regras-de-colaboracao.md).
- **Página que não consegue carregar mostra o motivo**, com "Tentar de novo", em vez de uma tela quebrada.
- **Erros internos não mostram mais detalhes técnicos** para quem está usando. Eles ficam no log.

### Correções

- O programa não fica "pendurado" quando a porta já está em uso.
- Um item com identificador já usado em outra contagem não some mais em silêncio: o servidor recusa e avisa.
- Pedidos que demoram demais deixam de esperar para sempre.
- O navegador avisa antes de fechar a página com itens ainda não enviados.

### Por dentro

- **Servidor reorganizado:**
  - módulos por funcionalidade;
  - regras de negócio puras em `src/domain`;
  - validação com Zod;
  - migrações versionadas e testadas;
  - cada caso de uso numa transação.
- **Front dividido em módulos sem etapa de build**, com componentes compartilhados e acessibilidade básica.
- **Testes de unidade e de API (Node) e CI no GitHub Actions**: lint, formatação, tipos e testes.
- **Documentação nova:** arquitetura, convenções e decisões registradas em ADRs.

## [0.1.0] - 2026-11-08

Versão usada no TCC: contagem por movimento (origem → destino) em vídeos de drone e celular, com várias pessoas contando ao mesmo tempo pela rede local.

[0.2.0]: https://github.com/vBaggio/contagem-trafego/releases/tag/v0.2.0
