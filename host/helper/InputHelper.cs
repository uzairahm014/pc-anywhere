// PC ANYWHERE native helper.
// Build: csc.exe /target:exe /platform:x64 /optimize+ /out:PCAnywhere.Helper.exe InputHelper.cs
// Runs in the logged-in user's interactive session; never install as a service.
// Two modes:
//   PCAnywhere.Helper.exe serve        -> JSON-lines request/response server on stdin/stdout
//   PCAnywhere.Helper.exe capture-audio 48000 2 -> raw little-endian s16le PCM on stdout
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

static class Program
{
    static int Main(string[] args)
    {
        string mode = args.Length > 0 ? args[0] : "serve";
        if (mode == "capture-audio")
        {
            int rate = args.Length > 1 ? int.Parse(args[1], CultureInfo.InvariantCulture) : 48000;
            int ch = args.Length > 2 ? int.Parse(args[2], CultureInfo.InvariantCulture) : 2;
            return AudioCapture.Run(rate, ch);
        }
        if (mode == "monitors")
        {
            Console.WriteLine(Json.Monitors());
            return 0;
        }
        return Server.Run();
    }
}

static class Json
{
    public static string Esc(string s)
    {
        if (s == null) return "null";
        StringBuilder sb = new StringBuilder("\"");
        foreach (char c in s)
        {
            switch (c)
            {
                case '"': sb.Append("\\\""); break;
                case '\\': sb.Append("\\\\"); break;
                case '\n': sb.Append("\\n"); break;
                case '\r': sb.Append("\\r"); break;
                case '\t': sb.Append("\\t"); break;
                default:
                    if (c < 0x20) sb.Append("\\u").Append(((int)c).ToString("x4"));
                    else sb.Append(c);
                    break;
            }
        }
        sb.Append("\"");
        return sb.ToString();
    }

    public static string Ok(string id, string resultJson)
    {
        return "{\"id\":" + Esc(id) + ",\"ok\":true,\"result\":" + resultJson + "}";
    }

    public static string Err(string id, string message)
    {
        return "{\"id\":" + Esc(id) + ",\"ok\":false,\"error\":" + Esc(message) + "}";
    }

    public static string Monitors()
    {
        StringBuilder sb = new StringBuilder("[");
        List<Native.MONITORINFOEX> list = Native.Monitors();
        for (int i = 0; i < list.Count; i++)
        {
            Native.MONITORINFOEX m = list[i];
            if (i > 0) sb.Append(",");
            sb.Append("{\"index\":").Append(i)
              .Append(",\"x\":").Append(m.rcMonitor.Left)
              .Append(",\"y\":").Append(m.rcMonitor.Top)
              .Append(",\"width\":").Append(m.rcMonitor.Right - m.rcMonitor.Left)
              .Append(",\"height\":").Append(m.rcMonitor.Bottom - m.rcMonitor.Top)
              .Append(",\"primary\":").Append(m.dwFlags == 1 ? "true" : "false")
              .Append(",\"name\":").Append(Esc(m.szDevice))
              .Append("}");
        }
        sb.Append("]");
        return sb.ToString();
    }

    // Minimal flat-object parser: enough for the helper protocol (string, number, bool, null).
    public static Dictionary<string, object> ParseFlat(string s)
    {
        Dictionary<string, object> map = new Dictionary<string, object>(StringComparer.Ordinal);
        int i = 0;
        Skip(s, ref i);
        if (i >= s.Length || s[i] != '{') return map;
        i++;
        while (i < s.Length)
        {
            Skip(s, ref i);
            if (i < s.Length && s[i] == '}') { i++; break; }
            if (i < s.Length && s[i] == ',') { i++; continue; }
            string key = ReadString(s, ref i);
            Skip(s, ref i);
            if (i < s.Length && s[i] == ':') i++;
            Skip(s, ref i);
            object val = ReadValue(s, ref i);
            if (key != null) map[key] = val;
        }
        return map;
    }

    static void Skip(string s, ref int i)
    {
        while (i < s.Length && (s[i] == ' ' || s[i] == '\n' || s[i] == '\r' || s[i] == '\t')) i++;
    }

    static string ReadString(string s, ref int i)
    {
        if (i >= s.Length || s[i] != '"') return null;
        i++;
        StringBuilder sb = new StringBuilder();
        while (i < s.Length && s[i] != '"')
        {
            char c = s[i++];
            if (c == '\\' && i < s.Length)
            {
                char e = s[i++];
                if (e == 'n') sb.Append('\n');
                else if (e == 'r') sb.Append('\r');
                else if (e == 't') sb.Append('\t');
                else if (e == 'u')
                {
                    if (i + 4 <= s.Length)
                    {
                        sb.Append((char)int.Parse(s.Substring(i, 4), NumberStyles.HexNumber, CultureInfo.InvariantCulture));
                        i += 4;
                    }
                }
                else sb.Append(e);
            }
            else sb.Append(c);
        }
        i++;
        return sb.ToString();
    }

