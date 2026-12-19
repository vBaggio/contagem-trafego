// Lançador da Contagem de Tráfego: ícone na bandeja do Windows que sobe o servidor Node e
// dá acesso rápido ao navegador, à pasta dos dados e à cópia de segurança.
//
// Compilado com o csc.exe do .NET Framework 4.x (já vem no Windows), que só entende C# 5:
// sem interpolação de strings, "=>" em membros, "?." e nameof. Veja launcher/build.ps1.
//
// Arquivos: Program.cs (entrada, instância única, erros globais), Layout.cs (pastas e arquivos),
// ServerProcess.cs (processo do node, log, espera e encerramento), TrayApp.cs (ícone, menu, balões) e
// FolderPicker.cs (janela de escolher pasta que o servidor abre por este mesmo exe).
using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace ContagemDeTrafego
{
    /// <summary>Constantes compartilhadas.</summary>
    static class App
    {
        public const string Name = "Contagem de Tráfego";
    }

    static class Program
    {
        static Layout currentLayout;
        static TrayApp currentApp;
        static bool reportingFailure;

        [STAThread]
        static int Main(string[] args)
        {
            // Modo do servidor: só mostra a janela de escolher pasta e sai (sem bandeja nem instância única)
            if (args.Length > 0 && args[0] == FolderPicker.Argument)
            {
                Application.EnableVisualStyles();
                return FolderPicker.Run(args);
            }

            // Erros inesperados viram uma mensagem em português (e o detalhe no log), não o diálogo cru do .NET
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
            Application.ThreadException += delegate(object s, ThreadExceptionEventArgs e) { ReportFailure(e.Exception, false); };
            AppDomain.CurrentDomain.UnhandledException += delegate(object s, UnhandledExceptionEventArgs e)
            {
                ReportFailure(e.ExceptionObject as Exception, true);
            };

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            Layout layout = Layout.Detect();
            currentLayout = layout;

            // Instância única: a segunda execução pede à isFirst que abra o navegador e sai
            bool isFirst;
            using (Mutex mutex = new Mutex(true, "ContagemDeTrafego.Bandeja", out isFirst))
            {
                if (!isFirst)
                {
                    SignalFirstInstance();
                    return 0;
                }

                string problem = layout.Validate();
                if (problem != null)
                {
                    MessageBox.Show(problem, App.Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return 1;
                }

                using (TrayApp app = new TrayApp(layout))
                {
                    currentApp = app;
                    app.Start();
                    Application.Run();
                }
            }

            return 0;
        }

        /// <summary>Avisa a instância que já está rodando (evento nomeado) para abrir o navegador.</summary>
        static void SignalFirstInstance()
        {
            // A isFirst cria o evento logo depois do mutex: se ainda não existe, tenta de novo por um instante
            for (int attempt = 0; attempt < 20; attempt++)
            {
                try
                {
                    EventWaitHandle.OpenExisting(TrayApp.OpenRequestEventName).Set();
                    return;
                }
                catch (WaitHandleCannotBeOpenedException) { }

                Thread.Sleep(100);
            }
        }

        /// <summary>
        /// Grava o detalhe do erro no log e avisa o usuário. Se o erro derrubaria o programa
        /// (terminating), encerra o servidor antes de sair.
        /// </summary>
        static void ReportFailure(Exception ex, bool terminating)
        {
            if (reportingFailure) return; // evita diálogos em cascata
            reportingFailure = true;

            try
            {
                string detail = ex == null ? "(erro sem detalhes)" : ex.ToString();
                try
                {
                    if (currentLayout != null)
                    {
                        Directory.CreateDirectory(currentLayout.LogDir);
                        File.AppendAllText(currentLayout.LogFile,
                            "=== " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " erro no lançador ===\r\n" + detail + "\r\n",
                            new UTF8Encoding(false));
                    }
                }
                catch (Exception) { }

                string text = "Aconteceu um erro inesperado no programa.\n\n" +
                    (terminating
                        ? "O programa vai fechar. Abra o Contagem.exe de novo; seus dados estão guardados.\n\n"
                        : "Você pode continuar usando o programa. Se o erro se repetir, feche e abra de novo.\n\n") +
                    "Detalhes técnicos no registro (log) da pasta dados\\logs.";
                MessageBox.Show(text, App.Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            catch (Exception) { }
            finally
            {
                reportingFailure = false;
            }

            if (terminating)
            {
                try { if (currentApp != null) currentApp.Shutdown(); } catch (Exception) { }
                Environment.Exit(1);
            }
        }
    }
}
