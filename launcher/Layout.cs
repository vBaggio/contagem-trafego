using System;
using System.Diagnostics;
using System.IO;

namespace ContagemDeTrafego
{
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
}
