/**
 * Script pour générer un CSR (Certificate Signing Request) pour le serveur frontend
 * Génère un CSR pour localhost avec Subject Alternative Name
 */
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const certDir = path.join(__dirname, '..', 'certs');
const keyPath = path.join(certDir, 'localhost-key.pem');
const csrPath = path.join(certDir, 'localhost.csr');
const configPath = path.join(certDir, 'localhost_csr_config.txt');

console.log('='.repeat(60));
console.log('Génération du CSR pour le serveur frontend');
console.log('='.repeat(60));
console.log(`Répertoire: ${certDir}\n`);

// Créer le dossier certs s'il n'existe pas
if (!fs.existsSync(certDir)) {
  fs.mkdirSync(certDir, { recursive: true });
}

// Créer le fichier de configuration OpenSSL avec Subject Alternative Name
const configContent = `[req]
distinguished_name = req_distinguished_name
req_extensions = v3_req
prompt = no

[req_distinguished_name]
C = FR
ST = State
L = City
O = MeetStream
CN = localhost

[v3_req]
basicConstraints = CA:FALSE
keyUsage = nonRepudiation, digitalSignature, keyEncipherment
subjectAltName = @alt_names

[alt_names]
DNS.1 = localhost
DNS.2 = *.localhost
IP.1 = 127.0.0.1
IP.2 = ::1
`;

try {
  fs.writeFileSync(configPath, configContent, 'utf8');
  console.log('✓ Configuration OpenSSL créée\n');

  // Vérifier si la clé existe déjà
  let generateKey = true;
  if (fs.existsSync(keyPath)) {
    console.log(`⚠️  La clé existe déjà: ${keyPath}`);
    console.log('Utilisation de la clé existante...\n');
    generateKey = false;
  }

  if (generateKey) {
    console.log('[1/2] Génération de la clé privée...');
    execSync(
      `openssl genrsa -out "${keyPath}" 2048`,
      { stdio: 'inherit' }
    );
    console.log(`✓ Clé privée générée: ${keyPath}\n`);
  }

  console.log('[2/2] Génération du CSR...');
  execSync(
    `openssl req -new -key "${keyPath}" -out "${csrPath}" -config "${configPath}" -extensions v3_req`,
    { stdio: 'inherit' }
  );
  console.log(`✓ CSR généré: ${csrPath}\n`);

  // Afficher le contenu du CSR
  const csrContent = fs.readFileSync(csrPath, 'utf8');
  console.log('='.repeat(60));
  console.log('CONTENU DU CSR:');
  console.log('='.repeat(60));
  console.log(csrContent);
  console.log('='.repeat(60));

  console.log('\nFICHIERS GÉNÉRÉS:');
  console.log(`  Clé privée: ${keyPath}`);
  console.log(`  CSR: ${csrPath}`);
  console.log(`  Config: ${configPath}`);

  console.log('\n⚠️  IMPORTANT:');
  console.log('  - GARDEZ LA CLÉ PRIVÉE SÉCURISÉE');
  console.log('  - Vous en aurez besoin pour installer le certificat reçu');
  console.log('  - Ne partagez JAMAIS la clé privée');

} catch (error) {
  console.log('\nAssurez-vous qu\'OpenSSL est installé:');
  console.log('  - Windows: https://slproweb.com/products/Win32OpenSSL.html');
  console.log('  - Mac: brew install openssl');
  console.log('  - Linux: sudo apt-get install openssl');
  process.exit(1);
}