    static object ReadValue(string s, ref int i)
    {
        if (i >= s.Length) return null;
        char c = s[i];
        if (c == '"') return ReadString(s, ref i);
        if (c == 't') { i += 4; return true; }
        if (c == 'f') { i += 5; return false; }
        if (c == 'n') { i += 4; return null; }
        int start = i;
        while (i < s.Length && "-+.0123456789eE".IndexOf(s[i]) >= 0) i++;
        string num = s.Substring(start, i - start);
        double d;
        if (double.TryParse(num, NumberStyles.Float, CultureInfo.InvariantCulture, out d)) return d;
        return null;
    }

    public static string Str(Dictionary<string, object> o, string k)
    {
        object v;
        if (o != null && o.TryGetValue(k, out v) && v != null) return v as string ?? v.ToString();
        return null;
    }

    public static int Int(Dictionary<string, object> o, string k, int def)
    {
        object v;
        if (o != null && o.TryGetValue(k, out v) && v != null)
        {
            try { return Convert.ToInt32(v, CultureInfo.InvariantCulture); }
            catch { return def; }
        }
        return def;
    }

    public static bool Bool(Dictionary<string, object> o, string k, bool def)
    {
        object v;
        if (o != null && o.TryGetValue(k, out v) && v != null)
        {
            if (v is bool) return (bool)v;
            string sv = v as string;
            if (sv != null) return sv == "true" || sv == "1";
            return Int(o, k, def ? 1 : 0) != 0;
        }
        return def;
    }
}

static class Server
{
    public static int Run()
    {
        Stream stdin = Console.OpenStandardInput();
        StreamWriter outw = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
        outw.AutoFlush = true;
        StreamReader reader = new StreamReader(stdin, new UTF8Encoding(false));
        string line;
        while ((line = reader.ReadLine()) != null)
        {
            if (line.Length == 0) continue;
            string id = "";
            string response;
            try
            {
                Dictionary<string, object> msg = Json.ParseFlat(line);
                id = Json.Str(msg, "id") ?? "";
                string op = Json.Str(msg, "op") ?? "";
                Dictionary<string, object> args = null;
                object rawArgs;
                if (msg.TryGetValue("args", out rawArgs))
                {
                    // args may be an object; re-serialised by the client as a nested value.
                    string s = rawArgs as string;
                    if (s != null) args = Json.ParseFlat(s);
                }
                response = Handle(id, op, msg, args);
            }
            catch (Exception ex)
            {
                response = Json.Err(id, ex.Message);
            }
            outw.WriteLine(response);
        }
        return 0;
    }

