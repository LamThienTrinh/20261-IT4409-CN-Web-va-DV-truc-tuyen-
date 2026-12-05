param(
  [ValidateSet('Atlas','Local')][string]$Database = 'Atlas',
  [switch]$Seed
)
$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
$taskBackend = Join-Path $PSScriptRoot 'backend'
$taskEnvFile = Join-Path $taskBackend '.env'
function Read-TaskEnv([string]$Path) {
  $values = @{}
  foreach ($line in Get-Content -LiteralPath $Path) {
    if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$') {
      $values[$Matches[1]] = $Matches[2].Trim().Trim('"').Trim("'")
    }
  }
  return $values
}
function New-TaskSecret {
  $bytes = [byte[]]::new(32)
  [System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
  return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
}
if (-not (Test-Path -LiteralPath $taskEnvFile)) {
  if ($Database -eq 'Atlas') {
    $credentialFile = Join-Path $taskRoot 'atlas-credentials.env'
    if (-not (Test-Path -LiteralPath $credentialFile)) { throw 'Cần file atlas-credentials.env ở thư mục gốc, có biến MONGODB_URI.' }
    $credentials = Read-TaskEnv $credentialFile
    $taskMongoUri = $credentials['MONGODB_URI']
    if (-not $taskMongoUri -or $taskMongoUri -notmatch '^mongodb(\+srv)?://') { throw 'MONGODB_URI chưa hợp lệ.' }
  } else { $taskMongoUri = 'mongodb://127.0.0.1:27017/it4409_rbac' }
  $taskJwtSecret = New-TaskSecret
  $taskOwnerPassword = 'Owner@2026-' + (New-TaskSecret).Substring(0,16)
  $taskDemoPassword = 'Demo@2026-' + (New-TaskSecret).Substring(0,16)
  $taskEnvContent = @(
    'PORT=3001',
    ('MONGODB_URI=' + $taskMongoUri),
    ('JWT_SECRET=' + $taskJwtSecret),
    'ACCESS_TOKEN_TTL=3600',
    'CORS_ORIGINS=http://localhost:8080,http://127.0.0.1:8080,http://localhost:3001,http://127.0.0.1:3001,https://www.lamthientrinh256.id.vn,https://lamthientrinh256.id.vn',
    'SERVE_PUBLIC=true',
    ('SEED_OWNER_PASSWORD=' + $taskOwnerPassword),
    ('SEED_DEMO_PASSWORD=' + $taskDemoPassword)
  ) -join "`n"
  [System.IO.File]::WriteAllText($taskEnvFile, $taskEnvContent + "`n", [System.Text.UTF8Encoding]::new($false))
  Write-Output 'Đã tạo backend/.env. Mật khẩu ứng dụng nằm trong SEED_OWNER_PASSWORD và SEED_DEMO_PASSWORD.'
} else {
  Write-Output 'Dùng backend/.env hiện có.'
}
Push-Location $taskBackend
try {
  & npm.cmd ci
  if ($LASTEXITCODE -ne 0) { throw 'npm ci không thành công.' }
  if ($Seed) {
    & npm.cmd run seed
    if ($LASTEXITCODE -ne 0) { throw 'Seed không thành công.' }
  }
} finally { Pop-Location }
Write-Output 'Sẵn sàng. Chạy .\assignment-08\start.ps1 từ thư mục gốc để mở server.'
