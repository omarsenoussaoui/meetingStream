"""
Service de streaming multi-plateforme pour MeetStream
Permet de streamer le contenu d'un meeting vers plusieurs plateformes (Facebook, YouTube, Twitch, etc.)
"""
import subprocess
import threading
import time
from typing import Dict, List, Optional
from enum import Enum
import json
import os
from datetime import datetime


class StreamingPlatform(str, Enum):
    """Plateformes de streaming supportées"""
    FACEBOOK = "facebook"
    YOUTUBE = "youtube"
    TWITCH = "twitch"
    CUSTOM = "custom"


class StreamStatus(str, Enum):
    """Statut d'un stream"""
    READY = "ready"
    STARTING = "starting"
    LIVE = "live"
    STOPPED = "stopped"
    ERROR = "error"


class StreamDestination:
    """Configuration d'une destination de streaming"""
    def __init__(
        self,
        platform: StreamingPlatform,
        stream_key: str,
        server_url: Optional[str] = None,
        name: Optional[str] = None
    ):
        self.platform = platform
        self.stream_key = stream_key
        self.server_url = server_url or self._get_default_server_url(platform)
        self.name = name or f"{platform.value}_{len(stream_key)}"
        self.status = StreamStatus.READY
        self.process: Optional[subprocess.Popen] = None
        self.start_time: Optional[float] = None
        self.frames_sent: int = 0
        self.error_message: Optional[str] = None

    def _get_default_server_url(self, platform: StreamingPlatform) -> str:
        """Obtenir l'URL du serveur par défaut pour une plateforme"""
        default_urls = {
            StreamingPlatform.FACEBOOK: "rtmps://live-api-s.facebook.com:443/rtmp/",
            StreamingPlatform.YOUTUBE: "rtmp://a.rtmp.youtube.com/live2/",
            StreamingPlatform.TWITCH: "rtmp://live.twitch.tv/app/",
            StreamingPlatform.CUSTOM: ""
        }
        return default_urls.get(platform, "")

    def get_rtmp_url(self) -> str:
        """Obtenir l'URL RTMP complète"""
        if self.platform == StreamingPlatform.YOUTUBE:
            return f"{self.server_url}{self.stream_key}"
        return f"{self.server_url}{self.stream_key}"

    def to_dict(self, include_full_key: bool = False) -> Dict:
        """Convertir en dictionnaire pour l'API"""
        # Use stream_key as ID for now
        stream_key_display = self.stream_key if include_full_key else (self.stream_key[:10] + "..." if len(self.stream_key) > 10 else self.stream_key)
        
        return {
            "id": self.stream_key,  # Use stream_key as ID
            "platform": self.platform.value,
            "stream_key": stream_key_display,
            "name": self.name,
            "server_url": self.server_url,
            "status": self.status.value,
            "start_time": self.start_time,
            "frames_sent": self.frames_sent,
            "error_message": self.error_message if self.error_message else None
        }


