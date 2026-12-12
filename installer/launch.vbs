' A1 Plotter launcher.
' Starts the tray host (tray.ps1) completely hidden. The tray host starts the
' bundled Node server, opens the browser and shows the notification-area icon.
Option Explicit

Const PORT = "3467"

Dim sh, fso, appDir, cmd
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
appDir = fso.GetParentFolderName(WScript.ScriptFullName)

cmd = "powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -STA -WindowStyle Hidden" & _
      " -File """ & appDir & "\tray.ps1"" -Port " & PORT

' Window style 0 = hidden, False = do not wait.
sh.Run cmd, 0, False
