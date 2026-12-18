// Lançador da Contagem de Tráfego: ícone na bandeja do Windows que sobe o servidor Node e
// dá acesso rápido ao navegador, à pasta dos dados e à cópia de segurança.
//
// Compilado com o csc.exe do .NET Framework 4.x (já vem no Windows), que só entende C# 5:
// sem interpolação de strings, "=>" em membros, "?." e nameof. Veja launcher/build.ps1.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace ContagemDeTrafego
{
    static class Program
    {
        static Layout currentLayout;
        static TrayApp currentApp;
        static bool reportingFailure;

        [STAThread]
        static void Main()
        {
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

            // Instância única: a segunda execução pede à primeira que abra o navegador e sai
            bool primeira;
            using (Mutex mutex = new Mutex(true, "ContagemDeTrafego.Bandeja", out primeira))
            {
                if (!primeira)
                {
                    SignalFirstInstance();
                    return;
                }

                string erro = layout.Validate();
                if (erro != null)
                {
                    MessageBox.Show(erro, "Contagem de Tráfego", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return;
                }

                using (TrayApp app = new TrayApp(layout))
                {
                    currentApp = app;
                    app.Start();
                    Application.Run();
                }
            }
        }

        /// <summary>Avisa a instância que já está rodando (evento nomeado) para abrir o navegador.</summary>
        static void SignalFirstInstance()
        {
            // A primeira cria o evento logo depois do mutex: se ainda não existe, tenta de novo por um instante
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
                MessageBox.Show(text, "Contagem de Tráfego", MessageBoxButtons.OK, MessageBoxIcon.Error);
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

    /// <summary>
    /// Onde estão o node, o server.js e os dados.
    ///   Zip:  [pasta do exe]\app\runtime\node.exe e [pasta do exe]\app\server.js
    ///   Dev:  [pasta do exe]\runtime\node.exe e [pasta do exe]\server.js (raiz do repositório)
    ///   Dados (banco, copias\, logs\): sempre em [pasta do exe]\dados
    /// </summary>
    class Layout
    {
        public string ExeDir;
        public string NodeExe;
        public string ServerJs;
        public string DataDir;   // contém contagem.db, copias\ e logs\
        public string LogDir;
        public string LogFile;
        public string DbFile;
        public string CopiesDir;

        public static Layout Detect()
        {
            Layout l = new Layout();
            l.ExeDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');

            string appNode = Path.Combine(Path.Combine(Path.Combine(l.ExeDir, "app"), "runtime"), "node.exe");
            string devNode = Path.Combine(Path.Combine(l.ExeDir, "runtime"), "node.exe");
            l.NodeExe = File.Exists(appNode) ? appNode : (File.Exists(devNode) ? devNode : FindInPath("node.exe"));

            string appServer = Path.Combine(Path.Combine(l.ExeDir, "app"), "server.js");
            string rootServer = Path.Combine(l.ExeDir, "server.js");
            l.ServerJs = File.Exists(appServer) ? appServer : rootServer;

            l.DataDir = Path.Combine(l.ExeDir, "dados");
            l.LogDir = Path.Combine(l.DataDir, "logs");
            l.LogFile = Path.Combine(l.LogDir, "servidor.log");
            l.DbFile = Path.Combine(l.DataDir, "contagem.db");
            l.CopiesDir = Path.Combine(l.DataDir, "copias");

            return l;
        }

        /// <summary>Mensagem de erro para o usuário, ou null se está tudo no lugar.</summary>
        public string Validate()
        {
            string temp = Environment.GetEnvironmentVariable("TEMP") ?? "";
            bool inTemp = temp.Length > 0 && ExeDir.StartsWith(temp, StringComparison.OrdinalIgnoreCase);

            // Aberto de dentro do zip (o Explorer extrai só o exe para uma pasta temporária)
            if (inTemp || ExeDir.IndexOf(".zip\\", StringComparison.OrdinalIgnoreCase) >= 0 ||
                (!File.Exists(ServerJs) && !Directory.Exists(Path.Combine(ExeDir, "app"))))
            {
                return "Descompacte a pasta antes de abrir o programa: clique com o botão direito no arquivo .zip " +
                    "→ Extrair tudo.";
            }
            if (NodeExe == null || !File.Exists(ServerJs))
            {
                return "Não encontrei os arquivos do programa (pasta \"app\").\n\n" +
                    "Extraia o zip inteiro e abra o Contagem.exe de dentro da pasta extraída.";
            }

            // A pasta dados precisa aceitar gravação (não funciona em Arquivos de Programas, por exemplo)
            try
            {
                Directory.CreateDirectory(DataDir);
                string probe = Path.Combine(DataDir, ".teste-gravacao");
                File.WriteAllText(probe, "ok");
                File.Delete(probe);
            }
            catch (Exception)
            {
                return "Não consigo gravar na pasta \"dados\" deste programa:\n" + DataDir + "\n\n" +
                    "Mova a pasta inteira para um lugar seu, como Documentos ou a Área de Trabalho, e abra de novo.";
            }

            return null;
        }

        static string FindInPath(string file)
        {
            string path = Environment.GetEnvironmentVariable("PATH") ?? "";
            foreach (string dir in path.Split(';'))
            {
                if (dir.Trim().Length == 0) continue;
                try
                {
                    string candidate = Path.Combine(dir.Trim().Trim('"'), file);
                    if (File.Exists(candidate)) return candidate;
                }
                catch (ArgumentException) { }
            }

            return null;
        }

        public static void OpenBrowser(string url)
        {
            try
            {
                ProcessStartInfo info = new ProcessStartInfo(url);
                info.UseShellExecute = true;
                Process.Start(info);
            }
            catch (Exception) { }
        }
    }

    /// <summary>Ícone da bandeja, menu e ciclo de vida do processo do servidor.</summary>
    class TrayApp : IDisposable
    {
        public const string OpenRequestEventName = "ContagemDeTrafego.AbrirNavegador";
        const int FirstPort = 8080;
        const int LastPort = 8090;
        const int ReadyTimeoutMs = 45000; // a primeira abertura pode demorar (antivírus examinando os arquivos)
        const int StopTimeoutMs = 5000;
        const long MaxLogBytes = 5L * 1024 * 1024;
        const int BackupMaxAgeHours = 24;

        readonly Layout layout;
        readonly NotifyIcon tray = new NotifyIcon();
        readonly ContextMenuStrip menu = new ContextMenuStrip();
        readonly Control ui = new Control();           // só para devolver chamadas ao thread da interface
        readonly object logLock = new object();
        readonly LinkedList<string> lastLines = new LinkedList<string>();

        Process server;
        StreamWriter log;
        int port;
        bool ready;
        bool quitting;
        bool exiting;            // o usuário escolheu "Sair"
        bool silentStart;        // a próxima subida do servidor não abre o navegador
        bool openWhenReady;      // alguém pediu a página antes de o servidor ficar pronto
        readonly string version = ReadVersion();
        readonly EventWaitHandle openRequest = new EventWaitHandle(false, EventResetMode.AutoReset, OpenRequestEventName);
        System.Windows.Forms.Timer sessionTimer;
        List<string> lanAddresses = new List<string>();

        ToolStripMenuItem openItem;
        ToolStripMenuItem copyItem;
        ToolStripMenuItem restartItem;
        ToolStripMenuItem backupItem;

        public TrayApp(Layout layout)
        {
            this.layout = layout;
            IntPtr force = ui.Handle; // cria o handle agora, no thread da interface

            tray.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            tray.Text = "Contagem de Tráfego " + version;
            tray.ContextMenuStrip = menu;
            tray.DoubleClick += delegate { OpenInBrowser(); };

            ToolStripMenuItem versionItem = new ToolStripMenuItem("Contagem de Tráfego " + version);
            versionItem.Enabled = false;

            openItem = new ToolStripMenuItem("Abrir no navegador");
            openItem.Font = new Font(openItem.Font, FontStyle.Bold);
            openItem.Click += delegate { OpenInBrowser(); };

            copyItem = new ToolStripMenuItem("Copiar endereço para a rede");
            restartItem = new ToolStripMenuItem("Reiniciar o servidor");
            restartItem.Click += delegate { StartServer(); };

            ToolStripMenuItem folderItem = new ToolStripMenuItem("Abrir pasta dos dados");
            folderItem.Click += delegate { OpenDataFolder(); };

            backupItem = new ToolStripMenuItem("Fazer cópia de segurança agora");
            backupItem.Click += delegate { BackupNow(true); };

            ToolStripMenuItem logItem = new ToolStripMenuItem("Ver registro (log)");
            logItem.Click += delegate { OpenLog(); };

            ToolStripMenuItem exitItem = new ToolStripMenuItem("Sair");
            exitItem.Click += delegate { Quit(); };

            menu.Items.Add(versionItem);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(openItem);
            menu.Items.Add(copyItem);
            menu.Items.Add(restartItem);
            menu.Items.Add(folderItem);
            menu.Items.Add(backupItem);
            menu.Items.Add(logItem);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(exitItem);
            menu.Opening += delegate { RefreshMenu(); };

            SystemEvents.SessionEnding += delegate { OnSessionEnding(); };
        }

        /// <summary>
        /// Logoff/desligamento: o servidor para antes de o Windows matar os processos. Se o usuário
        /// cancelar, o programa continua vivo (não há evento de cancelamento): passados alguns segundos
        /// ainda aqui, o servidor sobe de novo, sem abrir o navegador.
        /// </summary>
        void OnSessionEnding()
        {
            StopServer();
            PostToUi(delegate
            {
                if (sessionTimer != null) sessionTimer.Dispose();
                sessionTimer = new System.Windows.Forms.Timer();
                sessionTimer.Interval = 4000;
                sessionTimer.Tick += delegate
                {
                    sessionTimer.Stop();
                    if (exiting) return;
                    silentStart = true;
                    StartServer();
                };
                sessionTimer.Start();
            });
        }

        /// <summary>Encerra o servidor e o ícone; usado quando o programa vai cair por um erro.</summary>
        public void Shutdown()
        {
            exiting = true;
            try { tray.Visible = false; } catch (Exception) { }
            StopServer();
        }

        public void Start()
        {
            tray.Visible = true;
            StartServer();

            // Segunda execução do exe: abre a página (agora, ou assim que o servidor ficar pronto)
            Thread listener = new Thread(delegate()
            {
                while (openRequest.WaitOne())
                {
                    if (exiting) return;
                    PostToUi(delegate { OpenInBrowser(); });
                }
            });
            listener.IsBackground = true;
            listener.Start();
        }

        static string ReadVersion()
        {
            try
            {
                string v = System.Diagnostics.FileVersionInfo.GetVersionInfo(Application.ExecutablePath).ProductVersion;
                return string.IsNullOrEmpty(v) ? "" : v;
            }
            catch (Exception) { return ""; }
        }

        public void Dispose()
        {
            tray.Visible = false;
            tray.Dispose();
            openRequest.Close();
            menu.Dispose();
            ui.Dispose();
        }

        // ---------------------------------------------------------------- servidor

        void StartServer()
        {
            if (server != null && !server.HasExited) return;

            quitting = false; // um logoff cancelado (ou "Reiniciar") deixa o programa pronto para subir de novo
            ready = false;
            port = FindFreePort();
            if (port == 0)
            {
                ShowBalloon("Contagem de Tráfego", "Nenhuma porta livre entre " + FirstPort + " e " + LastPort +
                    ". Feche outros programas e use \"Reiniciar o servidor\".", ToolTipIcon.Error);
                return;
            }

            try
            {
                Directory.CreateDirectory(layout.DataDir);
                OpenLogFile();

                ProcessStartInfo info = new ProcessStartInfo(layout.NodeExe);
                info.Arguments = "--disable-warning=ExperimentalWarning " + Quote(layout.ServerJs) +
                    " --porta=" + port + " " + Quote("--banco=" + layout.DbFile) + " --parar-com-stdin";
                info.WorkingDirectory = Path.GetDirectoryName(layout.ServerJs);
                info.UseShellExecute = false;
                info.CreateNoWindow = true;
                info.RedirectStandardInput = true;
                info.RedirectStandardOutput = true;
                info.RedirectStandardError = true;
                info.StandardOutputEncoding = Encoding.UTF8;
                info.StandardErrorEncoding = Encoding.UTF8;

                Process p = new Process();
                p.StartInfo = info;
                p.EnableRaisingEvents = true;
                p.OutputDataReceived += delegate(object s, DataReceivedEventArgs e) { WriteLog(e.Data); };
                p.ErrorDataReceived += delegate(object s, DataReceivedEventArgs e) { WriteLog(e.Data); };
                p.Exited += delegate { OnServerExited(p); };

                WriteLog("=== " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " iniciando na porta " + port + " ===");
                server = p; // antes do Start, para o Exited já reconhecer este processo
                p.Start();
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
            }
            catch (Exception ex)
            {
                server = null;
                ShowBalloon("Não foi possível iniciar o servidor", ex.Message, ToolTipIcon.Error);
                return;
            }

            tray.Text = "Contagem de Tráfego " + version + " (iniciando...)";

            Thread waiter = new Thread(WaitUntilReady);
            waiter.IsBackground = true;
            waiter.Start(server);
        }

        /// <summary>Espera o servidor responder (thread de fundo), depois avisa a interface.</summary>
        void WaitUntilReady(object state)
        {
            Process p = (Process)state;
            DateTime limit = DateTime.UtcNow.AddMilliseconds(ReadyTimeoutMs);
            string body = null;

            bool warned = false;

            // Espera enquanto o processo viver; passado o limite, só avisa a demora e continua esperando
            while (!p.HasExited && body == null)
            {
                body = Http("GET", "/api/servidor", 1500);
                if (body != null) break;

                if (!warned && DateTime.UtcNow > limit)
                {
                    warned = true;
                    PostToUi(delegate
                    {
                        ShowBalloon("Contagem de Tráfego",
                            "O servidor está demorando para responder. A página abre sozinha quando ele ficar pronto.",
                            ToolTipIcon.Warning);
                    });
                }

                Thread.Sleep(250);
            }

            if (body == null) return; // morreu: OnServerExited já avisa

            List<string> addresses = new List<string>();
            foreach (Match m in Regex.Matches(body, "\"(http://[^\"]+)\""))
                addresses.Add(m.Groups[1].Value);

            PostToUi(delegate { OnServerReady(p, addresses); });
        }

        void OnServerReady(Process p, List<string> addresses)
        {
            if (p != server || quitting) return;

            ready = true;
            lanAddresses = addresses;
            tray.Text = "Contagem de Tráfego " + version + " (porta " + port + ")";
            if (!silentStart || openWhenReady) OpenInBrowser();
            silentStart = false;
            openWhenReady = false;

            string net = addresses.Count > 0
                ? "Endereço para a rede: " + addresses[0]
                : "Sem rede local detectada: só este computador acessa.";
            net += "\nSe o Windows perguntar sobre a rede, permita em redes privadas.";
            ShowBalloon("Contagem de Tráfego está rodando", net, ToolTipIcon.Info);

            // Cópia automática: se a última tem mais de 24 h
            if (LastBackupAgeHours() > BackupMaxAgeHours) BackupNow(false);
        }

        void OnServerExited(Process p)
        {
            if (quitting || p != server) return;
            silentStart = false;

            PostToUi(delegate
            {
                if (quitting || p != server) return;

                ready = false;
                tray.Text = "Contagem de Tráfego " + version + " (parado)";

                string lines;
                lock (logLock)
                {
                    lines = string.Join(" | ", new List<string>(lastLines).ToArray());
                }
                if (lines.Length > 180) lines = lines.Substring(lines.Length - 180);

                ShowBalloon("O servidor parou",
                    (lines.Length > 0 ? lines + "\n" : "") + "Use \"Reiniciar o servidor\" no menu do ícone.",
                    ToolTipIcon.Error);
            });
        }

        /// <summary>Pede a saída fechando o stdin (o servidor encerra limpo); mata só se passar de 5 s.</summary>
        void StopServer()
        {
            quitting = true;
            Process p = server;
            if (p == null) return;

            try
            {
                if (!p.HasExited)
                {
                    try { p.StandardInput.Close(); } catch (Exception) { }
                    if (!p.WaitForExit(StopTimeoutMs))
                    {
                        WriteLog("O servidor não encerrou em 5 s: finalizando o processo.");
                        p.Kill();
                        p.WaitForExit(2000);
                    }
                }
            }
            catch (Exception) { }

            lock (logLock)
            {
                if (log != null)
                {
                    log.Dispose();
                    log = null;
                }
            }
        }

        void Quit()
        {
            exiting = true;
            tray.Visible = false;
            StopServer();
            Application.Exit();
        }

        // ---------------------------------------------------------------- menu

        void RefreshMenu()
        {
            bool running = server != null && !server.HasExited;
            restartItem.Visible = !running;
            openItem.Enabled = ready;
            backupItem.Enabled = ready;

            copyItem.DropDownItems.Clear();
            copyItem.Click -= CopyFirstAddress;
            copyItem.Enabled = ready && lanAddresses.Count > 0;

            if (lanAddresses.Count == 1)
            {
                copyItem.Click += CopyFirstAddress;
            }
            else if (lanAddresses.Count > 1)
            {
                foreach (string address in lanAddresses)
                {
                    string value = address;
                    ToolStripMenuItem item = new ToolStripMenuItem(value);
                    item.Click += delegate { CopyAddress(value); };
                    copyItem.DropDownItems.Add(item);
                }
            }
        }

        void CopyFirstAddress(object sender, EventArgs e)
        {
            if (lanAddresses.Count > 0) CopyAddress(lanAddresses[0]);
        }

        void CopyAddress(string address)
        {
            try
            {
                Clipboard.SetText(address);
                ShowBalloon("Endereço copiado", address, ToolTipIcon.Info);
            }
            catch (Exception)
            {
                ShowBalloon("Contagem de Tráfego", "Não consegui copiar. O endereço é " + address, ToolTipIcon.Warning);
            }
        }

        void OpenInBrowser()
        {
            if (ready)
            {
                Layout.OpenBrowser("http://127.0.0.1:" + port);
                return;
            }

            if (server == null || server.HasExited)
            {
                ShowBalloon("Contagem de Tráfego", "O servidor está parado. Use \"Reiniciar o servidor\" no menu do ícone.",
                    ToolTipIcon.Warning);
                return;
            }

            // Ainda subindo (na 1ª vez o antivírus pode atrasar): a página abre sozinha quando ficar pronto
            openWhenReady = true;
            ShowBalloon("Contagem de Tráfego", "Iniciando… a página abre sozinha em instantes.", ToolTipIcon.Info);
        }

        void OpenDataFolder()
        {
            Directory.CreateDirectory(layout.DataDir);
            Process.Start("explorer.exe", Quote(layout.DataDir));
        }

        void OpenLog()
        {
            try
            {
                Directory.CreateDirectory(layout.LogDir);
                if (!File.Exists(layout.LogFile)) File.WriteAllText(layout.LogFile, "");
                Process.Start("notepad.exe", Quote(layout.LogFile));
            }
            catch (Exception ex)
            {
                ShowBalloon("Contagem de Tráfego", "Não consegui abrir o registro: " + ex.Message, ToolTipIcon.Warning);
            }
        }

        // ---------------------------------------------------------------- cópia de segurança

        void BackupNow(bool manual)
        {
            if (!ready)
            {
                if (manual) ShowBalloon("Contagem de Tráfego", "O servidor não está rodando.", ToolTipIcon.Warning);
                return;
            }

            Thread worker = new Thread(delegate()
            {
                string body = Http("POST", "/api/sistema/copia-de-seguranca", 60000);
                Match m = body == null ? null : Regex.Match(body, "\"arquivo\":\"((?:[^\"\\\\]|\\\\.)*)\"");

                PostToUi(delegate
                {
                    if (m != null && m.Success)
                    {
                        ShowBalloon("Cópia de segurança feita", Regex.Unescape(m.Groups[1].Value), ToolTipIcon.Info);
                    }
                    else if (manual)
                    {
                        ShowBalloon("Contagem de Tráfego", "Não consegui fazer a cópia de segurança. Veja o registro (log).",
                            ToolTipIcon.Error);
                    }
                });
            });
            worker.IsBackground = true;
            worker.Start();
        }

        /// <summary>Horas desde a cópia mais recente (valor enorme se não houver nenhuma).</summary>
        double LastBackupAgeHours()
        {
            try
            {
                if (!Directory.Exists(layout.CopiesDir)) return double.MaxValue;

                DateTime newest = DateTime.MinValue;
                foreach (string file in Directory.GetFiles(layout.CopiesDir, "contagem-*.db"))
                {
                    DateTime t = File.GetLastWriteTime(file);
                    if (t > newest) newest = t;
                }

                return newest == DateTime.MinValue ? double.MaxValue : (DateTime.Now - newest).TotalHours;
            }
            catch (Exception)
            {
                return double.MaxValue;
            }
        }

        // ---------------------------------------------------------------- utilidades

        /// <summary>Chamada à API local; devolve o corpo ou null se não deu certo.</summary>
        string Http(string method, string path, int timeoutMs)
        {
            try
            {
                HttpWebRequest request = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + path);
                request.Method = method;
                request.Timeout = timeoutMs;
                request.Proxy = null;
                if (method == "POST")
                {
                    request.ContentType = "application/json";
                    byte[] data = Encoding.UTF8.GetBytes("{}");
                    request.ContentLength = data.Length;
                    using (Stream s = request.GetRequestStream()) s.Write(data, 0, data.Length);
                }

                using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
                using (StreamReader reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
                {
                    return reader.ReadToEnd();
                }
            }
            catch (Exception)
            {
                return null;
            }
        }

        /// <summary>Primeira porta livre de 8080 a 8090, ou 0.</summary>
        static int FindFreePort()
        {
            for (int candidate = FirstPort; candidate <= LastPort; candidate++)
            {
                try
                {
                    TcpListener listener = new TcpListener(IPAddress.Any, candidate);
                    listener.Start();
                    listener.Stop();
                    return candidate;
                }
                catch (SocketException) { }
            }

            return 0;
        }

        void OpenLogFile()
        {
            lock (logLock)
            {
                if (log != null)
                {
                    log.Dispose();
                    log = null;
                }

                Directory.CreateDirectory(layout.LogDir);

                // Rotação simples: acima de 5 MB o log atual vira servidor.log.1
                FileInfo info = new FileInfo(layout.LogFile);
                if (info.Exists && info.Length > MaxLogBytes)
                {
                    string old = layout.LogFile + ".1";
                    if (File.Exists(old)) File.Delete(old);
                    File.Move(layout.LogFile, old);
                }

                FileStream stream = new FileStream(layout.LogFile, FileMode.Append, FileAccess.Write, FileShare.ReadWrite);
                log = new StreamWriter(stream, new UTF8Encoding(false));
                log.AutoFlush = true;
            }
        }

        void WriteLog(string line)
        {
            if (line == null) return;

            lock (logLock)
            {
                if (log != null)
                {
                    try { log.WriteLine(line); } catch (IOException) { }
                }

                if (line.Trim().Length > 0)
                {
                    lastLines.AddLast(line.Trim());
                    while (lastLines.Count > 3) lastLines.RemoveFirst();
                }
            }
        }

        void ShowBalloon(string title, string text, ToolTipIcon icon)
        {
            if (text.Length > 250) text = text.Substring(0, 247) + "...";
            tray.ShowBalloonTip(8000, title, text, icon);
        }

        void PostToUi(MethodInvoker action)
        {
            try { ui.BeginInvoke(action); } catch (InvalidOperationException) { }
        }

        static string Quote(string value)
        {
            return "\"" + value + "\"";
        }
    }
}
