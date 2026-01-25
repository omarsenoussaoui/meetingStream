"""
Routes API pour le streaming multi-plateforme
"""
from fastapi import APIRouter, HTTPException, Header
from pydantic import BaseModel, Field
from typing import Optional, List
from enum import Enum
import socket

from services.streaming_service import (
    streaming_service,
    StreamingPlatform,
    StreamStatus
)
from auth import verify_token, extract_token_from_header

router = APIRouter()


class StreamDestinationRequest(BaseModel):
    """Requête pour ajouter une destination de streaming"""
    platform: str = Field(..., description="Plateforme (facebook, youtube, twitch, custom)")
    stream_key: str = Field(..., description="Clé de stream de la plateforme")
    server_url: Optional[str] = Field(None, description="URL du serveur RTMP (optionnel)")
    name: Optional[str] = Field(None, description="Nom du stream (optionnel)")


class StartStreamingRequest(BaseModel):
    """Requête pour démarrer le streaming"""
    input_source: str = Field(..., description="Source d'entrée (URL RTMP ou autre)")
    source_type: Optional[str] = Field(None, description="Type de source (obs, camera, meeting)")
    camera_index: Optional[int] = Field(None, description="Index de la caméra (si source_type est camera)")
    meeting_camera_id: Optional[str] = Field(None, description="ID de la caméra du meeting (si source_type est meeting)")
    video_bitrate: Optional[str] = Field(None, description="Débit vidéo (ex: 2500k)")
    audio_bitrate: Optional[str] = Field(None, description="Débit audio (ex: 128k)")
    fps: Optional[int] = Field(None, description="Images par seconde (ex: 30)")
    width: Optional[int] = Field(None, description="Largeur (ex: 1280)")
    height: Optional[int] = Field(None, description="Hauteur (ex: 720)")


def get_current_user_id(authorization: Optional[str] = Header(None)) -> Optional[str]:
    """Get current user ID from token (optional)"""
    token = extract_token_from_header(authorization)
    if token:
        decoded = verify_token(token)
        if decoded:
            return decoded.get("userId")
    return None


