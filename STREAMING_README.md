# Guide de Streaming Multi-Plateforme

Ce guide explique comment utiliser la fonctionnalité de streaming multi-plateforme intégrée dans MeetStream.

## 📋 Vue d'ensemble

La fonctionnalité de streaming permet de diffuser en direct le contenu d'un meeting vers plusieurs plateformes simultanément :
- **Facebook Live**
- **YouTube Live**
- **Twitch**
- **Autres plateformes RTMP personnalisées**

## 🔧 Prérequis

### 1. Installation de FFmpeg

Le streaming utilise FFmpeg pour encoder et distribuer le flux vidéo. FFmpeg doit être installé sur le serveur backend.

#### Windows
```bash
# Télécharger depuis https://ffmpeg.org/download.html
# Ou utiliser Chocolatey
choco install ffmpeg
```

#### macOS
```bash
brew install ffmpeg
```

#### Linux
```bash
sudo apt-get update
sudo apt-get install ffmpeg
```

### 2. Vérifier l'installation
```bash
ffmpeg -version
```

## 🚀 Utilisation

### Interface Utilisateur

1. **Accéder au panel de streaming**
   - Dans une réunion, ouvrez le menu de droite (chat)
   - Cliquez sur l'onglet "Streaming"

2. **Ajouter une plateforme**
   - Cliquez sur "Ajouter une plateforme"
   - Sélectionnez la plateforme (Facebook, YouTube, Twitch, ou Custom)
   - Entrez votre clé de stream
   - Optionnellement, donnez un nom à ce stream
   - Cliquez sur "Ajouter"

3. **Démarrer le streaming**
   - Une fois au moins une destination configurée
   - Assurez-vous que votre caméra est activée
   - Cliquez sur "Démarrer le streaming"

4. **Arrêter le streaming**
   - Cliquez sur "Arrêter le streaming"

### Obtenir les clés de stream

#### Facebook Live
1. Allez sur [Facebook Live Producer](https://www.facebook.com/live/producer)
2. Créez un événement en direct
3. Copiez la clé de stream (RTMP Stream Key)

#### YouTube Live
1. Allez sur [YouTube Studio](https://studio.youtube.com)
2. Créez un événement en direct
3. Dans les paramètres, récupérez la clé de stream

#### Twitch
1. Allez dans les paramètres de votre chaîne Twitch
2. Section "Stream Key"
3. Copiez votre clé de stream

## 🏗️ Architecture Technique

### Backend

Le service de streaming se compose de plusieurs composants :

1. **`backend/services/streaming_service.py`**
   - Gère les destinations de streaming
   - Coordonne les processus FFmpeg
   - Gère les statuts des streams

2. **`backend/routers/streaming.py`**
   - API REST pour configurer et contrôler le streaming
   - Endpoints :
     - `GET /api/streaming/platforms` - Liste des plateformes supportées
     - `POST /api/meetings/{meeting_id}/streams` - Ajouter une destination
     - `GET /api/meetings/{meeting_id}/streams` - Lister les destinations
     - `DELETE /api/meetings/{meeting_id}/streams/{stream_key}` - Retirer une destination
     - `POST /api/meetings/{meeting_id}/streams/start` - Démarrer le streaming
     - `POST /api/meetings/{meeting_id}/streams/stop` - Arrêter le streaming
     - `GET /api/meetings/{meeting_id}/streams/status` - Statut du streaming

### Frontend

1. **`lib/streaming-client.ts`**
   - Client TypeScript pour interagir avec l'API de streaming

2. **`components/streaming-panel.tsx`**
   - Interface utilisateur pour configurer et gérer le streaming

3. **`components/right-menu.tsx`**
   - Menu latéral avec onglets Chat et Streaming

## 🔄 Flux de données

```
Meeting WebRTC Stream
    ↓
[Conversion nécessaire : MediaStream → RTMP]
    ↓
Serveur RTMP local (ou service de conversion)
    ↓
FFmpeg process (par destination)
    ↓
Plateformes de streaming (Facebook, YouTube, etc.)
```

## ⚠️ Limitations actuelles et améliorations futures

### Limitations actuelles

1. **Conversion WebRTC → RTMP**
   - Actuellement, le système utilise une URL RTMP simulée
   - Une implémentation complète nécessite la conversion du MediaStream WebRTC en RTMP

### Solutions possibles

#### Option 1 : Serveur RTMP local avec MediaMTX
```bash
# Installer MediaMTX
# https://github.com/bluenviron/mediamtx

# Démarrer MediaMTX
./mediamtx

# Streamer depuis le navigateur vers MediaMTX
# Puis depuis MediaMTX vers les plateformes
```

#### Option 2 : Service de conversion backend
Créer un service backend qui :
1. Reçoit le stream WebRTC via WebRTC-to-RTMP bridge
2. Convertit en RTMP
3. Redistribue vers les plateformes

#### Option 3 : Utiliser OBS Studio
Comme dans `v1.py`, l'utilisateur peut :
1. Streamer le meeting vers OBS Studio (via capture d'écran ou source virtuelle)
2. OBS stream vers le serveur RTMP local
3. Le serveur redistribue vers les plateformes

## 📝 Configuration avancée

### Paramètres de streaming

Les paramètres par défaut peuvent être modifiés dans `backend/services/streaming_service.py` :

```python
self.video_bitrate = "2500k"  # Débit vidéo
self.audio_bitrate = "128k"   # Débit audio
self.fps = 30                 # Images par seconde
self.width = 1280             # Largeur
self.height = 720             # Hauteur
```

### Personnalisation de la commande FFmpeg

Modifiez la méthode `_build_ffmpeg_command` dans `streaming_service.py` pour ajuster les paramètres d'encodage.

## 🐛 Dépannage

### Le streaming ne démarre pas
- Vérifiez que FFmpeg est installé et accessible
- Vérifiez que votre caméra est activée
- Consultez les logs du serveur backend

### Les streams se coupent
- Vérifiez votre connexion internet
- Vérifiez que les clés de stream sont valides
- Augmentez le timeout dans la configuration FFmpeg

### Erreur "No such file or directory: 'ffmpeg'"
- FFmpeg n'est pas installé ou n'est pas dans le PATH
- Installez FFmpeg et vérifiez avec `ffmpeg -version`

## 📚 Ressources

- [Documentation FFmpeg](https://ffmpeg.org/documentation.html)
- [MediaMTX (RTMP Server)](https://github.com/bluenviron/mediamtx)
- [Facebook Live API](https://developers.facebook.com/docs/video-api)
- [YouTube Live Streaming API](https://developers.google.com/youtube/v3/live)

## 🔐 Sécurité

- Les clés de stream sont stockées en mémoire uniquement (pas en base de données)
- Les clés ne sont jamais exposées dans l'interface utilisateur (seuls les premiers caractères sont affichés)
- L'authentification est requise pour toutes les opérations de streaming

## 💡 Améliorations futures

- [ ] Support de plus de plateformes (Instagram, LinkedIn, etc.)
- [ ] Interface de prévisualisation du stream
- [ ] Statistiques de streaming en temps réel
- [ ] Enregistrement des streams
- [ ] Support du streaming de qualité 4K
- [ ] Conversion automatique WebRTC → RTMP
