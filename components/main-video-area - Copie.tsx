"use client"

import { VideoOff, Mic, MicOff, MoreVertical, Grid3x3, Monitor, UserX } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useState, useEffect, useRef, useCallback } from "react"

interface Participant {
  id: string
  name: string
  mode?: "audio-video" | "audio-only" | "observer"
  is_host?: boolean
  joined_at?: string
}

interface MainVideoAreaProps {
  participants?: Participant[]
  currentUserName?: string
  isCameraOn?: boolean
  isMicOn?: boolean
  localStream?: MediaStream | null
  remoteStreams?: Map<string, { stream: MediaStream; name: string; id: string }>
  screenShareStreams?: Map<string, { stream: MediaStream; name: string; id: string }>
  localScreenShareStream?: MediaStream | null
  isScreenSharing?: boolean
  onStartScreenShare?: () => void
  onStopScreenShare?: () => void
}

export default function MainVideoArea({ 
  participants = [], 
  currentUserName = "Participant",
  isCameraOn = true,
  isMicOn = true,
  localStream: propLocalStream = null,
  remoteStreams = new Map(),
  screenShareStreams = new Map(),
  localScreenShareStream = null,
  isScreenSharing = false,
  onStartScreenShare,
  onStopScreenShare
}: MainVideoAreaProps) {
  const [layout, setLayout] = useState<"grid" | "speaker">("grid")
  const [localStream, setLocalStream] = useState<MediaStream | null>(propLocalStream)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [audioLevel, setAudioLevel] = useState<number>(0)
  const [speakingParticipant, setSpeakingParticipant] = useState<string | null>(null) // Zoom-like: track who is speaking
  const videoRef = useRef<HTMLVideoElement>(null)
  const remoteVideoRefs = useRef<Map<string, HTMLVideoElement>>(new Map())
  const remoteAudioLevels = useRef<Map<string, number>>(new Map()) // Track audio levels for all participants
  const audioContextRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const animationFrameRef = useRef<number | null>(null)
  const speakingTimeoutRef = useRef<number | null>(null)
  const isMicOnRef = useRef(isMicOn)

  // Update local stream when prop changes
  useEffect(() => {
    if (propLocalStream) {
      setLocalStream(propLocalStream)
    } else {
      setLocalStream(null)
    }
  }, [propLocalStream])

  // Attach local stream to video element
  useEffect(() => {
    if (videoRef.current && localStream) {
      const videoTrack = localStream.getVideoTracks()[0]
      if (videoTrack) {
        // Always attach the stream if it exists, even if track is disabled
        // The track enabled state will control whether video is visible
        if (videoRef.current.srcObject !== localStream) {
          videoRef.current.srcObject = localStream
          videoRef.current.play().catch(err => {
          })
        }
        // Update track enabled state based on isCameraOn
        videoTrack.enabled = isCameraOn
      }
    } else if (videoRef.current && !localStream) {
      videoRef.current.srcObject = null
    }
  }, [localStream, isCameraOn])

  // Attach remote streams to video elements
  // Use stable primitive values for dependencies to avoid size changes
  const safeParticipants = Array.isArray(participants) ? participants : []
  const remoteStreamsSize = remoteStreams.size
  const remoteStreamsKeys = Array.from(remoteStreams.keys()).sort().join(',')
  const participantsLength = safeParticipants.length
  const participantsKeys = safeParticipants.map(p => `${p.id || p.name || ''}`).sort().join(',')
  
  useEffect(() => {
    // Access current values inside effect (they're captured in closure)
    const currentRemoteStreams = remoteStreams
    const currentParticipants = safeParticipants
    console.log("[Video] 🔄 useEffect: Attaching remote streams. Total streams:", currentRemoteStreams.size)
    console.log("[Video] Available video elements:", remoteVideoRefs.current.size)
    console.log("[Video] Streams:", Array.from(currentRemoteStreams.entries()).map(([id, data]) => ({ 
      socketId: id, 
      name: data.name, 
      id: data.id, 
      hasVideo: data.stream?.getVideoTracks().length > 0,
      videoTrackEnabled: data.stream?.getVideoTracks()[0]?.enabled,
      videoTrackReadyState: data.stream?.getVideoTracks()[0]?.readyState,
      streamActive: data.stream?.active
    })))
    
    // Attach streams to video elements
    currentRemoteStreams.forEach((remoteData, socketId) => {
      const videoElement = remoteVideoRefs.current.get(socketId)
      if (videoElement && remoteData.stream) {
        const videoTrack = remoteData.stream.getVideoTracks()[0]
        if (videoTrack) {
          // Only set if different to avoid unnecessary updates
          if (videoElement.srcObject !== remoteData.stream) {
            console.log("[Video] 🎥 Attaching stream to element:", socketId, remoteData.name, "track readyState:", videoTrack.readyState)
            videoElement.srcObject = remoteData.stream
            // Force play in case autoplay fails
            setTimeout(() => {
              videoElement.play().catch(err => {
              })
            }, 100)
            
            // Ensure track is enabled
            if (!videoTrack.enabled) {
              console.log("[Video] ⚠️  Video track is disabled, enabling it for:", remoteData.name)
              videoTrack.enabled = true
            }
            
            // Ensure track is not muted
            if (videoTrack.muted) {
              console.log("[Video] ⚠️  Video track is muted, unmuting it for:", remoteData.name)
              videoTrack.muted = false
            }
          } else {
            // Stream is already attached, verify it's playing
            if (videoElement.paused) {
              console.log("[Video] ⏯️  Stream attached but paused, trying to play:", remoteData.name)
              videoElement.play().catch(err => {
              })
            } else {
              // Ensure track is still enabled
              if (videoTrack && !videoTrack.enabled) {
                console.log("[Video] ⚠️  Video track became disabled, enabling it for:", remoteData.name)
                videoTrack.enabled = true
              }
            }
          }
        } else {
          console.warn("[Video] ⚠️  No video track in stream for:", socketId, remoteData.name, "available tracks:", remoteData.stream.getTracks().map(t => ({ kind: t.kind, enabled: t.enabled, readyState: t.readyState })))
        }
      } else if (videoElement && !remoteData.stream) {
        console.warn("[Video] ⚠️  Video element exists but no stream for:", socketId)
      } else if (!videoElement && remoteData.stream) {
        console.warn("[Video] ⚠️  Video element not found for stream:", {
          socketId,
          name: remoteData.name,
          participantId: remoteData.id,
          availableElements: Array.from(remoteVideoRefs.current.keys()),
          allStreams: Array.from(currentRemoteStreams.keys())
        })
        console.warn("[Video] 💡 This is normal if the video element hasn't been rendered yet. The stream will be attached when the element is created.")
      }
    })
    
    // Clean up streams that are no longer in remoteStreams
    const currentSocketIds = new Set(currentRemoteStreams.keys())
    const currentParticipantNames = new Set(Array.from(currentRemoteStreams.values()).map(rs => rs.name))
    const currentParticipantIds = new Set(Array.from(currentRemoteStreams.values()).map(rs => rs.id))
    
    remoteVideoRefs.current.forEach((videoElement, socketId) => {
      const shouldRemove = !currentSocketIds.has(socketId)
      
      if (shouldRemove && videoElement.srcObject) {
        console.log("[Video] Cleaning up stream for removed participant:", socketId)
        // Stop the video element
        videoElement.pause()
        videoElement.srcObject = null
        // Remove from refs
        remoteVideoRefs.current.delete(socketId)
      }
    })
    const setVideoRef = useCallback((el: HTMLVideoElement | null) => {
      if (el && localStream) {
        if (el.srcObject !== localStream) {
          el.srcObject = localStream;
          el.play().catch(() => {}); // Ignorer les erreurs de play silencieuses
        }
      }
    }, [localStream]);
    // Also check if any participants in the list don't have corresponding streams
    // This helps catch cases where participant was removed from API but stream cleanup didn't happen
    currentParticipants.forEach((participant: Participant) => {
      if (participant.name !== currentUserName && participant.id !== "current") {
        const hasStream = Array.from(currentRemoteStreams.values()).some(
          rs => rs.id === participant.id || rs.name === participant.name
        )
        if (!hasStream) {
          // Participant is in list but has no stream - this is normal if they haven't connected yet
          // But if they were connected and left, the participant should be removed from the list
          // This is handled by refreshParticipants
        }
      }
    })
  }, [remoteStreamsSize, remoteStreamsKeys, participantsLength, participantsKeys, currentUserName])

  // Update stream tracks when camera/mic state changes
  useEffect(() => {
    if (localStream) {
      localStream.getVideoTracks().forEach(track => {
        track.enabled = isCameraOn
      })
      localStream.getAudioTracks().forEach(track => {
        track.enabled = isMicOn
      })
    }
  }, [isCameraOn, isMicOn, localStream])

  // Update isMicOn ref when it changes
  useEffect(() => {
    isMicOnRef.current = isMicOn
  }, [isMicOn])

  // Zoom-like: Monitor audio levels from all participants to detect who is speaking
  useEffect(() => {
    if (layout !== "speaker") return // Only track speaking in speaker view
    
    const audioContexts = new Map<string, { context: AudioContext; analyser: AnalyserNode; source: MediaStreamAudioSourceNode }>()
    const dataArrays = new Map<string, Uint8Array>()
    
    // Set up audio analysis for all remote streams
    remoteStreams.forEach((streamData, socketId) => {
      if (streamData.stream) {
        const audioTracks = streamData.stream.getAudioTracks()
        if (audioTracks.length > 0 && audioTracks[0].enabled) {
          try {
            const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)()
            const analyser = audioContext.createAnalyser()
            analyser.fftSize = 256
            const source = audioContext.createMediaStreamSource(streamData.stream)
            source.connect(analyser)
            
            audioContexts.set(socketId, { context: audioContext, analyser, source })
            dataArrays.set(socketId, new Uint8Array(analyser.frequencyBinCount))
          } catch (error) {
          }
        }
      }
    })
    
    // Monitor audio levels
    let isActive = true
    const updateAudioLevels = () => {
      if (!isActive) return
      
      let maxLevel = 0
      let speakingSocketId: string | null = null
      
      audioContexts.forEach(({ analyser }, socketId) => {
        const dataArray = dataArrays.get(socketId)
        if (dataArray && dataArray.length > 0) {
          analyser.getByteFrequencyData(dataArray)
          const average = dataArray.reduce((sum, value) => sum + value, 0) / dataArray.length
          const normalizedLevel = average / 255
          
          remoteAudioLevels.current.set(socketId, normalizedLevel)
          
          // If this participant is speaking louder than threshold and louder than current max
          if (normalizedLevel > 0.15 && normalizedLevel > maxLevel) {
            maxLevel = normalizedLevel
            speakingSocketId = socketId
          }
        }
      })
      
      // Check local user's audio level
      if (isMicOn && localStream && analyserRef.current && analyserRef.current.frequencyBinCount > 0) {
        const localDataArray = new Uint8Array(analyserRef.current.frequencyBinCount)
        analyserRef.current.getByteFrequencyData(localDataArray)
        const localAverage = localDataArray.length > 0 
          ? localDataArray.reduce((sum, value) => sum + value, 0) / localDataArray.length 
          : 0
        const localLevel = localAverage / 255
        
        if (localLevel > 0.15 && localLevel > maxLevel) {
          maxLevel = localLevel
          speakingSocketId = "current"
        }
      }
      
      // Update speaking participant (Zoom-like: automatically switch to speaker)
      if (speakingSocketId) {
        const streamData = speakingSocketId === "current" 
          ? null 
          : remoteStreams.get(speakingSocketId)
        const participantName = speakingSocketId === "current"
          ? currentUserName
          : streamData?.name || null
        
        if (participantName && participantName !== speakingParticipant) {
          setSpeakingParticipant(participantName)
        }
      } else {
        // No one is speaking, reset after a delay (Zoom behavior)
        if (speakingParticipant) {
          // Clear existing timeout if any
          if (speakingTimeoutRef.current !== null) {
            clearTimeout(speakingTimeoutRef.current)
          }
          speakingTimeoutRef.current = window.setTimeout(() => {
            if (maxLevel < 0.1) {
              setSpeakingParticipant(null)
            }
            speakingTimeoutRef.current = null
          }, 2000)
        }
      }
      
      if (isActive) {
        requestAnimationFrame(updateAudioLevels)
      }
    }
    
    updateAudioLevels()
    
    return () => {
      isActive = false
      // Clear speaking timeout
      if (speakingTimeoutRef.current !== null) {
        clearTimeout(speakingTimeoutRef.current)
        speakingTimeoutRef.current = null
      }
      // Cleanup audio contexts
      audioContexts.forEach(({ context }) => {
        try {
          if (context.state !== 'closed') {
            context.close()
          }
        } catch (error) {
          // Ignore errors
        }
      })
    }
  }, [layout, remoteStreams, localStream, isMicOn, currentUserName, speakingParticipant])

  // Audio level monitoring
  useEffect(() => {
    // Don't run if no stream or mic is off
    if (!localStream || !isMicOn) {
      setAudioLevel(0)
      // Cleanup if mic is off
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
        animationFrameRef.current = null
      }
      if (audioContextRef.current) {
        try {
          if (audioContextRef.current.state !== 'closed') {
            audioContextRef.current.close()
          }
        } catch (err) {
          // Ignore errors
        }
        audioContextRef.current = null
        analyserRef.current = null
      }
      return
    }

    // Setup audio analysis
    let isActive = true
    
    try {
      // Close existing audio context if any
      if (audioContextRef.current) {
        try {
          if (audioContextRef.current.state !== 'closed') {
            audioContextRef.current.close()
          }
        } catch (err) {
          // Ignore errors when closing
        }
        audioContextRef.current = null
      }
      
      // Cancel existing animation frame
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
        animationFrameRef.current = null
      }
      
      // Create audio context for audio level analysis
      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)()
      const analyser = audioContext.createAnalyser()
      analyser.fftSize = 256
      const source = audioContext.createMediaStreamSource(localStream)
      source.connect(analyser)
      
      audioContextRef.current = audioContext
      analyserRef.current = analyser
      
      const dataArray = new Uint8Array(analyser.frequencyBinCount)
      
      const updateAudioLevel = () => {
        // Check if still active and mic is still on using ref
        if (!isActive || !isMicOnRef.current || !analyserRef.current || audioContextRef.current?.state === 'closed') {
          return
        }
        
        try {
          analyserRef.current.getByteFrequencyData(dataArray)
          const average = dataArray.length > 0 
            ? dataArray.reduce((sum, value) => sum + value, 0) / dataArray.length 
            : 0
          setAudioLevel(average / 255) // Normalize to 0-1
          animationFrameRef.current = requestAnimationFrame(updateAudioLevel)
        } catch (err) {
          // Stop if there's an error
          isActive = false
          if (animationFrameRef.current) {
            cancelAnimationFrame(animationFrameRef.current)
            animationFrameRef.current = null
          }
        }
      }
      
      // Start the animation loop
      updateAudioLevel()
    } catch (error) {
      isActive = false
    }

    return () => {
      // Mark as inactive to stop the loop
      isActive = false
      
      // Cleanup animation frame
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
        animationFrameRef.current = null
      }
      
      // Cleanup audio context - check state before closing
      if (audioContextRef.current) {
        try {
          if (audioContextRef.current.state !== 'closed') {
            audioContextRef.current.close()
          }
        } catch (err) {
          // Ignore errors when closing (context might already be closed)
          console.warn("[Audio] Error closing audio context:", err)
        }
        audioContextRef.current = null
      }
      
      // Cleanup analyser
      analyserRef.current = null
    }
  }, [localStream, isMicOn])

  // Transform participants from API format to display format
  // safeParticipants is already defined above (line 89)
  const displayParticipants = safeParticipants.map((p) => {
    const hasVideoMode = p.mode === "audio-video" || p.mode === "observer"
    const hasAudioMode = p.mode === "audio-video" || p.mode === "audio-only"
    
    // Check if participant has an active stream (camera is actually on)
    const hasActiveStream = Array.from(remoteStreams.values()).some(
      (rs) => rs.id === p.id || rs.name === p.name || (p.socketId && rs.name === p.name)
    )
    
    // Check if participant has a remote stream with video track
    const remoteStreamData = Array.from(remoteStreams.values()).find(
      (rs) => rs.id === p.id || rs.name === p.name || (p.socketId && rs.name === p.name)
    )
    const hasVideoTrack = remoteStreamData?.stream?.getVideoTracks().length > 0
    
    return {
      id: p.id,
      name: p.name,
      camera: hasVideoMode || hasActiveStream || hasVideoTrack, // Show camera if mode allows OR if stream exists
      mic: hasAudioMode,
      isAdmin: p.is_host || false,
      isCurrentUser: p.name === currentUserName,
      socketId: p.socketId, // Keep socketId for matching
    }
  })
  
  console.log("[Video] Participants:", displayParticipants.length, "Remote streams:", remoteStreams.size)

  // Check if current user is already in the participants list
  const currentUserInList = displayParticipants.find(p => p.name === currentUserName)
  
  // Add current user to participants list with their actual camera/mic state if not already present
  const videoTracks = localStream?.getVideoTracks() || []
  const audioTracks = localStream?.getAudioTracks() || []
  const hasVideoTrack = videoTracks.length > 0
  const hasAudioTrack = audioTracks.length > 0
  const videoTrackEnabled = hasVideoTrack && videoTracks[0]?.enabled && isCameraOn
  const audioTrackEnabled = hasAudioTrack && audioTracks[0]?.enabled && isMicOn
  
  const currentUserParticipant = {
    id: currentUserInList?.id || "current",
    name: currentUserName,
    camera: !!(hasVideoTrack && isCameraOn), // Show camera if stream exists and camera is on
    mic: !!audioTrackEnabled,
    isAdmin: currentUserInList?.isAdmin || false,
    isCurrentUser: true
  }
  

  // Combine participants: always put current user first
  // Only include participants from API (don't add from remote streams if not in API)
  // This ensures participants who left are removed even if their stream is still active
  let allParticipants: typeof displayParticipants
  if (currentUserInList) {
    // Update current user's state and move to first position
    const otherParticipants = displayParticipants.filter(p => p.name !== currentUserName)
    const updatedCurrentUser = {
      ...currentUserInList,
      id: "current",
      camera: !!(hasVideoTrack && isCameraOn),
      mic: !!audioTrackEnabled,
      isCurrentUser: true
    }
    allParticipants = [updatedCurrentUser, ...otherParticipants]
  } else {
    // Add current user at the beginning if not in list
    allParticipants = [currentUserParticipant, ...displayParticipants]
  }
  
  // IMPORTANT: Add participants from remoteStreams that are not in the participants list
  // This ensures that all participants with active streams are displayed
  // This can happen when a participant joins via WebSocket before being added to the API list
  const participantsFromStreams: typeof displayParticipants = []
  remoteStreams.forEach((streamData, socketId) => {
    // Check if this stream is already represented in allParticipants
    const alreadyInList = allParticipants.some(
      p => p.id === streamData.id || 
           p.name === streamData.name || 
           (p as any).socketId === socketId
    )
    
    if (!alreadyInList && streamData.name !== currentUserName) {
      // This participant has a stream but is not in the list - add them
      console.log("[Video] 🎥 Adding participant from stream who is not in list:", streamData.name, socketId)
      participantsFromStreams.push({
        id: streamData.id || socketId,
        name: streamData.name,
        camera: streamData.stream?.getVideoTracks().length > 0 || false,
        mic: streamData.stream?.getAudioTracks().length > 0 || false,
        isAdmin: false,
        isCurrentUser: false,
        socketId: socketId,
      })
    }
  })
  
  // Combine all participants: API participants + participants from streams
  const finalParticipants = [...allParticipants, ...participantsFromStreams]
  
  console.log("[Video] 📊 Final participants count:", finalParticipants.length, "Remote streams:", remoteStreams.size)
  console.log("[Video] Participants list:", finalParticipants.map(p => ({ 
    name: p.name, 
    id: p.id, 
    socketId: (p as any).socketId,
    hasStream: Array.from(remoteStreams.values()).some(rs => 
      rs.id === p.id || 
      rs.name === p.name || 
      (p as any).socketId && remoteStreams.has((p as any).socketId)
    ) 
  })))

  // Calculate optimal grid layout based on number of participants
  const getGridCols = (count: number) => {
    if (count === 1) return "grid-cols-1"
    if (count === 2) return "grid-cols-2"
    if (count === 3) return "grid-cols-3"
    if (count === 4) return "grid-cols-2" // 2x2 grid
    if (count === 5) return "grid-cols-3" // 3 columns, will have 2 rows (3+2)
    if (count === 6) return "grid-cols-3" // 2x3 grid
    if (count <= 9) return "grid-cols-3" // 3x3 grid
    if (count <= 12) return "grid-cols-4" // 3x4 grid
    if (count <= 16) return "grid-cols-4" // 4x4 grid
    if (count <= 20) return "grid-cols-5" // 4x5 grid
    if (count <= 25) return "grid-cols-5" // 5x5 grid
    return "grid-cols-5"
  }

  // Get column span for empty state
  const getColSpan = (colsClass: string) => {
    if (colsClass.includes('1')) return 'col-span-1'
    if (colsClass.includes('2')) return 'col-span-2'
    if (colsClass.includes('3')) return 'col-span-3'
    if (colsClass.includes('4')) return 'col-span-4'
    if (colsClass.includes('5')) return 'col-span-5'
    return 'col-span-3'
  }

  const handleMuteParticipant = (id: string | number) => {
    console.log("Mute participant:", id)
  }

  const handleDisableCamera = (id: string | number) => {
    console.log("Disable camera:", id)
  }

  const handleKickParticipant = (id: string | number) => {
    console.log("Kick participant:", id)
  }

  // Get grid columns class
  const gridColsClass = getGridCols(finalParticipants.length)

  return (
    <div className="h-full w-full flex flex-col min-h-0 overflow-hidden">
      {/* Toolbar */}
      <div className="mb-4 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-4">
          <div className="flex gap-2">
            <Button variant={layout === "grid" ? "default" : "outline"} size="sm" onClick={() => setLayout("grid")}>
              <Grid3x3 className="h-4 w-4 mr-2" />
              Grille
            </Button>
            <Button variant={layout === "speaker" ? "default" : "outline"} size="sm" onClick={() => setLayout("speaker")}>
              <Monitor className="h-4 w-4 mr-2" />
              Présentateur
            </Button>
          </div>
          <div className="text-sm text-muted-foreground">
            {allParticipants.length} {allParticipants.length === 1 ? "participant" : "participants"}
          </div>
        </div>

        <Button 
          variant={isScreenSharing ? "destructive" : "default"} 
          size="sm" 
          className={isScreenSharing ? "bg-red-600 hover:bg-red-700" : "bg-green-600 hover:bg-green-700"}
          onClick={isScreenSharing ? onStopScreenShare : onStartScreenShare}
        >
          <Monitor className="h-4 w-4 mr-2" />
          {isScreenSharing ? "Arrêter le partage" : "Partager l'écran"}
        </Button>
      </div>

      {/* Camera Error Message */}
      {cameraError && (
        <div className="mb-4 p-3 bg-destructive/10 border border-destructive/20 rounded-lg text-destructive text-sm">
          <p>{cameraError}</p>
          <p className="text-xs mt-1">Vérifiez les permissions de votre navigateur pour la caméra et le micro</p>
        </div>
      )}

      {/* Video Grid */}
      {layout === "speaker" && finalParticipants.length >= 1 ? (
        // Speaker view: large main video + small thumbnails
        <div className="flex-1 flex gap-4 h-full w-full min-h-0 overflow-hidden">
          {/* Main speaker video or screen share */}
          <div className="flex-1 relative bg-gray-800 rounded-lg overflow-hidden shadow-lg border border-gray-700 min-w-0 min-h-0 flex items-center justify-center" style={{ height: '100%' }}>
            {/* Screen Share Display - Priority in speaker mode */}
            {(isScreenSharing && localScreenShareStream) || screenShareStreams.size > 0 ? (
              <div className="w-full h-full relative">
                {isScreenSharing && localScreenShareStream ? (
                  <video
                    ref={(el) => {
                      if (el && localScreenShareStream) {
                        if (el.srcObject !== localScreenShareStream) {
                          el.srcObject = localScreenShareStream
                          el.play().catch(err => {
                          })
                        }
                      }
                    }}
                    autoPlay
                    playsInline
                    muted={true}
                    className="w-full h-full object-contain"
                    style={{ maxHeight: '100%', maxWidth: '100%' }}
                  />
                ) : screenShareStreams.size > 0 ? (
                  Array.from(screenShareStreams.entries()).map(([socketId, screenShareData]) => (
                    <div key={socketId} className="relative w-full h-full">
                      <video
                        ref={(el) => {
                          if (el && screenShareData.stream) {
                            if (el.srcObject !== screenShareData.stream) {
                              el.srcObject = screenShareData.stream
                              el.play().catch(err => {
                              })
                            }
                          }
                        }}
                        autoPlay
                        playsInline
                        muted={false}
                        className="w-full h-full object-contain"
                        style={{ maxHeight: '100%', maxWidth: '100%' }}
                      />
                      <div className="absolute bottom-4 left-4 bg-black/70 text-white px-3 py-2 rounded-lg">
                        <span className="text-sm font-medium">{screenShareData.name} partage son écran</span>
                      </div>
                    </div>
                  ))[0]
                ) : null}
                {/* Screen share indicator overlay */}
                <div className="absolute top-4 left-4 bg-green-600 text-white px-3 py-2 rounded-lg">
                  <span className="text-sm font-medium flex items-center gap-2">
                    <Monitor className="h-4 w-4" />
                    {isScreenSharing ? "Vous partagez votre écran" : "Partage d'écran actif"}
                  </span>
                </div>
              </div>
            ) : finalParticipants[0] && (() => {
              // Zoom-like: Use speaking participant as main, or first participant if no one is speaking
              const mainParticipant = speakingParticipant 
                ? finalParticipants.find(p => p.name === speakingParticipant) || finalParticipants[0]
                : finalParticipants[0]
              
              // Try to find stream for main participant - PRIORITIZE socketId
              let mainRemoteStream: { stream: MediaStream; name: string; id: string } | undefined
              let mainRemoteSocketId: string | null = null
              
              // Priority 1: socketId
              if ((mainParticipant as any).socketId) {
                const socketId = (mainParticipant as any).socketId
                const streamData = remoteStreams.get(socketId)
                if (streamData) {
                  mainRemoteStream = streamData
                  mainRemoteSocketId = socketId
                }
              }
              
              // Priority 2: by ID
              if (!mainRemoteStream) {
                for (const [socketId, streamData] of remoteStreams.entries()) {
                  if (streamData.id === mainParticipant.id) {
                    mainRemoteStream = streamData
                    mainRemoteSocketId = socketId
                    break
                  }
                }
              }
              
              // Priority 3: by name
              if (!mainRemoteStream) {
                for (const [socketId, streamData] of remoteStreams.entries()) {
                  if (streamData.name === mainParticipant.name) {
                    mainRemoteStream = streamData
                    mainRemoteSocketId = socketId
                    break
                  }
                }
              }
              
              const remoteStream = mainRemoteStream
              const remoteSocketId = mainRemoteSocketId
              
              // Get audio level for visual indicator
              const participantAudioLevel = mainParticipant.id === "current" || mainParticipant.name === currentUserName
                ? audioLevel
                : remoteSocketId 
                  ? remoteAudioLevels.current.get(remoteSocketId) || 0
                  : 0

              return (
                <>
                  {(mainParticipant.id === "current" || mainParticipant.isCurrentUser || mainParticipant.name === currentUserName) && localStream && localStream.getVideoTracks().length > 0 ? (
                    <video
                      ref={(el) => {
                        if (el && localStream) {
                          if (el.srcObject !== localStream) {
                            el.srcObject = localStream
                            el.play().catch(err => {
                            })
                          }
                          if (videoRef.current !== el) {
                            (videoRef as any).current = el
                          }
                        }
                      }}
                      autoPlay
                      playsInline
                      muted={true}
                      className="w-full h-full max-w-full max-h-full object-contain bg-gray-900"
                      style={{ maxHeight: '100%', maxWidth: '100%' }}
                    />
                  ) : remoteStream && remoteSocketId && remoteStream.stream && remoteStream.stream.getVideoTracks().length > 0 ? (
                    <video
                      key={`main-video-${remoteSocketId}-${remoteStream.stream.id}`}
                      ref={(el) => {
                        if (el && remoteSocketId) {
                          remoteVideoRefs.current.set(remoteSocketId, el)
                          // Immediately attach stream if available
                          const streamData = remoteStreams.get(remoteSocketId)
                          if (streamData?.stream) {
                            const videoTrack = streamData.stream.getVideoTracks()[0]
                            if (videoTrack) {
                              if (el.srcObject !== streamData.stream) {
                                console.log("[Video] 📹 Setting srcObject for main video:", streamData.name)
                                el.srcObject = streamData.stream
                                setTimeout(() => {
                                  el.play().catch(err => {
                                  })
                                }, 100)
                              } else if (el.paused) {
                                el.play().catch(err => {
                                })
                              }
                              // Ensure track is enabled
                              if (!videoTrack.enabled) {
                                videoTrack.enabled = true
                              }
                            }
                          }
                        }
                      }}
                      autoPlay
                      playsInline
                      muted={false}
                      className="w-full h-full object-contain bg-gray-900"
                      onCanPlay={() => {
                        console.log("[Video] ✅ Main video can play")
                      }}
                    />
                  ) : mainParticipant.camera ? (
                    <div className="w-full h-full bg-gradient-to-br from-indigo-900 via-purple-900 to-pink-900 flex items-center justify-center">
                      <span className="text-8xl text-white font-bold">
                        {mainParticipant.name.split(" ").filter((n) => n.length > 0).map((n) => n[0]).join("").toUpperCase().slice(0, 2) || "U"}
                      </span>
                    </div>
                  ) : (
                    <div className="w-full h-full bg-gray-900 flex items-center justify-center">
                      <VideoOff className="h-24 w-24 text-gray-600" />
                    </div>
                  )}
                  {/* Overlay Info - Zoom-like style */}
                  <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 via-black/70 to-transparent p-6 pb-8" style={{ zIndex: 10 }}>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <span className="text-xl font-semibold text-white">{mainParticipant.name}</span>
                        {mainParticipant.isAdmin && (
                          <span className="px-2 py-1 bg-blue-600 text-white text-xs font-medium rounded">Organisateur</span>
                        )}
                        {speakingParticipant === mainParticipant.name && participantAudioLevel > 0.15 && (
                          <span className="px-2 py-1 bg-green-600 text-white text-xs font-medium rounded animate-pulse">
                            Parle
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {mainParticipant.mic ? (
                          <div className={`p-2 rounded-full transition-all ${participantAudioLevel > 0.15 ? "bg-green-500 animate-pulse scale-110" : "bg-green-600"}`}>
                            <Mic className="h-5 w-5 text-white" />
                          </div>
                        ) : (
                          <div className="p-2 bg-red-600 rounded-full">
                            <MicOff className="h-5 w-5 text-white" />
                          </div>
                        )}
                        {!mainParticipant.camera && (
                          <div className="p-2 bg-gray-700 rounded-full">
                            <VideoOff className="h-5 w-5 text-white" />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              )
            })()}
          </div>

          {/* Thumbnails sidebar - Zoom-like: exclude main participant from thumbnails */}
          {finalParticipants.length > 1 && (() => {
            // Calculate main participant for thumbnails (same logic as above)
            const mainParticipantForThumbnails = speakingParticipant 
              ? finalParticipants.find(p => p.name === speakingParticipant) || finalParticipants[0]
              : finalParticipants[0]
            
            return (
            <div className="w-80 flex flex-col gap-3 overflow-y-auto pr-2 flex-shrink-0">
              {finalParticipants.filter(p => p.name !== mainParticipantForThumbnails.name && p.id !== mainParticipantForThumbnails.id).map((participant) => {
              // Find stream for this participant - PRIORITIZE socketId
              let participantRemoteStream: { stream: MediaStream; name: string; id: string } | undefined
              let participantRemoteSocketId: string | null = null
              
              // Priority 1: socketId
              if ((participant as any).socketId) {
                const socketId = (participant as any).socketId
                const streamData = remoteStreams.get(socketId)
                if (streamData) {
                  participantRemoteStream = streamData
                  participantRemoteSocketId = socketId
                }
              }
              
              // Priority 2: by ID
              if (!participantRemoteStream) {
                for (const [socketId, streamData] of remoteStreams.entries()) {
                  if (streamData.id === participant.id) {
                    participantRemoteStream = streamData
                    participantRemoteSocketId = socketId
                    break
                  }
                }
              }
              
              // Priority 3: by name
              if (!participantRemoteStream) {
                for (const [socketId, streamData] of remoteStreams.entries()) {
                  if (streamData.name === participant.name) {
                    participantRemoteStream = streamData
                    participantRemoteSocketId = socketId
                    break
                  }
                }
              }
              
              const remoteStream = participantRemoteStream
              const remoteSocketId = participantRemoteSocketId

              return (
                <div
                  key={participant.id}
                  className="relative aspect-video bg-gray-800 rounded-lg overflow-hidden shadow-lg border border-gray-700 hover:border-blue-500 transition-colors cursor-pointer"
                >
                  {(participant.id === "current" || participant.isCurrentUser || participant.name === currentUserName) && localStream && localStream.getVideoTracks().length > 0 ? (
                    <video
                      ref={(el) => {
                        if (el && localStream) {
                          const videoTrack = localStream.getVideoTracks()[0]
                          if (el.srcObject !== localStream) {
                            el.srcObject = localStream
                            el.play().catch(err => {
                            })
                          }
                          if (videoRef.current !== el) {
                            (videoRef as any).current = el
                          }
                        }
                      }}
                      autoPlay
                      playsInline
                      muted={true}
                      className="w-full h-full object-cover bg-gray-900"
                    />
                  ) : remoteStream && remoteSocketId && remoteStream.stream && remoteStream.stream.getVideoTracks().length > 0 ? (
                    <video
                      ref={(el) => {
                        if (el && remoteSocketId) {
                          remoteVideoRefs.current.set(remoteSocketId, el)
                          // Immediately attach stream if available
                          const streamData = remoteStreams.get(remoteSocketId)
                          if (streamData?.stream) {
                            const videoTrack = streamData.stream.getVideoTracks()[0]
                            if (videoTrack && el.srcObject !== streamData.stream) {
                              el.srcObject = streamData.stream
                              el.play().catch(err => {
                              })
                            }
                          }
                        }
                      }}
                      autoPlay
                      playsInline
                      muted={false}
                      className="w-full h-full object-cover bg-gray-900"
                    />
                  ) : participant.camera ? (
                    <div className="w-full h-full bg-gradient-to-br from-indigo-900 via-purple-900 to-pink-900 flex items-center justify-center">
                      <span className="text-2xl text-white font-bold">
                        {participant.name.split(" ").filter((n) => n.length > 0).map((n) => n[0]).join("").toUpperCase().slice(0, 2) || "U"}
                      </span>
                    </div>
                  ) : (
                    <div className="w-full h-full bg-gray-900 flex items-center justify-center">
                      <VideoOff className="h-8 w-8 text-gray-600" />
                    </div>
                  )}
                  <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-white truncate">{participant.name}</span>
                      <div className="flex items-center gap-1">
                        {participant.mic ? (
                          <div className={`p-0.5 rounded ${remoteAudioLevels.current.get(participant.socketId || "") > 0.15 ? "bg-green-500 animate-pulse" : ""}`}>
                            <Mic className="h-3 w-3 text-green-500" />
                          </div>
                        ) : (
                          <MicOff className="h-3 w-3 text-red-500" />
                        )}
                        {!participant.camera && (
                          <VideoOff className="h-3 w-3 text-gray-400" />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
            </div>
            )
          })()}
        </div>
      ) : (
        // Grid view: Zoom-like adaptive grid layout with scroll
        <div className={`flex-1 grid ${gridColsClass} gap-3 min-h-0 overflow-y-auto overflow-x-hidden p-4 w-full`} style={{ gridAutoRows: 'minmax(180px, 1fr)' }}>
          {finalParticipants.length === 0 ? (
            <div className={`${getColSpan(gridColsClass)} flex items-center justify-center`}>
              <div className="text-center space-y-4">
                <VideoOff className="h-16 w-16 text-muted-foreground mx-auto" />
                <p className="text-muted-foreground">Aucun participant pour le moment</p>
                <p className="text-sm text-muted-foreground">Invitez des personnes à rejoindre la réunion</p>
              </div>
            </div>
          ) : (
          finalParticipants
            .map((participant) => {
            // Check if this participant has a remote stream - PRIORITIZE socketId (most reliable)
            // Try to find stream by matching participant socketId first, then ID, then name
            let remoteStream: { stream: MediaStream; name: string; id: string } | undefined
            let remoteSocketId: string | null = null
            
            // PRIORITY 1: Try to find by socketId (most reliable for WebRTC)
            if ((participant as any).socketId) {
              const socketId = (participant as any).socketId
              const streamData = remoteStreams.get(socketId)
              if (streamData) {
                remoteStream = streamData
                remoteSocketId = socketId
                console.log("[Video] Grid ✅ Matched stream by socketId (priority):", participant.name, socketId, "hasVideo:", streamData.stream?.getVideoTracks().length > 0)
              }
            }
            
            // PRIORITY 2: Try to find by participant ID
            if (!remoteStream) {
              for (const [socketId, streamData] of remoteStreams.entries()) {
                if (streamData.id === participant.id && participant.id !== "current") {
                  remoteStream = streamData
                  remoteSocketId = socketId
                  console.log("[Video] Grid ✅ Matched stream by ID:", participant.name, participant.id, socketId, "hasVideo:", streamData.stream?.getVideoTracks().length > 0)
                  break
                }
              }
            }
            
            // PRIORITY 3: Try to find by name (case-insensitive) - least reliable
            if (!remoteStream) {
              for (const [socketId, streamData] of remoteStreams.entries()) {
                if (streamData.name.toLowerCase() === participant.name.toLowerCase() && 
                    participant.id !== "current" && 
                    participant.name !== currentUserName) {
                  remoteStream = streamData
                  remoteSocketId = socketId
                  console.log("[Video] Grid ✅ Matched stream by name:", participant.name, socketId, "hasVideo:", streamData.stream?.getVideoTracks().length > 0)
                  break
                }
              }
            }
            
            // Log if no stream found (this is OK if participant hasn't connected yet)
            if (!remoteStream && participant.name !== currentUserName) {
              console.log("[Video] Grid ⚠️  No stream found for participant:", participant.name, participant.id, "socketId:", (participant as any).socketId, "Available streams:", Array.from(remoteStreams.entries()).map(([sid, rs]) => ({ socketId: sid, name: rs.name, id: rs.id })))
            }
            
            const isCurrentUser = participant.id === "current" || participant.isCurrentUser || participant.name === currentUserName
            const hasLocalStream = isCurrentUser && localStream && localStream.getVideoTracks().length > 0
            const shouldShowVideo = isCurrentUser && hasLocalStream
            
            return (
            <div
              key={participant.id}
              className="relative bg-gray-800 rounded-lg overflow-hidden shadow-lg border-2 border-gray-700 group aspect-video w-full hover:border-blue-500 transition-all"
              style={{ minHeight: '180px' }}
            >
              {shouldShowVideo ? (
                // Show actual video stream for current user
                <video
                  ref={(el) => {
                    if (el) {
                      if (localStream) {
                        const videoTrack = localStream.getVideoTracks()[0]
                        if (el.srcObject !== localStream) {
                          el.srcObject = localStream
                          el.play().catch(err => {
                          })
                        }
                        if (videoTrack && videoTrack.enabled !== isCameraOn) {
                          videoTrack.enabled = isCameraOn
                        }
                      }
                      
                      if (videoRef.current !== el) {
                        (videoRef as any).current = el
                      }
                    }
                  }}
                  autoPlay
                  playsInline
                  muted={true}
                  className="w-full h-full object-cover bg-gray-900"
                  style={{ backgroundColor: '#000' }}
                />
                  ) : remoteStream && remoteSocketId && remoteStream.stream && remoteStream.stream.getVideoTracks().length > 0 ? (
                    // Show remote video stream for other participants
                    <video
                      key={`video-${remoteSocketId}-${participant.id}-${remoteStream?.stream?.id || 'no-stream'}`} // Force re-render when stream changes
                      ref={(el) => {
                        if (el && remoteSocketId) {
                          console.log("[Video] 🎥 Setting up video element for remote stream:", participant.name, remoteSocketId)
                          remoteVideoRefs.current.set(remoteSocketId, el)
                          // Immediately attach stream if available
                          const streamData = remoteStreams.get(remoteSocketId)
                          if (streamData?.stream) {
                            const videoTrack = streamData.stream.getVideoTracks()[0]
                            if (videoTrack) {
                              console.log("[Video] ✅ Attaching stream to element immediately:", participant.name, "track enabled:", videoTrack.enabled, "stream active:", streamData.stream.active, "readyState:", videoTrack.readyState)
                              if (el.srcObject !== streamData.stream) {
                                console.log("[Video] 📹 Setting srcObject for:", participant.name)
                                el.srcObject = streamData.stream
                                // Force play with a small delay to ensure element is ready
                                setTimeout(() => {
                                  el.play().catch(err => {
                                  })
                                }, 100)
                              } else {
                                // Stream already attached, ensure it's playing
                                if (el.paused) {
                                  console.log("[Video] ⏯️  Stream attached but paused, playing:", participant.name)
                                  el.play().catch(err => {
                                  })
                                } else {
                                  console.log("[Video] ✅ Video is playing for:", participant.name)
                                }
                              }
                              
                              // Ensure track is enabled
                              if (!videoTrack.enabled) {
                                console.log("[Video] ⚠️  Video track is disabled for:", participant.name, "- enabling it")
                                videoTrack.enabled = true
                              }
                              
                              // Ensure track is not muted
                              if (videoTrack.muted) {
                                console.log("[Video] ⚠️  Video track is muted for:", participant.name, "- unmuting it")
                                videoTrack.muted = false
                              }
                            } else {
                              console.warn("[Video] ⚠️  No video track in stream for:", participant.name, "stream tracks:", streamData.stream.getTracks().map(t => ({ kind: t.kind, enabled: t.enabled, readyState: t.readyState })))
                            }
                          } else {
                            console.warn("[Video] ⚠️  No stream data found for socketId:", remoteSocketId, "participant:", participant.name, "Available streams:", Array.from(remoteStreams.keys()))
                          }
                        } else if (!el && remoteSocketId) {
                          console.log("[Video] 🗑️  Removing video element ref for:", remoteSocketId)
                          remoteVideoRefs.current.delete(remoteSocketId)
                        }
                      }}
                      autoPlay
                      playsInline
                      muted={false}
                      className="w-full h-full object-cover bg-gray-900"
                      onLoadedMetadata={() => {
                        console.log("[Video] ✅ Metadata loaded for remote video:", participant.name)
                      }}
                      onPlay={() => {
                        console.log("[Video] ▶️  Remote video started playing:", participant.name)
                      }}
                      onPause={() => {
                        console.warn("[Video] ⏸️  Remote video paused for:", participant.name)
                      }}
                      onError={(e) => {
                      }}
                      onCanPlay={() => {
                        console.log("[Video] ✅ Can play remote video:", participant.name)
                      }}
                    />
              ) : participant.camera ? (
                // Show placeholder while waiting for stream
                <div className="w-full h-full bg-gradient-to-br from-indigo-900 via-purple-900 to-pink-900 flex items-center justify-center">
                  <span className="text-5xl text-white font-bold">
                    {participant.name
                      .split(" ")
                      .filter((n) => n.length > 0)
                      .map((n) => n[0])
                      .join("")
                      .toUpperCase()
                      .slice(0, 2) || "U"}
                  </span>
                </div>
              ) : (
                <div className="w-full h-full bg-gray-900 flex items-center justify-center">
                  <VideoOff className="h-12 w-12 text-gray-600" />
                </div>
              )}

            {/* Overlay Info */}
            <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 to-transparent p-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-white">{participant.name}</span>
                  {participant.isAdmin && (
                    <Badge variant="secondary" className="text-xs bg-blue-600 text-white">
                      Admin
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {participant.mic ? (
                    <div className="flex items-center gap-1">
                      <div className={`p-1 rounded-full ${participant.id === "current" && audioLevel > 0.1 ? "bg-green-500 animate-pulse" : "bg-green-600"}`}>
                        <Mic className="h-3 w-3 text-white" />
                      </div>
                      {participant.id === "current" && isMicOn && (
                        <div className="flex items-center gap-0.5 h-2">
                          <div 
                            className={`w-0.5 bg-green-500 rounded transition-all ${audioLevel > 0.1 ? "h-2" : "h-1"}`}
                            style={{ opacity: audioLevel > 0.1 ? 1 : 0.5 }}
                          />
                          <div 
                            className={`w-0.5 bg-green-500 rounded transition-all ${audioLevel > 0.3 ? "h-3" : "h-1"}`}
                            style={{ opacity: audioLevel > 0.3 ? 1 : 0.5 }}
                          />
                          <div 
                            className={`w-0.5 bg-green-500 rounded transition-all ${audioLevel > 0.5 ? "h-4" : "h-1"}`}
                            style={{ opacity: audioLevel > 0.5 ? 1 : 0.5 }}
                          />
                          <div 
                            className={`w-0.5 bg-green-500 rounded transition-all ${audioLevel > 0.7 ? "h-3" : "h-1"}`}
                            style={{ opacity: audioLevel > 0.7 ? 1 : 0.5 }}
                          />
                          <div 
                            className={`w-0.5 bg-green-500 rounded transition-all ${audioLevel > 0.9 ? "h-2" : "h-1"}`}
                            style={{ opacity: audioLevel > 0.9 ? 1 : 0.5 }}
                          />
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-1 bg-red-600 rounded-full">
                      <MicOff className="h-3 w-3 text-white" />
                    </div>
                  )}
                  {!participant.camera && (
                    <div className="p-1 bg-red-600 rounded-full">
                      <VideoOff className="h-3 w-3 text-white" />
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Admin Actions - Only show if current user is host */}
            {(() => {
              const currentUser = finalParticipants.find(p => p.name === currentUserName || p.isCurrentUser)
              const isCurrentUserHost = currentUser?.isAdmin || false
              const isTargetParticipant = participant.name === currentUserName || participant.isCurrentUser
              
              return isCurrentUserHost && !isTargetParticipant && (
                <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="secondary" size="icon" className="h-8 w-8 bg-black/50 hover:bg-black/70">
                        <MoreVertical className="h-4 w-4 text-white" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => handleMuteParticipant(participant.id)}>
                        <MicOff className="h-4 w-4 mr-2" />
                        Mute micro
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handleDisableCamera(participant.id)}>
                        <VideoOff className="h-4 w-4 mr-2" />
                        Désactiver caméra
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handleKickParticipant(participant.id)} className="text-red-600">
                        <UserX className="h-4 w-4 mr-2" />
                        Exclure
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              )
            })()}
          </div>
            )
          })
        )}
        </div>
      )}
    </div>
  )
}
