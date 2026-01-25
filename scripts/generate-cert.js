/**
 * Script pour générer des certificats SSL auto-signés pour le développement
 * Ces certificats permettent d'utiliser HTTPS en local pour tester getUserMedia
 */
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const certDir = path.join(__dirname, '..', 'certs');
const keyPath = path.join(certDir, 'localhost-key.pem');
const certPath = path.join(certDir, 'localhost.pem');

// Créer le dossier certs s'il n'existe pas
if (!fs.existsSync(certDir)) {
  fs.mkdirSync(certDir, { recursive: true });
}

// Vérifier si les certificats existent déjà
if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
  console.log('✓ Les certificats existent déjà');
  console.log(`  Key: ${keyPath}`);
  console.log(`  Cert: ${certPath}`);
  process.exit(0);
}

console.log('Génération des certificats SSL auto-signés...');
console.log('');

try {
  // Générer la clé privée
  console.log('1. Génération de la clé privée...');
  execSync(
    `openssl genrsa -out "${keyPath}" 2048`,
    { stdio: 'inherit' }
  );

  // Générer le certificat auto-signé
  console.log('2. Génération du certificat auto-signé...');
  execSync(
    `openssl req -new -x509 -key "${keyPath}" -out "${certPath}" -days 365 -subj "/C=FR/ST=State/L=City/O=MeetStream/CN=localhost"`,
    { stdio: 'inherit' }
  );

  console.log('');
  console.log('✓ Certificats générés avec succès!');
  console.log(`  Key: ${keyPath}`);
  console.log(`  Cert: ${certPath}`);
  console.log('');
  console.log('⚠️  Ces certificats sont auto-signés. Votre navigateur affichera un avertissement de sécurité.');
  console.log('   C\'est normal pour le développement. Acceptez l\'exception dans votre navigateur.');
} catch (error) {
  console.log('');
  console.log('Assurez-vous qu\'OpenSSL est installé:');
  console.log('  - Windows: Téléchargez depuis https://slproweb.com/products/Win32OpenSSL.html');
  console.log('  - Mac: brew install openssl');
  console.log('  - Linux: sudo apt-get install openssl');
  process.exit(1);
}

