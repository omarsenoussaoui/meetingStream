# Script PowerShell pour démarrer le serveur HTTPS en mode production
# Usage: .\start-https-production.ps1 [hostname] [port]

$hostname = if ($args[0]) { $args[0] } else { "0.0.0.0" }
$port = if ($args[1]) { $args[1] } else { "3443" }

Write-Host ""
Write-Host ("=" * 60)
Write-Host "🚀 Démarrage du serveur HTTPS en mode PRODUCTION"
Write-Host ("=" * 60)
Write-Host ""

# Vérifier que le build existe
if (-not (Test-Path ".next")) {
    Write-Host "❌ Le build de production n'existe pas!"
    Write-Host "   Exécutez d'abord: npm run build"
    Write-Host ""
    exit 1
}

# Définir les variables d'environnement
$env:NODE_ENV = "production"
$env:HOSTNAME = $hostname
$env:PORT = $port

Write-Host "📍 Configuration:"
Write-Host "   - Mode: PRODUCTION"
Write-Host "   - Hostname: $hostname"
Write-Host "   - Port: $port"
Write-Host ""

# Démarrer le serveur
Write-Host "🔄 Démarrage du serveur..."
Write-Host ""
node server.js

