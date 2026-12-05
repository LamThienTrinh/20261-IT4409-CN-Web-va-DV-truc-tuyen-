$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot 'backend')
try { & npm.cmd start } finally { Pop-Location }
