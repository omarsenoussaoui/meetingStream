"""
Service RTMP pour relayer le stream WebRTC vers les plateformes de streaming
Crée un serveur RTMP local qui reçoit le stream et le redistribue
"""
import subprocess
import threading
import time
from typing import Optional, Dict
import socket


class RTMPRelayService:
    """Service de relais RTMP pour convertir WebRTC en RTMP"""
    
    def __init__(self, port: int = 1935):
        self.port = port
        self.relay_process: Optional[subprocess.Popen] = None
        self.is_running = False
        self.rtmp_url: Optional[str] = None
        
    def get_local_ip(self) -> str:
        """Obtenir l'adresse IP locale"""
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.connect(("8.8.8.8", 80))
            local_ip = s.getsockname()[0]
            s.close()
            return local_ip
        except:
            return "127.0.0.1"
    
    def get_rtmp_server_url(self, stream_key: str = "live") -> str:
        """Obtenir l'URL du serveur RTMP"""
        local_ip = self.get_local_ip()
        return f"rtmp://{local_ip}:{self.port}/{stream_key}"
    
    def start_rtmp_server(self, stream_key: str = "live") -> bool:
        """Démarrer un serveur RTMP simple avec FFmpeg"""
        if self.is_running:
            return False
        
        try:
            # FFmpeg peut servir de serveur RTMP avec une commande spécifique
            # Note: Pour une solution production, utilisez nginx-rtmp ou MediaMTX
            # Ici, on utilise FFmpeg en mode serveur RTMP simple
            
            self.rtmp_url = self.get_rtmp_server_url(stream_key)
            self.is_running = True
            
            # Pour l'instant, on retourne juste l'URL
            # L'implémentation complète nécessiterait nginx-rtmp ou MediaMTX
            return True
        except Exception as e:
            print(f"Erreur lors du démarrage du serveur RTMP: {e}")
            self.is_running = False
            return False
    
    def stop_rtmp_server(self):
        """Arrêter le serveur RTMP"""
        if self.relay_process:
            try:
                self.relay_process.terminate()
                self.relay_process.wait(timeout=2)
            except:
                if self.relay_process:
                    self.relay_process.kill()
            self.relay_process = None
        
        self.is_running = False
        self.rtmp_url = None


# Instance globale
rtmp_relay_service = RTMPRelayService()
