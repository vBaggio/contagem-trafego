using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace ContagemDeTrafego
{
    /// <summary>Ícone da bandeja, menu e balões. O processo do servidor fica em ServerProcess.</summary>
    class TrayApp : IDisposable
    {
        public const string OpenRequestEventName = "ContagemDeTrafego.AbrirNavegador";
        const int BackupMaxAgeHours = 24;
        const int MaxTipLength = 63; // limite do NotifyIcon.Text no .NET Framework (acima disso lança exceção)
        const int LogoffCheckMs = 4000;

        readonly Layout layout;
        readonly ServerProcess server;
        readonly NotifyIcon tray = new NotifyIcon();
        readonly ContextMenuStrip menu = new ContextMenuStrip();
        readonly Control ui = new Control();           // só para devolver chamadas ao thread da interface
        readonly string version = ReadVersion();
        readonly EventWaitHandle openRequest = new EventWaitHandle(false, EventResetMode.AutoReset, OpenRequestEventName);

        bool ready;
        bool exiting;            // o usuário escolheu "Sair"
        bool silentStart;        // a próxima subida do servidor não abre o navegador
        bool openWhenReady;      // alguém pediu a página antes de o servidor ficar pronto
        readonly bool dbExistedAtLaunch; // sem banco ao abrir, a primeira cópia automática fica para a próxima vez
        System.Windows.Forms.Timer sessionTimer;
        List<string> lanAddresses = new List<string>();

        ToolStripMenuItem openItem;
        ToolStripMenuItem copyItem;
        ToolStripMenuItem restartItem;
        ToolStripMenuItem backupItem;

        public TrayApp(Layout layout)
        {
            this.layout = layout;
            dbExistedAtLaunch = File.Exists(layout.DbFile);
            IntPtr force = ui.Handle; // cria o handle agora, no thread da interface

            server = new ServerProcess(layout);
            server.Ready += delegate(List<string> addresses) { PostToUi(delegate { OnServerReady(addresses); }); };
            server.Exited += delegate { PostToUi(OnServerExited); };
            server.SlowStart += delegate
            {
                PostToUi(delegate
                {
                    ShowBalloon(App.Name,
                        "O servidor está demorando para responder. A página abre sozinha quando ele ficar pronto.",
                        ToolTipIcon.Warning);
                });
            };

            tray.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            SetTip("");
            tray.ContextMenuStrip = menu;
            tray.DoubleClick += delegate { OpenInBrowser(); };

            ToolStripMenuItem versionItem = new ToolStripMenuItem(App.Name + " " + version);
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

        public void Dispose()
        {
            tray.Visible = false;
            tray.Dispose();
            openRequest.Close();
            menu.Dispose();
            ui.Dispose();
        }

        /// <summary>Encerra o servidor e o ícone; usado quando o programa vai cair por um erro.</summary>
        public void Shutdown()
        {
            exiting = true;
            try { tray.Visible = false; } catch (Exception) { }
            server.Stop();
        }

        // ---------------------------------------------------------------- servidor

        void StartServer()
        {
            if (server.IsRunning) return;

            ready = false;
            string errorTitle;
            string errorText;
            if (!server.Start(out errorTitle, out errorText))
            {
                ShowBalloon(errorTitle, errorText, ToolTipIcon.Error);
                return;
            }

            SetTip("(iniciando...)");
        }

        void OnServerReady(List<string> addresses)
        {
            if (server.IsStopping) return;

            ready = true;
            lanAddresses = addresses;
            SetTip("(porta " + server.Port + ")");
            if (!silentStart || openWhenReady) OpenInBrowser();
            silentStart = false;
            openWhenReady = false;

            string net = addresses.Count > 0
                ? "Endereço para a rede: " + addresses[0]
                : "Sem rede local detectada: só este computador acessa.";
            net += "\nSe o Windows perguntar sobre a rede, permita em redes privadas.";
            ShowBalloon(App.Name + " está rodando", net, ToolTipIcon.Info);

            // Cópia automática: se a última tem mais de 24 h. Na primeira execução o banco acabou de
            // ser criado vazio e não há o que guardar.
            if (dbExistedAtLaunch && LastBackupAgeHours() > BackupMaxAgeHours) BackupNow(false);
        }

        void OnServerExited()
        {
            if (server.IsStopping) return;

            silentStart = false;
            ready = false;
            SetTip("(parado)");

            string lines = server.RecentOutput();
            ShowBalloon("O servidor parou",
                (lines.Length > 0 ? lines + "\n" : "") + "Use \"Reiniciar o servidor\" no menu do ícone.",
                ToolTipIcon.Error);
        }

        /// <summary>
        /// Logoff/desligamento: o servidor para antes de o Windows matar os processos. Se o usuário
        /// cancelar, o programa continua vivo (não há evento de cancelamento): passados alguns segundos
        /// ainda aqui, o servidor sobe de novo, sem abrir o navegador.
        /// </summary>
        void OnSessionEnding()
        {
            server.Stop();
            PostToUi(delegate
            {
                if (sessionTimer != null) sessionTimer.Dispose();
                sessionTimer = new System.Windows.Forms.Timer();
                sessionTimer.Interval = LogoffCheckMs;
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

        void Quit()
        {
            exiting = true;
            tray.Visible = false;
            server.Stop();
            Application.Exit();
        }

        // ---------------------------------------------------------------- menu

        void RefreshMenu()
        {
            restartItem.Visible = !server.IsRunning;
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
                ShowBalloon(App.Name, "Não consegui copiar. O endereço é " + address, ToolTipIcon.Warning);
            }
        }

        void OpenInBrowser()
        {
            if (ready)
            {
                Layout.OpenBrowser("http://127.0.0.1:" + server.Port);
                return;
            }

            if (!server.IsRunning)
            {
                ShowBalloon(App.Name, "O servidor está parado. Use \"Reiniciar o servidor\" no menu do ícone.",
                    ToolTipIcon.Warning);
                return;
            }

            // Ainda subindo (na 1ª vez o antivírus pode atrasar): a página abre sozinha quando ficar pronto
            openWhenReady = true;
            ShowBalloon(App.Name, "Iniciando… a página abre sozinha em instantes.", ToolTipIcon.Info);
        }

        void OpenDataFolder()
        {
            Directory.CreateDirectory(layout.DataDir);
            Process.Start("explorer.exe", ServerProcess.Quote(layout.DataDir));
        }

        void OpenLog()
        {
            try
            {
                Directory.CreateDirectory(layout.LogDir);
                if (!File.Exists(layout.LogFile)) File.WriteAllText(layout.LogFile, "");
                Process.Start("notepad.exe", ServerProcess.Quote(layout.LogFile));
            }
            catch (Exception ex)
            {
                ShowBalloon(App.Name, "Não consegui abrir o registro: " + ex.Message, ToolTipIcon.Warning);
            }
        }

        // ---------------------------------------------------------------- cópia de segurança

        void BackupNow(bool manual)
        {
            if (!ready)
            {
                if (manual) ShowBalloon(App.Name, "O servidor não está rodando.", ToolTipIcon.Warning);
                return;
            }

            Thread worker = new Thread(delegate()
            {
                string body = server.Http("POST", "/api/sistema/copia-de-seguranca", 60000);
                Match m = body == null ? null : Regex.Match(body, "\"arquivo\":\"((?:[^\"\\\\]|\\\\.)*)\"");

                PostToUi(delegate
                {
                    if (m != null && m.Success)
                    {
                        ShowBalloon("Cópia de segurança feita", Regex.Unescape(m.Groups[1].Value), ToolTipIcon.Info);
                    }
                    else if (manual)
                    {
                        ShowBalloon(App.Name, "Não consegui fazer a cópia de segurança. Veja o registro (log).",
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

        static string ReadVersion()
        {
            try
            {
                string v = FileVersionInfo.GetVersionInfo(Application.ExecutablePath).ProductVersion;
                return string.IsNullOrEmpty(v) ? "" : v;
            }
            catch (Exception) { return ""; }
        }

        /// <summary>Dica do ícone: "Contagem de Tráfego 0.2.0 (estado)", cortada no limite do Windows.</summary>
        void SetTip(string state)
        {
            string text = App.Name + (version.Length > 0 ? " " + version : "") + (state.Length > 0 ? " " + state : "");
            if (text.Length > MaxTipLength) text = text.Substring(0, MaxTipLength);
            tray.Text = text;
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
    }
}
