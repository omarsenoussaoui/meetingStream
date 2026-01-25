"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { streamingClient, StreamingPlatform, StreamStatus, StreamingStatus } from "@/lib/streaming-client"
import { toast } from "@/hooks/use-toast"
import { Video, Plus, Trash2, Play, Square, Loader2 } from "lucide-react"

interface StreamingPanelProps {
  meetingId: string
  localStream: MediaStream | null
}

export default function StreamingPanel({ meetingId, localStream }: StreamingPanelProps) {
  const [platforms, setPlatforms] = useState<StreamingPlatform[]>([])
  const [streams, setStreams] = useState<StreamStatus[]>([])
  const [isStreaming, setIsStreaming] = useState(false)
  const [loading, setLoading] = useState(false)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [selectedPlatform, setSelectedPlatform] = useState<string>("")
  const [streamKey, setStreamKey] = useState("")
  const [streamName, setStreamName] = useState("")
  const [customServerUrl, setCustomServerUrl] = useState("")

  // Charger les plateformes disponibles
  useEffect(() => {
    loadPlatforms()
    loadStreams()
    // Polling pour le statut
    const interval = setInterval(() => {
      if (isStreaming) {
        loadStreams()
      }
    }, 5000)
    return () => clearInterval(interval)
  }, [meetingId, isStreaming])

  const loadPlatforms = async () => {
    try {
      const platformsData = await streamingClient.getSupportedPlatforms()
      setPlatforms(platformsData)
    } catch (error: any) {
      toast({
        title: "Erreur",
        description: "Impossible de charger les plateformes de streaming",
        variant: "destructive",
      })
    }
  }

  const loadStreams = async () => {
    try {
      const status = await streamingClient.getStreams(meetingId)
      setStreams(status.streams)
      setIsStreaming(status.is_streaming)
    } catch (error: any) {
      console.error("Erreur lors du chargement des streams:", error)
    }
  }

  const handleAddStream = async () => {
    if (!selectedPlatform || !streamKey) {
      toast({
        title: "Erreur",
        description: "Veuillez sélectionner une plateforme et entrer une clé de stream",
        variant: "destructive",
      })
      return
    }

    setLoading(true)
    try {
      const platform = platforms.find((p) => p.id === selectedPlatform)
      const serverUrl = selectedPlatform === "custom" ? customServerUrl : platform?.server_url

      await streamingClient.addStreamDestination(meetingId, {
        platform: selectedPlatform,
        stream_key: streamKey,
        server_url: serverUrl,
        name: streamName || platform?.name,
      })

      toast({
        title: "Succès",
        description: "Destination de streaming ajoutée",
      })

      setIsDialogOpen(false)
      setStreamKey("")
      setStreamName("")
      setCustomServerUrl("")
      setSelectedPlatform("")
      await loadStreams()
    } catch (error: any) {
      toast({
        title: "Erreur",
        description: error.response?.data?.detail || "Impossible d'ajouter la destination",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  const handleRemoveStream = async (streamKey: string) => {
    setLoading(true)
    try {
      await streamingClient.removeStreamDestination(meetingId, streamKey)
      toast({
        title: "Succès",
        description: "Destination de streaming retirée",
      })
      await loadStreams()
    } catch (error: any) {
      toast({
        title: "Erreur",
        description: "Impossible de retirer la destination",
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
        description: "Ajoutez au moins une destination de streaming avant de démarrer",
        variant: "destructive",
      })
      return
    }

    if (!localStream) {
      toast({
        title: "Erreur",
        description: "Aucun stream local disponible. Activez votre caméra d'abord.",
        variant: "destructive",
      })
      return
    }

    setLoading(true)
    try {
      // Pour l'instant, on utilise une URL RTMP locale simulée
      // Dans une implémentation complète, on convertirait le MediaStream WebRTC en RTMP
      // Cela nécessite un serveur RTMP local ou un service de conversion
      const inputSource = "rtmp://localhost:1935/live" // URL simulée

      await streamingClient.startStreaming(meetingId, inputSource, {
        video_bitrate: "2500k",
        audio_bitrate: "128k",
        fps: 30,
        width: 1280,
        height: 720,
      })

      toast({
        title: "Succès",
        description: `Streaming démarré vers ${streams.length} plateforme(s)`,
      })

      setIsStreaming(true)
      await loadStreams()
    } catch (error: any) {
      toast({
        title: "Erreur",
        description: error.response?.data?.detail || "Impossible de démarrer le streaming",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  const handleStopStreaming = async () => {
    setLoading(true)
    try {
      await streamingClient.stopStreaming(meetingId)
      toast({
        title: "Succès",
        description: "Streaming arrêté",
      })

      setIsStreaming(false)
      await loadStreams()
    } catch (error: any) {
      toast({
        title: "Erreur",
        description: "Impossible d'arrêter le streaming",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  const getStatusBadge = (status: string) => {
    const variants: Record<string, "default" | "secondary" | "destructive"> = {
      live: "default",
      ready: "secondary",
      starting: "secondary",
      stopped: "secondary",
      error: "destructive",
    }

    const colors: Record<string, string> = {
      live: "bg-green-500",
      ready: "bg-gray-500",
      starting: "bg-yellow-500",
      stopped: "bg-gray-400",
      error: "bg-red-500",
    }

    return (
      <Badge variant={variants[status] || "secondary"} className={colors[status] || ""}>
        {status.toUpperCase()}
      </Badge>
    )
  }

  const selectedPlatformData = platforms.find((p) => p.id === selectedPlatform)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Video className="h-5 w-5" />
          Streaming Multi-Plateforme
        </CardTitle>
        <CardDescription>
          Diffusez votre meeting en direct sur plusieurs plateformes simultanément
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Liste des destinations configurées */}
        {streams.length > 0 && (
          <div className="space-y-2">
            <Label>Destinations configurées ({streams.length})</Label>
            {streams.map((stream, index) => (
              <div
                key={index}
                className="flex items-center justify-between p-3 border rounded-lg"
              >
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{stream.name}</span>
                    {getStatusBadge(stream.status)}
                  </div>
                  <span className="text-sm text-muted-foreground">{stream.platform}</span>
                  {stream.error_message && (
                    <p className="text-xs text-red-500 mt-1">{stream.error_message}</p>
                  )}
                </div>
                {!isStreaming && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRemoveStream(stream.stream_key)}
                    disabled={loading}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Boutons d'action */}
        <div className="flex gap-2">
          {!isStreaming ? (
            <>
              <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                <DialogTrigger asChild>
                  <Button variant="outline" className="flex-1">
                    <Plus className="h-4 w-4 mr-2" />
                    Ajouter une plateforme
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Ajouter une destination de streaming</DialogTitle>
                    <DialogDescription>
                      Configurez une nouvelle plateforme pour diffuser votre meeting
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-4 py-4">
                    <div className="space-y-2">
                      <Label htmlFor="platform">Plateforme</Label>
                      <Select value={selectedPlatform} onValueChange={setSelectedPlatform}>
                        <SelectTrigger id="platform">
                          <SelectValue placeholder="Sélectionnez une plateforme" />
                        </SelectTrigger>
                        <SelectContent>
                          {platforms.map((platform) => (
                            <SelectItem key={platform.id} value={platform.id}>
                              {platform.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {selectedPlatformData && (
                        <p className="text-xs text-muted-foreground">
                          {selectedPlatformData.instructions}
                        </p>
                      )}
                    </div>

                    {selectedPlatform === "custom" && (
                      <div className="space-y-2">
                        <Label htmlFor="server-url">URL du serveur RTMP</Label>
                        <Input
                          id="server-url"
                          placeholder="rtmp://exemple.com/live"
                          value={customServerUrl}
                          onChange={(e) => setCustomServerUrl(e.target.value)}
                        />
                      </div>
                    )}

                    <div className="space-y-2">
                      <Label htmlFor="stream-key">Clé de stream</Label>
                      <Input
                        id="stream-key"
                        placeholder="Entrez votre clé de stream"
                        value={streamKey}
                        onChange={(e) => setStreamKey(e.target.value)}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="stream-name">Nom (optionnel)</Label>
                      <Input
                        id="stream-name"
                        placeholder="Nom pour identifier ce stream"
                        value={streamName}
                        onChange={(e) => setStreamName(e.target.value)}
                      />
                    </div>

                    <Button
                      onClick={handleAddStream}
                      disabled={loading || !selectedPlatform || !streamKey}
                      className="w-full"
                    >
                      {loading ? (
                        <>
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          Ajout en cours...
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

              <Button
                onClick={handleStartStreaming}
                disabled={loading || streams.length === 0 || !localStream}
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
                    Démarrer le streaming
                  </>
                )}
              </Button>
            </>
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
                  Arrêt en cours...
                </>
              ) : (
                <>
                  <Square className="h-4 w-4 mr-2" />
                  Arrêter le streaming
                </>
              )}
            </Button>
          )}
        </div>

        {streams.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-4">
            Aucune destination configurée. Ajoutez une plateforme pour commencer.
          </p>
        )}
      </CardContent>
    </Card>
  )
}
