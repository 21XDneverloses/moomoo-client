; Before installing / updating: close any MooMoo Client that is still running,
; including leftover background processes (Electron's helper processes all
; share the app's exe name), instead of the "cannot be closed, close it
; manually and click Retry" dialog. Settings in %APPDATA%\MooMoo Client stay.
!macro customCheckAppRunning
  nsExec::Exec `"$SYSDIR\taskkill.exe" /F /T /IM "${APP_EXECUTABLE_FILENAME}"`
  Pop $0
  Sleep 800
!macroend
