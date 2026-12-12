' A1 Plotter: stops the bundled server and the tray icon.
' Only terminates processes that belong to this installation folder, never
' other Node.js or PowerShell processes on the machine.
Option Explicit

Dim fso, appDir, wmi, procs, p, path, cmdLine
Set fso = CreateObject("Scripting.FileSystemObject")
appDir = LCase(fso.GetParentFolderName(WScript.ScriptFullName)) & "\"

On Error Resume Next
Set wmi = GetObject("winmgmts:\\.\root\cimv2")

' 1) Stop the server. The tray host notices this and removes its own icon.
Set procs = wmi.ExecQuery("SELECT ExecutablePath FROM Win32_Process WHERE Name = 'node.exe'")
For Each p In procs
  path = ""
  path = LCase(p.ExecutablePath)
  If Len(path) > 0 Then
    If Left(path, Len(appDir)) = appDir Then p.Terminate
  End If
Next

' 2) Give the tray a moment to exit cleanly, then end any leftover tray host.
WScript.Sleep 2500
Set procs = wmi.ExecQuery("SELECT CommandLine FROM Win32_Process WHERE Name = 'powershell.exe'")
For Each p In procs
  cmdLine = ""
  cmdLine = LCase(p.CommandLine)
  If InStr(cmdLine, LCase(appDir) & "tray.ps1") > 0 Then p.Terminate
Next
