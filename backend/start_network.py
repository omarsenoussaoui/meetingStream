"""
Start the MeetStream backend server with HTTPS support
"""
import uvicorn
import ssl
import os
from pathlib import Path
import logging

# Configure logging to suppress "Invalid HTTP request received" warnings
logging.getLogger("uvicorn.error").setLevel(logging.ERROR)
logging.getLogger("uvicorn.access").setLevel(logging.WARNING)

# Get the project root directory (parent of backend/)
project_root = Path(__file__).parent.parent
cert_dir = project_root / "certs"
key_path = cert_dir / "noip-key.pem"
cert_path = cert_dir / "noip.pem"

# Verify certificates exist
if not key_path.exists() or not cert_path.exists():
    print("❌ Certificats SSL introuvables!")
    print(f"   Key: {key_path}")
    print(f"   Cert: {cert_path}")
    print("")
    print("Assurez-vous que les fichiers noip-key.pem et noip.pem existent dans le dossier certs/")
    exit(1)

# Create SSL context
ssl_context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
ssl_context.load_cert_chain(certfile=str(cert_path), keyfile=str(key_path))

# Import the app after setting up SSL
from main import socket_app

if __name__ == "__main__":
    print("=" * 60)
    print("🚀 Serveur principal MeetStream - HTTPS")
    print("=" * 60)
    print("✅ API REST: https://0.0.0.0:8000")
    print("✅ WebSocket: wss://0.0.0.0:8000/socket.io")
    print("✅ Chat: Géré via WebSocket")
    print("✅ Signalisation WebRTC: Gérée via WebSocket")
    print("✅ Participants: Gérés en mémoire (comme Zoom)")
    print("=" * 60)
    
    uvicorn.run(
        socket_app,
        host="0.0.0.0",
        port=8000,
        ssl_keyfile=str(key_path),
        ssl_certfile=str(cert_path),
        log_level="info"
    )

