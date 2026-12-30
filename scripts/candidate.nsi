Unicode true
RequestExecutionLevel user
!include "MUI2.nsh"
!include "x64.nsh"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ARIS-Local-Candidate"
Name "ARIS Local Candidate"
OutFile "..\dist\ARIS-${VERSION}-x64-user-unsigned.exe"
InstallDir "$LOCALAPPDATA\Programs\ARIS Local Candidate"
SetCompressor /SOLID zlib
ShowInstDetails show
ShowUninstDetails show
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "ARIS requires 64-bit Windows."
    Abort
  ${EndIf}
  SetShellVarContext current
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\ARIS Local Candidate"
  IfFileExists "$INSTDIR\*.*" 0 +3
    MessageBox MB_OK|MB_ICONSTOP "Uninstall the previous candidate and check its folder before installing."
    Abort
FunctionEnd

Section "ARIS"
  SetOutPath "$INSTDIR"
  !include "..\dist\candidate-files.nsh"
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$SMPROGRAMS\ARIS Local Candidate.lnk" "$INSTDIR\ARIS.exe" "--offline"
  CreateShortCut "$DESKTOP\ARIS Local Candidate.lnk" "$INSTDIR\ARIS.exe" "--offline"
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "ARIS Local Candidate"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REGKEY}" "Publisher" "Aswath Raj"
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\ARIS.exe"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  StrCmp "$INSTDIR" "$LOCALAPPDATA\Programs\ARIS Local Candidate" +2
    Abort
  ClearErrors
  Delete "$INSTDIR\ARIS.exe"
  IfErrors 0 +3
    MessageBox MB_OK|MB_ICONSTOP "Quit ARIS and retry uninstall."
    Abort
  ; Remove only this candidate's exact command, never another installation.
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.aris.assistant"
  StrCmp $0 '"$INSTDIR\ARIS.exe" --offline' removeStartup
  StrCmp $0 '"$INSTDIR\ARIS.exe"' removeStartup keepStartup
  removeStartup:
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.aris.assistant"
  keepStartup:
  !include "..\dist\candidate-remove.nsh"
  Delete "$SMPROGRAMS\ARIS Local Candidate.lnk"
  Delete "$DESKTOP\ARIS Local Candidate.lnk"
  DeleteRegKey HKCU "${REGKEY}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
