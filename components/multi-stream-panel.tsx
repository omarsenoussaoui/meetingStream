"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { 
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Copy, Check, Plus, Trash2, Video, Camera, Monitor, Play, Square, Loader2, Settings, RefreshCw } from "lucide-react"
import { apiClient } from "@/lib/api-client"
import { toast } from "@/hooks/use-toast"
import { getLocalIP } from "@/lib/get-local-ip"

interface Camera {
  index: number
  name: string
  width?: number
  height?: number
  fps?: number
  deviceId?: string // Browser device ID for precise selection
}

interface StreamDestination {
  id: string
  name: string
  stream_key: string
  server_url: string
  status?: "ready" | "live" | "stopped" | "error"
  error_message?: string
}

interface Participant {
  id: string
  name: string
  socketId?: string
  mode?: "audio-video" | "audio-only" | "observer"
  is_host?: boolean
}

interface MultiStreamPanelProps {
  meetingId: string
  participants?: Participant[]
  currentUserName?: string
  localStream?: MediaStream | null
  remoteStreams?: Map<string, { stream: MediaStream; name: string; id: string }>
}

export default function MultiStreamPanel({ 
  meetingId, 
  participants = [], 
  currentUserName = "",
  localStream = null,
  remoteStreams = new Map()
}: MultiStreamPanelProps) {
  const [sourceType, setSourceType] = useState<"camera" | "obs" | "meeting">("meeting")
  const [cameraIndex, setCameraIndex] = useState<number>(0)
  const [availableCameras, setAvailableCameras] = useState<Camera[]>([])
  const [selectedCamera, setSelectedCamera] = useState<Camera | null>(null)
  const [cameraPreviewStream, setCameraPreviewStream] = useState<MediaStream | null>(null)
  
  // Meeting cameras (from participants)
  const [meetingCameras, setMeetingCameras] = useState<Array<{
    id: string
    name: string
    socketId?: string
    stream?: MediaStream
    isLocal: boolean
  }>>([])
  const [selectedMeetingCamera, setSelectedMeetingCamera] = useState<string | null>(null)
  const [streams, setStreams] = useState<StreamDestination[]>([])
  const [isStreaming, setIsStreaming] = useState(false)
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)
  const [obsSettings, setObsSettings] = useState<{ server: string; stream_key: string; full_url: string } | null>(null)
  const [showAddDialog, setShowAddDialog] = useState(false)
  const [newStream, setNewStream] = useState({
    name: "",
    stream_key: "",
    server_url: "rtmps://live-api-s.facebook.com:443/rtmp/",
    platform: "facebook"
  })
  
  // Paramètres de streaming vidéo
  const [streamSettings, setStreamSettings] = useState({
    width: 1280,
    height: 720,
    fps: 30,
    videoBitrate: "2500k",
    audioBitrate: "128k"
  })

  // Load OBS settings immediately on mount (instant, no API wait)
  // Also load streams and cameras
  useEffect(() => {
    // Load OBS settings first (instant local calculation)
    loadObsSettings()
    // Then load streams and cameras (these can take time)
    loadStreams()
    loadCameras()
    // Poll for status if streaming
    const interval = setInterval(() => {
      if (isStreaming) {
        loadStreams()
      }
    }, 5000)
    return () => clearInterval(interval)
  }, [meetingId, isStreaming])

  // Load cameras when source type changes
  useEffect(() => {
    if (sourceType === "camera") {
      loadCameras()
    } else if (sourceType === "meeting") {
      updateMeetingCameras()
    } else if (sourceType === "obs") {
      // Load OBS settings when OBS Studio is selected
      loadObsSettings()
      // Stop camera preview when switching to OBS
      stopCameraPreview()
    } else {
      // Stop camera preview when switching to OBS
      stopCameraPreview()
    }
  }, [sourceType, participants, localStream, remoteStreams, currentUserName])

  // Update preview when camera selection changes
  useEffect(() => {
    if (sourceType === "camera" && selectedCamera) {
      startCameraPreview(selectedCamera.index)
    } else if (sourceType === "meeting" && selectedMeetingCamera) {
      startMeetingCameraPreview(selectedMeetingCamera)
    } else {
      stopCameraPreview()
    }
    return () => {
      stopCameraPreview()
    }
  }, [selectedCamera, selectedMeetingCamera, sourceType, meetingCameras])

  const loadObsSettings = () => {
    // Calculate OBS settings locally for instant display (no API call needed)
    // Use stored IP from localStorage or fallback to API
    try {
      let localIP = "127.0.0.1"
      
      if (typeof window !== "undefined") {
        // Try to get from localStorage first (fastest)
        const storedIP = localStorage.getItem("local_ip")
        if (storedIP) {
          localIP = storedIP
        } else {
          // If no stored IP, try to get from current hostname
          const currentHost = window.location.hostname
          if (currentHost && currentHost !== "localhost" && currentHost !== "127.0.0.1") {
            localIP = currentHost
          }
        }
      }
      
      const port = 1935 // Default RTMP port
      const streamKey = "live" // Default stream key
      const server = `rtmp://${localIP}:${port}/live`
      const fullUrl = `rtmp://${localIP}:${port}/live/${streamKey}`
      
      setObsSettings({
        server,
        stream_key: streamKey,
        full_url: fullUrl
      })
      
      // Optionally, also fetch from API to get server-side detected IP as backup
      // This runs in the background and updates if different
      apiClient.request<{ server: string; stream_key: string; full_url: string }>(
        `/streaming/obs-settings`,
        { method: "GET" }
      ).then(response => {
        if (response.success && response.data) {
          // Update with server-detected IP if available (might be more accurate)
          setObsSettings(response.data)
        }
      }).catch(error => {
        // Silent fail - we already have local settings
        console.log("Could not fetch server OBS settings, using local configuration")
      })
    } catch (error) {
      console.error("Error calculating OBS settings:", error)
      // Fallback to API if local calculation fails
      apiClient.request<{ server: string; stream_key: string; full_url: string }>(
        `/streaming/obs-settings`,
        { method: "GET" }
      ).then(response => {
        if (response.success && response.data) {
          setObsSettings(response.data)
        }
      }).catch(err => {
        console.error("Error loading OBS settings from API:", err)
      })
    }
  }

  const loadStreams = async () => {
    try {
      const response = await apiClient.request<{ streams: StreamDestination[]; is_streaming: boolean }>(
        `/streaming/meetings/${meetingId}/streams`,
        { method: "GET" }
      )
      if (response.success && response.data) {
        setStreams(response.data.streams || [])
        setIsStreaming(response.data.is_streaming || false)
      }
    } catch (error) {
      console.error("Error loading streams:", error)
    }
  }

  const loadCameras = async () => {
    try {
      // First, request permission to access devices to get proper labels
      try {
        await navigator.mediaDevices.getUserMedia({ video: true })
      } catch (permError) {
        console.log("Permission request:", permError)
      }

      // Get all video devices from browser (this gives us all available cameras)
      const devices = await navigator.mediaDevices.enumerateDevices()
      const videoDevices = devices.filter(device => device.kind === 'videoinput')
      
      // Create camera list with device IDs for precise selection
      const browserCameras: Camera[] = videoDevices.map((device, idx) => ({
        index: idx,
        name: device.label || `Camera ${idx}`,
        deviceId: device.deviceId
      }))

      // Also try to get cameras from backend API (for additional info like resolution)
      try {
        const response = await apiClient.request<{ cameras: Camera[] }>(
          `/streaming/cameras`,
          { method: "GET" }
        )
        if (response.success && response.data && response.data.cameras) {
          const backendCameras = response.data.cameras
          // Merge backend info with browser cameras by matching index
          const mergedCameras = browserCameras.map((browserCam, idx) => {
            const backendCam = backendCameras.find(bc => bc.index === idx)
            return {
              ...browserCam,
              ...(backendCam && {
                width: backendCam.width,
                height: backendCam.height,
                fps: backendCam.fps,
                name: backendCam.name || browserCam.name // Prefer backend name if available
              })
            }
          })
          
          // If backend has more cameras, add them
          backendCameras.forEach(backendCam => {
            if (!mergedCameras.find(mc => mc.index === backendCam.index)) {
              mergedCameras.push(backendCam)
            }
          })
          
          const finalCameras = mergedCameras.length > 0 ? mergedCameras : browserCameras
          setAvailableCameras(finalCameras)
          
          // Select first camera by default if available and none selected
          if (finalCameras.length > 0 && !selectedCamera) {
            const firstCam = finalCameras[0]
            setSelectedCamera(firstCam)
            setCameraIndex(firstCam.index)
          }
        } else {
          setAvailableCameras(browserCameras)
          // Select first camera by default if available and none selected
          if (browserCameras.length > 0 && !selectedCamera) {
            const firstCam = browserCameras[0]
            setSelectedCamera(firstCam)
            setCameraIndex(firstCam.index)
          }
        }
      } catch (apiError) {
        console.log("Backend camera API not available, using browser cameras only")
        setAvailableCameras(browserCameras)
        // Select first camera by default if available and none selected
        if (browserCameras.length > 0 && !selectedCamera) {
          const firstCam = browserCameras[0]
          setSelectedCamera(firstCam)
          setCameraIndex(firstCam.index)
        }
      }
    } catch (error) {
      console.error("Error loading cameras:", error)
      toast({
        title: "Avertissement",
        description: "Impossible de charger toutes les caméras. Vérifiez les permissions du navigateur.",
        variant: "default",
      })
    }
  }

  const startCameraPreview = async (cameraIdx: number) => {
    try {
      // Stop existing preview
      stopCameraPreview()

      // Find the selected camera in available cameras
      const camera = availableCameras.find(cam => cam.index === cameraIdx)
      
      let constraints: MediaStreamConstraints
      
      if (camera?.deviceId) {
        // Use specific device ID for precise camera selection
        constraints = {
          video: {
            deviceId: { exact: camera.deviceId },
            width: { ideal: streamSettings.width },
            height: { ideal: streamSettings.height },
            frameRate: { ideal: streamSettings.fps }
          }
        }
      } else {
        // Fallback: try to get device by index
        const devices = await navigator.mediaDevices.enumerateDevices()
        const videoDevices = devices.filter(device => device.kind === 'videoinput')
        
        if (videoDevices.length > cameraIdx && videoDevices[cameraIdx]?.deviceId) {
          constraints = {
            video: {
              deviceId: { exact: videoDevices[cameraIdx].deviceId },
              width: { ideal: streamSettings.width },
              height: { ideal: streamSettings.height },
              frameRate: { ideal: streamSettings.fps }
            }
          }
        } else {
          // Last resort: use index-based selection
          constraints = {
            video: {
              width: { ideal: streamSettings.width },
              height: { ideal: streamSettings.height },
              frameRate: { ideal: streamSettings.fps }
            }
          }
        }
      }

      // Request camera access
      const stream = await navigator.mediaDevices.getUserMedia(constraints)
      
      setCameraPreviewStream(stream)
    } catch (error: any) {
      console.error("Error starting camera preview:", error)
      toast({
        title: "Erreur",
        description: `Impossible d'accéder à la caméra "${selectedCamera?.name || cameraIdx}": ${error.message}`,
        variant: "destructive",
      })
    }
  }

  const stopCameraPreview = () => {
    if (cameraPreviewStream) {
      // Only stop tracks if it's a local camera preview (not a meeting stream)
      // Meeting streams should not be stopped as they're shared
      if (sourceType === "camera") {
        cameraPreviewStream.getTracks().forEach(track => track.stop())
      }
      setCameraPreviewStream(null)
    }
  }

  const updateMeetingCameras = () => {
    const cameras: Array<{
      id: string
      name: string
      socketId?: string
      stream?: MediaStream
      isLocal: boolean
    }> = []

    // Add local camera if available
    if (localStream && localStream.getVideoTracks().length > 0) {
      cameras.push({
        id: "local",
        name: `${currentUserName || "Vous"} (Caméra locale)`,
        stream: localStream,
        isLocal: true
      })
    }

    // Add remote participant cameras
    remoteStreams.forEach((streamData, socketId) => {
      if (streamData.stream && streamData.stream.getVideoTracks().length > 0) {
        cameras.push({
          id: streamData.id || socketId,
          name: streamData.name,
          socketId: socketId,
          stream: streamData.stream,
          isLocal: false
        })
      }
    })

    setMeetingCameras(cameras)
    
    // Select first camera by default if none selected
    if (cameras.length > 0 && !selectedMeetingCamera) {
      setSelectedMeetingCamera(cameras[0].id)
    }
  }

  const startMeetingCameraPreview = (cameraId: string) => {
    stopCameraPreview()
    
    const camera = meetingCameras.find(cam => cam.id === cameraId)
    if (camera && camera.stream) {
      setCameraPreviewStream(camera.stream)
    }
  }

  const handleAddStream = async () => {
    if (!newStream.stream_key) {
      toast({
        title: "Erreur",
        description: "Veuillez entrer une clé de stream",
        variant: "destructive",
      })
      return
    }

    setLoading(true)
    try {
      const response = await apiClient.request(
        `/streaming/meetings/${meetingId}/streams`,
        {
          method: "POST",
          body: JSON.stringify({
            platform: newStream.platform,
            stream_key: newStream.stream_key,
            server_url: newStream.server_url,
            name: newStream.name || `${newStream.platform} Stream`,
          }),
        }
      )

      if (response.success) {
        toast({
          title: "Succès",
          description: "Destination de streaming ajoutée",
        })
        setShowAddDialog(false)
        setNewStream({
          name: "",
          stream_key: "",
          server_url: "rtmps://live-api-s.facebook.com:443/rtmp/",
          platform: "facebook"
        })
        await loadStreams()
      } else {
        throw new Error(response.message || "Erreur lors de l'ajout")
      }
    } catch (error: any) {
      toast({
        title: "Erreur",
        description: error.message || "Impossible d'ajouter la destination",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  const handleRemoveStream = async (streamId: string) => {
    setLoading(true)
    try {
      const response = await apiClient.request(
        `/streaming/meetings/${meetingId}/streams/${streamId}`,
        { method: "DELETE" }
      )

      if (response.success) {
        toast({
          title: "Succès",
          description: "Destination retirée",
        })
        await loadStreams()
      } else {
        throw new Error(response.message || "Erreur lors de la suppression")
      }
    } catch (error: any) {
      toast({
        title: "Erreur",
        description: error.message || "Impossible de retirer la destination",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  const handleStartStreaming = async () => {
    if (streams.length === 0) {
      toast({
        title: "Erreur",
        description: "Ajoutez au moins une destination avant de démarrer",
        variant: "destructive",
      })
      return
    }

    setLoading(true)
    try {
      const inputSource = sourceType === "obs" 
        ? obsSettings?.full_url || "rtmp://localhost:1935/live"
        : `camera:${cameraIndex}`

      const response = await apiClient.request(
        `/streaming/meetings/${meetingId}/streams/start`,
        {
          method: "POST",
          body: JSON.stringify({
            input_source: inputSource,
            source_type: sourceType,
            camera_index: sourceType === "camera" ? (selectedCamera?.index ?? cameraIndex) : undefined,
            meeting_camera_id: sourceType === "meeting" ? selectedMeetingCamera : undefined,
            video_bitrate: streamSettings.videoBitrate,
            audio_bitrate: streamSettings.audioBitrate,
            fps: streamSettings.fps,
            width: streamSettings.width,
            height: streamSettings.height,
          }),
        }
      )

      if (response.success) {
        toast({
          title: "Succès",
          description: `Streaming démarré vers ${streams.length} plateforme(s)`,
        })
        setIsStreaming(true)
        // Attendre un peu avant de recharger pour laisser le temps aux streams de démarrer
        setTimeout(() => {
          loadStreams()
        }, 3000)
      } else {
        throw new Error(response.message || "Erreur lors du démarrage")
      }
    } catch (error: any) {
      const errorMsg = error.message || error.response?.data?.detail || "Impossible de démarrer le streaming"
      toast({
        title: "Erreur",
        description: errorMsg,
        variant: "destructive",
      })
      // Recharger les streams pour voir les erreurs
      setTimeout(() => {
        loadStreams()
      }, 2000)
    } finally {
      setLoading(false)
    }
  }

  const handleStopStreaming = async () => {
    setLoading(true)
    try {
      const response = await apiClient.request(
        `/streaming/meetings/${meetingId}/streams/stop`,
        { method: "POST" }
      )

      if (response.success) {
        toast({
          title: "Succès",
          description: "Streaming arrêté",
        })
        setIsStreaming(false)
        await loadStreams()
      } else {
        throw new Error(response.message || "Erreur lors de l'arrêt")
      }
    } catch (error: any) {
      toast({
        title: "Erreur",
        description: error.message || "Impossible d'arrêter le streaming",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  const handleCopyOBS = (text: string, id: string) => {
    navigator.clipboard.writeText(text)
    setCopied(id)
    setTimeout(() => setCopied(null), 2000)
    toast({
      title: "Copié",
      description: "Paramètres copiés dans le presse-papiers",
    })
  }

  const getStatusBadge = (status?: string) => {
    if (!status) return null
    
    const variants: Record<string, string> = {
      live: "bg-green-500 text-white",
      ready: "bg-gray-500 text-white",
      stopped: "bg-gray-400 text-white",
      error: "bg-red-500 text-white",
    }

    return (
      <Badge className={variants[status] || "bg-gray-500 text-white"}>
        {status.toUpperCase()}
      </Badge>
    )
  }

  return (
    <div className="space-y-4 max-h-full overflow-y-auto">
      {/* Source Selection */}
      <div>
        <Label className="text-sm font-semibold text-gray-800 mb-2 block">
          Source d'entrée
        </Label>
        <div className="flex gap-2">
          <Button
            variant={sourceType === "meeting" ? "default" : "outline"}
            size="sm"
            onClick={() => setSourceType("meeting")}
            className="flex-1"
          >
            <Video className="h-4 w-4 mr-2" />
            Meeting
          </Button>
          <Button
            variant={sourceType === "obs" ? "default" : "outline"}
            size="sm"
            onClick={() => setSourceType("obs")}
            className="flex-1"
          >
            <Monitor className="h-4 w-4 mr-2" />
            OBS Studio
          </Button>
          <Button
            variant={sourceType === "camera" ? "default" : "outline"}
            size="sm"
            onClick={() => setSourceType("camera")}
            className="flex-1"
          >
            <Camera className="h-4 w-4 mr-2" />
            Caméra locale
          </Button>
        </div>

        {/* Meeting Cameras Selection */}
        {sourceType === "meeting" && (
          <div className="mt-2 space-y-3">
            <div>
              <Label htmlFor="meeting-camera-select" className="text-xs text-gray-600">
                Caméra du meeting
              </Label>
              <Select
                value={selectedMeetingCamera || ""}
                onValueChange={(value) => {
                  setSelectedMeetingCamera(value)
                }}
                disabled={isStreaming || loading}
              >
                <SelectTrigger id="meeting-camera-select" className="mt-1 h-8 text-sm">
                  <SelectValue placeholder="Sélectionner une caméra du meeting" />
                </SelectTrigger>
                <SelectContent>
                  {meetingCameras.length === 0 ? (
                    <SelectItem value="none" disabled>
                      Aucune caméra disponible dans le meeting
                    </SelectItem>
                  ) : (
                    meetingCameras.map((camera) => (
                      <SelectItem key={camera.id} value={camera.id}>
                        {camera.name} {camera.isLocal && "(Vous)"}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>

            {/* Meeting Camera Preview */}
            {selectedMeetingCamera && (
              <div className="max-h-64">
                <Label className="text-xs text-gray-600 mb-2 block">
                  Aperçu de la caméra
                </Label>
                <Card className="p-2 bg-gray-900 border-gray-700">
                  <div className="relative aspect-video rounded overflow-hidden bg-black max-h-full">
                    {cameraPreviewStream ? (
                      <video
                        ref={(video) => {
                          if (video && cameraPreviewStream) {
                            video.srcObject = cameraPreviewStream
                            video.play().catch(console.error)
                          }
                        }}
                        autoPlay
                        muted
                        playsInline
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-gray-400 text-xs min-h-[120px]">
                        <div className="text-center">
                          <Video className="h-8 w-8 mx-auto mb-2 opacity-50" />
                          <p>Aperçu non disponible</p>
                        </div>
                      </div>
                    )}
                  </div>
                  {selectedMeetingCamera && (
                    <p className="text-xs text-gray-400 mt-2 text-center">
                      {meetingCameras.find(cam => cam.id === selectedMeetingCamera)?.name || "Caméra"}
                    </p>
                  )}
                </Card>
              </div>
            )}
          </div>
        )}

        {/* Local Camera Selection */}
        {sourceType === "camera" && (
          <div className="mt-2 space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <Label htmlFor="camera-select" className="text-xs text-gray-600">
                  Caméra locale disponible ({availableCameras.length} trouvée{availableCameras.length > 1 ? 's' : ''})
                </Label>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    loadCameras()
                    toast({
                      title: "Rechargement",
                      description: "Recherche des caméras...",
                    })
                  }}
                  className="h-6 px-2 text-xs"
                  disabled={loading}
                >
                  <RefreshCw className="h-3 w-3 mr-1" />
                  Recharger
                </Button>
              </div>
              <Select
                value={selectedCamera?.index.toString() || (availableCameras.length > 0 ? availableCameras[0].index.toString() : "")}
                onValueChange={(value) => {
                  const idx = parseInt(value)
                  const camera = availableCameras.find(cam => cam.index === idx)
                  if (camera) {
                    setSelectedCamera(camera)
                    setCameraIndex(camera.index)
                  }
                }}
                disabled={isStreaming || loading || availableCameras.length === 0}
              >
                <SelectTrigger id="camera-select" className="mt-1 h-8 text-sm">
                  <SelectValue placeholder={availableCameras.length === 0 ? "Aucune caméra détectée" : "Sélectionner une caméra"} />
                </SelectTrigger>
                <SelectContent>
                  {availableCameras.length === 0 ? (
                    <SelectItem value="none" disabled>
                      Aucune caméra détectée. Cliquez sur "Recharger" pour rechercher.
                    </SelectItem>
                  ) : (
                    availableCameras.map((camera) => (
                      <SelectItem key={camera.index} value={camera.index.toString()}>
                        {camera.name} {camera.width && camera.height ? `(${camera.width}x${camera.height}${camera.fps ? ` @ ${camera.fps}fps` : ''})` : ''}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>

            {/* Camera Preview */}
            {selectedCamera && (
              <div className="max-h-64">
                <Label className="text-xs text-gray-600 mb-2 block">
                  Aperçu de la caméra
                </Label>
                <Card className="p-2 bg-gray-900 border-gray-700">
                  <div className="relative aspect-video rounded overflow-hidden bg-black max-h-full">
                    {cameraPreviewStream ? (
                      <video
                        ref={(video) => {
                          if (video && cameraPreviewStream) {
                            video.srcObject = cameraPreviewStream
                            video.play().catch(console.error)
                          }
                        }}
                        autoPlay
                        muted
                        playsInline
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-gray-400 text-xs min-h-[120px]">
                        <div className="text-center">
                          <Camera className="h-8 w-8 mx-auto mb-2 opacity-50" />
                          <p>Aperçu non disponible</p>
                        </div>
                      </div>
                    )}
                  </div>
                  {selectedCamera && (
                    <p className="text-xs text-gray-400 mt-2 text-center">
                      {selectedCamera.name}
                    </p>
                  )}
                </Card>
              </div>
            )}
          </div>
        )}

        {sourceType === "obs" && (
          <Card className="mt-3 p-4 bg-gradient-to-br from-indigo-50 to-purple-50 border-2 border-indigo-300 shadow-md">
            {obsSettings ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Monitor className="h-4 w-4 text-indigo-600" />
                    <Label className="text-sm font-bold text-indigo-900">
                      Configuration OBS Studio (Local)
                    </Label>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleCopyOBS(
                      `Server: ${obsSettings.server}\nStream Key: ${obsSettings.stream_key}`,
                      "obs-config"
                    )}
                    className="h-7 px-2 text-xs"
                  >
                    {copied === "obs-config" ? (
                      <>
                        <Check className="h-3 w-3 mr-1" />
                        Copié
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3 mr-1" />
                        Copier
                      </>
                    )}
                  </Button>
                </div>
                
                {/* Full RTMP URL - Most prominent */}
                <div className="bg-white rounded-lg p-3 border border-indigo-200">
                  <Label className="text-xs font-semibold text-gray-600 mb-1 block">
                    URL RTMP complète (Lien de configuration local):
                  </Label>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 text-xs bg-gray-100 px-2 py-1.5 rounded border break-all text-indigo-900 font-mono">
                      {obsSettings.full_url}
                    </code>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleCopyOBS(obsSettings.full_url, "obs-full-url")}
                      className="h-7 px-2 text-xs flex-shrink-0"
                    >
                      {copied === "obs-full-url" ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </Button>
                  </div>
                </div>

                {/* Separate Server and Key */}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-white rounded p-2 border border-indigo-200">
                    <Label className="text-xs font-semibold text-gray-600 block mb-1">
                      Serveur RTMP:
                    </Label>
                    <code className="text-xs text-indigo-800 break-all font-mono">
                      {obsSettings.server}
                    </code>
                  </div>
                  <div className="bg-white rounded p-2 border border-indigo-200">
                    <Label className="text-xs font-semibold text-gray-600 block mb-1">
                      Clé de stream:
                    </Label>
                    <code className="text-xs text-indigo-800 break-all font-mono">
                      {obsSettings.stream_key}
                    </code>
                  </div>
                </div>

                <div className="bg-blue-50 rounded p-2 border border-blue-200">
                  <p className="text-xs text-blue-800 font-medium">
                    📋 Instructions:
                  </p>
                  <p className="text-xs text-blue-700 mt-1">
                    Dans OBS Studio → <strong>Paramètres</strong> → <strong>Diffusion</strong>, configurez:
                    <br />
                    <strong>Service:</strong> Personnalisé
                    <br />
                    <strong>Serveur:</strong> {obsSettings.server}
                    <br />
                    <strong>Clé de diffusion:</strong> {obsSettings.stream_key}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Monitor className="h-4 w-4 text-indigo-600" />
                    <Label className="text-sm font-bold text-indigo-900">
                      Configuration OBS Studio (Local)
                    </Label>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => loadObsSettings()}
                    disabled={loading}
                    className="h-7 px-2 text-xs"
                  >
                    <RefreshCw className="h-3 w-3 mr-1" />
                    Recharger
                  </Button>
                </div>
                <div className="flex flex-col items-center justify-center py-4 space-y-2">
                  <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
                  <p className="text-sm text-gray-600">Chargement de la configuration locale...</p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => loadObsSettings()}
                    disabled={loading}
                    className="mt-2"
                  >
                    <RefreshCw className="h-3 w-3 mr-1" />
                    Recharger les paramètres
                  </Button>
                </div>
              </div>
            )}
          </Card>
        )}
      </div>

      {/* Paramètres de streaming vidéo */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <Settings className="h-4 w-4 text-indigo-600" />
          <Label className="text-sm font-semibold text-gray-800">
            Paramètres de streaming
          </Label>
        </div>
        <Card className="p-3 bg-gray-50 border-gray-200 space-y-3">
          {/* Résolution */}
          <div className="grid grid-cols-2 gap-2 max-h-full">
            <div>
              <Label htmlFor="width" className="text-xs text-gray-600">
                Largeur (px)
              </Label>
              <Input
                id="width"
                type="number"
                min="320"
                max="3840"
                step="160"
                value={streamSettings.width}
                onChange={(e) => setStreamSettings({
                  ...streamSettings,
                  width: parseInt(e.target.value) || 1280
                })}
                disabled={isStreaming}
                className="mt-1 text-sm"
              />
            </div>
            <div>
              <Label htmlFor="height" className="text-xs text-gray-600">
                Hauteur (px)
              </Label>
              <Input
                id="height"
                type="number"
                min="240"
                max="2160"
                step="90"
                value={streamSettings.height}
                onChange={(e) => setStreamSettings({
                  ...streamSettings,
                  height: parseInt(e.target.value) || 720
                })}
                disabled={isStreaming}
                className="mt-1 text-sm"
              />
            </div>
          </div>

          {/* Presets de résolution rapides */}
          <div className="max-h-full">
            <Label className="text-xs text-gray-600 mb-1 block">Presets</Label>
            <div className="flex gap-1 flex-wrap max-h-full">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setStreamSettings({ ...streamSettings, width: 1920, height: 1080 })}
                disabled={isStreaming}
                className="h-7 text-xs px-2"
              >
                1080p
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setStreamSettings({ ...streamSettings, width: 1280, height: 720 })}
                disabled={isStreaming}
                className="h-7 text-xs px-2"
              >
                720p
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setStreamSettings({ ...streamSettings, width: 854, height: 480 })}
                disabled={isStreaming}
                className="h-7 text-xs px-2"
              >
                480p
              </Button>
            </div>
          </div>

          {/* FPS */}
          <div>
            <Label htmlFor="fps" className="text-xs text-gray-600">
              Images par seconde (FPS)
            </Label>
            <Select
              value={streamSettings.fps.toString()}
              onValueChange={(value) => setStreamSettings({
                ...streamSettings,
                fps: parseInt(value) || 30
              })}
              disabled={isStreaming}
            >
              <SelectTrigger className="mt-1 h-8 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="24">24 fps</SelectItem>
                <SelectItem value="30">30 fps</SelectItem>
                <SelectItem value="60">60 fps</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Bitrate vidéo */}
          <div>
            <Label htmlFor="video-bitrate" className="text-xs text-gray-600">
              Débit vidéo
            </Label>
            <Select
              value={streamSettings.videoBitrate}
              onValueChange={(value) => setStreamSettings({
                ...streamSettings,
                videoBitrate: value
              })}
              disabled={isStreaming}
            >
              <SelectTrigger className="mt-1 h-8 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1000k">1000 kbps (Faible)</SelectItem>
                <SelectItem value="2500k">2500 kbps (Moyen)</SelectItem>
                <SelectItem value="4000k">4000 kbps (Élevé)</SelectItem>
                <SelectItem value="6000k">6000 kbps (Très élevé)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Bitrate audio */}
          <div>
            <Label htmlFor="audio-bitrate" className="text-xs text-gray-600">
              Débit audio
            </Label>
            <Select
              value={streamSettings.audioBitrate}
              onValueChange={(value) => setStreamSettings({
                ...streamSettings,
                audioBitrate: value
              })}
              disabled={isStreaming}
            >
              <SelectTrigger className="mt-1 h-8 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="64k">64 kbps</SelectItem>
                <SelectItem value="128k">128 kbps (Standard)</SelectItem>
                <SelectItem value="192k">192 kbps (Élevé)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Aperçu des paramètres */}
          <div className="pt-2 border-t border-gray-200">
            <p className="text-xs text-gray-500">
              <strong>Résolution:</strong> {streamSettings.width}x{streamSettings.height} @ {streamSettings.fps}fps
              <br />
              <strong>Débit:</strong> {streamSettings.videoBitrate} (vidéo) / {streamSettings.audioBitrate} (audio)
            </p>
          </div>
        </Card>
      </div>

      {/* Stream Destinations */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <Label className="text-sm font-semibold text-gray-800">
            Destinations ({streams.length})
          </Label>
          <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
            <DialogTrigger asChild>
              <Button variant="ghost" size="sm" className="h-7 px-2">
                <Plus className="h-4 w-4" />
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Ajouter une destination</DialogTitle>
                <DialogDescription>
                  Configurez une nouvelle plateforme de streaming
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div>
                  <Label htmlFor="platform">Plateforme</Label>
                  <Select
                    value={newStream.platform}
                    onValueChange={(value) => {
                      setNewStream({ ...newStream, platform: value })
                      // Set default server URL based on platform
                      const defaultUrls: Record<string, string> = {
                        facebook: "rtmps://live-api-s.facebook.com:443/rtmp/",
                        youtube: "rtmp://a.rtmp.youtube.com/live2/",
                        twitch: "rtmp://live.twitch.tv/app/",
                        custom: ""
                      }
                      setNewStream({ ...newStream, platform: value, server_url: defaultUrls[value] || "" })
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="facebook">Facebook Live</SelectItem>
                      <SelectItem value="youtube">YouTube Live</SelectItem>
                      <SelectItem value="twitch">Twitch</SelectItem>
                      <SelectItem value="custom">Personnalisé</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="name">Nom (optionnel)</Label>
                  <Input
                    id="name"
                    placeholder="Nom de la destination"
                    value={newStream.name}
                    onChange={(e) => setNewStream({ ...newStream, name: e.target.value })}
                  />
                </div>

                {newStream.platform === "custom" && (
                  <div>
                    <Label htmlFor="server-url">URL du serveur RTMP</Label>
                    <Input
                      id="server-url"
                      placeholder="rtmp://server.com/live"
                      value={newStream.server_url}
                      onChange={(e) => setNewStream({ ...newStream, server_url: e.target.value })}
                    />
                  </div>
                )}

                <div>
                  <Label htmlFor="stream-key">Clé de stream</Label>
                  <Input
                    id="stream-key"
                    type="password"
                    placeholder="Votre clé de stream"
                    value={newStream.stream_key}
                    onChange={(e) => setNewStream({ ...newStream, stream_key: e.target.value })}
                  />
                </div>

                <Button
                  onClick={handleAddStream}
                  disabled={loading || !newStream.stream_key}
                  className="w-full"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Ajout...
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4 mr-2" />
                      Ajouter
                    </>
                  )}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <div className="space-y-2">
          {streams.length === 0 ? (
            <p className="text-xs text-gray-500 text-center py-4">
              Aucune destination configurée
            </p>
          ) : (
            streams.map((stream) => (
              <Card key={stream.id} className="p-3 bg-gray-50 border-gray-200">
                <div className="flex items-center justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm font-medium text-gray-800 truncate">
                        {stream.name}
                      </span>
                      {getStatusBadge(stream.status)}
                    </div>
                    <p className="text-xs text-gray-500 truncate">
                      {stream.server_url}
                    </p>
                    {stream.status === "error" && stream.error_message && (
                      <p className="text-xs text-red-600 mt-1 break-words">
                        {stream.error_message}
                      </p>
                    )}
                  </div>
                  {!isStreaming && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemoveStream(stream.id)}
                      className="ml-2 h-7 w-7 p-0 text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </Card>
            ))
          )}
        </div>
      </div>

      {/* Control Buttons */}
      <div className="flex gap-2">
        {!isStreaming ? (
          <Button
            onClick={handleStartStreaming}
            disabled={loading || streams.length === 0}
            className="flex-1"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Démarrage...
              </>
            ) : (
              <>
                <Play className="h-4 w-4 mr-2" />
                Démarrer
              </>
            )}
          </Button>
        ) : (
          <Button
            onClick={handleStopStreaming}
            disabled={loading}
            variant="destructive"
            className="flex-1"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Arrêt...
              </>
            ) : (
              <>
                <Square className="h-4 w-4 mr-2" />
                Arrêter
              </>
            )}
          </Button>
        )}
      </div>
    </div>
  )
}
