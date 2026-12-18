# Legt eine Verknüpfung „YATS“ im Startmenü und/oder auf dem Desktop an (mit App-Symbol).
# Danach: Startmenü öffnen → „YATS“ → Rechtsklick → „An Taskleiste anheften“.
# Aufruf (einmalig, im Repo-Ordner):  powershell -ExecutionPolicy Bypass -File .\install-shortcut.ps1
# Ohne Schalter legt es beide Verknüpfungen an; -StartMenu bzw. -Desktop wählen einzeln. Die Einrichtung
# (tools/shortcut.js) nutzt dasselbe Skript; -StartMenuDir/-DesktopDir ersetzen die Zielordner (z. B. für Tests).
param(
  [switch]$StartMenu,
  [switch]$Desktop,
  [string]$StartMenuDir = [Environment]::GetFolderPath('Programs'),
  [string]$DesktopDir = [Environment]::GetFolderPath('Desktop')
)
$ErrorActionPreference = 'Stop'
if (-not $StartMenu -and -not $Desktop) { $StartMenu = $Desktop = $true }
$repo = $PSScriptRoot
$targets = @()
if ($StartMenu) { $targets += Join-Path $StartMenuDir 'YATS.lnk' }
if ($Desktop) { $targets += Join-Path $DesktopDir 'YATS.lnk' }
$shell = New-Object -ComObject WScript.Shell
foreach ($t in $targets) {
  New-Item -ItemType Directory -Force -Path (Split-Path $t) | Out-Null
  $lnk = $shell.CreateShortcut($t)
  # cmd.exe als Ziel – eine .cmd-Datei selbst lässt sich nicht an die Taskleiste heften
  $lnk.TargetPath = $env:ComSpec
  $lnk.Arguments = '/c "' + (Join-Path $repo 'start.cmd') + '"'
  $lnk.WorkingDirectory = $repo
  $lnk.IconLocation = (Join-Path $repo 'public\favicon.ico') + ',0'
  $lnk.WindowStyle = 7 # minimiert
  $lnk.Description = 'YATS starten (lokaler Server + Edge)'
  $lnk.Save()
  Write-Output "Angelegt: $t"
}
Write-Output 'Zum Anheften: Startmenü → YATS → Rechtsklick → „An Taskleiste anheften“.'
