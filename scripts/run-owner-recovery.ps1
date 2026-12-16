$ErrorActionPreference = 'Stop'

$environmentFile = Join-Path $env:TEMP ("samera-owner-recovery-" + [guid]::NewGuid().ToString('N') + '.env')
try {
  & vercel env pull $environmentFile --environment=production --yes
  if ($LASTEXITCODE -ne 0) { throw 'Não foi possível carregar o ambiente de produção.' }

  $variables = @{}
  foreach ($line in Get-Content -LiteralPath $environmentFile) {
    if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$') {
      $name = $matches[1]
      $value = $matches[2]
      if ($value.Length -ge 2 -and $value.StartsWith('"') -and $value.EndsWith('"')) {
        $value = $value.Substring(1, $value.Length - 2)
      }
      $variables[$name] = $value
    }
  }

  $localEnvironmentFile = Join-Path (Split-Path -Parent $PSScriptRoot) '.env.local'
  if (Test-Path -LiteralPath $localEnvironmentFile) {
    foreach ($line in Get-Content -LiteralPath $localEnvironmentFile) {
      if ($line -match '^\s*SUPABASE_SERVICE_ROLE_KEY=(.*)$') {
        $value = $matches[1]
        if ($value.Length -ge 2 -and (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'")))) {
          $value = $value.Substring(1, $value.Length - 2)
        }
        $variables['SUPABASE_SERVICE_ROLE_KEY'] = $value
        break
      }
    }
  }

  if (-not $variables['SUPABASE_SERVICE_ROLE_KEY'] -and $env:SUPABASE_SERVICE_ROLE_KEY) {
    $variables['SUPABASE_SERVICE_ROLE_KEY'] = $env:SUPABASE_SERVICE_ROLE_KEY
  }
  if (-not $variables['SUPABASE_SERVICE_ROLE_KEY']) {
    throw 'SUPABASE_SERVICE_ROLE_KEY precisa estar em .env.local ignorado pelo Git ou no ambiente privado do processo.'
  }

  foreach ($name in @('EXPO_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'PWA_PUBLIC_URL')) {
    if (-not $variables[$name]) { throw "Variável ausente no ambiente de produção: $name" }
    Set-Item -Path "Env:$name" -Value $variables[$name]
  }

  & node 'scripts/issue-owner-recovery.mjs'
  if ($LASTEXITCODE -ne 0) { throw 'A emissão do link de recuperação não terminou.' }
} finally {
  if (Test-Path -LiteralPath $environmentFile) {
    Remove-Item -LiteralPath $environmentFile -Force
  }
}
