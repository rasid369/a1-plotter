' A1 Plotter Studio: stops the bundled server.
' Only terminates node.exe processes that run from this installation folder,
' never other Node.js processes on the machine.
Option Explicit

Dim fso, appDir, wmi, procs, p, path
Set fso = CreateObject("Scripting.FileSystemObject")
appDir = LCase(fso.GetParentFolderName(WScript.ScriptFullName)) & "\"

On Error Resume Next
Set wmi = GetObject("winmgmts:\\.\root\cimv2")
Set procs = wmi.ExecQuery("SELECT ExecutablePath FROM Win32_Process WHERE Name = 'node.exe'")
For Each p In procs
  path = ""
  path = LCase(p.ExecutablePath)
  If Len(path) > 0 Then
    If Left(path, Len(appDir)) = appDir Then p.Terminate
  End If
Next
