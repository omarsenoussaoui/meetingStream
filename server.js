/**
 * Serveur HTTPS personnalisé pour Next.js
 * Permet d'utiliser HTTPS en développement pour activer getUserMedia
 */
const { createServer } = require('https');
const { parse } = require('url');
const next = require('next');
const fs = require('fs');
const path = require('path');
const os = require('os');

const dev = process.env.NODE_ENV !== 'production';
const hostname = process.env.HOSTNAME || '0.0.0.0';
// Default to 3443 for HTTPS, fallback to 3000 for development
const port = parseInt(process.env.PORT || '3443', 10);

// Fonction pour obtenir l'adresse IP locale
function getLocalIP() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      // Ignorer les adresses non-IPv4 et internes (localhost)
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return 'localhost';
}

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

// Chemins des certificats
const certDir = path.join(__dirname, 'certs');
const keyPath = path.join(certDir, 'noip-key.pem');
const certPath = path.join(certDir, 'noip.pem');

// Vérifier que les certificats existent
if (!fs.existsSync(keyPath) || !fs.existsSync(certPath)) {
  process.exit(1);
}

const httpsOptions = {
  key: fs.readFileSync(keyPath),
  cert: fs.readFileSync(certPath),
};

app.prepare().then(() => {
  createServer(httpsOptions, async (req, res) => {
    try {
      const parsedUrl = parse(req.url, true);
      await handle(req, res, parsedUrl);
    } catch (err) {
      res.statusCode = 500;
      res.end('internal server error');
    }
  }).listen(port, hostname, (err) => {
    if (err) throw err;
    const localIP = getLocalIP();
    console.log('');
    console.log('='.repeat(60));
    console.log('🚀 Serveur HTTPS Next.js démarré');
    console.log('='.repeat(60));
    console.log('');
    console.log(`📍 Local:    https://localhost:${port}`);
    if (hostname === '0.0.0.0' && localIP !== 'localhost') {
      console.log(`📍 Network:  https://${localIP}:${port}`);
    }
    console.log('');
    console.log('✅ Utilisation du certificat SSL commercial');
    console.log('');
    console.log('💡 Pour accéder depuis votre téléphone:');
    console.log(`   https://${localIP}:${port}`);
    console.log('');
    console.log('='.repeat(60));
  });
});