@router.post("/meetings/{meeting_id}/streams")
async def add_stream_destination(
    meeting_id: str,
    request: StreamDestinationRequest,
    authorization: Optional[str] = Header(None)
):
    """Ajouter une destination de streaming pour un meeting"""
    try:
        # Valider la plateforme
        try:
            platform = StreamingPlatform(request.platform.lower())
        except ValueError:
            raise HTTPException(
                status_code=400,
                detail=f"Plateforme non supportée. Plateformes disponibles: {[p.value for p in StreamingPlatform]}"
            )
        
        # Ajouter la destination
        success = streaming_service.add_stream_destination(
            meeting_id=meeting_id,
            platform=platform,
            stream_key=request.stream_key,
            server_url=request.server_url,
            name=request.name
        )
        
        if not success:
            raise HTTPException(
                status_code=400,
                detail="Cette destination de streaming existe déjà"
            )
        
        return {
            "success": True,
            "message": "Destination de streaming ajoutée",
            "streams": streaming_service.get_streams(meeting_id)
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/meetings/{meeting_id}/streams/{stream_id}")
async def remove_stream_destination(
    meeting_id: str,
    stream_id: str,
    authorization: Optional[str] = Header(None)
):
    """Retirer une destination de streaming"""
    try:
        # Find stream by ID (we'll need to update the service to support ID-based removal)
        streams = streaming_service.get_streams(meeting_id)
        stream_to_remove = None
        for stream in streams:
            # We'll use stream_key as ID for now
            if hasattr(stream, 'stream_key') and stream.stream_key == stream_id:
                stream_to_remove = stream
                break
        
        if not stream_to_remove:
            # Try removing by stream_key directly
            success = streaming_service.remove_stream_destination(meeting_id, stream_id)
        else:
            success = streaming_service.remove_stream_destination(meeting_id, stream_to_remove.stream_key)
        
        if not success:
            raise HTTPException(
                status_code=404,
                detail="Destination de streaming non trouvée"
            )
        
        return {
            "success": True,
            "message": "Destination de streaming retirée",
            "streams": streaming_service.get_streams(meeting_id)
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/meetings/{meeting_id}/streams")
async def get_streams(
    meeting_id: str,
    authorization: Optional[str] = Header(None)
):
    """Obtenir la liste des destinations de streaming pour un meeting"""
    try:
        streams = streaming_service.get_streams(meeting_id)
        status = streaming_service.get_streaming_status(meeting_id)
        
        return {
            "success": True,
            "streams": streams,
            "is_streaming": status["is_streaming"],
            "input_source": status["input_source"],
            "settings": status["settings"]
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/meetings/{meeting_id}/streams/start")
async def start_streaming(
    meeting_id: str,
    request: StartStreamingRequest,
    authorization: Optional[str] = Header(None)
):
    """Démarrer le streaming pour un meeting"""
    try:
        # Vérifier qu'il y a au moins une destination configurée
        streams = streaming_service.get_streams(meeting_id)
        if len(streams) == 0:
            raise HTTPException(
                status_code=400,
                detail="Aucune destination de streaming configurée. Ajoutez au moins une destination avant de démarrer."
            )
        
        result = streaming_service.start_streaming(
            meeting_id=meeting_id,
            input_source=request.input_source,
            video_bitrate=request.video_bitrate,
            audio_bitrate=request.audio_bitrate,
            fps=request.fps,
            width=request.width,
            height=request.height
        )
        
        if not result["success"]:
            raise HTTPException(status_code=400, detail=result["error"])
        
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/meetings/{meeting_id}/streams/stop")
async def stop_streaming(
    meeting_id: str,
    authorization: Optional[str] = Header(None)
):
    """Arrêter le streaming pour un meeting"""
    try:
        result = streaming_service.stop_streaming(meeting_id)
        
        if not result["success"]:
            raise HTTPException(status_code=400, detail=result["error"])
        
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/meetings/{meeting_id}/streams/status")
async def get_streaming_status(
    meeting_id: str,
    authorization: Optional[str] = Header(None)
):
    """Obtenir le statut du streaming pour un meeting"""
    try:
        status = streaming_service.get_streaming_status(meeting_id)
        return {
            "success": True,
            **status
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/streaming/platforms")
async def get_supported_platforms():
    """Obtenir la liste des plateformes supportées"""
    platforms = [
        {
            "id": StreamingPlatform.FACEBOOK.value,
            "name": "Facebook Live",
            "server_url": "rtmps://live-api-s.facebook.com:443/rtmp/",
            "instructions": "Obtenez votre clé de stream depuis Facebook Live Producer"
        },
        {
            "id": StreamingPlatform.YOUTUBE.value,
            "name": "YouTube Live",
            "server_url": "rtmp://a.rtmp.youtube.com/live2/",
            "instructions": "Créez un événement en direct sur YouTube Studio et récupérez la clé de stream"
        },
        {
            "id": StreamingPlatform.TWITCH.value,
            "name": "Twitch",
            "server_url": "rtmp://live.twitch.tv/app/",
            "instructions": "Obtenez votre clé de stream depuis les paramètres de votre chaîne Twitch"
        },
        {
            "id": StreamingPlatform.CUSTOM.value,
            "name": "Autre (RTMP personnalisé)",
            "server_url": "",
            "instructions": "Fournissez votre propre URL serveur RTMP"
        }
    ]
    
    return {
        "success": True,
        "platforms": platforms
    }


@router.get("/streaming/obs-settings")
async def get_obs_settings():
    """Obtenir les paramètres OBS pour la configuration"""
    def get_local_ip():
        """Get local IP address for OBS configuration"""
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.connect(("8.8.8.8", 80))
            local_ip = s.getsockname()[0]
            s.close()
            return local_ip
        except:
            return "127.0.0.1"
    
    port = 1935  # Default RTMP port
    stream_key = "live"  # Default stream key
    local_ip = get_local_ip()
    
    return {
        "server": f"rtmp://{local_ip}:{port}/live",
        "stream_key": stream_key,
        "full_url": f"rtmp://{local_ip}:{port}/live/{stream_key}"
    }


@router.get("/streaming/cameras")
async def list_cameras():
    """Lister les caméras disponibles sur le système"""
    import platform
    
    cameras = []
    
    try:
        # Essayer d'utiliser OpenCV pour détecter les caméras (comme dans v1.py)
        try:
            import cv2
            
            print("[Streaming] Detecting cameras with OpenCV...")
            max_cameras = 5
            
            for i in range(max_cameras):
                cap = cv2.VideoCapture(i)
                if cap.isOpened():
                    # Get camera info
                    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
                    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
                    fps = int(cap.get(cv2.CAP_PROP_FPS))
                    
                    # Try to get camera name (platform specific)
                    name = f"Camera {i}"
                    if platform.system() == "Windows":
                        try:
                            backend_name = cap.getBackendName()
                            name = f"Camera {i} ({backend_name})"
                        except:
                            pass
                    
                    cameras.append({
                        "index": i,
                        "name": name,
                        "width": width if width > 0 else None,
                        "height": height if height > 0 else None,
                        "fps": fps if fps > 0 else None
                    })
                    
                    print(f"[Streaming] Found: {name} ({width}x{height} @ {fps}fps)")
                    cap.release()
                else:
                    # No more cameras
                    break
            
            if not cameras:
                print("[Streaming] No cameras detected with OpenCV")
        
        except ImportError:
            print("[Streaming] OpenCV not available, using fallback method")
            # Fallback: utiliser FFmpeg
            import subprocess
            import re
            
            if platform.system() == "Windows":
                result = subprocess.run(
                    ['ffmpeg', '-list_devices', 'true', '-f', 'dshow', '-i', 'dummy'],
                    capture_output=True,
                    text=True,
                    timeout=10
                )
                
                lines = result.stderr.split('\n')
                in_video_section = False
                
                for line in lines:
                    if 'DirectShow video devices' in line or '"video"' in line.lower():
                        in_video_section = True
                        continue
                    
                    if in_video_section:
                        match = re.search(r'"([^"]+)"', line)
                        if match:
                            device_name = match.group(1)
                            cameras.append({
                                "index": len(cameras),
                                "name": device_name
                            })
                        
                        if 'DirectShow audio devices' in line:
                            break
            else:
                # Linux
                import glob
                video_devices = glob.glob('/dev/video*')
                for device in sorted(video_devices):
                    index = device.replace('/dev/video', '')
                    try:
                        cameras.append({
                            "index": int(index),
                            "name": f"Video Device {index}"
                        })
                    except ValueError:
                        continue
        
        # Si aucune caméra trouvée, retourner au moins une option par défaut
        if not cameras:
            cameras.append({
                "index": 0,
                "name": "Default Camera",
                "width": None,
                "height": None,
                "fps": None
            })
    
    except Exception as e:
        print(f"[Streaming] Error detecting cameras: {e}")
        import traceback
        traceback.print_exc()
        # En cas d'erreur, retourner au moins une option par défaut
        cameras = [{
            "index": 0,
            "name": "Default Camera (may need manual configuration)",
            "width": None,
            "height": None,
            "fps": None
        }]
    
    return {
        "success": True,
        "cameras": cameras
    }
