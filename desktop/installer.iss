; Windows installer, built by pack.mjs. Installs for the current user, so it needs no administrator rights.
[Setup]
AppId=io.github.torinvdb.openprod
AppName=OpenProd
AppVersion={#Version}
AppPublisher=OpenProd
AppPublisherURL=https://github.com/torinvdb/OpenProd
DefaultDirName={autopf}\OpenProd
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
Compression=lzma2/max
SolidCompression=yes
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\OpenProd.exe
WizardStyle=modern

[Tasks]
Name: desktopicon; Description: "{cm:CreateDesktopIcon}"; Flags: unchecked

[InstallDelete]
Type: filesandordirs; Name: "{app}\resources"

[Files]
Source: "{#Source}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs

[Icons]
Name: "{autoprograms}\OpenProd"; Filename: "{app}\OpenProd.exe"
Name: "{autodesktop}\OpenProd"; Filename: "{app}\OpenProd.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\OpenProd.exe"; Description: "{cm:LaunchProgram,OpenProd}"; Flags: nowait postinstall skipifsilent
