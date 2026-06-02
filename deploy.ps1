# deploy.ps1
# Despliega el front a la SWA usando una carpeta staging temporal
# Uso: .\deploy.ps1

$ErrorActionPreference = "Stop"

$RG = "rg-sigrid-dev-data-api"
$SWA_NAME = "swa-nominas-extras-ruesma"
$SRC = $PSScriptRoot
$STAGE = Join-Path $env:TEMP "swa-stage-nominas"

Write-Host "Source: $SRC" -ForegroundColor Cyan
Write-Host "Stage:  $STAGE" -ForegroundColor Cyan

# 1. Token de deployment
Write-Host "`n[1/3] Obteniendo deployment token..." -ForegroundColor Yellow
$token = az staticwebapp secrets list --name $SWA_NAME --resource-group $RG --query "properties.apiKey" -o tsv
if (-not $token) { throw "No se pudo obtener el deployment token" }
Write-Host "      Token recuperado ($($token.Length) chars)" -ForegroundColor Green

# 2. Staging
Write-Host "`n[2/3] Preparando staging..." -ForegroundColor Yellow
Remove-Item -Recurse -Force $STAGE -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path $STAGE | Out-Null
Copy-Item "$SRC\index.html"                 -Destination $STAGE
Copy-Item "$SRC\staticwebapp.config.json"   -Destination $STAGE
Copy-Item "$SRC\js"     -Destination $STAGE -Recurse
Copy-Item "$SRC\css"    -Destination $STAGE -Recurse
Copy-Item "$SRC\assets" -Destination $STAGE -Recurse
$files = (Get-ChildItem $STAGE -Recurse -File).Count
Write-Host "      $files archivos copiados" -ForegroundColor Green

# 3. Deploy
Write-Host "`n[3/3] Desplegando a SWA..." -ForegroundColor Yellow
Push-Location (Split-Path $STAGE)
try {
    swa deploy (Split-Path $STAGE -Leaf) --deployment-token $token --env production
} finally {
    Pop-Location
}

Write-Host "`nListo." -ForegroundColor Green
