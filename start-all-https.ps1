# Script PowerShell pour lancer tous les services avec HTTPS
# Backend (FastAPI) sur port 8000 et Frontend (Next.js) sur port 3443

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "🚀 Démarrage de tous les services HTTPS" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Vérifier que Python est installé
try {
    $pythonVersion = python --version 2>&1
    Write-Host "✅ Python trouvé: $pythonVersion" -ForegroundColor Green
} catch {
    Write-Host "❌ Python n'est pas installé ou pas dans le PATH" -ForegroundColor Red
    exit 1
}

# Vérifier que Node.js est installé
try {
    $nodeVersion = node --version 2>&1
    Write-Host "✅ Node.js trouvé: $nodeVersion" -ForegroundColor Green
} catch {
    Write-Host "❌ Node.js n'est pas installé ou pas dans le PATH" -ForegroundColor Red
    exit 1
}

Write-Host ""

# Vérifier l'existence des certificats
$certDir = Join-Path $PSScriptRoot "certs"
$noipKey = Join-Path $certDir "noip-key.pem"
$noipCert = Join-Path $certDir "noip.pem"

$certificatesOk = $true

if (-not (Test-Path $noipKey) -or -not (Test-Path $noipCert)) {
    Write-Host "❌ Certificats SSL introuvables!" -ForegroundColor Red
    Write-Host "   Key: $noipKey" -ForegroundColor Yellow
    Write-Host "   Cert: $noipCert" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "Assurez-vous que les fichiers noip-key.pem et noip.pem existent dans le dossier certs/" -ForegroundColor Yellow
    $certificatesOk = $false
}

if (-not $certificatesOk) {
    Write-Host ""
    Write-Host "⚠️  Veuillez générer les certificats avant de continuer" -ForegroundColor Red
    exit 1
}

Write-Host "✅ Certificats SSL trouvés" -ForegroundColor Green
Write-Host ""

# Changer vers le répertoire du script
Set-Location $PSScriptRoot

# Fonction pour nettoyer les processus à la fermeture
function Cleanup {
    Write-Host ""
    Write-Host "========================================" -ForegroundColor Yellow
    Write-Host "🛑 Arrêt des services..." -ForegroundColor Yellow
    Write-Host "========================================" -ForegroundColor Yellow
    
    # Arrêter le processus backend par ID
    if ($script:backendProcessId) {
        try {
            $backendProc = Get-Process -Id $script:backendProcessId -ErrorAction SilentlyContinue
            if ($backendProc) {
                Write-Host "Arrêt du backend (PID: $script:backendProcessId)..." -ForegroundColor Yellow
                Stop-Process -Id $script:backendProcessId -Force -ErrorAction SilentlyContinue
            }
        } catch {
            # Ignorer les erreurs
        }
    }
    
    # Arrêter le processus frontend par ID
    if ($script:frontendProcessId) {
        try {
            $frontendProc = Get-Process -Id $script:frontendProcessId -ErrorAction SilentlyContinue
            if ($frontendProc) {
                Write-Host "Arrêt du frontend (PID: $script:frontendProcessId)..." -ForegroundColor Yellow
                Stop-Process -Id $script:frontendProcessId -Force -ErrorAction SilentlyContinue
            }
        } catch {
            # Ignorer les erreurs
        }
    }
    
    Write-Host "✅ Services arrêtés" -ForegroundColor Green
}

# Initialiser les variables de processus
$script:backendProcessId = $null
$script:frontendProcessId = $null

# Lancer le backend (Python FastAPI)
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "🔧 Démarrage du Backend (FastAPI)" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "📍 Port: 8000 (HTTPS)" -ForegroundColor White
Write-Host "📍 URL: https://localhost:8000" -ForegroundColor White
Write-Host "📍 WebSocket: wss://localhost:8000/socket.io" -ForegroundColor White
Write-Host ""

$backendProcess = Start-Process -FilePath "python" -ArgumentList "backend/start_network.py" -PassThru

# Attendre un peu pour que le backend démarre
Start-Sleep -Seconds 3

# Lancer le frontend (Next.js)
Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "🎨 Démarrage du Frontend (Next.js)" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "📍 Port: 3443 (HTTPS)" -ForegroundColor White
Write-Host "📍 URL: https://localhost:3443" -ForegroundColor White
Write-Host ""

$frontendProcess = Start-Process -FilePath "node" -ArgumentList "server.js" -PassThru

Write-Host ""
Write-Host "========================================" -ForegroundColor Green
Write-Host "✅ Services démarrés avec succès!" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host ""
Write-Host "📍 Backend API:  https://localhost:8000" -ForegroundColor Cyan
Write-Host "📍 Frontend:     https://localhost:3443" -ForegroundColor Cyan
Write-Host ""
Write-Host "⚠️  Les certificats sont auto-signés" -ForegroundColor Yellow
Write-Host "   Votre navigateur affichera un avertissement de sécurité." -ForegroundColor Yellow
Write-Host "   C'est normal - cliquez sur 'Avancé' puis 'Continuer vers le site'." -ForegroundColor Yellow
Write-Host ""
Write-Host "💡 Pour arrêter les services, appuyez sur Ctrl+C" -ForegroundColor White
Write-Host ""
Write-Host "========================================" -ForegroundColor Green

# Stocker les IDs des processus pour le nettoyage
$script:backendProcessId = $backendProcess.Id
$script:frontendProcessId = $frontendProcess.Id

# Attendre que l'utilisateur appuie sur Ctrl+C ou que les processus se terminent
try {
    # Attendre indéfiniment jusqu'à ce que l'utilisateur interrompe ou que les processus se terminent
    while ($true) {
        Start-Sleep -Seconds 2
        
        # Vérifier si les processus sont encore en cours d'exécution
        if ($script:backendProcessId) {
            $backendProc = Get-Process -Id $script:backendProcessId -ErrorAction SilentlyContinue
            if (-not $backendProc) {
                Write-Host ""
                Write-Host "⚠️  Le backend s'est arrêté" -ForegroundColor Yellow
                $script:backendProcessId = $null
            }
        }
        
        if ($script:frontendProcessId) {
            $frontendProc = Get-Process -Id $script:frontendProcessId -ErrorAction SilentlyContinue
            if (-not $frontendProc) {
                Write-Host ""
                Write-Host "⚠️  Le frontend s'est arrêté" -ForegroundColor Yellow
                $script:frontendProcessId = $null
            }
        }
        
        # Si les deux processus sont arrêtés, quitter
        if (-not $script:backendProcessId -and -not $script:frontendProcessId) {
            Write-Host ""
            Write-Host "Tous les services se sont arrêtés." -ForegroundColor Yellow
            break
        }
    }
} 
catch [System.Management.Automation.PipelineStoppedException] {
    # Interruption normale (Ctrl+C)
}
catch {
    # Autres erreurs
    Write-Host ""
    Write-Host "Erreur: $_" -ForegroundColor Red
}
finally {
    Cleanup
}

