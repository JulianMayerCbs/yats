# Legt eine Verknüpfung „YATS“ im Startmenü und auf dem Desktop an (mit App-Symbol).
# Danach: Startmenü öffnen → „YATS“ → Rechtsklick → „An Taskleiste anheften“.
# Aufruf (einmalig, im Repo-Ordner):  powershell -ExecutionPolicy Bypass -File .\install-shortcut.ps1
$repo = $PSScriptRoot
$targets = @(
  (Join-Path ([Environment]::GetFolderPath('Programs')) 'YATS.lnk'),
  (Join-Path ([Environment]::GetFolderPath('Desktop')) 'YATS.lnk')
)
$shell = New-Object -ComObject WScript.Shell
foreach ($t in $targets) {
  $lnk = $shell.CreateShortcut($t)
  # cmd.exe als Ziel – eine .cmd-Datei selbst lässt sich nicht an die Taskleiste heften
  $lnk.TargetPath = $env:ComSpec
  $lnk.Arguments = '/c "' + (Join-Path $repo 'start.cmd') + '"'
  $lnk.WorkingDirectory = $repo
  $lnk.IconLocation = (Join-Path $repo 'public\favicon.ico') + ',0'
  $lnk.WindowStyle = 7 # minimiert
  $lnk.Description = 'YATS starten (lokaler Server + Edge)'
  $lnk.Save()
  Write-Host "Angelegt: $t"
}
Write-Host 'Zum Anheften: Startmenü → YATS → Rechtsklick → „An Taskleiste anheften“.'
