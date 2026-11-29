; FocusTrack installer hooks (NSIS).

!macro NSIS_HOOK_PREUNINSTALL
  ; With Administrator mode, FocusTrack lists blocked sites in Windows' hosts
  ; file. If they're still there (FocusTrack didn't stop cleanly), remove them,
  ; or the sites would stay blocked after uninstalling. That needs administrator
  ; permission, so Windows asks once, and only in that case.
  nsExec::Exec 'cmd.exe /c findstr /C:"# >>> FocusTrack" "$WINDIR\System32\drivers\etc\hosts"'
  Pop $0
  StrCmp $0 "0" 0 +2
    ExecShellWait "runas" "$INSTDIR\focustrack.exe" "--clear-hosts" SW_HIDE
!macroend
