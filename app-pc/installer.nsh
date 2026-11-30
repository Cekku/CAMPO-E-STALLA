; Dalla 1.87.0 il programma si chiama "Cecutti Hub.exe" (prima "Campo e Stalla.exe"): se l'avvio con Windows c'era,
; l'installatore lo fa puntare subito all'exe nuovo (stessa voce, dall'AppUserModelId). Senza, un aggiornamento messo
; all'uscita lascerebbe la voce sull'exe tolto e il programma non ripartirebbe al prossimo accesso. Se la voce non c'è non la crea.
!macro customInstall
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "it.cecutti.campoestalla.pc"
  StrCmp $0 "" +2
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "it.cecutti.campoestalla.pc" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --nascosto'
!macroend
