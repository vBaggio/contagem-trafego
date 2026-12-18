# 0005. Servidor local com navegador em vez de app desktop

Status: aceita · Data: 2026-12-17

## Contexto

Várias pessoas contam ao mesmo tempo os mesmos vídeos, que são grandes (drone em 4K, vários celulares) e ficam no computador de quem fez o levantamento. As contagens precisam ser reunidas num só lugar, sem planilhas para juntar depois. Os usuários são professores e estudantes, em Windows, na rede local de uma sala ou laboratório, sem conta em serviço nenhum.

## Decisão

Adotar o modelo da interface web do qBittorrent: **um servidor roda no computador de quem tem os vídeos** e os demais acessam pelo navegador, pelo endereço mostrado na janela (`http://<ip>:8080`). O servidor lê os vídeos de uma pasta local e os transmite pela rede, e guarda tudo num único SQLite. Quem está no computador do servidor também ganha o botão _Escolher pasta…_ (janela nativa do Windows); os outros digitam o caminho. A identificação é só o nome da pessoa: o programa é feito para a rede local, sem senhas.

## Consequências

- Ninguém copia vídeos: o servidor os transmite. Todos veem a mesma coisa em tempo real, e o programa evita contagem em dobro porque há um só lugar com o estado.
- Os computadores que contam só precisam de um navegador (Chrome ou Edge).
- O computador do servidor precisa ficar ligado e com a janela aberta durante a contagem, e o Windows pede permissão de rede na primeira vez.
- Não há autenticação nem criptografia: o uso é restrito à rede local confiável, e o programa não deve ser exposto à internet.
- Quem está na rede e se identificou com um nome pode pedir a lista de vídeos (`.mov`, `.mp4`) de **qualquer pasta** do computador servidor (`/api/pasta/previa`), cadastrá-los num projeto (`ler-pasta`) e assisti-los pela rede. Só vídeos são listados e servidos, e sempre pelo id gravado no banco, nunca por um caminho enviado no pedido. Já o seletor de pasta do Windows e a cópia de segurança só respondem ao próprio computador.
- Um servidor local é alcançável também pelos sites que a pessoa abre no navegador. Para isso o servidor recusa `Host` que não seja local (localhost, IP, nome sem ponto ou `.local`), o que barra DNS rebinding, recusa pedidos que alteram dados com `Origin` de outro site e manda uma Content-Security-Policy restrita (scripts e recursos só do próprio servidor), além de `nosniff` e `Referrer-Policy`. Pedidos sem `Origin` (o lançador, ferramentas de linha de comando) passam.
- Só um computador por vez deve ter a "verdade": dois servidores com cópias do banco não se juntam depois.

## Alternativas consideradas

- **Aplicativo desktop (Electron)**: instala como programa e pode abrir arquivos direto, mas cada pessoa teria uma cópia do banco e dos vídeos, e a colaboração em tempo real exigiria de qualquer modo um servidor. Também empacota um Chromium por cópia.
- **Nuvem**: acesso de qualquer lugar e backup, mas exigiria enviar vídeos de vários GB, ter conta, hospedagem e custo, e depender de internet no campo e na universidade.
- **Planilhas compartilhadas**: sem vídeo integrado, sem controle de sobreposição e com junção manual no fim.
