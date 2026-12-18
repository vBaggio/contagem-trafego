# Segurança

## Como reportar

Abra uma _issue_ privada de segurança em <https://github.com/vBaggio/contagem-trafego/security/advisories/new>, ou, se não for possível, uma issue comum sem os detalhes sensíveis. Descreva o que acontece, como reproduzir e a versão (`GET /api/servidor` devolve `versao`).

## Modelo de ameaça (resumido)

O programa foi feito para uma **rede local de confiança** (uma sala, um laboratório), sem internet no meio:

- **Não há autenticação nem HTTPS.** A pessoa se identifica só pelo nome, e o número que a identifica nos pedidos pode ser forjado por quem está na rede. Isso serve para saber quem fez cada coisa e evitar acidentes, não para impedir quem quer burlar.
- Quem está na rede pode ver os vídeos de qualquer pasta do computador servidor (só `.mov` e `.mp4`), cadastrar contagens e editar as de outras pessoas, como o ADR 0008 descreve.
- Algumas ações só respondem ao próprio computador do servidor: escolher pasta e cópia de segurança.
- **Sites abertos no navegador de quem usa não alcançam o servidor.** O servidor só responde a endereços locais (localhost, IP, nome do computador ou `.local`), o que barra um domínio de fora apontado para ele (DNS rebinding). Pedidos que alteram dados vindos de outra origem (`Origin` diferente do `Host`) são recusados. As páginas vão com `Content-Security-Policy` sem scripts nem recursos de fora, `X-Content-Type-Options: nosniff` e `Referrer-Policy: no-referrer`.
- **Exclusões ficam registradas.** Excluir origem ou movimento entra na atividade do projeto, e excluir um projeto vai para o log do servidor, com quem excluiu e quanto foi apagado.
- **Não exponha o programa à internet.** Se precisar de acesso remoto, use uma VPN.

Detalhes e justificativas: [ADR 0005](docs/decisoes/0005-servidor-local-com-navegador-em-vez-de-app-desktop.md) e [ADR 0008](docs/decisoes/0008-regras-de-colaboracao.md).