    static string Handle(string id, string op, Dictionary<string, object> msg, Dictionary<string, object> args)
    {
        switch (op)
        {
            case "ping":
                return Json.Ok(id, "{\"pong\":true,\"pid\":" + Process.GetCurrentProcess().Id + "}");
            case "monitors":
                return Json.Ok(id, Json.Monitors());
            case "move":
            {
                double nx = Num(msg, "x");
                double ny = Num(msg, "y");
                Native.MoveAbsolute(nx, ny);
                return Json.Ok(id, "{}");
            }
            case "moveRel":
            {
                int dx = Json.Int(msg, "dx", 0);
                int dy = Json.Int(msg, "dy", 0);
                Native.MoveRelative(dx, dy);
                return Json.Ok(id, "{}");
            }
            case "button":
            {
                string b = Json.Str(msg, "button") ?? "left";
                string a = Json.Str(msg, "action") ?? "click";
                Native.Button(b, a);
                return Json.Ok(id, "{}");
            }
            case "wheel":
            {
                int delta = Json.Int(msg, "delta", 120);
                Native.Wheel(delta, false);
                return Json.Ok(id, "{}");
            }
            case "hwheel":
            {
                int delta = Json.Int(msg, "delta", 120);
                Native.Wheel(delta, true);
                return Json.Ok(id, "{}");
            }
            case "key":
            {
                int vk = Json.Int(msg, "vk", 0);
                bool down = Json.Bool(msg, "down", true);
                int scan = Json.Int(msg, "scan", 0);
                bool extended = Json.Bool(msg, "extended", false);
                if (vk <= 0) return Json.Err(id, "vk required");
                Native.Key((ushort)vk, (ushort)scan, down, extended);
                return Json.Ok(id, "{}");
            }
            case "text":
            {
                string text = Json.Str(msg, "text") ?? "";
                Native.Text(text);
                return Json.Ok(id, "{\"length\":" + text.Length + "}");
            }
            case "media":
            {
                string k = Json.Str(msg, "key") ?? "";
                ushort vk;
                bool extended = true;
                switch (k)
                {
                    case "playpause": vk = 0xB3; break;
                    case "next": vk = 0xB0; break;
                    case "prev": vk = 0xB1; break;
                    case "stop": vk = 0xB2; break;
                    case "mute": vk = 0xAD; extended = false; break;
                    case "volup": vk = 0xAF; extended = false; break;
                    case "voldown": vk = 0xAE; extended = false; break;
                    default: return Json.Err(id, "unknown media key: " + k);
                }
                Native.Key(vk, 0, true, extended);
                Native.Key(vk, 0, false, extended);
                return Json.Ok(id, "{\"key\":" + Json.Esc(k) + "}");
            }
            case "clipboard.get":
                return Json.Ok(id, "{\"text\":" + Json.Esc(Native.ClipboardGet()) + "}");
            case "clipboard.set":
            {
                string text = Json.Str(msg, "text") ?? "";
                bool ok = Native.ClipboardSet(text);
                return Json.Ok(id, "{\"ok\":" + (ok ? "true" : "false") + "}");
            }
            case "launch":
            {
                string path = Json.Str(msg, "path");
                string arguments = Json.Str(msg, "args") ?? "";
                if (string.IsNullOrEmpty(path)) return Json.Err(id, "path required");
                ProcessStartInfo psi = new ProcessStartInfo(path, arguments);
                psi.UseShellExecute = true;
                Process p = Process.Start(psi);
                return Json.Ok(id, "{\"pid\":" + (p != null ? p.Id : 0) + "}");
            }
            case "run":
            {
                string file = Json.Str(msg, "path");
                string arguments = Json.Str(msg, "args") ?? "";
                if (string.IsNullOrEmpty(file)) return Json.Err(id, "path required");
                ProcessStartInfo psi = new ProcessStartInfo(file, arguments);
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.RedirectStandardOutput = true;
                psi.RedirectStandardError = true;
                Process p = Process.Start(psi);
                string so = p.StandardOutput.ReadToEnd();
                string se = p.StandardError.ReadToEnd();
                p.WaitForExit(30000);
                StringBuilder sb = new StringBuilder("{\"exitCode\":").Append(p.HasExited ? p.ExitCode : -1);
                sb.Append(",\"stdout\":").Append(Json.Esc(Trim(so)));
                sb.Append(",\"stderr\":").Append(Json.Esc(Trim(se)));
                sb.Append("}");
                return Json.Ok(id, sb.ToString());
            }
            case "elevated":
            {
                string file = Json.Str(msg, "path");
                string arguments = Json.Str(msg, "args") ?? "";
                if (string.IsNullOrEmpty(file)) return Json.Err(id, "path required");
                ProcessStartInfo psi = new ProcessStartInfo(file, arguments);
                psi.UseShellExecute = true;
                psi.Verb = "runas"; // triggers the real Windows UAC prompt; never silent
                Process p = Process.Start(psi);
                return Json.Ok(id, "{\"pid\":" + (p != null ? p.Id : 0) + "}");
            }
            case "clickpx":
            {
                int x = Json.Int(msg, "x", 0);
                int y = Json.Int(msg, "y", 0);
                string button = Json.Str(msg, "button") ?? "left";
                string action = Json.Str(msg, "action") ?? "click";
                Native.SetCursorPos(x, y);
                Native.Button(button, action);
                return Json.Ok(id, "{\"x\":" + x + ",\"y\":" + y + "}");
            }
            case "wallpaper":
            {
                string path = Json.Str(msg, "path");
                if (string.IsNullOrEmpty(path)) return Json.Err(id, "path required");
                bool ok = Native.SetWallpaper(path);
                return Json.Ok(id, "{\"ok\":" + (ok ? "true" : "false") + "}");
            }
            case "message":
            {
                string text = Json.Str(msg, "text") ?? "";
                Native.Message(text);
                return Json.Ok(id, "{}");
            }
            case "monitorOff":
                Native.MonitorOff();
                return Json.Ok(id, "{}");
            case "focus":
            {
                int pid = Json.Int(msg, "pid", 0);
                if (pid <= 0) return Json.Err(id, "pid required");
                bool ok = Native.FocusProcess(pid);
                return Json.Ok(id, "{\"ok\":" + (ok ? "true" : "false") + "}");
            }
            case "cursor":
            {
                Native.POINT pt;
                Native.GetCursorPos(out pt);
                return Json.Ok(id, "{\"x\":" + pt.X + ",\"y\":" + pt.Y + "}");
            }
            case "session":
            {
                IntPtr h = Native.WTSGetActiveConsoleSessionId();
                return Json.Ok(id, "{\"consoleSession\":" + h.ToInt64() + "}");
            }
            case "screenLocked":
                return Json.Ok(id, "{\"locked\":" + (Native.IsSessionLocked() ? "true" : "false") + "}");
            default:
                return Json.Err(id, "unknown op: " + op);
        }
    }

