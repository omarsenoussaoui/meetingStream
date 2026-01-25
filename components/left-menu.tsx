"use client"

import { useState } from "react"
import { Copy, Check, Plus, Trash2, Users, Mic, MicOff, Video, VideoOff, Crown, Wifi, WifiOff } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import MultiStreamPanel from "@/components/multi-stream-panel"

interface Participant {
  id: string
  name: string
  mode?: "audio-video" | "audio-only" | "observer"
  is_host?: boolean
  joined_at?: string
  socketId?: string | null // WebSocket connection ID for connection status
}

interface LeftMenuProps {
  participants?: Participant[]
  currentUserName?: string
  remoteStreams?: Map<string, { stream: MediaStream; name: string; id: string }> // For connection status
  meetingId?: string
  localStream?: MediaStream | null
}

export default function LeftMenu({ participants = [], currentUserName = "", remoteStreams = new Map(), meetingId = "", localStream = null }: LeftMenuProps) {
  const [streamKeys, setStreamKeys] = useState([
    { id: 1, name: "YouTube", key: "", url: "rtmp://a.rtmp.youtube.com/live2" },
    { id: 2, name: "Twitch", key: "", url: "rtmp://live.twitch.tv/app" },
  ])
  const [selectedBackground, setSelectedBackground] = useState("none")
  const [copied, setCopied] = useState<number | null>(null)

  const backgrounds = [
    { id: "none", label: "Aucun", preview: "#1f2937" },
    { id: "blur", label: "Flou", preview: "#4b5563" },
    { id: "office", label: "Bureau", preview: "#6b7280" },
    { id: "nature", label: "Nature", preview: "#059669" },
  ]

  const addStreamKey = () => {
    const newId = Math.max(...streamKeys.map((k) => k.id), 0) + 1
    setStreamKeys([...streamKeys, { id: newId, name: `Platform ${newId}`, key: "", url: "" }])
  }

  const removeStreamKey = (id: number) => {
    if (streamKeys.length > 1) {
      setStreamKeys(streamKeys.filter((k) => k.id !== id))
    }
  }

  const updateStreamKey = (id: number, field: "name" | "key" | "url", value: string) => {
    setStreamKeys(streamKeys.map((k) => (k.id === id ? { ...k, [field]: value } : k)))
  }

  const handleCopyOBS = (id: number) => {
    const key = streamKeys.find((k) => k.id === id)
    if (key) {
      navigator.clipboard.writeText(`Server: ${key.url}\nKey: ${key.key || "your-stream-key"}`)
      setCopied(id)
      setTimeout(() => setCopied(null), 2000)
    }
  }

  return (
    <div className="p-4 space-y-6 overflow-y-auto h-full bg-white max-h-full">
      {/* Participants List */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <Users className="h-4 w-4 text-indigo-600" />
          <h3 className="text-sm font-semibold text-gray-800">
            Participants ({participants.length})
          </h3>
        </div>
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {participants.length === 0 ? (
            <p className="text-xs text-gray-500 text-center py-4">
              Aucun participant pour le moment
            </p>
          ) : (
            // Sort participants: current user first, then host (if not current user), then others
            [...participants].sort((a, b) => {
              const aIsCurrent = a.name === currentUserName
              const bIsCurrent = b.name === currentUserName
              const aIsHost = a.is_host && !aIsCurrent
              const bIsHost = b.is_host && !bIsCurrent
              
              // Current user always first
              if (aIsCurrent && !bIsCurrent) return -1
              if (!aIsCurrent && bIsCurrent) return 1
              
              // Host (if not current user) always second
              if (aIsHost && !bIsHost && !bIsCurrent) return -1
              if (!aIsHost && bIsHost && !aIsCurrent) return 1
              
              return 0
            }).map((participant) => {
              const isCurrentUser = participant.name === currentUserName
              const hasVideo = participant.mode === "audio-video" || participant.mode === "observer"
              const hasAudio = participant.mode === "audio-video" || participant.mode === "audio-only"
              
              // Check connection status: has socketId and active stream = connected
              const hasActiveStream = participant.socketId 
                ? Array.from(remoteStreams.entries()).some(([socketId, streamData]) => 
                    socketId === participant.socketId || 
                    streamData.id === participant.id || 
                    streamData.name === participant.name
                  )
                : false
              
              // Connection status: 
              // - Current user is always "connected"
              // - Has socketId + stream = connected (green)
              // - Has socketId but no stream = connecting (orange/yellow)
              // - No socketId = not connected/disconnected (gray)
              let connectionStatus: "connected" | "connecting" | "disconnected"
              if (isCurrentUser) {
                connectionStatus = "connected"
              } else if (participant.socketId) {
                connectionStatus = hasActiveStream ? "connected" : "connecting"
              } else {
                connectionStatus = "disconnected"
              }
              
              const connectionStatusConfig = {
                connected: { color: "text-emerald-500", bgColor: "bg-emerald-500", label: "Connecté", icon: Wifi },
                connecting: { color: "text-amber-500", bgColor: "bg-amber-500", label: "Connexion...", icon: Wifi },
                disconnected: { color: "text-gray-400", bgColor: "bg-gray-400", label: "Déconnecté", icon: WifiOff }
              }
              
              const statusConfig = connectionStatusConfig[connectionStatus]
              const StatusIcon = statusConfig.icon
              
              return (
                <div
                  key={participant.id}
                  className={`p-2.5 rounded-lg border transition-all ${
                    isCurrentUser
                      ? "bg-gradient-to-r from-indigo-50 to-purple-50 border-indigo-300 shadow-md shadow-indigo-200/50"
                      : connectionStatus === "connected"
                      ? "bg-gray-50 border-gray-200 hover:border-gray-300 hover:bg-gray-100"
                      : connectionStatus === "connecting"
                      ? "bg-amber-50/50 border-amber-200 hover:border-amber-300"
                      : "bg-gray-50/50 border-gray-200 opacity-60"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      {participant.is_host && (
                        <Crown className="h-3.5 w-3.5 text-amber-500 flex-shrink-0" />
                      )}
                      {/* Connection status indicator */}
                      <div className="relative flex-shrink-0">
                        <StatusIcon className={`h-3 w-3 ${statusConfig.color}`} />
                        {connectionStatus === "connected" && (
                          <span className={`absolute top-0 right-0 h-1.5 w-1.5 ${statusConfig.bgColor} rounded-full animate-pulse`} />
                        )}
                      </div>
                      <span className={`text-sm truncate ${
                        isCurrentUser 
                          ? "font-semibold text-indigo-700" 
                          : connectionStatus === "disconnected"
                          ? "text-gray-500"
                          : "text-gray-700"
                      }`}>
                        {participant.name}
                        {isCurrentUser && " (Vous)"}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {hasVideo ? (
                        <Video className={`h-3.5 w-3.5 ${connectionStatus === "connected" ? "text-emerald-600" : "text-gray-400"}`} />
                      ) : (
                        <VideoOff className="h-3.5 w-3.5 text-gray-400" />
                      )}
                      {hasAudio ? (
                        <Mic className={`h-3.5 w-3.5 ${connectionStatus === "connected" ? "text-emerald-600" : "text-gray-400"}`} />
                      ) : (
                        <MicOff className="h-3.5 w-3.5 text-gray-400" />
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between mt-1.5 gap-2">
                    {participant.is_host && (
                      <Badge variant="secondary" className="text-xs bg-gradient-to-r from-amber-400 to-amber-500 text-white border-amber-300">
                        Organisateur
                      </Badge>
                    )}
                    {!isCurrentUser && connectionStatus !== "connected" && (
                      <span className={`text-xs ${statusConfig.color} ml-auto`}>
                        {statusConfig.label}
                      </span>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>

      {/* Background Settings */}
      <div>
        <h3 className="text-sm font-semibold text-gray-800 mb-3">Arrière-plan vidéo</h3>
        <div className="grid grid-cols-2 gap-2.5 max-h-48">
          {backgrounds.map((bg) => (
            <button
              key={bg.id}
              onClick={() => setSelectedBackground(bg.id)}
              className={`aspect-video rounded-lg border-2 transition-all shadow-md max-h-full ${
                selectedBackground === bg.id
                  ? "border-indigo-500 ring-2 ring-indigo-300 shadow-indigo-200 scale-105"
                  : "border-gray-300 hover:border-gray-400 hover:scale-102"
              }`}
              style={{ backgroundColor: bg.preview }}
            >
              <span className="text-xs text-white font-medium drop-shadow-md">{bg.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Multi-Stream Panel - Integrated from v1.py */}
      {meetingId && (
        <div className="max-h-full overflow-hidden">
          <h3 className="text-sm font-semibold text-gray-800 mb-3">Streaming Multi-Plateforme</h3>
          <div className="max-h-[calc(100vh-400px)] overflow-y-auto">
            <MultiStreamPanel 
              meetingId={meetingId}
              participants={participants}
              currentUserName={currentUserName}
              localStream={localStream}
              remoteStreams={remoteStreams}
            />
          </div>
        </div>
      )}
    </div>
  )
}
