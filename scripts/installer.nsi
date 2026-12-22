Unicode true
RequestExecutionLevel user
ManifestDPIAware true
SetCompressor /SOLID lzma
AllowSkipFiles off

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"

!define PRODUCT "墨页 Moye"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Moye"
!define WEBVIEW_KEY "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
!define MUI_ICON "${ICON_FILE}"
!define MUI_UNICON "${ICON_FILE}"

Name "${PRODUCT}"
BrandingText "${PRODUCT} ${VERSION}"
OutFile "${RELEASE_DIR}/Moye-${VERSION}-windows-x64-setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Moye"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=2052 "ProductName" "${PRODUCT}"
VIAddVersionKey /LANG=2052 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=2052 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=2052 "FileDescription" "${PRODUCT} 安装程序"
VIAddVersionKey /LANG=2052 "LegalCopyright" "© Moye"

!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP|MB_OK "此安装包需要 64 位 Windows。" /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
  SetShellVarContext current
  ; Microsoft registers WebView2 in the 32-bit machine or user registry view.
  SetRegView 32
  ReadRegStr $0 HKLM "${WEBVIEW_KEY}" "pv"
  ReadRegStr $1 HKCU "${WEBVIEW_KEY}" "pv"
  SetRegView 64
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    ${If} $1 == ""
    ${OrIf} $1 == "0.0.0.0"
      MessageBox MB_YESNO|MB_ICONEXCLAMATION "未检测到 Microsoft Edge WebView2 运行时。请先安装该组件，再重新运行墨页安装程序。$\r$\n$\r$\n是否打开微软官方下载页面？" /SD IDNO IDNO skipDownload
      ExecShell "open" "https://developer.microsoft.com/microsoft-edge/webview2/#download"
      skipDownload:
      SetErrorLevel 2
      Abort
    ${EndIf}
  ${EndIf}
FunctionEnd

Section "${PRODUCT}（必选）" MainSection
  SectionIn RO
  SetRegView 64
  SetOutPath "$INSTDIR"
  File "/oname=Moye.exe" "${RELEASE_DIR}/Moye.exe"
  File "/oname=WebView2Loader.dll" "${RELEASE_DIR}/WebView2Loader.dll"
  !if /FileExists "${RELEASE_DIR}/libwinpthread-1.dll"
    File "/oname=libwinpthread-1.dll" "${RELEASE_DIR}/libwinpthread-1.dll"
    WriteRegDWORD HKCU "${UNINSTALL_KEY}" "WinPthread" 1
  !endif
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\${PRODUCT}.lnk" "$INSTDIR\Moye.exe"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "${PRODUCT}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" '"$INSTDIR\Moye.exe",0'
  WriteRegStr HKCU "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTALL_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1
SectionEnd

Section "创建桌面快捷方式" DesktopSection
  CreateShortcut "$DESKTOP\${PRODUCT}.lnk" "$INSTDIR\Moye.exe"
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "DesktopShortcut" 1
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${MainSection} "为当前用户安装墨页，在开始菜单中添加快捷方式。安装位置为 $INSTDIR。"
  !insertmacro MUI_DESCRIPTION_TEXT ${DesktopSection} "在当前用户的桌面上添加墨页快捷方式。"
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Uninstall"
  SetShellVarContext current
  SetRegView 64
  ReadRegStr $0 HKCU "${UNINSTALL_KEY}" "InstallLocation"
  ${If} $0 != "$INSTDIR"
    MessageBox MB_ICONSTOP|MB_OK "安装路径与记录不符，已停止卸载。请从系统设置中卸载墨页。" /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
  ReadRegDWORD $1 HKCU "${UNINSTALL_KEY}" "WinPthread"
  retryDelete:
  ClearErrors
  Delete "$INSTDIR\Moye.exe"
  Delete "$INSTDIR\WebView2Loader.dll"
  ${If} $1 == 1
    Delete "$INSTDIR\libwinpthread-1.dll"
  ${EndIf}
  ${If} ${Errors}
    MessageBox MB_ICONEXCLAMATION|MB_RETRYCANCEL "无法删除应用程序。请退出墨页后重试。" /SD IDCANCEL IDRETRY retryDelete
    SetErrorLevel 1
    Abort
  ${EndIf}
  Delete "$SMPROGRAMS\${PRODUCT}.lnk"
  ReadRegDWORD $1 HKCU "${UNINSTALL_KEY}" "DesktopShortcut"
  ${If} $1 == 1
    Delete "$DESKTOP\${PRODUCT}.lnk"
  ${EndIf}
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
  Delete "$INSTDIR\Uninstall.exe"
  ; Leave notes, preferences and any other user-created files untouched.
  RMDir "$INSTDIR"
SectionEnd