    static string Trim(string s)
    {
        if (s == null) return "";
        if (s.Length > 4000) return s.Substring(0, 4000);
        return s;
    }

    static double Num(Dictionary<string, object> o, string k)
    {
        object v;
        if (o != null && o.TryGetValue(k, out v) && v != null)
        {
            try { return Convert.ToDouble(v, CultureInfo.InvariantCulture); }
            catch { return 0; }
        }
        return 0;
    }
}

static class Native
{
    [StructLayout(LayoutKind.Sequential)]
    public struct POINT { public int X; public int Y; }

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct MONITORINFOEX
    {
        public int cbSize;
        public RECT rcMonitor;
        public RECT rcWork;
        public int dwFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
        public string szDevice;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MOUSEINPUT
    {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct KEYBDINPUT
    {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Explicit)]
    public struct INPUTUNION
    {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct INPUT
    {
        public uint type;
        public INPUTUNION u;
    }

    public const uint INPUT_MOUSE = 0;
    public const uint INPUT_KEYBOARD = 1;
    public const uint KEYEVENTF_KEYUP = 0x0002;
    public const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
    public const uint KEYEVENTF_UNICODE = 0x0004;
    public const uint KEYEVENTF_SCANCODE = 0x0008;
    public const uint MOUSEEVENTF_MOVE = 0x0001;
    public const uint MOUSEEVENTF_ABSOLUTE = 0x8000;
    public const uint MOUSEEVENTF_VIRTUALDESK = 0x4000;
    public const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    public const uint MOUSEEVENTF_LEFTUP = 0x0004;
    public const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
    public const uint MOUSEEVENTF_RIGHTUP = 0x0010;
    public const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
    public const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
    public const uint MOUSEEVENTF_XDOWN = 0x0080;
    public const uint MOUSEEVENTF_XUP = 0x0100;
    public const uint MOUSEEVENTF_WHEEL = 0x0800;
    public const uint MOUSEEVENTF_HWHEEL = 0x01000;

    [DllImport("user32.dll", SetLastError = true)]
    public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

    [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
    [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
    [DllImport("user32.dll")] public static extern int GetSystemMetrics(int nIndex);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("kernel32.dll")] public static extern IntPtr WTSGetActiveConsoleSessionId();
    [DllImport("kernel32.dll")] public static extern int GetCurrentProcessId();

    public delegate bool MonitorEnumProc(IntPtr hMonitor, IntPtr hdc, ref RECT rect, IntPtr data);

    [DllImport("user32.dll")] public static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, MonitorEnumProc cb, IntPtr data);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFOEX info);

    public static List<MONITORINFOEX> Monitors()
    {
        List<MONITORINFOEX> list = new List<MONITORINFOEX>();
        MonitorEnumProc cb = delegate(IntPtr h, IntPtr hdc, ref RECT r, IntPtr d)
        {
            MONITORINFOEX info = new MONITORINFOEX();
            info.cbSize = Marshal.SizeOf(typeof(MONITORINFOEX));
            if (GetMonitorInfo(h, ref info)) list.Add(info);
            return true;
        };
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, cb, IntPtr.Zero);
        return list;
    }

    public static void MoveAbsolute(double nx, double ny)
    {
        int vx = GetSystemMetrics(76); // SM_XVIRTUALSCREEN
        int vy = GetSystemMetrics(77);
        int vw = GetSystemMetrics(78);
        int vh = GetSystemMetrics(79);
        if (vw <= 1) vw = 1920;
        if (vh <= 1) vh = 1080;
        INPUT input = new INPUT();
        input.type = INPUT_MOUSE;
        input.u.mi.dx = (int)Math.Round(vx + nx * (vw - 1));
        input.u.mi.dy = (int)Math.Round(vy + ny * (vh - 1));
        input.u.mi.dwFlags = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK;
        SendInput(1, new INPUT[] { input }, Marshal.SizeOf(typeof(INPUT)));
    }

