/**
 * Fifty ready commands for the Terminal tab. Every one only reads from the PC: it lists, counts or
 * asks Windows a question. None of them deletes, stops or changes anything, so a wrong tap costs a
 * scroll, not a repair. The list is a library, not a runner: a tap puts the command in the box and
 * the owner presses Run.
 */

export type CommandGroup = 'System' | 'Disks' | 'Network' | 'Processes' | 'Services' | 'Hardware' | 'Windows'

export type SavedCommand = {
  id: string
  label: string
  group: CommandGroup
  hint: string
  cmd: string
}

export const COMMAND_GROUPS: CommandGroup[] = [
  'System',
  'Disks',
  'Network',
  'Processes',
  'Services',
  'Hardware',
  'Windows',
]

export const COMMANDS: SavedCommand[] = [
  // System
  { id: 'psver', label: 'PowerShell version', group: 'System', hint: 'which shell answers here', cmd: '$PSVersionTable.PSVersion' },
  { id: 'now', label: 'Date and time on the PC', group: 'System', hint: 'the PC clock', cmd: 'Get-Date' },
  { id: 'osver', label: 'Windows version', group: 'System', hint: 'build number, not the marketing name', cmd: '[Environment]::OSVersion.Version' },
  { id: 'ostitle', label: 'Windows name', group: 'System', hint: 'edition and build', cmd: 'Get-CimInstance Win32_OperatingSystem | Select-Object Caption, Version, BuildNumber' },
  { id: 'boot', label: 'Last boot time', group: 'System', hint: 'when the PC last started', cmd: '(Get-CimInstance Win32_OperatingSystem).LastBootUpTime' },
  { id: 'uptime', label: 'How long the PC has run', group: 'System', hint: 'days, hours and minutes', cmd: '(Get-Date) - (Get-CimInstance Win32_OperatingSystem).LastBootUpTime' },
  { id: 'maker', label: 'PC make and model', group: 'System', hint: 'the machine itself', cmd: 'Get-CimInstance Win32_ComputerSystem | Select-Object Manufacturer, Model, TotalPhysicalMemory' },
  { id: 'bios', label: 'BIOS and serial', group: 'System', hint: 'firmware version', cmd: 'Get-CimInstance Win32_BIOS | Select-Object Manufacturer, SMBIOSBIOSVersion, SerialNumber' },
  { id: 'who', label: 'Signed-in user', group: 'System', hint: 'the name commands run as', cmd: 'whoami' },
  { id: 'host', label: 'PC name', group: 'System', hint: 'the network name', cmd: 'hostname' },
  { id: 'tz', label: 'Time zone', group: 'System', hint: 'the clock setting', cmd: 'Get-TimeZone' },
  { id: 'culture', label: 'Language and region', group: 'System', hint: 'date and number format', cmd: 'Get-Culture' },
  { id: 'where', label: 'Current folder', group: 'System', hint: 'where a command starts', cmd: 'Get-Location' },
  { id: 'env', label: 'Environment names', group: 'System', hint: 'first 20 settings', cmd: 'Get-ChildItem Env: | Select-Object -First 20 Name, Value' },

  // Disks
  { id: 'drives', label: 'Drives', group: 'Disks', hint: 'letters and free space', cmd: 'Get-PSDrive -PSProvider FileSystem' },
  { id: 'volumes', label: 'Volumes with free space', group: 'Disks', hint: 'size and free GB', cmd: "Get-Volume | Select-Object DriveLetter, FileSystemLabel, @{n='FreeGB';e={[math]::Round($_.SizeRemaining/1GB,1)}}, @{n='SizeGB';e={[math]::Round($_.Size/1GB,1)}}" },
  { id: 'disks', label: 'Physical disks', group: 'Disks', hint: 'type and health', cmd: "Get-PhysicalDisk | Select-Object FriendlyName, MediaType, HealthStatus, @{n='SizeGB';e={[math]::Round($_.Size/1GB)}}" },
  { id: 'diskspace', label: 'Space free on each drive', group: 'Disks', hint: 'GB free and total', cmd: "Get-CimInstance Win32_LogicalDisk | Select-Object DeviceID, @{n='FreeGB';e={[math]::Round($_.FreeSpace/1GB,1)}}, @{n='SizeGB';e={[math]::Round($_.Size/1GB,1)}}" },
  { id: 'downloads', label: 'Newest Downloads', group: 'Disks', hint: '15 files with dates', cmd: 'Get-ChildItem $env:USERPROFILE\\Downloads | Select-Object -First 15 Name, Length, LastWriteTime' },
  { id: 'temp', label: 'Size of your temp folder', group: 'Disks', hint: 'total in MB', cmd: "Get-ChildItem $env:TEMP -Recurse -ErrorAction SilentlyContinue | Measure-Object Length -Sum | Select-Object Count, @{n='MB';e={[math]::Round($_.Sum/1MB)}}" },
  { id: 'root', label: 'Folders at the top of C:', group: 'Disks', hint: 'what is on the system drive', cmd: 'Get-ChildItem C:\\ -Directory | Select-Object Name' },

  // Network
  { id: 'ipconfig', label: 'Network addresses', group: 'Network', hint: 'the full ipconfig', cmd: 'ipconfig' },
  { id: 'ips', label: 'IPv4 addresses', group: 'Network', hint: 'one line per adapter', cmd: 'Get-NetIPAddress -AddressFamily IPv4 | Select-Object InterfaceAlias, IPAddress' },
  { id: 'adapters', label: 'Network adapters', group: 'Network', hint: 'link speed and state', cmd: 'Get-NetAdapter | Select-Object Name, Status, LinkSpeed' },
  { id: 'ports', label: 'Ports that listen', group: 'Network', hint: 'first 20, with the process', cmd: 'Get-NetTCPConnection -State Listen | Select-Object -First 20 LocalAddress, LocalPort, OwningProcess' },
  { id: 'ping', label: 'Ping 8.8.8.8 three times', group: 'Network', hint: 'does the internet answer', cmd: 'Test-Connection 8.8.8.8 -Count 3' },
  { id: 'dns', label: 'Look up google.com', group: 'Network', hint: 'the DNS answer', cmd: 'Resolve-DnsName google.com' },
  { id: 'dnsservers', label: 'DNS servers in use', group: 'Network', hint: 'who answers names', cmd: 'Get-DnsClientServerAddress -AddressFamily IPv4' },
  { id: 'route', label: 'Default route', group: 'Network', hint: 'the gateway out', cmd: 'Get-NetRoute -DestinationPrefix 0.0.0.0/0' },

  // Processes
  { id: 'topcpu', label: 'Busiest apps by CPU', group: 'Processes', hint: 'top 10', cmd: "Get-Process | Sort-Object CPU -Descending | Select-Object -First 10 ProcessName, CPU, @{n='MB';e={[math]::Round($_.WorkingSet64/1MB)}}" },
  { id: 'topmem', label: 'Biggest apps by memory', group: 'Processes', hint: 'top 10', cmd: "Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 10 ProcessName, @{n='MB';e={[math]::Round($_.WorkingSet64/1MB)}}" },
  { id: 'proccount', label: 'How many processes run', group: 'Processes', hint: 'one number', cmd: 'Get-Process | Measure-Object' },
  { id: 'startup', label: 'Startup programs', group: 'Processes', hint: 'what starts with Windows', cmd: 'Get-CimInstance Win32_StartupCommand | Select-Object Name, Command' },
  { id: 'windows', label: 'Windows that are open', group: 'Processes', hint: 'apps with a visible window', cmd: 'Get-Process | Where-Object MainWindowTitle | Select-Object ProcessName, MainWindowTitle' },

  // Services
  { id: 'running', label: 'Services that run', group: 'Services', hint: 'first 15', cmd: "Get-Service | Where-Object Status -eq 'Running' | Select-Object -First 15 Name, DisplayName" },
  { id: 'stopped', label: 'Services that are stopped', group: 'Services', hint: 'first 15', cmd: "Get-Service | Where-Object Status -ne 'Running' | Select-Object -First 15 Name, Status" },
  { id: 'servicecount', label: 'Service count by state', group: 'Services', hint: 'running against stopped', cmd: 'Get-Service | Group-Object Status | Select-Object Name, Count' },
  { id: 'tasks', label: 'Scheduled tasks ready', group: 'Services', hint: 'first 15', cmd: "Get-ScheduledTask | Where-Object State -eq 'Ready' | Select-Object -First 15 TaskName" },

  // Hardware
  { id: 'gpu', label: 'Graphics card', group: 'Hardware', hint: 'name and driver', cmd: 'Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion' },
  { id: 'cpu', label: 'Processor', group: 'Hardware', hint: 'cores and threads', cmd: 'Get-CimInstance Win32_Processor | Select-Object Name, NumberOfCores, NumberOfLogicalProcessors' },
  { id: 'ram', label: 'Memory modules', group: 'Hardware', hint: 'size and speed of each', cmd: "Get-CimInstance Win32_PhysicalMemory | Select-Object BankLabel, @{n='GB';e={$_.Capacity/1GB}}, Speed" },
  { id: 'battery', label: 'Battery', group: 'Hardware', hint: 'charge and mains state', cmd: 'Get-CimInstance Win32_Battery | Select-Object BatteryStatus, EstimatedChargeRemaining' },
  { id: 'printers', label: 'Printers', group: 'Hardware', hint: 'name and state', cmd: 'Get-CimInstance Win32_Printer | Select-Object Name, PrinterStatus' },
  { id: 'sound', label: 'Sound devices', group: 'Hardware', hint: 'what plays audio', cmd: 'Get-CimInstance Win32_SoundDevice | Select-Object Name, Status' },
  { id: 'monitors', label: 'Monitors', group: 'Hardware', hint: 'what Windows reports', cmd: 'Get-CimInstance Win32_DesktopMonitor | Select-Object Name, ScreenWidth, ScreenHeight' },
  { id: 'displays', label: 'Display modes', group: 'Hardware', hint: 'resolution and refresh rate', cmd: 'Get-CimInstance Win32_VideoController | Select-Object CurrentHorizontalResolution, CurrentVerticalResolution, CurrentRefreshRate' },

  // Windows
  { id: 'hotfix', label: 'Last Windows updates', group: 'Windows', hint: '8 newest', cmd: 'Get-HotFix | Sort-Object InstalledOn -Descending | Select-Object -First 8 HotFixID, InstalledOn' },
  { id: 'events', label: 'Last 10 system events', group: 'Windows', hint: 'time, id and source', cmd: 'Get-WinEvent -LogName System -MaxEvents 10 | Select-Object TimeCreated, Id, ProviderName' },
  { id: 'users', label: 'Local user accounts', group: 'Windows', hint: 'name and disabled state', cmd: 'Get-CimInstance Win32_UserAccount -Filter "LocalAccount=True" | Select-Object Name, Disabled' },
  { id: 'fonts', label: 'How many fonts are installed', group: 'Windows', hint: 'one number', cmd: '(New-Object System.Drawing.Text.InstalledFontCollection).Families.Count' },
]
