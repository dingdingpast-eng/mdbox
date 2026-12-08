' ===========================================================
'  mdbox silent launcher
'
'  Double-click it. No console window appears at all.
'
'  Why no console: electron.exe is a GUI-subsystem binary, it never allocates a
'  console on its own. The console the user used to see came from cmd.exe running
'  the batch file. Launching electron.exe directly therefore needs no hiding.
'
'  IMPORTANT: do NOT wrap this in `cmd /c "...exe" . >> "log" 2>&1`.
'  cmd /c has notorious quote-stripping rules; a nested quoted command line like
'  that exits with code 1 without running the program. It also never captured
'  electron's stderr anyway, because a GUI app writes straight to the attached
'  console and bypasses file redirection.
'
'  For diagnostics use `start.cmd debug`, which keeps a console attached.
' ===========================================================

Option Explicit

Dim sh, fso, root, exe, code, cmd
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

root = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = root

exe = root & "\node_modules\electron\dist\electron.exe"

If Not fso.FileExists(exe) Then
  Report "Electron runtime missing." & vbCrLf & vbCrLf & _
         "Please run start.cmd once to finish setup." & vbCrLf & vbCrLf & _
         "Missing: " & exe
  WScript.Quit 1
End If

' A stale ELECTRON_RUN_AS_NODE makes electron.exe behave like plain node,
' where require('electron') returns a path string instead of the real API.
On Error Resume Next
sh.Environment("PROCESS").Remove "ELECTRON_RUN_AS_NODE"
sh.Environment("PROCESS").Remove "ELECTRON_ENABLE_LOGGING"
On Error GoTo 0

' ---- launch strategy ----
'
' A failed normal launch costs a second electron start, which means a second
' round of Windows security prompts. So remember the outcome: once normal mode
' has failed on this machine, go straight to safe mode next time.
Dim marker, launchLog, useSafe, code1
marker = root & "\.cache\use-safe-mode"
launchLog = root & "\.cache\launch.log"

useSafe = fso.FileExists(marker)

Sub Note(text)
  On Error Resume Next
  Dim f
  Set f = fso.OpenTextFile(launchLog, 8, True)
  f.WriteLine "[" & Now & "] " & text
  f.Close
  On Error GoTo 0
End Sub

Note "=== launch, useSafe=" & useSafe & " ==="

If useSafe Then
  cmd = Q(exe) & " . --no-sandbox --disable-gpu --disable-software-rasterizer"
  code = sh.Run(cmd, 1, True)
  Note "safe exit=" & code
  If code <> 0 Then
    ' Safe mode stopped working (driver update, policy change) - fall back once.
    cmd = Q(exe) & " ."
    code = sh.Run(cmd, 1, True)
    Note "normal fallback exit=" & code
  End If
Else
  cmd = Q(exe) & " ."
  code = sh.Run(cmd, 1, True)
  Note "normal exit=" & code
  If code <> 0 Then
    ' Remember it so the next start skips the doomed first attempt.
    On Error Resume Next
    fso.CreateFolder fso.GetParentFolderName(marker)
    fso.CreateTextFile(marker, True).Close
    On Error GoTo 0
    cmd = Q(exe) & " . --no-sandbox --disable-gpu --disable-software-rasterizer"
    code = sh.Run(cmd, 1, True)
    Note "safe exit=" & code
  End If
End If

If code <> 0 Then
  Report "mdbox failed to start (exit code " & code & ")." & vbCrLf & vbCrLf & _
         "Startup trace:" & vbCrLf & _
         root & "\.cache\boot.log" & vbCrLf & vbCrLf & _
         "For the raw error run this in the project folder:" & vbCrLf & _
         "    start.cmd debug" & vbCrLf & vbCrLf & _
         "Folder: " & root
  WScript.Quit 1
End If

WScript.Quit 0

' ---------------------------------------------------------------
Function Q(s)
  Q = Chr(34) & s & Chr(34)
End Function

' MsgBox under wscript, console output under cscript (handy for testing).
Sub Report(text)
  If InStr(LCase(WScript.FullName), "cscript") > 0 Then
    WScript.Echo text
  Else
    MsgBox text, 16, "mdbox"
  End If
End Sub