    public static void MoveRelative(int dx, int dy)
    {
        INPUT input = new INPUT();
        input.type = INPUT_MOUSE;
        input.u.mi.dx = dx;
        input.u.mi.dy = dy;
        input.u.mi.dwFlags = MOUSEEVENTF_MOVE;
        SendInput(1, new INPUT[] { input }, Marshal.SizeOf(typeof(INPUT)));
    }

    public static void Button(string button, string action)
    {
        uint downFlag = MOUSEEVENTF_LEFTDOWN, upFlag = MOUSEEVENTF_LEFTUP;
        uint data = 0;
        if (button == "right") { downFlag = MOUSEEVENTF_RIGHTDOWN; upFlag = MOUSEEVENTF_RIGHTUP; }
        else if (button == "middle") { downFlag = MOUSEEVENTF_MIDDLEDOWN; upFlag = MOUSEEVENTF_MIDDLEUP; }
        else if (button == "x1") { downFlag = MOUSEEVENTF_XDOWN; upFlag = MOUSEEVENTF_XUP; data = 1; }
        else if (button == "x2") { downFlag = MOUSEEVENTF_XDOWN; upFlag = MOUSEEVENTF_XUP; data = 2; }

        if (action == "down" || action == "click" || action == "double")
        {
            SendMouse(downFlag, data);
        }
        if (action == "up" || action == "click" || action == "double")
        {
            SendMouse(upFlag, data);
        }
        if (action == "double")
        {
            SendMouse(downFlag, data);
            SendMouse(upFlag, data);
        }
    }

    static void SendMouse(uint flags, uint data)
    {
        INPUT input = new INPUT();
        input.type = INPUT_MOUSE;
        input.u.mi.mouseData = data;
        input.u.mi.dwFlags = flags;
        SendInput(1, new INPUT[] { input }, Marshal.SizeOf(typeof(INPUT)));
    }

    public static void Wheel(int delta, bool horizontal)
    {
        INPUT input = new INPUT();
        input.type = INPUT_MOUSE;
        input.u.mi.mouseData = (uint)delta;
        input.u.mi.dwFlags = horizontal ? MOUSEEVENTF_HWHEEL : MOUSEEVENTF_WHEEL;
        SendInput(1, new INPUT[] { input }, Marshal.SizeOf(typeof(INPUT)));
    }

    public static void Key(ushort vk, ushort scan, bool down, bool extended)
    {
        INPUT input = new INPUT();
        input.type = INPUT_KEYBOARD;
        input.u.ki.wVk = vk;
        input.u.ki.wScan = scan;
        uint flags = down ? 0u : KEYEVENTF_KEYUP;
        if (scan > 0 && vk == 0) flags |= KEYEVENTF_SCANCODE;
        if (extended) flags |= KEYEVENTF_EXTENDEDKEY;
        input.u.ki.dwFlags = flags;
        SendInput(1, new INPUT[] { input }, Marshal.SizeOf(typeof(INPUT)));
    }

    public static void Text(string text)
    {
        if (string.IsNullOrEmpty(text)) return;
        List<INPUT> batch = new List<INPUT>();
        foreach (char c in text)
        {
            INPUT down = new INPUT();
            down.type = INPUT_KEYBOARD;
            down.u.ki.wScan = (ushort)c;
            down.u.ki.dwFlags = KEYEVENTF_UNICODE;
            batch.Add(down);
            INPUT up = new INPUT();
            up.type = INPUT_KEYBOARD;
            up.u.ki.wScan = (ushort)c;
            up.u.ki.dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP;
            batch.Add(up);
            if (batch.Count >= 256)
            {
                SendInput((uint)batch.Count, batch.ToArray(), Marshal.SizeOf(typeof(INPUT)));
                batch.Clear();
            }
        }
        if (batch.Count > 0) SendInput((uint)batch.Count, batch.ToArray(), Marshal.SizeOf(typeof(INPUT)));
    }

    [DllImport("user32.dll")] static extern bool OpenClipboard(IntPtr hWndNewOwner);
    [DllImport("user32.dll")] static extern bool CloseClipboard();
    [DllImport("user32.dll")] static extern bool EmptyClipboard();
    [DllImport("user32.dll")] static extern IntPtr GetClipboardData(uint uFormat);
    [DllImport("user32.dll")] static extern IntPtr SetClipboardData(uint uFormat, IntPtr hMem);
    [DllImport("user32.dll")] static extern bool IsClipboardFormatAvailable(uint format);
    [DllImport("kernel32.dll")] static extern IntPtr GlobalAlloc(uint uFlags, UIntPtr dwBytes);
    [DllImport("kernel32.dll")] static extern IntPtr GlobalLock(IntPtr hMem);
    [DllImport("kernel32.dll")] static extern bool GlobalUnlock(IntPtr hMem);
    [DllImport("kernel32.dll")] static extern IntPtr GlobalFree(IntPtr hMem);
    const uint CF_UNICODETEXT = 13;
    const uint GMEM_MOVEABLE = 0x0002;

