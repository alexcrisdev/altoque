param([switch]$SinCompilar, [switch]$SoloCompilar, [switch]$Navegador, [switch]$Microfono, [switch]$ClaudeReal, [int]$MesaNumero = 5, [int]$PuertoE2E = 0, [int]$PuertoNavegador = 3000)
$ErrorActionPreference = 'Stop'
if ($ClaudeReal -and (-not $Navegador -or $Microfono)) { throw 'Claude real solo se permite con -Navegador para la revisión manual.' }
if ($SoloCompilar -and ($ClaudeReal -or $Navegador -or $Microfono)) { throw 'SoloCompilar no admite otras opciones de ejecución.' }

# Solo configuración efímera en este proceso. No se muestran ni guardan claves.
$ErrorActionPreference = 'Continue'
$estadoLocal = & npx.cmd supabase status -o env 2>$null
$ErrorActionPreference = 'Stop'
if ($LASTEXITCODE -ne 0) { throw 'No se pudo consultar Supabase local.' }
$datosLocales = @{}
foreach ($lineaLocal in $estadoLocal) {
  if ($lineaLocal -match '^([A-Z_]+)="(.*)"$') { $datosLocales[$matches[1]] = $matches[2] }
}
if (-not $datosLocales.API_URL -or -not $datosLocales.ANON_KEY -or -not $datosLocales.SERVICE_ROLE_KEY) {
  throw 'Faltan datos de conexión de Supabase local.'
}
if ($Navegador) {
  $conexion = [System.Net.Sockets.TcpClient]::new()
  $puertoOcupado = $false
  try {
    $conexion.Connect('127.0.0.1', $PuertoNavegador)
    $puertoOcupado = $true
  } catch { # No hay servidor en ese puerto.
  } finally { $conexion.Dispose() }
  if ($puertoOcupado) { throw "El puerto $PuertoNavegador ya está ocupado. Detén el servidor anterior o elige otro puerto antes de iniciar." }
}
$env:NEXT_PUBLIC_SUPABASE_URL = $datosLocales.API_URL
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY = $datosLocales.ANON_KEY
$env:SUPABASE_SERVICE_ROLE_KEY = $datosLocales.SERVICE_ROLE_KEY
if ($ClaudeReal) {
  Remove-Item Env:ANTHROPIC_API_KEY -ErrorAction SilentlyContinue
  $clavePresente = & node --env-file=.env.local -p 'Boolean(process.env.ANTHROPIC_API_KEY?.trim())'
  if ($LASTEXITCODE -ne 0 -or $clavePresente -ne 'true') { throw 'Falta ANTHROPIC_API_KEY en .env.local; no se iniciará la prueba real.' }
  $env:IA_SIMULADA = '0'
  Write-Output 'Claude real habilitado para este proceso. Pulsa Interpretar pedido una sola vez.'
} else {
  $env:IA_SIMULADA = '1'
}
if ($SoloCompilar) {
  & node scripts/exigir-supabase-local.mjs
  if ($LASTEXITCODE -ne 0) { throw 'Se canceló: el destino no es local.' }
  & npm.cmd run build
  exit $LASTEXITCODE
}
if ($Navegador) {
  $contrasenaSegura = Read-Host 'Elige una contraseña ficticia para el mesero demo local' -AsSecureString
  $punteroContrasena = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($contrasenaSegura)
  try { $env:DEMO_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($punteroContrasena) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($punteroContrasena) }
  if ($env:DEMO_PASSWORD.Length -lt 8) { throw 'La contraseña demo debe tener al menos 8 caracteres.' }
} else {
  $env:DEMO_PASSWORD = [guid]::NewGuid().ToString('N') + 'Aa1!'
}
if ($MesaNumero -lt 1 -or $MesaNumero -eq 2) { throw 'Elige una mesa demo válida distinta de la mesa 2.' }
$env:E2E_MESA_NUMERO = "$MesaNumero"
$env:E2E_MESA_TOKEN = "demo-mesa-$MesaNumero"
$env:E2E_MOSTRADOR_TOKEN = 'demo-mostrador'
$env:N8N_WEBHOOK_URL = ''
Remove-Item Env:E2E_BASE_URL -ErrorAction SilentlyContinue

& node scripts/exigir-supabase-local.mjs
if ($LASTEXITCODE -ne 0) { throw 'Se canceló: el destino no es local.' }
if (-not $Navegador) {
  & node scripts/usuarios-demo.mjs
  if ($LASTEXITCODE -ne 0) { throw 'No se pudieron crear las cuentas demo locales.' }
}
if ($Navegador) { & node scripts/contrasena-demo-local.mjs --solo-mesero }
else { & node scripts/contrasena-demo-local.mjs }
if ($LASTEXITCODE -ne 0) { throw 'No se pudieron preparar las contraseñas demo locales.' }
if ($Navegador) {
  Write-Output "Abre http://localhost:$PuertoNavegador/login e inicia sesión como mesero@demo.altoque.pe. Detén el servidor con Ctrl+C."
  & npm.cmd run dev -- --port "$PuertoNavegador"
  exit $LASTEXITCODE
}
if ($Microfono) {
  if (-not $SinCompilar) {
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'Falló la compilación para Supabase local.' }
  }
  & node scripts/revisar-microfono-us162.mjs
  exit $LASTEXITCODE
}
if (-not $SinCompilar) {
  & npm.cmd run build
  if ($LASTEXITCODE -ne 0) { throw 'Falló la compilación.' }
}
if ($PuertoE2E -ne 0) {
  $env:E2E_BASE_URL = "http://localhost:$PuertoE2E"
  $servidorE2E = Start-Process -FilePath 'node.exe' -ArgumentList @('node_modules/next/dist/bin/next', 'start', '-p', "$PuertoE2E") -WindowStyle Hidden -PassThru
  try {
    $limiteE2E = (Get-Date).AddSeconds(120)
    do {
      try { $respuestaE2E = Invoke-WebRequest -UseBasicParsing "$env:E2E_BASE_URL/login" -TimeoutSec 3 } catch { $respuestaE2E = $null }
      if (-not $respuestaE2E) { Start-Sleep -Seconds 1 }
    } while (-not $respuestaE2E -and (Get-Date) -lt $limiteE2E -and -not $servidorE2E.HasExited)
    if (-not $respuestaE2E) { throw 'No se pudo iniciar el servidor de prueba.' }
    & npx.cmd playwright test tests/e2e/dictado-pedido.spec.ts
    if ($LASTEXITCODE -ne 0) { throw 'Falló el E2E de US-162.' }
  } finally {
    if (-not $servidorE2E.HasExited) { Stop-Process -Id $servidorE2E.Id }
  }
} else {
  & npx.cmd playwright test tests/e2e/dictado-pedido.spec.ts
  if ($LASTEXITCODE -ne 0) { throw 'Falló el E2E de US-162.' }
}
