; Inno Setup script for A1 Plotter Studio (Windows desktop / Direct LAN Print bridge).
; Build with:  ISCC.exe /DAppVersion=1.0.0 installer\a1-plotter.iss
; Expects .next\standalone to be fully prepared (public, .next\static, node.exe).

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif

#define AppName "A1 Plotter"
#define AppPublisher "rasid369"
#define AppURL "https://github.com/rasid369/a1-plotter"

[Setup]
AppId={{6D1B6B0E-3F4A-4C8E-9B52-A1C0DE7A1001}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppPublisher}
AppPublisherURL={#AppURL}
AppSupportURL={#AppURL}/issues
AppUpdatesURL={#AppURL}/releases
DefaultDirName={autopf}\{#AppName}
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
LicenseFile=..\LICENSE
SetupIconFile=..\public\favicon.ico
UninstallDisplayIcon={app}\favicon.ico
UninstallDisplayName={#AppName}
OutputDir=..\dist
OutputBaseFilename=A1-Plotter-Setup-{#AppVersion}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "..\.next\standalone\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "launch.vbs"; DestDir: "{app}"; Flags: ignoreversion
Source: "tray.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "stop.vbs"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\public\favicon.ico"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\LICENSE"; DestDir: "{app}"; DestName: "LICENSE.txt"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\{#AppName}"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\launch.vbs"""; WorkingDir: "{app}"; IconFilename: "{app}\favicon.ico"; Comment: "Start A1 Plotter and open it in your browser"
Name: "{autoprograms}\Stop {#AppName}"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\stop.vbs"""; WorkingDir: "{app}"; IconFilename: "{app}\favicon.ico"; Comment: "Stop the local A1 Plotter server"
Name: "{autodesktop}\{#AppName}"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\launch.vbs"""; WorkingDir: "{app}"; IconFilename: "{app}\favicon.ico"; Tasks: desktopicon

[Run]
Filename: "{sys}\wscript.exe"; Parameters: """{app}\launch.vbs"""; WorkingDir: "{app}"; Description: "Launch {#AppName}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{sys}\wscript.exe"; Parameters: """{app}\stop.vbs"""; RunOnceId: "StopA1PlotterServer"; Flags: runhidden waituntilterminated

[Code]
// Stop a running server before files are replaced (upgrade / reinstall).
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ResultCode: Integer;
  StopScript: String;
begin
  Result := '';
  StopScript := ExpandConstant('{app}\stop.vbs');
  if FileExists(StopScript) then
  begin
    Exec(ExpandConstant('{sys}\wscript.exe'), '"' + StopScript + '"', '',
      SW_HIDE, ewWaitUntilTerminated, ResultCode);
    Sleep(500);
  end;
end;
