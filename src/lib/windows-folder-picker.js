// Janela "Selecionar pasta" do próprio Windows, aberta no computador do servidor.
//
// O navegador não pode devolver o caminho de uma pasta (só o conteúdo de arquivos),
// então quem abre a janela é o servidor, com a caixa de diálogo moderna do Windows
// (IFileOpenDialog em modo pasta). Na versão em zip, o lançador já compilado faz isso
// (`Contagem.exe --escolher-pasta`, caminho em CONTAGEM_SELETOR_PASTA) e a janela abre na
// hora; rodando pelo código, um PowerShell compila o mesmo C# a cada vez (alguns segundos).
// Só faz sentido para quem usa o navegador no computador do servidor; pela rede, digita-se o caminho.
import { execFile } from 'node:child_process';
import fs from 'node:fs';

const CSHARP = String.raw`
using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;

[ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")] class DialogoAbrir {}

[ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IFileOpenDialog {
  [PreserveSig] int Show(IntPtr dono);
  void SetFileTypes(uint n, IntPtr tipos); void SetFileTypeIndex(uint i); void GetFileTypeIndex(out uint i);
  void Advise(IntPtr e, out uint c); void Unadvise(uint c);
  void SetOptions(uint opcoes); void GetOptions(out uint opcoes);
  void SetDefaultFolder(IShellItem item); void SetFolder(IShellItem item);
  void GetFolder(out IShellItem item); void GetCurrentSelection(out IShellItem item);
  void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string n); void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string n);
  void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string t); void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string t);
  void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string t); void GetResult(out IShellItem item);
}

[ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IShellItem {
  void BindToHandler(IntPtr pbc, ref Guid bhid, ref Guid riid, out IntPtr ppv);
  void GetParent(out IShellItem item);
  void GetDisplayName(uint sigdn, [MarshalAs(UnmanagedType.LPWStr)] out string nome);
}

public static class SeletorPasta {
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void SHCreateItemFromParsingName(string caminho, IntPtr pbc, ref Guid riid, out IShellItem item);

  public static string Escolher(string titulo, string inicial) {
    // Janela invisível sempre por cima: faz a caixa de diálogo aparecer na frente do navegador
    var dono = new Form { TopMost = true, ShowInTaskbar = false, FormBorderStyle = FormBorderStyle.None,
      StartPosition = FormStartPosition.CenterScreen, Size = new System.Drawing.Size(1, 1), Opacity = 0 };
    dono.Show();
    dono.Activate();
    try {
      var d = (IFileOpenDialog)new DialogoAbrir();
      uint opcoes; d.GetOptions(out opcoes);
      d.SetOptions(opcoes | 0x20 | 0x40 | 0x800);   // escolher pasta, só do disco, pasta precisa existir
      d.SetTitle(titulo);
      d.SetOkButtonLabel("Usar esta pasta");
      if (!string.IsNullOrEmpty(inicial) && System.IO.Directory.Exists(inicial)) {
        try { var g = typeof(IShellItem).GUID; IShellItem item; SHCreateItemFromParsingName(inicial, IntPtr.Zero, ref g, out item); d.SetFolder(item); } catch { }
      }
      if (d.Show(dono.Handle) != 0) return "";       // cancelou
      IShellItem r; d.GetResult(out r);
      string caminho; r.GetDisplayName(0x80058000, out caminho);   // caminho no disco
      return caminho;
    } finally { dono.Close(); }
  }
}`;

const SCRIPT = `
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
${CSHARP}
'@
[SeletorPasta]::Escolher($env:SELETOR_TITULO, $env:SELETOR_INICIAL)`;

let aberta = false;

/**
 * Programa que mostra a janela: o lançador, se o servidor foi aberto por ele, ou o PowerShell.
 * @param {string} titulo
 * @param {string} inicial
 * @returns {{ arquivo: string, argumentos: string[], opcoes: import('node:child_process').ExecFileOptions }}
 */
function comandoDoSeletor(titulo, inicial) {
  const lancador = process.env.CONTAGEM_SELETOR_PASTA;
  if (lancador && fs.existsSync(lancador)) {
    return { arquivo: lancador, argumentos: ['--escolher-pasta', titulo, inicial], opcoes: {} };
  }

  return {
    arquivo: 'powershell.exe',
    argumentos: [
      '-NoProfile',
      '-NonInteractive',
      '-STA',
      '-ExecutionPolicy',
      'Bypass',
      '-EncodedCommand',
      Buffer.from(SCRIPT, 'utf16le').toString('base64'),
    ],
    opcoes: {
      windowsHide: true,
      env: { ...process.env, SELETOR_TITULO: titulo, SELETOR_INICIAL: inicial },
    },
  };
}

export const canPickFolder = () => process.platform === 'win32';

// Abre a janela e devolve o caminho escolhido, ou null se a pessoa cancelar
/**
 * @param {{ titulo?: string, inicial?: string }} opcoes
 * @returns {Promise<string|null>}
 */
export function pickFolder({ titulo = 'Escolha a pasta dos vídeos', inicial = '' } = {}) {
  if (!canPickFolder()) {
    return Promise.reject(new Error('A janela de escolher pasta só existe no Windows'));
  }

  // Só uma janela por vez: a segunda chamada falha com `ocupado` (o serviço traduz em ConflictError)
  if (aberta) {
    const erroOcupado = new Error(
      'A janela de escolher pasta já está aberta no computador do servidor',
    );
    return Promise.reject(Object.assign(erroOcupado, { ocupado: true }));
  }

  aberta = true;

  const { arquivo, argumentos, opcoes } = comandoDoSeletor(titulo, inicial || '');

  return new Promise((resolver, rejeitar) => {
    execFile(
      arquivo,
      argumentos,
      { ...opcoes, encoding: 'utf8', maxBuffer: 1024 * 1024 },
      (erro, saida, stderr) => {
        aberta = false;

        if (erro) {
          const detalhe = (stderr || erro.message).trim().split('\n')[0];
          return rejeitar(new Error('Não consegui abrir a janela de escolher pasta: ' + detalhe));
        }

        resolver(saida.trim() || null);
      },
    );
  });
}
