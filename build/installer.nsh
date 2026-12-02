; Before installing / updating: close any MooMoo Client that is still running,
; including leftover background processes (Electron's helper processes all
; share the app's exe name), instead of the "cannot be closed, close it
; manually and click Retry" dialog. Settings in %APPDATA%\MooMoo Client stay.
!macro customCheckAppRunning
  nsExec::Exec `"$SYSDIR\taskkill.exe" /F /T /IM "${APP_EXECUTABLE_FILENAME}"`
  Pop $0
  Sleep 800
!macroend

; If the old version's uninstaller is broken or missing (for example after
; an install that was stopped halfway: "Installer integrity check has
; failed"), don't stop: just install over it. The files are replaced and
; the Apps entry is rewritten by this install.
!macro customUnInstallCheck
  ClearErrors
  DetailPrint "Previous version's uninstaller did not finish (code $R0); installing over it."
!macroend
!macro customUnInstallCheckCurrentUser
  ClearErrors
  DetailPrint "Previous version's uninstaller did not finish (code $R0); installing over it."
!macroend
