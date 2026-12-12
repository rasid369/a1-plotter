param(
  [int]$Port = 3467
)

# A1 Plotter tray host.
# Starts the bundled Node server (hidden), shows a notification-area icon:
#   left click  -> open the app in the browser
#   right click -> menu: "Open A1 Plotter" / "Exit" (stops the server and removes the icon)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$appDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$url = "http://127.0.0.1:$Port"

function Open-App { Start-Process $url }

function Test-Port {
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $async = $client.BeginConnect("127.0.0.1", $Port, $null, $null)
    if ($async.AsyncWaitHandle.WaitOne(300) -and $client.Connected) { return $true }
    return $false
  } catch { return $false } finally { $client.Close() }
}

# Single instance: if the tray is already running, just open the browser.
$createdNew = $false
$mutex = New-Object System.Threading.Mutex($true, "Local\A1PlotterTray_$Port", [ref]$createdNew)
if (-not $createdNew) {
  Open-App
  exit 0
}

# Something else already serves this port: do not start a second server.
if (Test-Port) {
  Open-App
  exit 0
}

# Reuse a node.exe from this folder if one is already running, else start one.
$nodeExe = Join-Path $appDir "node.exe"
$proc = Get-Process node -ErrorAction SilentlyContinue |
  Where-Object { $_.Path -and $_.Path.StartsWith($appDir, [StringComparison]::OrdinalIgnoreCase) } |
  Select-Object -First 1

if (-not $proc) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $nodeExe
  $psi.Arguments = '"' + (Join-Path $appDir "server.js") + '"'
  $psi.WorkingDirectory = $appDir
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.EnvironmentVariables["PORT"] = "$Port"
  $psi.EnvironmentVariables["HOSTNAME"] = "127.0.0.1"
  $psi.EnvironmentVariables["A1_LAN_PRINT"] = "1"
  $psi.EnvironmentVariables["NODE_ENV"] = "production"
  $proc = [System.Diagnostics.Process]::Start($psi)
}

# Tray icon (loaded from memory so the file is never locked).
$icon = $null
try {
  $bytes = [System.IO.File]::ReadAllBytes((Join-Path $appDir "favicon.ico"))
  $icon = New-Object System.Drawing.Icon((New-Object System.IO.MemoryStream(, $bytes)))
} catch {
  $icon = [System.Drawing.SystemIcons]::Application
}

$notify = New-Object System.Windows.Forms.NotifyIcon
$notify.Icon = $icon
$notify.Text = "A1 Plotter (starting...)"
$notify.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$openItem = $menu.Items.Add("Open A1 Plotter")
$exitItem = $menu.Items.Add("Exit")
$notify.ContextMenuStrip = $menu

function Stop-Server {
  try { if ($proc -and -not $proc.HasExited) { $proc.Kill() } } catch {}
  Get-Process node -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -and $_.Path.StartsWith($appDir, [StringComparison]::OrdinalIgnoreCase) } |
    ForEach-Object { try { $_.Kill() } catch {} }
}

function Close-Tray {
  $timer.Stop()
  $notify.Visible = $false
  $notify.Dispose()
  [System.Windows.Forms.Application]::Exit()
}

$openItem.add_Click({ Open-App })
$exitItem.add_Click({ Stop-Server; Close-Tray })
$notify.add_MouseClick({
  param($sender, $e)
  if ($e.Button -eq [System.Windows.Forms.MouseButtons]::Left) { Open-App }
})

# Poll: open the browser once the server is ready; quit if the server goes away
# (for example when stopped via the "Stop A1 Plotter" shortcut).
$script:opened = $false
$script:ticks = 0
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 1000
$timer.add_Tick({
  $script:ticks++
  if ($proc.HasExited) { Close-Tray; return }
  if (-not $script:opened) {
    if (Test-Port) {
      $script:opened = $true
      $notify.Text = "A1 Plotter"
      Open-App
    } elseif ($script:ticks -gt 60) {
      Stop-Server
      Close-Tray
    }
  }
})
$timer.Start()

[System.Windows.Forms.Application]::Run()
$mutex.ReleaseMutex()