    public static string ClipboardGet()
    {
        for (int attempt = 0; attempt < 12; attempt++)
        {
            if (OpenClipboard(IntPtr.Zero))
            {
                try
                {
                    if (!IsClipboardFormatAvailable(CF_UNICODETEXT)) return "";
                    IntPtr h = GetClipboardData(CF_UNICODETEXT);
                    if (h == IntPtr.Zero) return "";
                    IntPtr p = GlobalLock(h);
                    if (p == IntPtr.Zero) return "";
                    try { return Marshal.PtrToStringUni(p) ?? ""; }
                    finally { GlobalUnlock(h); }
                }
                finally { CloseClipboard(); }
            }
            Thread.Sleep(20);
        }
        return "";
    }

    public static bool ClipboardSet(string text)
    {
        if (text == null) text = "";
        for (int attempt = 0; attempt < 12; attempt++)
        {
            if (OpenClipboard(IntPtr.Zero))
            {
                try
                {
                    EmptyClipboard();
                    IntPtr mem = GlobalAlloc(GMEM_MOVEABLE, (UIntPtr)((text.Length + 1) * 2));
                    if (mem == IntPtr.Zero) return false;
                    IntPtr target = GlobalLock(mem);
                    if (target == IntPtr.Zero) return false;
                    try { Marshal.Copy(text.ToCharArray(), 0, target, text.Length); Marshal.WriteInt16(target, text.Length * 2, 0); }
                    finally { GlobalUnlock(mem); }
                    if (SetClipboardData(CF_UNICODETEXT, mem) == IntPtr.Zero) { GlobalFree(mem); return false; }
                    return true;
                }
                finally { CloseClipboard(); }
            }
            Thread.Sleep(20);
        }
        return false;
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool SystemParametersInfo(uint uiAction, uint uiParam, string pvParam, uint fWinIni);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int MessageBoxW(IntPtr hWnd, string text, string caption, uint type);
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lParam);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hWnd, int cmd);
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    public static bool SetWallpaper(string path)
    {
        // SPI_SETDESKWALLPAPER, written to the user profile and broadcast to open windows.
        return SystemParametersInfo(0x0014, 0, path, 0x01 | 0x02);
    }

    public static void Message(string text)
    {
        // A message box must not block the helper, so it lives on its own thread.
        string body = text ?? "";
        Thread th = new Thread(delegate() { MessageBoxW(IntPtr.Zero, body, "PC ANYWHERE", 0x40); });
        th.IsBackground = true;
        th.Start();
    }

    public static void MonitorOff()
    {
        // WM_SYSCOMMAND / SC_MONITORPOWER with 2 turns the display off until the next input.
        SendMessage(new IntPtr(0xffff), 0x0112, new IntPtr(0xF170), new IntPtr(2));
    }

    public static bool FocusProcess(int pid)
    {
        IntPtr found = IntPtr.Zero;
        EnumWindowsProc cb = delegate(IntPtr h, IntPtr l)
        {
            uint owner;
            GetWindowThreadProcessId(h, out owner);
            if (owner == (uint)pid && IsWindowVisible(h))
            {
                found = h;
                return false;
            }
            return true;
        };
        EnumWindows(cb, IntPtr.Zero);
        if (found == IntPtr.Zero) return false;
        ShowWindow(found, 9); // SW_RESTORE
        return SetForegroundWindow(found);
    }

    [DllImport("user32.dll")] static extern IntPtr OpenInputDesktop(uint dwFlags, bool fInherit, uint dwDesiredAccess);
    [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr hDesktop);
    const uint DESKTOP_SWITCHDESKTOP = 0x0100;

    public static bool IsSessionLocked()
    {
        IntPtr d = OpenInputDesktop(0, false, DESKTOP_SWITCHDESKTOP);
        if (d == IntPtr.Zero) return true;
        CloseDesktop(d);
        return false;
    }
}

