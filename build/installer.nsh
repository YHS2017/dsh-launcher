; 安装与卸载后通知 Shell 刷新图标缓存。
;
; 不做这一步，覆盖安装时资源管理器会继续用 IconCache 里的旧图标画桌面快捷方式：
; exe 里嵌的图标其实已经换掉了，但用户看到的还是旧图标，且重启资源管理器前不会自愈。
; SHCNE_ASSOCCHANGED (0x08000000) 会让 Shell 丢弃图标缓存并重画。
;
; 另外把 $INSTDIR\bin 加进 PATH（卸载时移除），让终端里能直接敲 dsh。
; 增删由 bin\path-setup.ps1 完成——用原生 NSIS 改 PATH 要么引入几百行的
; EnvVarUpdate，要么手写字符串搜索，都不如几十行 PowerShell 好读好测。
; 写哪一级由安装模式决定：全用户安装写 HKLM（此时安装器已提权），
; 仅当前用户安装写 HKCU。$installMode 由 electron-builder 的 multiUser.nsh
; 在安装与卸载两侧的初始化里设好，取值 "all" 或 "CurrentUser"。
;
; customUnInstall 在 RMDir /r $INSTDIR 之前执行，所以卸载时脚本文件还在。
;
; 安装包不再内置 dsh，因此 customInstall 在复制完 Node 运行时后，用内置 Node/npm
; 在线安装最新版 @deepseek-ai/dsh 到 $INSTDIR\resources\dsh-bundled。
; 目录页后的自定义页让用户选择 npm 官方源或国内 npmmirror 镜像，默认勾选国内镜像。

!macro _dshLauncherPathScope OUT
  ${if} $installMode == "all"
    StrCpy ${OUT} "Machine"
  ${else}
    StrCpy ${OUT} "User"
  ${endif}
!macroend

!ifndef BUILD_UNINSTALLER
  ; MUI2 自带 include guard，后面 installer.nsi 再 include 不会重复；
  ; 这里必须先引入才能使用 MUI_HEADER_TEXT 与 nsDialogs。
  !include MUI2.nsh

  Var dshUseMirror
  Var dshMirrorCheckbox

  ; 初始值供静默安装使用；UI 下由自定义页的勾选框覆盖。
  !macro customInit
    StrCpy $dshUseMirror "1"
  !macroend

  ; 在「选择安装目录」之后、「开始安装」之前插入下载源选择页。
  !macro customPageAfterChangeDir
    Page custom dshMirrorPageCreate dshMirrorPageLeave
  !macroend

  Function dshMirrorPageCreate
    !insertmacro MUI_HEADER_TEXT "选择 dsh 下载源" "安装时需要联网获取最新版 dsh"
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}

    ${NSD_CreateLabel} 0 0 100% 28u "安装程序将使用内置的 Node 与 npm，把最新版 @deepseek-ai/dsh 下载并安装到程序目录。请确保网络畅通，安装过程可能需要几分钟。"
    Pop $0

    ${NSD_CreateCheckbox} 0 40u 100% 12u "国内加速：使用 npmmirror 镜像下载 dsh"
    Pop $dshMirrorCheckbox
    ${NSD_Check} $dshMirrorCheckbox

    ${NSD_CreateLabel} 0 60u 100% 28u "勾选后从 registry.npmmirror.com 获取；不勾选则从 npm 官方源 registry.npmjs.org 获取。"
    Pop $0

    nsDialogs::Show
  FunctionEnd

  Function dshMirrorPageLeave
    ${NSD_GetState} $dshMirrorCheckbox $0
    StrCpy $dshUseMirror $0
  FunctionEnd
!endif

!macro customInstall
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
  !insertmacro _dshLauncherPathScope $1
  nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\bin\path-setup.ps1" -Action add -Dir "$INSTDIR\bin" -Scope $1'
  Pop $1

  StrCpy $2 "official"
  ${If} $dshUseMirror == "1"
    StrCpy $2 "mirror"
  ${EndIf}
  nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$INSTDIR\bin\install-dsh.ps1" -NodeExe "$INSTDIR\resources\runtime\node\node.exe" -NpmCli "$INSTDIR\resources\runtime\node\node_modules\npm\bin\npm-cli.js" -TargetDir "$INSTDIR\resources\dsh-bundled" -Source $2'
  Pop $2
  ${If} $2 != "0"
    MessageBox MB_OK|MB_ICONSTOP "安装 dsh 失败（退出码：$2）。$\r$\n$\r$\n请检查网络连接后重新运行安装程序；如果使用 npm 官方源较慢，可在安装界面保留勾选「国内加速」。"
    SetErrorLevel 1
    Quit
  ${EndIf}
!macroend

!macro customUnInstall
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
  !insertmacro _dshLauncherPathScope $1
  nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\bin\path-setup.ps1" -Action remove -Dir "$INSTDIR\bin" -Scope $1'
  Pop $1
!macroend
