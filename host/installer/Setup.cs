// PC ANYWHERE setup, one Windows .exe.
//
// The host, the native helper and the two PowerShell scripts are embedded in this program. It
// writes them to a temporary folder and runs install.ps1. A double click installs and then shows
// the two ticks. /S (or /Q, or -silent) installs with no window and starts nothing.
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Text;
using System.Windows.Forms;

internal static class Setup
{
    private static readonly string[] Files =
    {
        "PCAnywhere.exe",
        "PCAnywhere.Helper.exe",
        "install.ps1",
        "uninstall.ps1",
        "README.txt",
    };

    [STAThread]
    private static int Main(string[] args)
    {
        bool silent = false;
        string installDir = null;
        foreach (string arg in args)
        {
            string flag = arg.TrimStart('-', '/').Trim().ToLowerInvariant();
            if (flag == "s" || flag == "q" || flag == "silent" || flag == "quiet") silent = true;
            // /D=C:\some\folder installs there. A second copy can be tried without touching the first.
            if (flag.StartsWith("d=")) installDir = arg.Substring(arg.IndexOf('=') + 1).Trim().Trim('"');
            if (flag == "?" || flag == "help" || flag == "h")
            {
                MessageBox.Show(
                    "PC ANYWHERE setup\n\nDouble click: installs, then asks if it should start now.\n\n" +
                    "PCAnywhere-Setup-1.0.0.exe /S\ninstalls with no window and starts nothing.",
                    "PC ANYWHERE setup");
                return 0;
            }
        }

        string temp = Path.Combine(Path.GetTempPath(), "PCAnywhere-setup-" + Guid.NewGuid().ToString("N").Substring(0, 8));
        Directory.CreateDirectory(temp);
        try
        {
            Assembly self = Assembly.GetExecutingAssembly();
            string[] resources = self.GetManifestResourceNames();
            foreach (string name in Files)
            {
                string match = Array.Find(resources, r => r.Equals(name, StringComparison.OrdinalIgnoreCase) ||
                                                          r.EndsWith("." + name, StringComparison.OrdinalIgnoreCase));
                if (match == null)
                {
                    MessageBox.Show("This setup file is incomplete: " + name + " is missing.", "PC ANYWHERE setup");
                    return 2;
                }
                using (Stream input = self.GetManifestResourceStream(match))
                using (FileStream output = File.Create(Path.Combine(temp, name)))
                {
                    input.CopyTo(output);
                }
            }

            var log = new StringBuilder();
            var start = new ProcessStartInfo
            {
                FileName = "powershell.exe",
                Arguments = (silent
                    ? "-NoProfile -ExecutionPolicy Bypass -File install.ps1 -Quiet -NoLaunch"
                    : "-NoProfile -ExecutionPolicy Bypass -File install.ps1")
                    + (string.IsNullOrEmpty(installDir) ? string.Empty : " -InstallDir \"" + installDir + "\""),
                WorkingDirectory = temp,
                UseShellExecute = false,
                CreateNoWindow = silent,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8,
            };
            using (Process process = Process.Start(start))
            {
                process.OutputDataReceived += (sender, e) => { if (e.Data != null) log.AppendLine(e.Data); };
                process.ErrorDataReceived += (sender, e) => { if (e.Data != null) log.AppendLine(e.Data); };
                process.BeginOutputReadLine();
                process.BeginErrorReadLine();
                process.WaitForExit();
                if (silent || process.ExitCode != 0)
                {
                    try
                    {
                        File.WriteAllText(Path.Combine(Path.GetTempPath(), "pcanywhere-setup-run.log"), log.ToString());
                    }
                    catch
                    {
                        // the log is only a convenience
                    }
                }
                if (process.ExitCode != 0)
                {
                    if (!silent)
                    {
                        MessageBox.Show("Setup failed. See " + Path.Combine(Path.GetTempPath(), "pcanywhere-install.log"),
                            "PC ANYWHERE setup");
                    }
                    return process.ExitCode;
                }
            }
            return 0;
        }
        catch (Exception error)
        {
            MessageBox.Show("Setup failed: " + error.Message, "PC ANYWHERE setup");
            return 1;
        }
        finally
        {
            try
            {
                Directory.Delete(temp, true);
            }
            catch
            {
                // A locked temporary file is not worth an error at the end of a good install.
            }
        }
    }
}
