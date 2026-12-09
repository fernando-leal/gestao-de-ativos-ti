param(
    [Parameter(Mandatory)] [string] $NodeDirectory,
    [Parameter(Mandatory)] [string] $InnoCompiler,
    [string] $OutputDirectory
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$node = (Resolve-Path (Join-Path $NodeDirectory 'node.exe')).Path
$npm = (Resolve-Path (Join-Path $NodeDirectory 'node_modules\npm\bin\npm-cli.js')).Path
$compiler = (Resolve-Path $InnoCompiler).Path
if (-not $OutputDirectory) { $OutputDirectory = Join-Path $root 'dist' }
$output = (New-Item -ItemType Directory -Path $OutputDirectory -Force).FullName
$version = (Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version

if ((& $node -p "process.platform + '-' + process.arch + '-' + process.versions.node.split('.')[0]") -ne 'win32-x64-22') {
    throw 'Use a distribuicao oficial Node.js 22 Windows x64.'
}

$payload = Join-Path ([IO.Path]::GetTempPath()) ("gestao-ativos-payload-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $payload | Out-Null
$previousPath = $env:Path
try {
    foreach ($file in @('package.json', 'package-lock.json', 'LICENSE', 'server')) {
        Copy-Item -LiteralPath (Join-Path $root $file) -Destination $payload -Recurse
    }
    foreach ($file in @('public/index.html', 'public/css', 'public/js', 'docs/manual-do-usuario.md', 'docs/imagens')) {
        $parent = Join-Path $payload (Split-Path $file -Parent)
        New-Item -ItemType Directory -Path $parent -Force | Out-Null
        Copy-Item -LiteralPath (Join-Path $root $file) -Destination $parent -Recurse
    }
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'start.cmd') -Destination $payload
    Copy-Item -LiteralPath $node -Destination $payload
    Copy-Item -LiteralPath (Join-Path $NodeDirectory 'LICENSE') -Destination (Join-Path $payload 'LICENSE-Node.js.txt')

    $env:Path = "$(Split-Path $node -Parent);$previousPath"
    Push-Location $payload
    try {
        & $node $npm ci --omit=dev
        if ($LASTEXITCODE -ne 0) { throw "npm ci: $LASTEXITCODE" }
        & $node -e "const Database = require('better-sqlite3'); const db = new Database(':memory:'); db.close();"
        if ($LASTEXITCODE -ne 0) { throw 'O SQLite nao carregou com o Node.js empacotado.' }
    } finally {
        Pop-Location
    }

    & $compiler '/Qp' "/DPayload=$payload" "/DVersion=$version" "/O$output" (Join-Path $PSScriptRoot 'setup.iss')
    if ($LASTEXITCODE -ne 0) { throw "Inno Setup: $LASTEXITCODE" }
} finally {
    $env:Path = $previousPath
    Remove-Item -LiteralPath $payload -Recurse -Force
}
