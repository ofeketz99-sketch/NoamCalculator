$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$exe = Join-Path $root 'dist\Noam\Noam.exe'
$signal = Join-Path ([IO.Path]::GetTempPath()) ('noam-smoke-' + [Guid]::NewGuid().ToString('N') + '.json')
$env:NOAM_SMOKE_FILE = $signal
$env:NOAM_AUTO_UPDATE = '0'
$p = Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe) -PassThru
try {
  if (-not $p.WaitForExit(45000)) { throw 'Noam did not initialize and exit within the smoke-test limit' }
  if ($p.ExitCode -ne 0 -or -not (Test-Path -LiteralPath $signal)) { throw "Noam startup failed (exit $($p.ExitCode))" }
  $result = Get-Content -LiteralPath $signal -Raw | ConvertFrom-Json
  if (-not $result.ready -or -not $result.visible -or $result.title -ne 'Noam') { throw 'Noam window is not ready' }
  Write-Output ('Verified visible Noam window: ' + $result.version)
} finally {
  if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
  Remove-Item -LiteralPath $signal -Force -ErrorAction SilentlyContinue
  Remove-Item Env:NOAM_SMOKE_FILE -ErrorAction SilentlyContinue
  Remove-Item Env:NOAM_AUTO_UPDATE -ErrorAction SilentlyContinue
}
