# Lançador (Contagem.exe)

Aplicativo WinForms que mostra o ícone na bandeja e sobe o servidor Node escondido. Código em `Program.cs` (entrada, instância única, erros globais), `Layout.cs` (pastas e arquivos), `ServerProcess.cs` (processo do node, log, encerramento) e `TrayApp.cs` (ícone, menu, balões), em **C# 5** (o `csc.exe` do .NET Framework 4.x que já vem no Windows não aceita mais que isso: sem `$"..."`, `=>` em membros, `?.` e `nameof`).

Compilar (não precisa instalar nada):

```powershell
powershell -File launcher\build.ps1                       # gera build\Contagem.exe
powershell -File launcher\build.ps1 -Saida D:\x\Contagem.exe
```

O ícone vem de `assets/icone.ico` (refaça com `node scripts/make-icon.mjs`).

## Onde procura as coisas

| Item                  | Procura em                                                                          |
| --------------------- | ----------------------------------------------------------------------------------- |
| `node.exe`            | `<pasta do exe>\app\runtime\node.exe` (zip), `<pasta do exe>\runtime\node.exe` (dev), `node.exe` do PATH |
| `server.js`           | `<pasta do exe>\app\server.js` (zip), senão `<pasta do exe>\server.js` (dev)       |
| Dados                 | sempre `<pasta do exe>\dados\` (`contagem.db`, `copias\`, `logs\servidor.log`) |

Recusa abrir (mensagem em português) se o exe está dentro de um zip ou de %TEMP%, se os arquivos do programa não estão, ou se `dados\` não aceita gravação.

## Como funciona

- Instância única (mutex `ContagemDeTrafego.Bandeja`); uma segunda execução sinaliza a primeira (evento nomeado `ContagemDeTrafego.AbrirNavegador`), que abre o navegador na porta certa, ou assim que o servidor ficar pronto.
- Porta 8080, ou a primeira livre até 8090. Inicia `node --disable-warning=ExperimentalWarning server.js --porta=N --banco=... --parar-com-stdin`.
- **Sair** (e logoff/desligamento) fecha o stdin do servidor, que encerra limpo; passando de 5 s, o processo é finalizado.
- Chama `GET /api/servidor` (espera o servidor subir e lê os endereços da rede) e `POST /api/sistema/copia-de-seguranca` (menu e cópia automática de 24 em 24 h ao iniciar; não na primeira execução, quando o banco acabou de ser criado).
