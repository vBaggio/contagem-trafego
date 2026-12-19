// Janela "Selecionar pasta" do Windows para o servidor: `Contagem.exe --escolher-pasta <título> [<pasta inicial>]`
// mostra a caixa de diálogo moderna (IFileOpenDialog em modo pasta) e escreve o caminho escolhido na saída
// (UTF-8; vazio se a pessoa cancelar). O servidor recebe o caminho do exe na variável CONTAGEM_SELETOR_PASTA
// (ServerProcess.cs). Já compilado, abre na hora; sem o exe (rodando pelo código), o servidor usa o PowerShell.
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

namespace ContagemDeTrafego
{
    static class FolderPicker
    {
        public const string Argument = "--escolher-pasta";

        [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")]
        class FileOpenDialog { }

        [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IFileOpenDialog
        {
            [PreserveSig] int Show(IntPtr owner);
            void SetFileTypes(uint count, IntPtr types);
            void SetFileTypeIndex(uint index);
            void GetFileTypeIndex(out uint index);
            void Advise(IntPtr events, out uint cookie);
            void Unadvise(uint cookie);
            void SetOptions(uint options);
            void GetOptions(out uint options);
            void SetDefaultFolder(IShellItem item);
            void SetFolder(IShellItem item);
            void GetFolder(out IShellItem item);
            void GetCurrentSelection(out IShellItem item);
            void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string name);
            void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string name);
            void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string title);
            void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string text);
            void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string text);
            void GetResult(out IShellItem item);
        }

        [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IShellItem
        {
            void BindToHandler(IntPtr pbc, ref Guid bhid, ref Guid riid, out IntPtr ppv);
            void GetParent(out IShellItem item);
            void GetDisplayName(uint sigdn, [MarshalAs(UnmanagedType.LPWStr)] out string name);
        }

        [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
        static extern void SHCreateItemFromParsingName(string path, IntPtr pbc, ref Guid riid, out IShellItem item);

        const uint PickFolders = 0x20, ForceFileSystem = 0x40, PathMustExist = 0x800;
        const uint FileSystemPath = 0x80058000;

        /// <summary>Modo de linha de comando: devolve o código de saída do processo.</summary>
        public static int Run(string[] args)
        {
            string title = args.Length > 1 ? args[1] : "Escolha a pasta dos vídeos";
            string initial = args.Length > 2 ? args[2] : "";
            try
            {
                Write(Console.OpenStandardOutput(), Choose(title, initial));
                return 0;
            }
            catch (Exception ex)
            {
                Write(Console.OpenStandardError(), ex.Message);
                return 1;
            }
        }

        static void Write(Stream stream, string text)
        {
            byte[] bytes = Encoding.UTF8.GetBytes(text ?? "");
            using (stream) stream.Write(bytes, 0, bytes.Length);
        }

        static string Choose(string title, string initial)
        {
            // Janela invisível sempre por cima: faz a caixa de diálogo aparecer na frente do navegador
            Form owner = new Form();
            owner.TopMost = true;
            owner.ShowInTaskbar = false;
            owner.FormBorderStyle = FormBorderStyle.None;
            owner.StartPosition = FormStartPosition.CenterScreen;
            owner.Size = new System.Drawing.Size(1, 1);
            owner.Opacity = 0;
            owner.Show();
            owner.Activate();
            try
            {
                IFileOpenDialog dialog = (IFileOpenDialog)new FileOpenDialog();
                uint options;
                dialog.GetOptions(out options);
                dialog.SetOptions(options | PickFolders | ForceFileSystem | PathMustExist);
                dialog.SetTitle(title);
                dialog.SetOkButtonLabel("Usar esta pasta");
                SetInitialFolder(dialog, initial);

                if (dialog.Show(owner.Handle) != 0) return ""; // cancelou

                IShellItem result;
                dialog.GetResult(out result);
                string path;
                result.GetDisplayName(FileSystemPath, out path);
                return path;
            }
            finally
            {
                owner.Close();
            }
        }

        static void SetInitialFolder(IFileOpenDialog dialog, string initial)
        {
            if (string.IsNullOrEmpty(initial) || !Directory.Exists(initial)) return;
            try
            {
                Guid shellItem = typeof(IShellItem).GUID;
                IShellItem item;
                SHCreateItemFromParsingName(initial, IntPtr.Zero, ref shellItem, out item);
                dialog.SetFolder(item);
            }
            catch (Exception)
            {
                // pasta inicial inválida: a janela abre na última pasta usada
            }
        }
    }
}
