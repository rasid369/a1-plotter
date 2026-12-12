' A1 Plotter Studio launcher.
' Starts the bundled Node server hidden (no console window) and opens the browser.
' If the server is already running, it only opens the browser.
Option Explicit

Const PORT = "3467"
Const URL = "http://127.0.0.1:3467"

Dim sh, fso, appDir
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
appDir = fso.GetParentFolderName(WScript.ScriptFullName)

Function ServerUp()
  Dim http
  ServerUp = False
  On Error Resume Next
  Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  http.setTimeouts 500, 500, 1000, 1000
  http.open "GET", URL, False
  http.send
  If Err.Number = 0 Then
    If http.status > 0 Then ServerUp = True
  End If
  Err.Clear
  On Error GoTo 0
End Function

' True if a node.exe from this installation folder is already running
' (e.g. a previous launch that is still booting).
Function OwnProcessRunning()
  Dim wmi, procs, p, prefix, path
  OwnProcessRunning = False
  prefix = LCase(appDir) & "\"
  On Error Resume Next
  Set wmi = GetObject("winmgmts:\\.\root\cimv2")
  Set procs = wmi.ExecQuery("SELECT ExecutablePath FROM Win32_Process WHERE Name = 'node.exe'")
  For Each p In procs
    path = ""
    path = LCase(p.ExecutablePath)
    If Len(path) > 0 Then
      If Left(path, Len(prefix)) = prefix Then OwnProcessRunning = True
    End If
  Next
  Err.Clear
  On Error GoTo 0
End Function

Dim i
If Not ServerUp() Then
  If Not OwnProcessRunning() Then
    Dim env
    Set env = sh.Environment("Process")
    env("PORT") = PORT
    env("HOSTNAME") = "127.0.0.1"
    env("A1_LAN_PRINT") = "1"
    env("NODE_ENV") = "production"
    sh.CurrentDirectory = appDir
    ' Window style 0 = hidden, False = do not wait.
    sh.Run """" & appDir & "\node.exe"" """ & appDir & "\server.js""", 0, False
  End If

  For i = 1 To 60
    If ServerUp() Then Exit For
    WScript.Sleep 500
  Next
End If

sh.Run URL, 1, False
