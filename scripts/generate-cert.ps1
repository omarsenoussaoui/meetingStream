# Script PowerShell pour générer des certificats SSL auto-signés
# Alternative à OpenSSL pour Windows

$certDir = Join-Path $PSScriptRoot "..\certs"
$keyPath = Join-Path $certDir "localhost-key.pem"
$certPath = Join-Path $certDir "localhost.pem"

# Créer le dossier certs s'il n'existe pas
if (-not (Test-Path $certDir)) {
    New-Item -ItemType Directory -Path $certDir -Force | Out-Null
}

# Vérifier si les certificats existent déjà
if ((Test-Path $keyPath) -and (Test-Path $certPath)) {
    Write-Host "✓ Les certificats existent déjà" -ForegroundColor Green
    Write-Host "  Key: $keyPath"
    Write-Host "  Cert: $certPath"
    exit 0
}

Write-Host "Génération des certificats SSL auto-signés..." -ForegroundColor Cyan
Write-Host ""

# Vérifier si OpenSSL est disponible
$opensslPath = Get-Command openssl -ErrorAction SilentlyContinue

if (-not $opensslPath) {
    Write-Host "❌ OpenSSL n'est pas installé ou n'est pas dans le PATH" -ForegroundColor Red
    Write-Host ""
    Write-Host "Options pour installer OpenSSL:" -ForegroundColor Yellow
    Write-Host "1. Téléchargez depuis: https://slproweb.com/products/Win32OpenSSL.html" -ForegroundColor White
    Write-Host "2. Ou utilisez Chocolatey: choco install openssl" -ForegroundColor White
    Write-Host "3. Ou utilisez WSL (Windows Subsystem for Linux)" -ForegroundColor White
    Write-Host ""
    Write-Host "Alternative: Utilisez le script Node.js qui utilise OpenSSL" -ForegroundColor Yellow
    Write-Host "  node scripts/generate-cert.js" -ForegroundColor White
    exit 1
}

try {
    # Générer la clé privée
    Write-Host "1. Génération de la clé privée..." -ForegroundColor Yellow
    & openssl genrsa -out $keyPath 2048
    
    # Générer le certificat auto-signé
    Write-Host "2. Génération du certificat auto-signé..." -ForegroundColor Yellow
    & openssl req -new -x509 -key $keyPath -out $certPath -days 365 -subj "/C=FR/ST=State/L=City/O=MeetStream/CN=localhost"
    
    Write-Host ""
    Write-Host "✓ Certificats générés avec succès!" -ForegroundColor Green
    Write-Host "  Key: $keyPath"
    Write-Host "  Cert: $certPath"
    Write-Host ""
    Write-Host "⚠️  Ces certificats sont auto-signés. Votre navigateur affichera un avertissement de sécurité." -ForegroundColor Yellow
    Write-Host "   C'est normal pour le développement. Acceptez l'exception dans votre navigateur." -ForegroundColor Yellow
} catch {
    Write-Host "❌ Erreur lors de la génération des certificats: $_" -ForegroundColor Red
    exit 1
}