class MultiStreamService:
    """Service de gestion du streaming multi-plateforme"""
    
    def __init__(self):
        self.streams: Dict[str, List[StreamDestination]] = {}  # {meeting_id: [StreamDestination]}
        self.input_sources: Dict[str, str] = {}  # {meeting_id: rtmp_url or camera_index}
        self.is_streaming: Dict[str, bool] = {}  # {meeting_id: is_streaming}
        self.stream_lock = threading.Lock()
        
        # Paramètres vidéo par défaut
        self.video_bitrate = "2500k"
        self.audio_bitrate = "128k"
        self.fps = 30
        self.width = 1280
        self.height = 720

    def add_stream_destination(
        self,
        meeting_id: str,
        platform: StreamingPlatform,
        stream_key: str,
        server_url: Optional[str] = None,
        name: Optional[str] = None
    ) -> bool:
        """Ajouter une destination de streaming pour un meeting"""
        with self.stream_lock:
            if meeting_id not in self.streams:
                self.streams[meeting_id] = []
            
            # Vérifier si le stream existe déjà
            for stream in self.streams[meeting_id]:
                if stream.stream_key == stream_key and stream.platform == platform:
                    return False  # Stream déjà ajouté
            
            destination = StreamDestination(platform, stream_key, server_url, name)
            self.streams[meeting_id].append(destination)
            return True

    def remove_stream_destination(self, meeting_id: str, stream_key: str) -> bool:
        """Retirer une destination de streaming"""
        with self.stream_lock:
            if meeting_id not in self.streams:
                return False
            
            for i, stream in enumerate(self.streams[meeting_id]):
                if stream.stream_key == stream_key:
                    # Arrêter le stream s'il est actif
                    if stream.status == StreamStatus.LIVE and stream.process:
                        try:
                            stream.process.terminate()
                            stream.process.wait(timeout=2)
                        except:
                            if stream.process:
                                stream.process.kill()
                    
                    self.streams[meeting_id].pop(i)
                    if len(self.streams[meeting_id]) == 0:
                        del self.streams[meeting_id]
                    return True
            return False

    def get_streams(self, meeting_id: str, include_full_key: bool = True) -> List[Dict]:
        """Obtenir la liste des streams pour un meeting"""
        with self.stream_lock:
            if meeting_id not in self.streams:
                return []
            return [stream.to_dict(include_full_key=include_full_key) for stream in self.streams[meeting_id]]

    def set_input_source(self, meeting_id: str, source: str):
        """Définir la source d'entrée pour le streaming (RTMP URL ou camera index)"""
        with self.stream_lock:
            self.input_sources[meeting_id] = source

    def start_streaming(
        self,
        meeting_id: str,
        input_source: str,
        video_bitrate: Optional[str] = None,
        audio_bitrate: Optional[str] = None,
        fps: Optional[int] = None,
        width: Optional[int] = None,
        height: Optional[int] = None
    ) -> Dict[str, any]:
        """Démarrer le streaming pour un meeting"""
        with self.stream_lock:
            if meeting_id not in self.streams or len(self.streams[meeting_id]) == 0:
                return {"success": False, "error": "Aucune destination de streaming configurée"}
            
            if self.is_streaming.get(meeting_id, False):
                return {"success": False, "error": "Le streaming est déjà en cours"}
            
            # Mettre à jour les paramètres si fournis
            if video_bitrate:
                self.video_bitrate = video_bitrate
            if audio_bitrate:
                self.audio_bitrate = audio_bitrate
            if fps:
                self.fps = fps
            if width:
                self.width = width
            if height:
                self.height = height
            
            self.input_sources[meeting_id] = input_source
            self.is_streaming[meeting_id] = True
            
            # Démarrer chaque stream dans un thread séparé
            threads = []
            for stream in self.streams[meeting_id]:
                thread = threading.Thread(
                    target=self._start_single_stream,
                    args=(meeting_id, stream, input_source)
                )
                thread.daemon = True
                thread.start()
                threads.append(thread)
            
            return {
                "success": True,
                "streams_started": len(self.streams[meeting_id]),
                "message": f"Streaming démarré vers {len(self.streams[meeting_id])} plateforme(s)"
            }

    def _start_single_stream(
        self,
        meeting_id: str,
        stream: StreamDestination,
        input_source: str
    ):
        """Démarrer un stream individuel vers une plateforme"""
        stream.status = StreamStatus.STARTING
        stream.start_time = time.time()
        
        try:
            # Vérifier que FFmpeg est disponible
            try:
                subprocess.run(['ffmpeg', '-version'], capture_output=True, check=True, timeout=5)
            except (subprocess.TimeoutExpired, FileNotFoundError, subprocess.CalledProcessError):
                stream.status = StreamStatus.ERROR
                stream.error_message = "FFmpeg n'est pas installé ou non accessible. Installez FFmpeg et assurez-vous qu'il est dans le PATH."
                return
            except Exception as e:
                stream.status = StreamStatus.ERROR
                stream.error_message = f"Erreur lors de la vérification de FFmpeg: {str(e)}"
                return
            
            # Construire la commande FFmpeg
            command = self._build_ffmpeg_command(input_source, stream, meeting_id)
            
            # Log la commande pour le débogage
            print(f"[Streaming] Starting stream '{stream.name}' with command: {' '.join(command)}")
            
            # Lancer FFmpeg avec stderr capturé en temps réel
            process = subprocess.Popen(
                command,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                universal_newlines=True
            )
            
            stream.process = process
            
            # Attendre un peu pour voir si le processus démarre correctement
            time.sleep(2)
            
            # Vérifier si le processus est toujours en cours
            poll_result = process.poll()
            if poll_result is not None:
                # Le processus s'est terminé immédiatement (erreur)
                stream.status = StreamStatus.ERROR
                stderr_output = process.stderr.read()
                error_msg = stderr_output[:500] if stderr_output else "FFmpeg s'est terminé immédiatement"
                stream.error_message = error_msg
                print(f"[Streaming] Error starting stream '{stream.name}': {error_msg}")
                return
            
            # Le processus semble fonctionner
            stream.status = StreamStatus.LIVE
            print(f"[Streaming] Stream '{stream.name}' started successfully")
            
            # Lire stderr en arrière-plan pour capturer les erreurs
            def read_stderr():
                try:
                    for line in process.stderr:
                        if line:
                            print(f"[Streaming] {stream.name} stderr: {line.strip()}")
                            # Détecter les erreurs communes
                            if "error" in line.lower() or "failed" in line.lower():
                                if stream.status == StreamStatus.LIVE:
                                    stream.status = StreamStatus.ERROR
                                    stream.error_message = line.strip()[:200]
                except Exception as e:
                    print(f"[Streaming] Error reading stderr for '{stream.name}': {e}")
            
            stderr_thread = threading.Thread(target=read_stderr, daemon=True)
            stderr_thread.start()
            
            # Attendre la fin du processus
            process.wait()
            
            # Vérifier le code de sortie
            if process.returncode == 0:
                stream.status = StreamStatus.STOPPED
                print(f"[Streaming] Stream '{stream.name}' stopped normally")
            else:
                stream.status = StreamStatus.ERROR
                # Utiliser les lignes capturées ou essayer de lire stderr
                if stderr_lines:
                    error_msg = "\n".join(stderr_lines[-5:])[:500]  # Dernières 5 lignes
                else:
                    try:
                        stderr_output = process.stderr.read() if hasattr(process.stderr, 'read') else ""
                        error_msg = stderr_output[:500] if stderr_output else ""
                    except:
                        error_msg = ""
                
                if not error_msg:
                    error_msg = f"FFmpeg s'est terminé avec le code {process.returncode}"
                
                # Améliorer le message d'erreur avec des suggestions
                if "connection refused" in error_msg.lower() or "unable to connect" in error_msg.lower():
                    if input_source.startswith("rtmp://"):
                        error_msg += " | Vérifiez que la source RTMP (OBS) est active et diffuse."
                    else:
                        error_msg += " | Vérifiez la connexion réseau et l'URL du serveur."
                elif "timeout" in error_msg.lower():
                    error_msg += " | Timeout de connexion. Vérifiez votre connexion internet."
                elif "invalid" in error_msg.lower() or "bad" in error_msg.lower():
                    error_msg += " | URL ou paramètres invalides. Vérifiez la clé de stream."
                
                stream.error_message = error_msg
                print(f"[Streaming] Stream '{stream.name}' failed with return code {process.returncode}: {error_msg}")
                
        except subprocess.TimeoutExpired:
            stream.status = StreamStatus.ERROR
            stream.error_message = "Timeout lors du démarrage de FFmpeg"
            print(f"[Streaming] Timeout starting stream '{stream.name}'")
        except FileNotFoundError:
            stream.status = StreamStatus.ERROR
            stream.error_message = "FFmpeg non trouvé. Assurez-vous qu'il est installé et dans le PATH."
            print(f"[Streaming] FFmpeg not found for stream '{stream.name}'")
        except Exception as e:
            stream.status = StreamStatus.ERROR
            stream.error_message = f"Erreur inattendue: {str(e)}"
            print(f"[Streaming] Unexpected error starting stream '{stream.name}': {e}")
            import traceback
            traceback.print_exc()
        finally:
            with self.stream_lock:
                # Vérifier si tous les streams sont arrêtés
                if meeting_id in self.streams:
                    all_stopped = all(
                        s.status in [StreamStatus.STOPPED, StreamStatus.ERROR]
                        for s in self.streams[meeting_id]
                    )
                    if all_stopped:
                        self.is_streaming[meeting_id] = False

    def _build_ffmpeg_command(
        self,
        input_source: str,
        stream: StreamDestination,
        meeting_id: str
    ) -> List[str]:
        """Construire la commande FFmpeg pour le streaming"""
        rtmp_url = stream.get_rtmp_url()
        is_rtmps_output = rtmp_url.startswith("rtmps://")
        
        # Si la source est une URL RTMP
        if input_source.startswith("rtmp://") or input_source.startswith("rtmps://"):
            command = [
                'ffmpeg',
                '-loglevel', 'error',  # Seulement les erreurs pour réduire les logs
                '-i', input_source,  # Input RTMP
                '-c:v', 'copy',  # Copier le codec vidéo
                '-c:a', 'copy',  # Copier le codec audio
                '-f', 'flv',
                '-flvflags', 'no_duration_filesize',  # Pour RTMP
            ]
            
            # Pour RTMPS (Facebook), ajouter les options SSL si nécessaire
            if is_rtmps_output:
                # RTMPS nécessite parfois des options supplémentaires
                # FFmpeg gère généralement RTMPS automatiquement, mais on peut forcer
                pass
            
            command.append(rtmp_url)
        elif input_source.startswith("camera:"):
            # Source caméra (format: camera:0 or camera:@0 or camera:device_name)
            camera_param = input_source.split(":")[1] if ":" in input_source else "0"
            
            if os.name == 'nt':  # Windows - DirectShow
                # On Windows, DirectShow peut utiliser:
                # - video="Device Name" (nom du device - plus fiable)
                # - video=@0, video=@1 (index - peut ne pas fonctionner)
                # 
                # Essayer d'obtenir le nom du périphérique depuis l'API
                device_name = None
                if camera_param.isdigit():
                    try:
                        # Essayer de lister les périphériques DirectShow avec FFmpeg
                        list_cmd = ['ffmpeg', '-list_devices', 'true', '-f', 'dshow', '-i', 'dummy']
                        result = subprocess.run(list_cmd, capture_output=True, text=True, timeout=5)
                        
                        # Parser la sortie pour trouver le périphérique à l'index donné
                        import re
                        lines = result.stderr.split('\n')
                        in_video_section = False
                        camera_index = int(camera_param)
                        found_index = -1
                        
                        for line in lines:
                            if 'DirectShow video devices' in line or '"video"' in line.lower():
                                in_video_section = True
                                continue
                            
                            if in_video_section:
                                # Chercher les noms de périphériques entre guillemets
                                match = re.search(r'"([^"]+)"', line)
                                if match:
                                    found_index += 1
                                    if found_index == camera_index:
                                        device_name = match.group(1)
                                        break
                                
                                if 'DirectShow audio devices' in line:
                                    break
                    except Exception as e:
                        print(f"[Streaming] Could not get device name for index {camera_param}: {e}")
                
                # Construire l'input vidéo
                if device_name:
                    # Utiliser le nom du périphérique (plus fiable)
                    # Format DirectShow: video="Device Name"
                    video_input = f'video="{device_name}"'
                elif camera_param.startswith('@'):
                    # Si le paramètre commence déjà par @, l'utiliser tel quel
                    video_input = f'video={camera_param}'
                elif camera_param.isdigit():
                    # Le format video=@index ne fonctionne pas sur Windows DirectShow
                    # On doit utiliser le nom du périphérique
                    # Si on n'a pas pu obtenir le nom, on va essayer une dernière méthode
                    # en utilisant directement l'index comme nom (peut fonctionner pour certains périphériques)
                    print(f"[Streaming] Warning: Could not get device name for index {camera_param}. Trying alternative method...")
                    # Essayer de construire un nom générique (peut ne pas fonctionner)
                    video_input = f'video=@{camera_param}'
                    # Note: Ce format peut échouer, mais on essaie quand même
                else:
                    # Traiter comme nom de device (avec guillemets)
                    video_input = f'video="{camera_param}"'
                
                command = [
                    'ffmpeg',
                    '-loglevel', 'error',
                    '-f', 'dshow',
                    '-video_size', f'{self.width}x{self.height}',
                    '-framerate', str(self.fps),
                    '-i', video_input,
                    '-c:v', 'libx264',
                    '-preset', 'veryfast',
                    '-b:v', self.video_bitrate,
                    '-maxrate', self.video_bitrate,
                    '-bufsize', f'{int(self.video_bitrate[:-1])*2}k',
                    '-g', str(self.fps * 2),
                    '-pix_fmt', 'yuv420p',
                    '-c:a', 'aac',
                    '-b:a', self.audio_bitrate,
                    '-ar', '44100',
                    '-ac', '2',
                    '-f', 'flv',
                    '-flvflags', 'no_duration_filesize',
                    rtmp_url
                ]
            else:  # Linux - v4l2
                camera_index = int(camera_param) if camera_param.isdigit() else 0
                command = [
                    'ffmpeg',
                    '-loglevel', 'error',
                    '-f', 'v4l2',
                    '-video_size', f'{self.width}x{self.height}',
                    '-framerate', str(self.fps),
                    '-i', f'/dev/video{camera_index}',
                    '-c:v', 'libx264',
                    '-preset', 'veryfast',
                    '-b:v', self.video_bitrate,
                    '-maxrate', self.video_bitrate,
                    '-bufsize', f'{int(self.video_bitrate[:-1])*2}k',
                    '-g', str(self.fps * 2),
                    '-pix_fmt', 'yuv420p',
                    '-c:a', 'aac',
                    '-b:a', self.audio_bitrate,
                    '-ar', '44100',
                    '-ac', '2',
                    '-f', 'flv',
                    '-flvflags', 'no_duration_filesize',
                    rtmp_url
                ]
        else:
            # Si la source est un fichier ou autre
            command = [
                'ffmpeg',
                '-loglevel', 'warning',
                '-re',  # Lire à la vitesse réelle
                '-i', input_source,
                '-c:v', 'libx264',
                '-preset', 'veryfast',
                '-b:v', self.video_bitrate,
                '-maxrate', self.video_bitrate,
                '-bufsize', f'{int(self.video_bitrate[:-1])*2}k',
                '-g', str(self.fps * 2),
                '-pix_fmt', 'yuv420p',
                '-c:a', 'aac',
                '-b:a', self.audio_bitrate,
                '-ar', '44100',
                '-ac', '2',
                '-f', 'flv',
                '-flvflags', 'no_duration_filesize',
                rtmp_url
            ]
        
        return command

    def stop_streaming(self, meeting_id: str) -> Dict[str, any]:
        """Arrêter le streaming pour un meeting"""
        with self.stream_lock:
            if meeting_id not in self.streams:
                return {"success": False, "error": "Aucun stream configuré pour ce meeting"}
            
            if not self.is_streaming.get(meeting_id, False):
                return {"success": False, "error": "Le streaming n'est pas en cours"}
            
            # Arrêter tous les processus
            stopped_count = 0
            for stream in self.streams[meeting_id]:
                if stream.process and stream.status == StreamStatus.LIVE:
                    try:
                        stream.process.terminate()
                        stream.process.wait(timeout=2)
                        stream.status = StreamStatus.STOPPED
                        stopped_count += 1
                    except subprocess.TimeoutExpired:
                        try:
                            stream.process.kill()
                            stream.status = StreamStatus.STOPPED
                            stopped_count += 1
                        except:
                            stream.status = StreamStatus.ERROR
                    except Exception as e:
                        stream.status = StreamStatus.ERROR
                        stream.error_message = str(e)
            
            self.is_streaming[meeting_id] = False
            
            return {
                "success": True,
                "streams_stopped": stopped_count,
                "message": f"{stopped_count} stream(s) arrêté(s)"
            }

    def get_streaming_status(self, meeting_id: str) -> Dict[str, any]:
        """Obtenir le statut du streaming pour un meeting"""
        with self.stream_lock:
            if meeting_id not in self.streams:
                return {
                    "is_streaming": False,
                    "streams": [],
                    "input_source": None
                }
            
            return {
                "is_streaming": self.is_streaming.get(meeting_id, False),
                "streams": [stream.to_dict() for stream in self.streams[meeting_id]],
                "input_source": self.input_sources.get(meeting_id),
                "settings": {
                    "video_bitrate": self.video_bitrate,
                    "audio_bitrate": self.audio_bitrate,
                    "fps": self.fps,
                    "resolution": f"{self.width}x{self.height}"
                }
            }

    def cleanup_meeting(self, meeting_id: str):
        """Nettoyer les ressources pour un meeting (quand il se termine)"""
        with self.stream_lock:
            # Arrêter le streaming s'il est actif
            if self.is_streaming.get(meeting_id, False):
                self.stop_streaming(meeting_id)
            
            # Nettoyer les streams
            if meeting_id in self.streams:
                del self.streams[meeting_id]
            if meeting_id in self.input_sources:
                del self.input_sources[meeting_id]
            if meeting_id in self.is_streaming:
                del self.is_streaming[meeting_id]


# Instance globale du service
streaming_service = MultiStreamService()
