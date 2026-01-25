"use client"

import { useState, useEffect, useRef, Suspense, use } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import Navbar from "@/components/navbar"
import LeftMenu from "@/components/left-menu"
import MainVideoArea from "@/components/main-video-area"
import RightMenu from "@/components/right-menu"
import { apiClient } from "@/lib/api-client"
import { WebRTCClient } from "@/lib/webrtc-client"
import MediaPermissionDialog from "@/components/media-permission-dialog"

type Participant = {
  id: string
  name: string
  socketId?: string
  mode?: "audio-video" | "audio-only" | "observer"
  is_host?: boolean
}

function RoomContent({ meetingId }: { meetingId: string }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [isCameraOn, setIsCameraOn] = useState(true)
  const [isMicOn, setIsMicOn] = useState(true)
  const [isLeftMenuOpen, setIsLeftMenuOpen] = useState(false)
  const [isRightMenuOpen, setIsRightMenuOpen] = useState(false)
  const [meetingTitle, setMeetingTitle] = useState("Réunion")
  const [meetingCode, setMeetingCode] = useState("")
  const [meetingLink, setMeetingLink] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [participants, setParticipants] = useState<Array<{
    id: string
    name: string
    socketId?: string
    mode?: "audio-video" | "audio-only" | "observer"
    is_host?: boolean
  }>>([])
  const [meetingStatus, setMeetingStatus] = useState<string>("active")
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [remoteStreams, setRemoteStreams] = useState<Map<string, { stream: MediaStream; name: string; id: string }>>(new Map())
  const [screenShareStreams, setScreenShareStreams] = useState<Map<string, { stream: MediaStream; name: string; id: string }>>(new Map())
  const [isScreenSharing, setIsScreenSharing] = useState(false)
  const [localScreenShareStream, setLocalScreenShareStream] = useState<MediaStream | null>(null)
  const [permissionGranted, setPermissionGranted] = useState(false)
  const [showPermissionDialog, setShowPermissionDialog] = useState(true)
  const webrtcClientRef = useRef<WebRTCClient | null>(null)
  const currentParticipantIdRef = useRef<string | null>(null)

  // Get participant name and mode from URL params
  const participantNameParam = searchParams?.get("name")
  const participantMode = (searchParams?.get("mode") as "audio-video" | "audio-only" | "observer") || "audio-video"
  
  // Redirect if name is not provided
  useEffect(() => {
    if (!participantNameParam || participantNameParam.trim().length < 2) {
      const meetingIdFromUrl = meetingId
      console.warn("[Room] No valid name provided, redirecting to join page with meeting code")
      // Try to get meeting code from API, or redirect to join page
      router.push(`/join?code=${meetingIdFromUrl}&error=name_required`)
    }
  }, [participantNameParam, meetingId, router])
  
  const participantName = participantNameParam?.trim() || ""

  // Initialize WebRTC client (after permission dialog is closed)
  const participantInfoMapRef = useRef<Map<string, { name: string; id: string }>>(new Map())
  const refreshParticipantsRef = useRef<(() => Promise<void>) | null>(null)

  useEffect(() => {
    if (showPermissionDialog) return // Wait for permission dialog

    const initializeWebRTC = () => {
      // Initialize WebRTC client
      const client = new WebRTCClient()

      // Set up callbacks
      client.setOnRemoteStream((socketId, remoteStream) => {
        const info = participantInfoMapRef.current.get(socketId)
        const participantName = info?.name || `Participant ${socketId.substring(0, 8)}`
        const participantId = info?.id || socketId
        
        const videoTracks = remoteStream.getVideoTracks()
        const audioTracks = remoteStream.getAudioTracks()
        
        console.log("[Room] 🎥 REMOTE STREAM CALLBACK triggered!")
        console.log("[Room]   - Participant:", participantName, "socketId:", socketId, "id:", participantId)
        console.log("[Room]   - Video tracks:", videoTracks.length, "Audio tracks:", audioTracks.length)
        console.log("[Room]   - Stream active:", remoteStream.active)
        videoTracks.forEach(track => {
          console.log("[Room]   - Video track:", track.id, "enabled:", track.enabled, "readyState:", track.readyState, "muted:", track.muted)
        })
        
        // Ensure video tracks are enabled
        videoTracks.forEach(track => {
          if (!track.enabled) {
            console.log("[Room] ⚠️  Enabling video track:", track.id)
            track.enabled = true
          }
          if (track.muted) {
            console.log("[Room] ⚠️  Unmuting video track:", track.id)
            track.muted = false
          }
        })
        
        setRemoteStreams(prev => {
          const newMap = new Map(prev)
          newMap.set(socketId, {
            stream: remoteStream,
            name: participantName,
            id: participantId
          })
          console.log("[Room] ✅ UI UPDATE: Remote stream set for", participantName, `(${socketId})`)
          console.log("[Room]   - Total remote streams now:", newMap.size)
          console.log("[Room]   - All streams:", Array.from(newMap.entries()).map(([sid, data]) => ({ socketId: sid, name: data.name, hasVideo: data.stream.getVideoTracks().length > 0 })))
          
          // Force React to re-render by updating participants list if needed
          setParticipants(prevParticipants => {
            const updated = prevParticipants.map(p => {
              if (p.socketId === socketId || p.id === participantId || p.name === participantName) {
                if (!p.socketId || p.socketId !== socketId) {
                  console.log("[Room] 🔄 Updating participant socketId:", p.name, "->", socketId)
                  return { ...p, socketId }
                }
              }
              return p
            })
            return updated
          })
          
          return newMap
        })
      })

      client.setOnParticipantJoined((socketId, name, id) => {
        console.log("[Room] 🎯 CALLBACK: onParticipantJoined triggered")
        console.log("[Room]   - Participant:", name, "socketId:", socketId, "id:", id)
        
        // Store participant info in ref (so it's accessible in callbacks)
        participantInfoMapRef.current.set(socketId, { name, id })
        console.log("[Room]   - Stored participant info in ref")
        
        // Update existing stream with correct name/id if stream already exists
        setRemoteStreams(prev => {
          const newMap = new Map(prev)
          const existingStream = prev.get(socketId)
          if (existingStream) {
            console.log("[Room]   - Updating existing stream with name/id")
            newMap.set(socketId, {
              stream: existingStream.stream,
              name: name,
              id: id
            })
          }
          return newMap
        })
        
        // Add participant to list (participants managed via WebSocket, not database)
        setParticipants(prev => {
          console.log("[Room]   - Current participants list length:", prev.length)
          
          // Ensure prev is always an array
          const safePrev = Array.isArray(prev) ? prev : []
          const existing = safePrev.find((p) => p.name === name || p.id === id || p.socketId === socketId)
          
          if (!existing) {
            // Add new participant with socketId for WebRTC connection
            console.log("[Room]   ✅ Adding NEW participant to list:", name)
            const newParticipant: Participant = { id, name, socketId, mode: "audio-video", is_host: false }
            const newList = [...safePrev, newParticipant]
            console.log("[Room]   - New participants list length:", newList.length)
            return newList
          } else {
            // Update existing participant with socketId
            console.log("[Room]   🔄 Updating existing participant with socketId:", name)
            const updatedList = safePrev.map((p): Participant => 
              (p.name === name || p.id === id || p.socketId === socketId) ? { ...p, socketId, id, name, mode: p.mode || "audio-video" } : p
            )
            console.log("[Room]   - Updated participants list length:", updatedList.length)
            return updatedList
          }
        })
        
        console.log("[Room]   ✅ Participant callback completed successfully")
      })

      client.setOnParticipantLeft((socketId) => {
        console.log("[Room] 🗑️  PARTICIPANT LEFT callback triggered")
        console.log("[Room]   - SocketId:", socketId)
        
        // Get participant info before removing
        const participantInfo = participantInfoMapRef.current.get(socketId)
        const participantName = participantInfo?.name
        const participantId = participantInfo?.id
        
        console.log("[Room]   - Participant info:", { socketId, name: participantName, id: participantId })
        
        // Remove from participantInfoMap first
        participantInfoMapRef.current.delete(socketId)
        
        // Remove remote video/audio streams
        setRemoteStreams(prev => {
          const newMap = new Map(prev)
          let removedCount = 0
          
          // Remove by socketId
          const streamData = prev.get(socketId)
          if (streamData) {
            console.log("[Room]   - Removing stream for socketId:", socketId)
            if (streamData.stream) {
              streamData.stream.getTracks().forEach(track => {
                track.stop()
                console.log("[Room]     - Stopped track:", track.kind, track.id)
              })
            }
            newMap.delete(socketId)
            removedCount++
          }
          
          // Also remove streams by name/ID in case matching is by name/ID
          if (participantName || participantId) {
            prev.forEach((data, key) => {
              if (key !== socketId && (data.name === participantName || data.id === participantId)) {
                console.log("[Room]   - Removing stream by name/ID match:", key, data.name)
                if (data.stream) {
                  data.stream.getTracks().forEach(track => {
                    track.stop()
                    console.log("[Room]     - Stopped track:", track.kind, track.id)
                  })
                }
                newMap.delete(key)
                removedCount++
              }
            })
          }
          
          if (removedCount > 0) {
            console.log("[Room]   ✅ Removed", removedCount, "remote stream(s)")
          }
          
          return newMap
        })
        
        // Remove screen share streams
        setScreenShareStreams(prev => {
          const newMap = new Map(prev)
          let removedCount = 0
          
          const screenShareData = prev.get(socketId)
          if (screenShareData) {
            console.log("[Room]   - Removing screen share stream for socketId:", socketId)
            if (screenShareData.stream) {
              screenShareData.stream.getTracks().forEach(track => {
                track.stop()
                console.log("[Room]     - Stopped screen share track:", track.kind, track.id)
              })
            }
            newMap.delete(socketId)
            removedCount++
          }
          
          // Also remove by name/ID
          if (participantName || participantId) {
            prev.forEach((data, key) => {
              if (key !== socketId && (data.name === participantName || data.id === participantId)) {
                console.log("[Room]   - Removing screen share stream by name/ID match:", key, data.name)
                if (data.stream) {
                  data.stream.getTracks().forEach(track => {
                    track.stop()
                    console.log("[Room]     - Stopped screen share track:", track.kind, track.id)
                  })
                }
                newMap.delete(key)
                removedCount++
              }
            })
          }
          
          if (removedCount > 0) {
            console.log("[Room]   ✅ Removed", removedCount, "screen share stream(s)")
          }
          
          return newMap
        })
        
        // Remove from participants list by socketId, name, or ID
        setParticipants(prev => {
          const safePrev = Array.isArray(prev) ? prev : []
          const beforeCount = safePrev.length
          
          const filtered = safePrev.filter((p: Participant) => {
            const matchesSocketId = p.socketId === socketId
            const matchesName = participantName && p.name === participantName
            const matchesId = participantId && p.id === participantId
            const shouldRemove = matchesSocketId || matchesName || matchesId
            
            if (shouldRemove) {
              console.log("[Room]     - Filtering out participant:", p.name, "socketId:", p.socketId)
            }
            
            return !shouldRemove
          })
          
          const afterCount = filtered.length
          if (beforeCount !== afterCount) {
            console.log("[Room]   ✅ Removed participant from list")
            console.log("[Room]   - Remaining participants:", afterCount)
          }
          
          return filtered
        })
        
        // Refresh participants from API to ensure DB is in sync
        const currentMeetingId = meetingId
        if (currentMeetingId && refreshParticipantsRef.current) {
          console.log("[Room]   → Refreshing participants list from API")
          refreshParticipantsRef.current().catch(err => {
          })
        }
        
        console.log("[Room]   ✅ Participant left callback completed")
      })

      // Screen sharing callbacks
      client.setOnScreenShareStream((socketId, stream) => {
        console.log("[ScreenShare] Received screen share stream from:", socketId)
        setScreenShareStreams(prev => {
          const newMap = new Map(prev)
          const info = participantInfoMapRef.current.get(socketId)
          
          if (info) {
            const participantName = info.name || "Participant"
            const participantId = info.id || socketId
            newMap.set(socketId, {
              stream: stream,
              name: participantName,
              id: participantId
            })
          } else {
            // Add with fallback name/id
            newMap.set(socketId, {
              stream: stream,
              name: `Participant ${socketId.substring(0, 8)}`,
              id: socketId
            })
          }
          return newMap
        })
      })

      client.setOnScreenShareStarted((socketId, name, id) => {
        console.log("[ScreenShare] Screen sharing started by:", name, socketId)
        participantInfoMapRef.current.set(socketId, { name, id })
      })

      client.setOnScreenShareStopped((socketId) => {
        console.log("[ScreenShare] Screen sharing stopped by:", socketId)
        setScreenShareStreams(prev => {
          const newMap = new Map(prev)
          const screenShareData = prev.get(socketId)
          if (screenShareData?.stream) {
            screenShareData.stream.getTracks().forEach(track => {
              track.stop()
            })
          }
          newMap.delete(socketId)
          return newMap
        })
      })

      webrtcClientRef.current = client
      console.log("[WebRTC] Client initialized")
    }

    initializeWebRTC()

    return () => {
      console.log("[Room] 🧹 Cleanup: Component unmounting or permission dialog changed")
      // Cleanup: stop all tracks and disconnect
      if (webrtcClientRef.current) {
        console.log("[Room]   - Disconnecting WebRTC client and leaving room")
        try {
          webrtcClientRef.current.leaveRoom()
          webrtcClientRef.current.disconnect()
        } catch (error) {
        }
        webrtcClientRef.current = null
      }
      
      // Cleanup all remote streams
      remoteStreams.forEach((streamData, socketId) => {
        if (streamData.stream) {
          streamData.stream.getTracks().forEach(track => {
            try {
              track.stop()
            } catch (error) {
            }
          })
        }
      })
      
      // Cleanup all screen share streams
      screenShareStreams.forEach((streamData, socketId) => {
        if (streamData.stream) {
          streamData.stream.getTracks().forEach(track => {
            try {
              track.stop()
            } catch (error) {
            }
          })
        }
      })
      
      if (localStream) {
        console.log("[Room]   - Stopping local stream tracks")
        localStream.getTracks().forEach(track => {
          try {
            track.stop()
            console.log("[Room]     - Stopped track:", track.kind, track.id)
          } catch (error) {
          }
        })
      }
      
      // Clear participant info map
      participantInfoMapRef.current.clear()
      console.log("[Room] ✅ Cleanup completed")
    }
  }, [showPermissionDialog, localStream, remoteStreams, screenShareStreams])

  // Handle permission dialog
  const handlePermissionGranted = async (stream: MediaStream) => {
    console.log("[Permission] Stream received from dialog:", stream)
    setShowPermissionDialog(false)
    setPermissionGranted(true)
    
    // Use the stream from the dialog instead of requesting a new one
    try {
      // Update stream tracks based on current camera/mic state
      stream.getVideoTracks().forEach(track => {
        track.enabled = isCameraOn
      })
      stream.getAudioTracks().forEach(track => {
        track.enabled = isMicOn
      })
      
      setLocalStream(stream)
      console.log("[Permission] Local stream set successfully")
    } catch (error: any) {
      // Stop the stream if there's an error
      stream.getTracks().forEach(track => track.stop())
      setError("Impossible d'utiliser la caméra/microphone")
      setPermissionGranted(false)
      setShowPermissionDialog(true) // Show dialog again on error
    }
  }

  const handlePermissionDenied = () => {
    setPermissionGranted(false)
    setShowPermissionDialog(false)
    // User can still join but without camera/mic
    setIsCameraOn(false)
    setIsMicOn(false)
  }

  // Handle screen sharing
  const handleStartScreenShare = async () => {
    try {
      if (!webrtcClientRef.current) {
        return
      }

      const stream = await webrtcClientRef.current.startScreenShare()
      if (stream) {
        setLocalScreenShareStream(stream)
        setIsScreenSharing(true)
      }
    } catch (error: any) {
      alert(error.message || "Erreur lors du démarrage du partage d'écran")
    }
  }

  const handleStopScreenShare = async () => {
    try {
      if (webrtcClientRef.current) {
        await webrtcClientRef.current.stopScreenShare()
      }
      if (localScreenShareStream) {
        localScreenShareStream.getTracks().forEach(track => track.stop())
        setLocalScreenShareStream(null)
      }
      setIsScreenSharing(false)
    } catch (error) {
    }
  }

  // Update local stream when camera/mic state changes
  useEffect(() => {
    if (localStream && webrtcClientRef.current) {
      console.log("[Room] Updating camera/mic state:", { isCameraOn, isMicOn })
      
      // Enable/disable video tracks
      localStream.getVideoTracks().forEach(track => {
        const wasEnabled = track.enabled
        track.enabled = isCameraOn
        console.log("[Room] Video track:", track.id, "enabled:", isCameraOn, "was:", wasEnabled)
      })
      
      // Enable/disable audio tracks
      localStream.getAudioTracks().forEach(track => {
        const wasEnabled = track.enabled
        track.enabled = isMicOn
        console.log("[Room] Audio track:", track.id, "enabled:", isMicOn, "was:", wasEnabled)
      })
      
      // Update WebRTC client - this will update all peer connections
      // The tracks are already enabled/disabled above, so replaceTrack will use the updated tracks
      webrtcClientRef.current.updateLocalStream(localStream)
    }
  }, [isCameraOn, isMicOn, localStream])

  // Track if we've already joined the WebRTC room
  const hasJoinedWebRTCRef = useRef(false)
  const retryTimeoutRef = useRef<NodeJS.Timeout | null>(null)

  // Join WebRTC room when client and stream are ready
  useEffect(() => {
    const joinWebRTCRoom = async () => {
      if (hasJoinedWebRTCRef.current) {
        console.log("[Room] Already joined WebRTC room, skipping")
        return
      }

      if (!webrtcClientRef.current || !localStream || !meetingId || !currentParticipantIdRef.current) {
        console.log("[Room] Not ready to join WebRTC room:", {
          client: !!webrtcClientRef.current,
          stream: !!localStream,
          meetingId: !!meetingId,
          participantId: !!currentParticipantIdRef.current
        })
        return
      }

      // Check if socket is connected
      const socket = webrtcClientRef.current.getSocket?.()
      if (!socket || !socket.connected) {
        console.log("[Room] Socket not connected yet, waiting...")
        // Clear any existing retry timeout
        if (retryTimeoutRef.current) {
          clearTimeout(retryTimeoutRef.current)
        }
        // Retry after a delay
        retryTimeoutRef.current = setTimeout(() => {
          if (!hasJoinedWebRTCRef.current) {
            joinWebRTCRoom()
          }
          retryTimeoutRef.current = null
        }, 500)
        return
      }

      console.log("[Room] WebRTC client and stream ready, joining room...")
      try {
        await webrtcClientRef.current.joinRoom(
          meetingId,
          currentParticipantIdRef.current,
          participantName,
          localStream
        )
        hasJoinedWebRTCRef.current = true
        console.log("[Room] Successfully joined WebRTC room")
      } catch (error) {
      }
    }

    // Try to join after a short delay to ensure everything is initialized
    const timeout = setTimeout(() => {
      joinWebRTCRoom()
    }, 1000)

    return () => {
      clearTimeout(timeout)
      // Also clear retry timeout if it exists
      if (retryTimeoutRef.current) {
        clearTimeout(retryTimeoutRef.current)
        retryTimeoutRef.current = null
      }
    }
  }, [localStream, meetingId, participantName])

  useEffect(() => {
    // Fetch meeting details from API and join as participant
    const loadMeetingAndJoin = async () => {
      try {
        setError(null)
        
        // First, load meeting details
        const meetingResult = await apiClient.getMeeting(meetingId)
        
        if (meetingResult.success && meetingResult.data && typeof meetingResult.data === 'object' && 'meeting' in meetingResult.data) {
          const meeting = (meetingResult.data as { meeting: any }).meeting
          setMeetingTitle(meeting.title || "Réunion")
          setMeetingCode(meeting.code || "")
          setMeetingStatus(meeting.status || "active")
          setMeetingLink(
            typeof window !== "undefined"
              ? `${window.location.origin}/room/${meeting.id}`
              : ""
          )
          
          // Join the meeting as a participant if not already joined
          try {
            const joinResult = await apiClient.joinMeeting(
              meeting.code,
              participantName,
              participantMode
            )
            
            if (joinResult.success && joinResult.data && typeof joinResult.data === 'object' && 'meeting' in joinResult.data) {
              const joinData = joinResult.data as { meeting?: any; participant?: { id: string } }
              // Participants are managed via WebSocket, not from API
              // Just set current participant ID from the response
              if (joinData.participant?.id) {
                currentParticipantIdRef.current = joinData.participant.id
              }
              
              // Add current user to participants list
              setParticipants([{
                id: joinData.participant?.id || `temp-${Date.now()}`,
                name: participantName,
                mode: participantMode,
                is_host: false,
                socketId: undefined // Will be set when WebRTC connects
              }])
              
              // Join WebRTC room
              if (webrtcClientRef.current && localStream && currentParticipantIdRef.current) {
                console.log("[Room] Joining WebRTC room:", meetingId, currentParticipantIdRef.current, participantName)
                try {
                  await webrtcClientRef.current.joinRoom(
                    meetingId,
                    currentParticipantIdRef.current,
                    participantName,
                    localStream
                  )
                  console.log("[Room] Successfully joined WebRTC room")
                } catch (error) {
                }
              } else {
                console.warn("[Room] Cannot join WebRTC room - missing:", {
                  client: !!webrtcClientRef.current,
                  stream: !!localStream,
                  participantId: currentParticipantIdRef.current
                })
              }
            }
          } catch (joinError) {
            console.log("User might already be a participant or join failed:", joinError)
            // Participants are managed via WebSocket, not from API
            // Just add current user to participants list
            setParticipants([{
              id: `temp-${Date.now()}`,
              name: participantName,
              mode: participantMode,
              is_host: false,
              socketId: undefined
            }])
          }
        } else {
          setError(meetingResult.message || "Réunion non trouvée")
        }
      } catch (error: any) {
        setError("Erreur lors du chargement de la réunion")
      } finally {
        setLoading(false)
      }
    }

    // Participants are managed via WebSocket, not from database
    // Verify participants are still connected by checking WebSocket connections
    const refreshParticipants = async () => {
      console.log("[Room] Verifying participants are still connected via WebSocket")
      
      // Store refresh function in ref
      refreshParticipantsRef.current = refreshParticipants
      
      // Get current socket to check active connections
      const socket = webrtcClientRef.current?.getSocket()
      if (!socket || !socket.connected) {
        console.log("[Room] Socket not connected, skipping verification")
        return
      }
      
      // Get connected peer socket IDs from WebRTC client
      const connectedSocketIds = webrtcClientRef.current?.getConnectedPeerSocketIds() || new Set()
      const selfSocketId = webrtcClientRef.current?.getSocketId()
      if (selfSocketId) {
        connectedSocketIds.add(selfSocketId) // Always include self
      }
      
      // Clean up streams that are not associated with any currently connected peer
      setRemoteStreams(prevStreams => {
        const newStreams = new Map(prevStreams)
        let removedCount = 0
        
        prevStreams.forEach((streamData, socketId) => {
          if (!connectedSocketIds.has(socketId)) {
            console.log("[Room] 🗑️  Removing stream for disconnected socket:", socketId, streamData.name)
            if (streamData.stream) {
              streamData.stream.getTracks().forEach(track => {
                try {
                  track.stop()
                  console.log("[Room]   - Stopped track:", track.kind, track.id)
                } catch (error) {
                }
              })
            }
            newStreams.delete(socketId)
            participantInfoMapRef.current.delete(socketId)
            removedCount++
          }
        })
        
        if (removedCount > 0) {
          console.log("[Room] ✅ Cleaned up", removedCount, "disconnected stream(s)")
        }
        
        return newStreams
      })
      
      // Also clean up participants that are not connected
      setParticipants(prev => {
        const safePrev = Array.isArray(prev) ? prev : []
        
        console.log("[Room] Connected socket IDs:", Array.from(connectedSocketIds))
        console.log("[Room] Current participants:", safePrev.length)
        console.log("[Room] 📊 STATE CHECK:")
        console.log("[Room]   - Participants list:", safePrev.length)
        console.log("[Room]   - Participants details:", safePrev.map(p => ({ name: p.name, socketId: p.socketId })))
        
        const filtered = safePrev.filter((p: Participant) => {
          // Keep participant if:
          // - They don't have a socketId (from database, not yet connected via WebSocket)
          // - OR their socketId is in the connected set
          // - OR they are the current user (keep self even if not in connected set yet)
          if (!p.socketId) return true
          if (p.id === currentParticipantIdRef.current) return true
          return connectedSocketIds.has(p.socketId)
        })
        
        // Use a ref to access current remoteStreams synchronously
        let currentRemoteStreams: Map<string, { stream: MediaStream; name: string; id: string }> = new Map()
        setRemoteStreams(prev => {
          currentRemoteStreams = prev
          console.log("[Room]   - Remote streams map:", prev.size)
          console.log("[Room]   - Remote streams socketIds:", Array.from(prev.keys()))
          return prev // Don't modify, just read
        })
        
        // Update participants list - keep all participants that are either:
        // 1. The current user
        // 2. Have a socketId that is in connectedSocketIds
        // 3. Have a corresponding stream in remoteStreams
        const updatedParticipants = filtered.filter((p: any) => {
          // Always keep current user
          if (p.name === participantName) {
            return true
          }
          
          // Keep if participant has a socketId that is connected or connecting
          if (p.socketId && connectedSocketIds.has(p.socketId)) {
            console.log("[Room] Keeping participant with connected socket:", p.name, p.socketId)
            return true
          }
          
          // Keep if participant has a corresponding stream (even if socketId not set yet)
          const hasStream = Array.from(currentRemoteStreams.entries()).some(([socketId, streamData]) => {
            return streamData.id === p.id || streamData.name === p.name || socketId === p.socketId
          })
          
          if (hasStream) {
            console.log("[Room] Keeping participant with active stream:", p.name)
            return true
          }
          
          // If participant has a socketId, keep them even if connection is not yet established
          // This ensures participants added via room-joined event are kept while connections are being established
          if (p.socketId) {
            console.log("[Room] Keeping participant with socketId (connection may be establishing):", p.name, p.socketId)
            return true
          }
          
          // If participant has no socketId and no stream, they might be connecting
          // Keep them for a short time (they will be added by participant-joined event)
          if (!p.socketId) {
            console.log("[Room] Participant", p.name, "has no socketId yet, keeping for now")
            return true
          }
          
          // This should never be reached, but just in case
          console.log("[Room] Removing participant (no socketId or stream):", p.name)
          return false
        })
        
        // Ensure current user is always in the list
        const currentUserExists = updatedParticipants.some((p: any) => p.name === participantName)
        if (!currentUserExists) {
          const currentUserSocketId = webrtcClientRef.current?.getSocketId()
          updatedParticipants.unshift({
            id: currentParticipantIdRef.current || `temp-${Date.now()}`,
            name: participantName,
            socketId: currentUserSocketId,
            mode: participantMode,
            is_host: false,
          })
        }

        if (updatedParticipants.length !== safePrev.length) {
          console.log("[Room] Participant count changed:", safePrev.length, "->", updatedParticipants.length)
        }
        
        if (filtered.length !== safePrev.length) {
          console.log("[Room] 🗑️  Removed", safePrev.length - filtered.length, "disconnected participant(s)")
          console.log("[Room]   - Remaining participants:", filtered.length)
        }
        
        return updatedParticipants
      })
    }

    if (meetingId && localStream && webrtcClientRef.current) {
      loadMeetingAndJoin()
      // Verify participants every 3 seconds to ensure only connected participants are shown
      const interval = setInterval(() => {
        refreshParticipants()
      }, 3000)
      
      return () => {
        console.log("[Room] 🧹 Cleanup: Clearing participant refresh interval")
        clearInterval(interval)
        // Cleanup on unmount - leave room and disconnect
        if (webrtcClientRef.current) {
          console.log("[Room]   - Leaving room and disconnecting WebRTC client")
          webrtcClientRef.current.leaveRoom()
          webrtcClientRef.current.disconnect()
        }
      }
    } else if (meetingId) {
      loadMeetingAndJoin()
      // Verify participants every 3 seconds
      const interval = setInterval(() => {
        refreshParticipants()
      }, 3000)
      
      return () => {
        console.log("[Room] 🧹 Cleanup: Clearing participant refresh interval")
        clearInterval(interval)
        // Cleanup on unmount
        if (webrtcClientRef.current) {
          console.log("[Room]   - Leaving room and disconnecting WebRTC client")
          webrtcClientRef.current.leaveRoom()
          webrtcClientRef.current.disconnect()
        }
      }
    } else {
      setLoading(false)
    }
  }, [meetingId, participantName, participantMode, localStream])

  // Handle page unload (browser close, navigation, refresh)
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      console.log("[Room] 🚪 Page unload detected - cleaning up")
      if (webrtcClientRef.current) {
        // Use sendBeacon or sync request to notify server
        // For now, just cleanup locally - server will detect disconnect
        webrtcClientRef.current.leaveRoom()
      }
      if (localStream) {
        localStream.getTracks().forEach(track => track.stop())
      }
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        console.log("[Room] 👁️  Page hidden - checking connections")
        // Page is hidden (tab switched, minimized, etc.)
        // Don't disconnect, but verify connections when visible again
      } else {
        console.log("[Room] 👁️  Page visible - verifying participants")
        // Page is visible again - verify participants are still connected
        if (refreshParticipantsRef.current) {
          refreshParticipantsRef.current()
        }
      }
    }

    window.addEventListener("beforeunload", handleBeforeUnload)
    document.addEventListener("visibilitychange", handleVisibilityChange)

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload)
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [localStream])

  const handleLeave = async () => {
    if (confirm("Êtes-vous sûr de vouloir quitter cette réunion ?")) {
      console.log("[Room] 👋 User requested to leave meeting")
      
      // Cleanup WebRTC (this will notify other participants via WebSocket)
      if (webrtcClientRef.current) {
        console.log("[Room]   - Leaving room and disconnecting")
        try {
          await webrtcClientRef.current.leaveRoom()
          webrtcClientRef.current.disconnect()
        } catch (error) {
        }
      }
      
      // Stop all local streams
      if (localStream) {
        console.log("[Room]   - Stopping local stream")
        localStream.getTracks().forEach(track => {
          track.stop()
          console.log("[Room]     - Stopped track:", track.kind, track.id)
        })
      }
      
      if (localScreenShareStream) {
        console.log("[Room]   - Stopping screen share stream")
        localScreenShareStream.getTracks().forEach(track => {
          track.stop()
          console.log("[Room]     - Stopped screen share track:", track.kind, track.id)
        })
      }
      
      // Clear all state
      setRemoteStreams(new Map())
      setScreenShareStreams(new Map())
      setParticipants([])
      participantInfoMapRef.current.clear()
      
      console.log("[Room] ✅ Cleanup completed, redirecting...")
      
      // Small delay to ensure cleanup messages are sent
      setTimeout(() => {
        window.location.href = "/"
      }, 200)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <div className="text-center space-y-4">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
          <p className="text-muted-foreground">Chargement de la réunion...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <div className="text-center space-y-4 max-w-md">
          <div className="text-destructive text-lg font-semibold">{error}</div>
          <p className="text-muted-foreground">La réunion n'existe pas ou n'est plus accessible.</p>
          <button
            onClick={() => window.location.href = "/join"}
            className="px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90"
          >
            Retour à l'accueil
          </button>
        </div>
      </div>
    )
  }

  if (meetingStatus === "ended") {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <div className="text-center space-y-4 max-w-md">
          <div className="text-lg font-semibold">Cette réunion est terminée</div>
          <p className="text-muted-foreground">La réunion a été fermée par l'organisateur.</p>
          <button
            onClick={() => window.location.href = "/join"}
            className="px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90"
          >
            Retour à l'accueil
          </button>
        </div>
      </div>
    )
  }

  return (
    <>
      <MediaPermissionDialog
        open={showPermissionDialog}
        onGranted={handlePermissionGranted}
        onDenied={handlePermissionDenied}
      />
      
      <div className="flex flex-col h-screen bg-background">
        <Navbar
        meetingTitle={meetingTitle}
        meetingCode={meetingCode}
        meetingLink={meetingLink}
        isCameraOn={isCameraOn}
        isMicOn={isMicOn}
        onToggleCamera={() => setIsCameraOn(!isCameraOn)}
        onToggleMic={() => setIsMicOn(!isMicOn)}
        isChatOpen={isRightMenuOpen}
        onToggleChat={() => setIsRightMenuOpen(!isRightMenuOpen)}
        isLeftMenuOpen={isLeftMenuOpen}
        onToggleLeftMenu={() => setIsLeftMenuOpen(!isLeftMenuOpen)}
        onLeave={handleLeave}
      />

      <div className="flex flex-1 overflow-hidden">
        {isLeftMenuOpen && (
          <aside className="w-80 bg-card border-r overflow-y-auto">
            <LeftMenu 
              participants={participants} 
              currentUserName={participantName}
              remoteStreams={remoteStreams}
            />
          </aside>
        )}

        <main className="flex-1 p-4 overflow-hidden bg-muted/30 w-full">
          <MainVideoArea 
            participants={participants} 
            currentUserName={participantName}
            isCameraOn={isCameraOn}
            isMicOn={isMicOn}
            localStream={localStream}
            remoteStreams={remoteStreams}
            screenShareStreams={screenShareStreams}
            localScreenShareStream={localScreenShareStream}
            isScreenSharing={isScreenSharing}
            onStartScreenShare={handleStartScreenShare}
            onStopScreenShare={handleStopScreenShare}
          />
        </main>

        {isRightMenuOpen && (
          <aside className="w-80 bg-card border-l overflow-hidden">
            <RightMenu 
              meetingId={meetingId}
              participantName={participantName}
              participantId={currentParticipantIdRef.current}
              webrtcClient={webrtcClientRef.current}
            />
          </aside>
        )}
      </div>
    </div>
    </>
  )
}

export default function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  // Unwrap the params Promise using React.use()
  const { id } = use(params)
  
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-screen bg-background">
          <div className="text-center space-y-4">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
            <p className="text-muted-foreground">Chargement...</p>
          </div>
        </div>
      }
    >
      <RoomContent meetingId={id} />
    </Suspense>
  )
}


