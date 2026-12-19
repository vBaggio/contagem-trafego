# 0007. Lançador na bandeja em C# e distribuição só em zip portátil

Status: aceita · Data: 2026-12-17

## Contexto

O [ADR 0005](0005-servidor-local-com-navegador-em-vez-de-app-desktop.md) escolheu um servidor local acessado por navegador. Até aqui ele rodava por `iniciar.bat`: uma janela de console que precisa ficar aberta e sem ícone. Os usuários (professores e estudantes, só Windows) precisam de algo parecido com o qBittorrent: abrir o programa, ver um ícone perto do relógio, clicar para abrir a página e copiar o endereço que os colegas usam, sem instalar Node.js.

## Decisão

- **Lançador** (`launcher/*.cs`): um aplicativo WinForms em C# que só tem o ícone da bandeja. Sobe o `node.exe` escondido, espera o servidor responder, abre o navegador e oferece o menu (abrir, copiar endereço, pasta dos dados, cópia de segurança, log, sair). É compilado com o `csc.exe` do **.NET Framework 4.x que já vem no Windows**, sem SDK e sem instalar nada (por isso só C# 5).
- **Encerramento limpo pelo stdin**: o lançador abre o servidor com `--parar-com-stdin` e fecha o stdin para pedir a saída. No Windows não há `SIGTERM` entre processos, e matar o `node.exe` deixaria o WAL do SQLite sem descarregar.
- **Distribuição só em zip portátil**: uma pasta com `Contagem.exe`, `LEIA-ME.txt` e `app\` (Node.js, servidor e bibliotecas). A pessoa descompacta e abre o exe. Os dados ficam sempre em `dados\`, ao lado do exe, criada na primeira execução; o lançador recusa rodar de dentro do zip ou de pasta sem permissão de gravação.
- **Atualizar** é copiar a pasta `dados\` da versão antiga para a nova, com o programa fechado.
- O workflow de release gera o zip e o publica no GitHub Releases ao criar uma tag `v*`. O `node.exe` vem do site oficial, com o SHA-256 conferido.

## Consequências

- Quem usa não precisa de Node.js nem de administrador, e nada fica espalhado pelo sistema: apagar a pasta remove o programa.
- O lançador tem poucos KB e nenhuma dependência de execução.
- O Windows pergunta sobre o firewall na primeira vez que o `node.exe` abre a porta (permitir em redes privadas), e o SmartScreen avisa porque o exe não é assinado ("Mais informações" → "Executar assim mesmo"). O `LEIA-ME.txt` e o balão inicial explicam.
- Sem atalhos nem "iniciar com o Windows" automáticos: a pessoa cria o atalho se quiser.
- O Node.js (~80 MB) vai dentro de cada zip; atualizar o Node exige um novo release.
- O código C# precisa se limitar ao C# 5 enquanto o compilador for o do Framework.

## Alternativas consideradas

- **Instalador (Inno Setup)**: foi implementado e descartado. O zip é mais simples de manter e de explicar; o instalador só acrescentaria a regra de firewall automática (que também exige administrador), atalhos e a desinstalação, e ainda exigiria cuidar de dados fora da pasta do programa. No zip, atualizar é copiar `dados\`.
- **Electron**: ícone, janela e instalador prontos, mas traz um Chromium inteiro (100 MB ou mais) para o que já é feito pelo navegador do usuário.
- **Node SEA (executável único)**: embute o Node e o código num `.exe`, mas não tem bandeja, e módulos nativos e arquivos estáticos complicam o empacotamento.
- **PowerShell + `NotifyIcon`**: sem compilar nada, mas o ícone depende de um processo PowerShell escondido, o antivírus costuma reclamar de scripts assim e o ícone do arquivo não é personalizável.
- **Go**: bom resultado (um exe pequeno), mas exige instalar a toolchain e uma biblioteca de bandeja, contra um compilador que o Windows já tem.
