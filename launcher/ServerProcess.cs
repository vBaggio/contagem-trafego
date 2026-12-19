using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace ContagemDeTrafego
{
    /// <summary>
    /// O processo do node (server.js): porta, subida, espera até responder, log e encerramento.
    /// Os eventos chegam em threads de fundo; quem os usa devolve para a interface (veja TrayApp).
    /// </summary>
    class ServerProcess
    {
        public const int FirstPort = 8080;
        public const int LastPort = 8090;
        const int ReadyTimeoutMs = 45000; // a primeira abertura pode demorar (antivírus examinando os arquivos)
        const int StopTimeoutMs = 5000;
        const long MaxLogBytes = 5L * 1024 * 1024;
        const int RecentLineCount = 3;

        readonly Layout layout;
        readonly object logLock = new object();
        readonly LinkedList<string> lastLines = new LinkedList<string>();

        Process process;
        StreamWriter log;
        int port;
        bool stopping;

        /// <summary>O servidor respondeu; recebe os endereços de rede informados por ele.</summary>
        public event Action<List<string>> Ready;
        /// <summary>O processo terminou sem que o programa tivesse pedido.</summary>
        public event Action Exited;
        /// <summary>Passou do tempo esperado e o servidor ainda não respondeu (continua esperando).</summary>
        public event Action SlowStart;

        public ServerProcess(Layout layout)
        {
            this.layout = layout;
        }

        public int Port { get { return port; } }

        public bool IsRunning
        {
            get
            {
                Process p = process;
                return p != null && !p.HasExited;
            }
        }

        /// <summary>Verdadeiro depois de Stop(); volta a falso em Start().</summary>
        public bool IsStopping { get { return stopping; } }

        /// <summary>Sobe o servidor. Devolve false (com título e texto para mostrar) se não conseguiu.</summary>
        public bool Start(out string errorTitle, out string errorText)
        {
            errorTitle = null;
            errorText = null;

            stopping = false; // um logoff cancelado (ou "Reiniciar") deixa o programa pronto para subir de novo
            port = FindFreePort();
            if (port == 0)
            {
                errorTitle = App.Name;
                errorText = "Nenhuma porta livre entre " + FirstPort + " e " + LastPort +
                    ". Feche outros programas e use \"Reiniciar o servidor\".";
                return false;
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
                // O servidor abre a janela de escolher pasta por este exe (FolderPicker.cs), sem o PowerShell
                info.EnvironmentVariables["CONTAGEM_SELETOR_PASTA"] = System.Windows.Forms.Application.ExecutablePath;

                Process p = new Process();
                p.StartInfo = info;
                p.EnableRaisingEvents = true;
                p.OutputDataReceived += delegate(object s, DataReceivedEventArgs e) { WriteLog(e.Data); };
                p.ErrorDataReceived += delegate(object s, DataReceivedEventArgs e) { WriteLog(e.Data); };
                p.Exited += delegate { OnProcessExited(p); };

                WriteLog("=== " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " iniciando na porta " + port + " ===");
                process = p; // antes do Start, para o Exited já reconhecer este processo
                p.Start();
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
            }
            catch (Exception ex)
            {
                process = null;
                errorTitle = "Não foi possível iniciar o servidor";
                errorText = ex.Message;
                return false;
            }

            Thread waiter = new Thread(WaitUntilReady);
            waiter.IsBackground = true;
            waiter.Start(process);
            return true;
        }

        /// <summary>Pede a saída fechando o stdin (o servidor encerra limpo); mata só se passar de 5 s.</summary>
        public void Stop()
        {
            stopping = true;
            Process p = process;
            if (p == null) return;

            try
            {
                if (!p.HasExited)
                {
                    try { p.StandardInput.Close(); } catch (Exception) { }
                    if (!p.WaitForExit(StopTimeoutMs))
                    {
                        WriteLog("O servidor não encerrou em " + (StopTimeoutMs / 1000) + " s: finalizando o processo.");
                        p.Kill();
                        p.WaitForExit(2000);
                    }
                }
            }
            catch (Exception) { }

            CloseLogFile();
        }

        /// <summary>Últimas linhas que o servidor escreveu, numa linha só (para o balão de erro).</summary>
        public string RecentOutput()
        {
            string lines;
            lock (logLock)
            {
                lines = string.Join(" | ", new List<string>(lastLines).ToArray());
            }

            return lines.Length > 180 ? lines.Substring(lines.Length - 180) : lines;
        }

        /// <summary>Chamada à API local; devolve o corpo ou null se não deu certo.</summary>
        public string Http(string method, string path, int timeoutMs)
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

        /// <summary>Espera o servidor responder (thread de fundo), depois avisa quem escuta.</summary>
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
                    Action slow = SlowStart;
                    if (slow != null) slow();
                }

                Thread.Sleep(250);
            }

            if (body == null) return; // morreu: OnProcessExited já avisa
            if (p != process || stopping) return;

            List<string> addresses = new List<string>();
            foreach (Match m in Regex.Matches(body, "\"(http://[^\"]+)\""))
                addresses.Add(m.Groups[1].Value);

            Action<List<string>> ready = Ready;
            if (ready != null) ready(addresses);
        }

        void OnProcessExited(Process p)
        {
            if (stopping || p != process) return;

            int code = -1;
            try { code = p.ExitCode; } catch (Exception) { }
            WriteLog("O servidor terminou (código " + code + ").");

            Action exited = Exited;
            if (exited != null) exited();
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

        void CloseLogFile()
        {
            lock (logLock)
            {
                if (log != null)
                {
                    log.Dispose();
                    log = null;
                }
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
                    while (lastLines.Count > RecentLineCount) lastLines.RemoveFirst();
                }
            }
        }

        public static string Quote(string value)
        {
            return "\"" + value + "\"";
        }
    }
}
