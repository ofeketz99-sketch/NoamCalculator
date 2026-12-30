$ErrorActionPreference = 'Stop'
$project = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$runtime = Join-Path $project 'node_modules\electron\dist'
if (-not (Test-Path (Join-Path $runtime 'electron.exe'))) {
    throw 'Electron is missing. Run npm ci first.'
}
$dist = Join-Path $project 'dist'
$portable = Join-Path $dist 'Noam'
New-Item -ItemType Directory -Path $dist -Force | Out-Null
if (Test-Path $portable) { Remove-Item -LiteralPath $portable -Recurse -Force }
Copy-Item -LiteralPath $runtime -Destination $portable -Recurse -Force
$app = Join-Path $portable 'resources\app'
New-Item -ItemType Directory -Path $app -Force | Out-Null
$files = @('package.json','main.js','window-layout.js','portable-updater.js','preload.js','index.html','style.css','units.js','mathtext.js','engine.js','formulas.js','notebook.js','app.js','icon.png','icon.ico')
foreach ($file in $files) { Copy-Item -LiteralPath (Join-Path $project $file) -Destination $app -Force }
$version = (Get-Content (Join-Path $project 'package.json') -Raw | ConvertFrom-Json).version
@{ version = $version } | ConvertTo-Json -Compress | Set-Content -LiteralPath (Join-Path $app 'portable-release.json') -Encoding ASCII
Copy-Item -LiteralPath (Join-Path $project 'fonts') -Destination $app -Recurse -Force
Copy-Item -LiteralPath (Join-Path $project 'textures') -Destination $app -Recurse -Force
Copy-Item -LiteralPath (Join-Path $project 'README.md') -Destination $portable -Force
Copy-Item -LiteralPath (Join-Path $project 'icon.ico') -Destination (Join-Path $portable 'Noam.ico') -Force
Remove-Item -LiteralPath (Join-Path $portable 'resources\default_app.asar') -Force -ErrorAction SilentlyContinue
Rename-Item -LiteralPath (Join-Path $portable 'electron.exe') -NewName 'Noam.exe'
Copy-Item -LiteralPath (Join-Path $project 'scripts\Create Noam shortcut.cmd') -Destination $portable -Force
$archive = Join-Path $dist 'Noam-Windows.zip'
if (Test-Path $archive) { Remove-Item -LiteralPath $archive -Force }
Compress-Archive -LiteralPath $portable -DestinationPath $archive -CompressionLevel Optimal
Write-Output $archive
