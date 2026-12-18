# 0008. Regras de colaboração nas contagens

Status: aceita · Data: 2026-12-17

## Contexto

O programa roda numa rede local de confiança, sem login ([ADR 0005](0005-servidor-local-com-navegador-em-vez-de-app-desktop.md)). A pessoa se identifica pelo nome e o cabeçalho `X-Pessoa` é um número que qualquer um poderia forjar. Restrições "de segurança" no servidor não protegeriam contra quem quer burlá-las; servem para **evitar acidentes** e manter a regra coerente. Cada item contado grava `pessoa_id` e o IP de quem contou, o que deixa o rastro de auditoria.

Até aqui as regras de quem pode fazer o quê numa contagem estavam implícitas no código e em testes marcados como "comportamento atual". Este ADR as registra.

## Decisão

- **Revisar e corrigir a contagem de outra pessoa é funcionalidade.** Qualquer pessoa pode abrir a contagem de outra para revisar: contar, desfazer, cobrir, apagar trecho e reiniciar. Cada item guarda quem o contou, e abrir para revisar gera o evento "abriu para revisar" (uma vez por janela).
- **Uma janela por vez.** Enquanto a janela de alguém está com a contagem aberta (sinal nos últimos 30 s), outra pessoa não consegue abri-la nem contar nela. A mesma pessoa só troca de janela confirmando.
- **O código da janela é o token de edição.** Contar, cobrir, reiniciar e apagar trecho exigem que o pedido traga a janela que está com a sessão aberta. O código nunca é devolvido a outra pessoa e é gerado no navegador com `crypto.getRandomValues`. Limites: quem consegue ler o tráfego da rede ou forjar o cabeçalho de pessoa não é barrado, o que é coerente com o modelo de ameaça (rede confiável).
- **Contagem salva continua aceitando itens**, porque é o caminho da revisão depois de salvar. Não existe status "reaberta". Para os totais não mudarem sem rastro, a primeira alteração de cada janela (item, desfazer, cobertura ou apagar trecho) registra o evento "alterou a contagem salva #N…". A marca fica na linha de presença da janela (coluna `alteracao_avisada`, migração 0003), então some quando a janela sai. O `reiniciar` não gera esse evento porque já registra o seu ("reiniciou…"). A marca vale por pessoa e sessão: um desfazer feito sem a contagem aberta não gera evento.
- **O identificador do item é único no banco inteiro.** Reenviar o mesmo id na mesma sessão é aceito como repetição (idempotência da fila de envio do navegador). Um id que já existe em **outra** sessão responde `409 Conflict`: a resposta antiga ("repetida") fazia o item sumir em silêncio.
- **Salvar e descartar a contagem de outra pessoa seguem a mesma regra** (`conferirAcaoDeOutraPessoa`, em `src/domain/presenca.js`): recusa se **outra pessoa** está com a contagem aberta agora, e senão exige confirmação (`confirmar_de_outra_pessoa`, erro 409 com `de_outra_pessoa: true`). A janela de quem está agindo não bloqueia, para que o revisor possa salvar ou descartar pela própria tela de contagem. Salvar a própria contagem não tem condição. A reserva de horário não precisa de nova checagem: ela é garantida ao criar a contagem e ao mudar o trecho.

## Consequências

- O comportamento deixa de ser acidental: cada regra tem teste de API com o nome da regra.
- Um clique acidental na lista do projeto não "fecha" nem descarta o rascunho de um colega que está contando.
- Quem corrige uma contagem salva deixa rastro no feed de atividade, sem uma linha por item.
- O front precisa mandar `confirmar_de_outra_pessoa` ao salvar e ao descartar contagens de outra pessoa.
- Como não há autenticação, nada disso impede uma pessoa mal-intencionada na rede; só evita acidentes e documenta a intenção.

## Alternativas consideradas

- **Só o dono conta.** Impediria a revisão por colegas, que é um uso real (conferir e corrigir depois).
- **Autenticação com senha ou token por pessoa.** Fora do modelo de ameaça (LAN de colegas); ver ADR 0005.
- **Status "reaberta" para contagens salvas editadas.** Mais um estado para os totais, o relatório e a tela tratarem; o evento no feed dá o rastro necessário.
- **Evento a cada item alterado.** Encheria o feed; um por janela resume o suficiente.
