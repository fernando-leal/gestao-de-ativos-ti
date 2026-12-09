#ifndef Payload
  #error Payload is required.
#endif
#ifndef Version
  #error Version is required.
#endif

[Setup]
AppId={{A6E45BFE-B0D4-47D7-8851-55A5CC5D346C}
AppName=Gestão de Ativos de TI
AppVersion={#Version}
DefaultDirName={localappdata}\Programs\Gestao de Ativos de TI
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
DisableProgramGroupPage=yes
LicenseFile={#Payload}\LICENSE
OutputBaseFilename=Gestao-de-Ativos-de-TI-{#Version}-windows-x64
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

[Languages]
Name: "brazilianportuguese"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Files]
Source: "{#Payload}\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{userprograms}\Gestão de Ativos de TI"; Filename: "{app}\start.cmd"; WorkingDir: "{app}"

[Run]
Filename: "{app}\start.cmd"; WorkingDir: "{app}"; Description: "Abrir Gestão de Ativos de TI"; Flags: shellexec postinstall skipifsilent nowait unchecked
