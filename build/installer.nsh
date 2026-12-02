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

; Always install just for the current user: no "all users / only me" page,
; no admin prompt, and updates install without asking for admin rights.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

; Branded welcome page (uses build/installerSidebar.bmp).
!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "MooMoo Client"
  !define MUI_WELCOMEPAGE_TEXT "This installs MooMoo Client for you on this PC.$\r$\n$\r$\nPlay moomoo.io with an uncapped frame rate and without the browser's freezes, plus live visuals and keystrokes.$\r$\n$\r$\nYour settings are kept. Click Next to continue."
  !insertmacro MUI_PAGE_WELCOME
!macroend