// WASAPI loopback capture: system audio with no extra driver.
// Writes interleaved little-endian s16le PCM to stdout.
static class AudioCapture
{
    const int AUDCLNT_SHAREMODE_SHARED = 0;
    const uint AUDCLNT_STREAMFLAGS_LOOPBACK = 0x00020000;
    const int eRender = 0;
    const int eConsole = 0;

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    class MMDeviceEnumeratorComObject { }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator
    {
        int EnumAudioEndpoints(int dataFlow, int stateMask, out IntPtr devices);
        int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice
    {
        int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
    }

    [ComImport, Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioClient
    {
        int Initialize(int shareMode, uint streamFlags, long hnsBufferDuration, long hnsPeriodicity, IntPtr format, IntPtr audioSessionGuid);
        int GetBufferSize(out uint bufferFrames);
        int GetStreamLatency(out long latency);
        int GetCurrentPadding(out uint padding);
        int IsFormatSupported(int shareMode, IntPtr format, out IntPtr closestMatch);
        int GetMixFormat(out IntPtr deviceFormat);
        int GetDevicePeriod(out long defaultPeriod, out long minPeriod);
        int Start();
        int Stop();
        int Reset();
        int SetEventHandle(IntPtr eventHandle);
        int GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object service);
    }

    [ComImport, Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioCaptureClient
    {
        int GetBuffer(out IntPtr data, out uint numFrames, out uint flags, out long devicePosition, out long qpcPosition);
        int ReleaseBuffer(uint numFrames);
        int GetNextPacketSize(out uint numFrames);
    }

    const uint AUDCLNT_BUFFERFLAGS_SILENT = 0x2;

    public static int Run(int rate, int channels)
    {
        try
        {
            IMMDeviceEnumerator enumerator = (IMMDeviceEnumerator)new MMDeviceEnumeratorComObject();
            IMMDevice device;
            int hr = enumerator.GetDefaultAudioEndpoint(eRender, eConsole, out device);
            if (hr != 0) { Console.Error.WriteLine("no default render endpoint: " + hr); return 2; }

            Guid iid = typeof(IAudioClient).GUID;
            object obj;
            hr = device.Activate(ref iid, 1, IntPtr.Zero, out obj); // CLSCTX_ALL
            if (hr != 0) { Console.Error.WriteLine("activate failed: " + hr); return 2; }
            IAudioClient client = (IAudioClient)obj;

            IntPtr mixPtr;
            hr = client.GetMixFormat(out mixPtr);
            if (hr != 0) { Console.Error.WriteLine("GetMixFormat failed: " + hr); return 2; }
            WAVEFORMATEX mix = (WAVEFORMATEX)Marshal.PtrToStructure(mixPtr, typeof(WAVEFORMATEX));
            int mixRate = (int)mix.nSamplesPerSec;
            int mixCh = mix.nChannels;
            int mixBits = mix.wBitsPerSample;

            Console.Error.WriteLine("mixformat " + mixRate + "Hz " + mixCh + "ch " + mixBits + "bit tag=" + mix.wFormatTag);

            hr = client.Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK, 200000L * 10, 0, mixPtr, IntPtr.Zero);
            if (hr != 0) { Console.Error.WriteLine("Initialize failed: " + hr); return 2; }
            Console.Error.WriteLine("loopback initialized");

            Guid capIid = typeof(IAudioCaptureClient).GUID;
            object capObj;
            hr = client.GetService(ref capIid, out capObj);
            if (hr != 0) { Console.Error.WriteLine("GetService failed: " + hr); return 2; }
            Console.Error.WriteLine("got capture client");
            IAudioCaptureClient capture = (IAudioCaptureClient)capObj;
            uint bufferFrames;
            client.GetBufferSize(out bufferFrames);
            Console.Error.WriteLine("buffer frames " + bufferFrames);
            hr = client.Start();
            Console.Error.WriteLine("started hr=" + hr);
            if (hr != 0) return 2;

            Stream stdout = Console.OpenStandardOutput();
            Resampler resampler = new Resampler(mixRate, rate, mixCh, channels);
            byte[] scratch = new byte[8192];
            Stopwatch clock = Stopwatch.StartNew();
            long framesWritten = 0;

            long lastLog = 0;
            long packetCount = 0;
            while (true)
            {
                uint packet;
                hr = capture.GetNextPacketSize(out packet);
                if (hr != 0) { Console.Error.WriteLine("GetNextPacketSize hr=" + hr); break; }
                packetCount += packet;
                if (clock.ElapsedMilliseconds - lastLog > 2000)
                {
                    lastLog = clock.ElapsedMilliseconds;
                    Console.Error.WriteLine("diag elapsed=" + clock.ElapsedMilliseconds + "ms frames=" + packetCount + " next=" + packet + " written=" + framesWritten);
                }
                if (packet == 0)
                {
                    // Pace to real time so the byte stream is a clock-accurate PCM feed.
                    long target = (long)(framesWritten * 1000.0 / rate);
                    long wait = target - clock.ElapsedMilliseconds;
                    if (wait > 0) Thread.Sleep((int)Math.Min(wait, 20));
                    else Thread.Sleep(2);
                    continue;
                }
                IntPtr data;
                uint numFrames;
                uint flags;
                long devPos, qpcPos;
                hr = capture.GetBuffer(out data, out numFrames, out flags, out devPos, out qpcPos);
                if (hr != 0) break;
                bool silent = (flags & AUDCLNT_BUFFERFLAGS_SILENT) != 0;
                int bytes = (int)numFrames * mixCh * (mixBits / 8);
                if (bytes > scratch.Length) scratch = new byte[bytes];
                if (!silent && data != IntPtr.Zero) Marshal.Copy(data, scratch, 0, bytes);
                else Array.Clear(scratch, 0, bytes);
                float[] interleaved = new float[numFrames * mixCh];
                if (!silent && data != IntPtr.Zero) DecodePcm(scratch, interleaved, (int)numFrames * mixCh, mixBits);
                capture.ReleaseBuffer(numFrames);
                byte[] pcm = resampler.Process(interleaved);
                if (pcm.Length > 0)
                {
                    stdout.Write(pcm, 0, pcm.Length);
                    stdout.Flush();
                    framesWritten += pcm.Length / (channels * 2);
                }
            }
            return 0;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine(ex.ToString());
            return 1;
        }
    }

    static void DecodePcm(byte[] src, float[] dst, int samples, int bits)
    {
        if (bits == 16)
        {
            for (int i = 0; i < samples; i++) dst[i] = BitConverter.ToInt16(src, i * 2) / 32768f;
        }
        else if (bits == 32)
        {
            // Shared-mode mix format is 32-bit; IEEE float is the normal case.
            for (int i = 0; i < samples; i++)
            {
                float f = BitConverter.ToSingle(src, i * 4);
                dst[i] = float.IsNaN(f) || float.IsInfinity(f) ? 0f : f;
            }
        }
        else if (bits == 24)
        {
            for (int i = 0; i < samples; i++)
            {
                int b0 = src[i * 3], b1 = src[i * 3 + 1], b2 = src[i * 3 + 2];
                int v = (b0 | (b1 << 8) | (b2 << 16));
                if ((v & 0x800000) != 0) v |= unchecked((int)0xFF000000);
                dst[i] = v / 8388608f;
            }
        }
    }

    [StructLayout(LayoutKind.Sequential, Pack = 2)]
    struct WAVEFORMATEX
    {
        public ushort wFormatTag;
        public ushort nChannels;
        public uint nSamplesPerSec;
        public uint nAvgBytesPerSec;
        public ushort nBlockAlign;
        public ushort wBitsPerSample;
        public ushort cbSize;
    }

    sealed class Resampler
    {
        readonly int inRate, outRate, inCh, outCh;
        readonly List<float> carry = new List<float>();
        double pos; // read position in frames, relative to carry[0]

        public Resampler(int inRate, int outRate, int inCh, int outCh)
        {
            this.inRate = inRate; this.outRate = outRate; this.inCh = inCh; this.outCh = outCh;
        }

        public byte[] Process(float[] input)
        {
            if (inCh <= 0 || outCh <= 0) return new byte[0];
            int frames = input.Length / inCh;
            for (int i = 0; i < frames * inCh; i++) carry.Add(input[i]);
            int carryFrames = carry.Count / inCh;
            if (carryFrames < 2) return new byte[0];

            double step = (double)inRate / outRate;
            int maxOut = (int)((carryFrames - 1) / step) + 2;
            if (maxOut < 0) maxOut = 0;
            short[] outSamples = new short[maxOut * outCh];
            int n = 0;

            while (pos + 1.0 < carryFrames)
            {
                int i0 = (int)pos;
                float frac = (float)(pos - i0);
                for (int c = 0; c < outCh; c++)
                {
                    int sc = c < inCh ? c : inCh - 1;
                    float a = carry[i0 * inCh + sc];
                    float b = carry[(i0 + 1) * inCh + sc];
                    float v = a + (b - a) * frac;
                    if (v > 1f) v = 1f;
                    if (v < -1f) v = -1f;
                    outSamples[n++] = (short)(v * 32767f);
                }
                pos += step;
            }

            int drop = (int)pos;
            if (drop > 0)
            {
                carry.RemoveRange(0, drop * inCh);
                pos -= drop;
            }

            byte[] bytes = new byte[n * 2];
            for (int i = 0; i < n; i++)
            {
                short s = outSamples[i];
                bytes[i * 2] = (byte)(s & 0xFF);
                bytes[i * 2 + 1] = (byte)((s >> 8) & 0xFF);
            }
            return bytes;
        }
    }
}
