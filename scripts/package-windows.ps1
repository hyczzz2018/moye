# Package the already built Rust desktop binary. No global NSIS install is
# required if makensis.exe is supplied explicitly or makensis is in WSL.
[CmdletBinding()]
param(
    [string]$ReleaseDir = (Join-Path $PSScriptRoot '..\release'),
    [string]$MakeNSIS = ''
)

$ErrorActionPreference = 'Stop'
$version = '0.3.1'
$app = Join-Path $ReleaseDir 'Moye.exe'
if (-not (Test-Path -LiteralPath $app -PathType Leaf)) {
    throw "Missing $app. Build the Windows x64 Rust release first."
}
$app = (Resolve-Path -LiteralPath $app).Path
$folder = Split-Path -Parent $app
$icon = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\build\windows\icon.ico')).Path
$scriptFile = Join-Path $PSScriptRoot 'installer.nsi'
$target = Join-Path $folder "Moye-$version-windows-x64-setup.exe"

# A 32-bit loader can make a valid x64 app fail immediately at startup.
function Assert-MoyeX64Binary([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw "Missing required Windows x64 binary: $Path"
    }
    $reader = [System.IO.BinaryReader]::new([System.IO.File]::OpenRead($Path))
    try {
        if ($reader.ReadUInt16() -ne 0x5A4D) { throw "Invalid Windows binary: $Path" }
        $reader.BaseStream.Position = 0x3c
        $reader.BaseStream.Position = $reader.ReadUInt32()
        if ($reader.ReadUInt32() -ne 0x4550 -or $reader.ReadUInt16() -ne 0x8664) {
            throw "Expected a Windows x64 binary: $Path"
        }
    } finally {
        $reader.Dispose()
    }
}

Assert-MoyeX64Binary $app
Assert-MoyeX64Binary (Join-Path $folder 'WebView2Loader.dll')
$pthread = Join-Path $folder 'libwinpthread-1.dll'
if (Test-Path -LiteralPath $pthread -PathType Leaf) {
    Assert-MoyeX64Binary $pthread
}

if (-not $MakeNSIS) {
    $MakeNSIS = (Get-Command -Name 'makensis.exe' -CommandType Application -ErrorAction SilentlyContinue |
        Select-Object -First 1).Source
    if (-not $MakeNSIS) {
        foreach ($base in @(${env:ProgramFiles(x86)}, $env:ProgramFiles)) {
            if ($base -and (Test-Path -LiteralPath "$base\NSIS\makensis.exe" -PathType Leaf)) {
                $MakeNSIS = "$base\NSIS\makensis.exe"
                break
            }
        }
    }
}

function ConvertTo-MoyeWslPath([string]$Path) {
    $translated = wsl.exe --exec wslpath -a -u $Path
    if ($LASTEXITCODE -ne 0 -or -not $translated) { throw "Cannot translate $Path for WSL." }
    return $translated.Trim()
}

if ($MakeNSIS) {
    & $MakeNSIS '/V3' '/WX' '/INPUTCHARSET' 'UTF8' "/DVERSION=$version" "/DRELEASE_DIR=$folder" "/DICON_FILE=$icon" $scriptFile
} else {
    if (-not (Get-Command -Name 'wsl.exe' -ErrorAction SilentlyContinue)) {
        throw 'Install NSIS 3, specify -MakeNSIS <path to makensis.exe>, or install nsis in WSL.'
    }
    $linuxFolder = ConvertTo-MoyeWslPath $folder
    $linuxIcon = ConvertTo-MoyeWslPath $icon
    $linuxScript = ConvertTo-MoyeWslPath $scriptFile
    wsl.exe --exec makensis -V3 -WX -INPUTCHARSET UTF8 "-DVERSION=$version" "-DRELEASE_DIR=$linuxFolder" "-DICON_FILE=$linuxIcon" $linuxScript
}
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $target -PathType Leaf)) {
    throw "NSIS packaging failed (exit $LASTEXITCODE)."
}
Get-Item -LiteralPath $target | Select-Object FullName, Length
