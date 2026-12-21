# Installs the latest @deepseek-ai/dsh into -TargetDir using the bundled Node/npm.
# Invoked by the NSIS installer; see build/installer.nsh.
#
# ASCII only on purpose: without a BOM, Windows PowerShell 5.1 reads .ps1
# files in the ANSI code page and any non-ASCII byte can break parsing.
param(
  [Parameter(Mandatory = $true)][string]$NodeExe,
  [Parameter(Mandatory = $true)][string]$NpmCli,
  [Parameter(Mandatory = $true)][string]$TargetDir,
  [Parameter(Mandatory = $true)][ValidateSet('official', 'mirror')][string]$Source
)
$ErrorActionPreference = 'Stop'

$registry = if ($Source -eq 'mirror') { 'https://registry.npmmirror.com' } else { 'https://registry.npmjs.org' }

function Remove-TargetDir {
  if (Test-Path -LiteralPath $TargetDir) {
    Remove-Item -LiteralPath $TargetDir -Recurse -Force
  }
}

try {
  if (-not (Test-Path -LiteralPath $NodeExe)) { throw "Node not found: $NodeExe" }
  if (-not (Test-Path -LiteralPath $NpmCli)) { throw "npm not found: $NpmCli" }

  # Always start clean: an upgrade may leave an older dependency tree behind.
  Remove-TargetDir
  New-Item -ItemType Directory -Path $TargetDir | Out-Null

  # npm needs a package.json anchor for `npm install` in this directory.
  Set-Content -LiteralPath (Join-Path $TargetDir 'package.json') -Encoding ASCII -Value @'
{
  "name": "dsh-bundled",
  "version": "0.0.0",
  "private": true
}
'@

  Push-Location -LiteralPath $TargetDir
  try {
    & $NodeExe $NpmCli install '@deepseek-ai/dsh@latest' '--omit=dev' '--no-audit' '--no-fund' "--registry=$registry" '--loglevel=error'
    $code = $LASTEXITCODE
  } finally {
    Pop-Location
  }

  if ($code -ne 0) { throw "npm install failed with exit code $code" }

  $entry = Join-Path $TargetDir 'node_modules\@deepseek-ai\dsh\lib\bin.js'
  if (-not (Test-Path -LiteralPath $entry)) { throw "dsh entry not found after install: $entry" }

  # These two files are only npm's install anchors; the launcher reads the
  # manifest under node_modules\@deepseek-ai\dsh.
  Remove-Item -LiteralPath (Join-Path $TargetDir 'package.json') -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath (Join-Path $TargetDir 'package-lock.json') -Force -ErrorAction SilentlyContinue

  Write-Output "dsh installed from $registry into $TargetDir"
  exit 0
} catch {
  Write-Error $_.Exception.Message
  try { Remove-TargetDir } catch { }
  exit 1
}
