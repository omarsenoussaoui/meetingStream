/**
 * WebRTC client for peer-to-peer video/audio communication
 * Optimized for high-performance video transmission
 */
import { io, Socket } from "socket.io-client"

/**
 * PeerConnection interface
 * socketId is used as the primary key in the peerConnections Map
 */
export interface PeerConnection {
  peerConnection: RTCPeerConnection
  socketId: string // Primary unique identifier - used as Map key
  stream?: MediaStream
  // Performance monitoring
  qualityStats?: {
    lastUpdate: number
    videoBytesReceived: number
    audioBytesReceived: number
    packetsLost: number
  }
}

interface VideoConstraints {
  width?: { ideal?: number; max?: number }
  height?: { ideal?: number; max?: number }
  frameRate?: { ideal?: number; max?: number }
  aspectRatio?: number
}

/**
 * Enterprise-grade WebRTC Client with advanced optimizations
 */
export class WebRTCClient {
  private socket: Socket | null = null
  private localStream: MediaStream | null = null
  private screenShareStream: MediaStream | null = null
  // Peer connections mapped by socketId (socketId is the primary key)
  private peerConnections: Map<string, PeerConnection> = new Map()
  // Screen share connections mapped by socketId (socketId is the primary key)
  private screenShareConnections: Map<string, RTCPeerConnection> = new Map()
  private meetingId: string | null = null
  private participantId: string | null = null
  private participantName: string | null = null
  private isScreenSharing: boolean = false
  private onRemoteStream?: (socketId: string, stream: MediaStream) => void
  private onScreenShareStream?: (socketId: string, stream: MediaStream) => void
  private onScreenShareStarted?: (socketId: string, name: string, id: string) => void
  private onScreenShareStopped?: (socketId: string) => void
  private onParticipantJoined?: (socketId: string, name: string, id: string) => void
  private onParticipantLeft?: (socketId: string) => void
  
  // Optimisation: Flags pour éviter les nettoyages multiples et les conditions de course
  private cleaningConnections: Set<string> = new Set()
  private connectionTimeouts: Map<string, NodeJS.Timeout> = new Map()
  private isLeavingRoom: boolean = false
  
  // Performance optimization settings
  private readonly optimalVideoConstraints: VideoConstraints = {
    width: { ideal: 1280, max: 1920 },
    height: { ideal: 720, max: 1080 },
    frameRate: { ideal: 30, max: 60 },
  }
  
  // ICE candidate buffer to avoid race conditions
  private iceCandidateBuffers: Map<string, RTCIceCandidateInit[]> = new Map()
  
  // Performance monitoring intervals
  private statsMonitoringIntervals: Map<string, NodeJS.Timeout> = new Map()
  
  // Adaptive quality thresholds
  private readonly QUALITY_MONITORING_INTERVAL = 5000 // 5 seconds
  private readonly HIGH_PACKET_LOSS_THRESHOLD = 0.1 // 10% packet loss
  private readonly MEDIUM_PACKET_LOSS_THRESHOLD = 0.05 // 5% packet loss

  constructor() {
    // Get WebSocket URL (supports local network access and internet access)
    let wsUrl: string | null = null
    if (typeof window !== "undefined") {
      wsUrl = (window as any).__WEBSOCKET_URL__ || null
      
      if (!wsUrl) {
        const storedUrl = localStorage.getItem("websocket_url")
        wsUrl = storedUrl
      }
      
      if (!wsUrl) {
        const storedIP = localStorage.getItem("local_ip")
        if (storedIP) {
          wsUrl = `https://${storedIP}:8000`
          localStorage.setItem("websocket_url", wsUrl)
          ;(window as any).__WEBSOCKET_URL__ = wsUrl
        } else {
          const currentHost = typeof window !== "undefined" ? window.location.hostname : null
          if (currentHost && currentHost !== "localhost" && currentHost !== "127.0.0.1") {
            wsUrl = `https://${currentHost}:8000`
            localStorage.setItem("websocket_url", wsUrl)
            ;(window as any).__WEBSOCKET_URL__ = wsUrl
          } else {
            wsUrl = "https://mahdios.ddns.net:8000"
          }
        }
      } else {
        if (wsUrl.includes(":8001")) {
          wsUrl = wsUrl.replace(":8001", ":8000")
          localStorage.setItem("websocket_url", wsUrl)
          ;(window as any).__WEBSOCKET_URL__ = wsUrl
        }
      }
    } else {
      wsUrl = "https://mahdios.ddns.net:8000"
    }
    
    if (!wsUrl) {
      wsUrl = "https://mahdios.ddns.net:8000"
    }
    
    console.log("[WebRTC] Connecting to WebSocket server:", wsUrl)
    
    // Initialize socket connection with optimized configuration
    this.socket = io(wsUrl, {
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      reconnectionAttempts: 10,
      timeout: 10000,
      forceNew: false,
      // Performance optimization
      upgrade: true,
      rememberUpgrade: true,
    })

    this.setupSocketListeners()
  }

  /**
   * Create optimized RTCPeerConnection configuration
   */
  private getOptimizedRTCConfiguration(): RTCConfiguration {
    return {
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
      ],
      // Performance optimizations
      iceCandidatePoolSize: 10, // Pre-gather ICE candidates for faster connection
      iceTransportPolicy: "all", // Use both relay and direct connections
      bundlePolicy: "max-bundle", // Bundle RTP streams for efficiency
      rtcpMuxPolicy: "require", // Require RTCP multiplexing
    }
  }

  /**
   * Configure RTCRtpTransceiver for optimal video transmission
   */
  private configureVideoTransceiver(transceiver: RTCRtpTransceiver) {
    try {
      // Set direction to sendrecv for bidirectional video
      if (transceiver.direction !== "sendrecv" && transceiver.direction !== "sendonly") {
        transceiver.direction = "sendrecv"
      }

      // Configure codec preferences - prefer VP8/VP9 for better performance
      const codecs = RTCRtpReceiver.getCapabilities("video")?.codecs || []
      const preferredCodecs = codecs
        .filter(codec => 
          codec.mimeType.includes("VP8") || 
          codec.mimeType.includes("VP9") ||
          codec.mimeType.includes("H264")
        )
        .sort((a, b) => {
          // Prefer VP9 > VP8 > H264
          const priority = (mime: string) => {
            if (mime.includes("VP9")) return 0
            if (mime.includes("VP8")) return 1
            if (mime.includes("H264")) return 2
            return 3
          }
          return priority(a.mimeType) - priority(b.mimeType)
        })

      if (preferredCodecs.length > 0 && transceiver.setCodecPreferences) {
        transceiver.setCodecPreferences(preferredCodecs)
      }

      // Configure sender parameters for adaptive bitrate
      const sender = transceiver.sender
      if (sender && sender.getParameters) {
        const params = sender.getParameters()
        if (params.encodings && params.encodings.length > 0) {
          // Enable adaptive bitrate
          params.encodings.forEach(encoding => {
            encoding.scaleResolutionDownBy = undefined // Let browser decide
            encoding.maxBitrate = 2500000 // 2.5 Mbps max for HD
            // Note: adaptivePtime is not a standard property, removed for compatibility
          })
          sender.setParameters(params).catch(err => {
            console.warn("[WebRTC] Failed to set sender parameters:", err)
          })
        }
      }
    } catch (error) {
      console.warn("[WebRTC] Error configuring transceiver:", error)
    }
  }

  private setupSocketListeners() {
    if (!this.socket) return

    this.socket.on("connect", () => {
      console.log("[WebRTC] WebSocket connected, socket ID:", this.socket?.id)
    })

    this.socket.on("disconnect", (reason) => {
      if (reason === "io server disconnect") {
        console.log("[WebRTC] WebSocket disconnected by server:", reason, "(normal when leaving room)")
      } else if (reason === "io client disconnect") {
        console.log("[WebRTC] WebSocket disconnected by client:", reason, "(normal when leaving room)")
      } else if (reason === "ping timeout" || reason === "transport close") {
        console.warn("[WebRTC] WebSocket disconnected due to network issue:", reason, "(will attempt to reconnect)")
      } else {
        console.log("[WebRTC] WebSocket disconnected, reason:", reason, "(this triggers 'INFO: connection closed' on server - normal)")
      }
    })

    this.socket.on("connect_error", (error) => {
      let wsUrl = "unknown"
      try {
        const socketIo = (this.socket as any)?.io
        if (socketIo) {
          wsUrl = socketIo.uri || socketIo.opts?.transports?.[0] || "unknown"
        }
      } catch (e) {
        // Ignore errors accessing private properties
      }
      
      const isPublicIP = wsUrl.match(/https?:\/\/(\d{1,3}\.){3}\d{1,3}/) && 
                         !wsUrl.includes("192.168.") && 
                         !wsUrl.includes("10.") && 
                         !wsUrl.includes("172.") &&
                         !wsUrl.includes("127.0.0.1") &&
                         !wsUrl.includes("localhost")
      
      if (error.message && error.message.includes("timeout")) {
        if (isPublicIP) {
        }
      }
      
      if (error.message && (error.message.includes("certificate") || error.message.includes("SSL") || error.message.includes("TLS"))) {
      }
      
      if (isPublicIP) {
      }
    })

    this.socket.on("room-joined", async (data: { meetingId: string; participants: any[] }) => {
      console.log("[WebRTC] ⚡ EVENT: room-joined received from server")
      console.log("[WebRTC]   - Meeting ID:", data.meetingId)
      console.log("[WebRTC]   - Existing participants count:", data.participants?.length || 0)
      console.log("[WebRTC]   - My socketId:", this.socket?.id)
      console.log("[WebRTC]   - LocalStream available:", !!this.localStream)
      
      if (data.participants && data.participants.length > 0) {
        console.log("[WebRTC]   → Creating connections to", data.participants.length, "existing participants")
        console.log("[WebRTC]   → Participants details:", data.participants.map(p => ({ name: p.name, socketId: p.socketId })))
        // Process participants sequentially to avoid race conditions
        for (const participant of data.participants) {
          console.log("[WebRTC]     - Processing existing participant:", participant.name, "socketId:", participant.socketId)
          if (this.onParticipantJoined) {
            console.log("[WebRTC]       → Triggering onParticipantJoined callback for existing participant")
            this.onParticipantJoined(participant.socketId, participant.name, participant.id)
          }
          console.log("[WebRTC]       → About to create peer connection to:", participant.socketId)
          // I am the NEW user joining, so I create the offer to existing participants
          await this.createPeerConnection(participant.socketId, participant.name, participant.id, true)
          console.log("[WebRTC]       ✅ Peer connection created for:", participant.socketId)
        }
        console.log("[WebRTC]   ✅ Finished creating connections to existing participants")
        console.log("[WebRTC]   📊 Total peer connections now:", this.peerConnections.size)
        
        // Notify that participants list has been updated from room-joined
        if (this.onParticipantsListUpdated) {
          console.log("[WebRTC]   → Triggering onParticipantsListUpdated callback (room-joined)")
          setTimeout(() => {
            if (this.onParticipantsListUpdated) {
              this.onParticipantsListUpdated()
            }
          }, 500) // Small delay to ensure peer connections are established
        }
      } else {
        console.log("[WebRTC]   ℹ️  No existing participants, this is the first participant in the room")
      }
      
      // After receiving room-joined, announce our presence to the room
      // This ensures all participants are aware of each other
      // Use a small delay to ensure room-joined processing is complete
      if (this.meetingId && this.socket?.connected) {
        console.log("[WebRTC] 📢 Scheduling presence announcement to room")
        setTimeout(() => {
          if (this.meetingId && this.socket?.connected) {
            console.log("[WebRTC] 📢 Announcing presence to room")
            try {
              this.socket.emit("announce-presence", {
                meetingId: this.meetingId
              })
              console.log("[WebRTC] ✅ Presence announcement sent")
            } catch (error) {
            }
          }
        }, 500) // Small delay to ensure room-joined processing is complete
      }
    })

    // Handle response to presence announcement - receive list of all participants
    this.socket.on("participants-present", async (data: { meetingId: string; participants: any[] }) => {
      console.log("[WebRTC] ⚡ EVENT: participants-present received")
      console.log("[WebRTC]   - Meeting ID:", data.meetingId)
      console.log("[WebRTC]   - Participants present:", data.participants?.length || 0)
      
      if (data.participants && data.participants.length > 0) {
        console.log("[WebRTC]   → Processing", data.participants.length, "present participants")
        console.log("[WebRTC]   → Participant details:", data.participants.map(p => ({ name: p.name, socketId: p.socketId })))
        for (const participant of data.participants) {
          console.log("[WebRTC]     - Checking participant:", participant.name, participant.socketId)
          // Check if we already have a connection to this participant
          if (!this.peerConnections.has(participant.socketId)) {
            console.log("[WebRTC]     - ❌ No connection exists, creating peer connection to:", participant.name, participant.socketId)
            if (this.onParticipantJoined) {
              console.log("[WebRTC]       → Triggering onParticipantJoined callback")
              this.onParticipantJoined(participant.socketId, participant.name, participant.id)
            }
            // I am the NEW user, so I create the offer to existing participants
            await this.createPeerConnection(participant.socketId, participant.name, participant.id, true)
            console.log("[WebRTC]     - ✅ Peer connection created for:", participant.socketId)
          } else {
            console.log("[WebRTC]     - ✅ Connection already exists for:", participant.socketId)
            // Still trigger callback to ensure UI is updated
            if (this.onParticipantJoined) {
              console.log("[WebRTC]       → Triggering onParticipantJoined callback to update UI")
              this.onParticipantJoined(participant.socketId, participant.name, participant.id)
            }
          }
        }
        console.log("[WebRTC]   ✅ Finished processing present participants")
        console.log("[WebRTC]   📊 Total peer connections now:", this.peerConnections.size)
      } else {
        console.log("[WebRTC]   ℹ️  No participants in participants-present response (room might be empty or this is the first participant)")
      }
    })

    // Handle individual participant presence announcement
    this.socket.on("participant-present", async (data: { socketId: string; name: string; id: string }) => {
      console.log("[WebRTC] ⚡ EVENT: participant-present received")
      console.log("[WebRTC]   - Participant:", data.name, "socketId:", data.socketId, "id:", data.id)
      
      const mySocketId = this.socket?.id
      if (data.socketId === mySocketId) {
        console.log("[WebRTC] ⚠️  Ignoring participant-present for self")
        return
      }
      
      // Check if we already have a connection
      if (!this.peerConnections.has(data.socketId)) {
        console.log("[WebRTC]   → Creating peer connection to present participant:", data.name, data.socketId)
        if (this.onParticipantJoined) {
          this.onParticipantJoined(data.socketId, data.name, data.id)
        }
        // I am the NEW user, so I create the offer to existing participants
        await this.createPeerConnection(data.socketId, data.name, data.id, true)
      } else {
        console.log("[WebRTC]   - Connection already exists, ensuring participant is in UI")
        if (this.onParticipantJoined) {
          this.onParticipantJoined(data.socketId, data.name, data.id)
        }
      }
    })

    this.socket.on("participant-joined", async (data: { socketId: string; name: string; id: string }) => {
      console.log("[WebRTC] ⚡ EVENT: participant-joined received from server")
      console.log("[WebRTC]   - New participant:", data.name, "socketId:", data.socketId, "id:", data.id)
      console.log("[WebRTC]   - My socketId:", this.socket?.id)
      
      const mySocketId = this.socket?.id
      
      if (data.socketId === mySocketId) {
        console.log("[WebRTC] ⚠️  Ignoring participant-joined for self (should not happen due to skip_sid)")
        return
      }
      
      if (this.peerConnections.has(data.socketId)) {
        console.log("[WebRTC] ⚠️  Peer connection already exists for:", data.socketId)
        if (this.onParticipantJoined) {
          console.log("[WebRTC]   → Triggering onParticipantJoined callback to update UI")
          this.onParticipantJoined(data.socketId, data.name, data.id)
        }
        return
      }
      
      if (this.onParticipantJoined) {
        console.log("[WebRTC]   → Triggering onParticipantJoined callback to add participant to UI")
        this.onParticipantJoined(data.socketId, data.name, data.id)
      }
      
      console.log("[WebRTC]   → Attempting to create peer connection to new participant:", data.name, data.socketId)
      console.log("[WebRTC]   - My socketId:", mySocketId, "Their socketId:", data.socketId)
      try {
        // I am an EXISTING user, so I wait for the new participant to send me an offer
        // The new user will create offers to all existing participants via their room-joined handler
        await this.createPeerConnection(data.socketId, data.name, data.id, false)
      } catch (error) {
      }
    })

    this.socket.on("participant-left", (data: { socketId: string }) => {
      console.log("[WebRTC] 📢 EVENT: participant-left received from server:", data.socketId)
      
      this.clearConnectionTimeout(data.socketId)
      this.iceCandidateBuffers.delete(data.socketId)
      
      if (this.onParticipantLeft) {
        console.log("[WebRTC]   → Triggering onParticipantLeft callback")
        this.onParticipantLeft(data.socketId)
      }
      
      console.log("[WebRTC]   → Cleaning up peer connection for:", data.socketId)
      this.safeRemovePeerConnection(data.socketId, "participant-left", false)
    })

    this.socket.on("offer", async (data: { offer: RTCSessionDescriptionInit; socketId: string }) => {
      await this.handleOffer(data.socketId, data.offer)
    })

    this.socket.on("answer", async (data: { answer: RTCSessionDescriptionInit; socketId: string }) => {
      await this.handleAnswer(data.socketId, data.answer)
    })

    this.socket.on("ice-candidate", async (data: { candidate: RTCIceCandidateInit; socketId: string }) => {
      await this.handleIceCandidate(data.socketId, data.candidate)
    })

    // Screen sharing events
    this.socket.on("screen-share-started", (data: { socketId: string; name: string; id: string }) => {
      console.log("Screen sharing started by:", data.name, data.socketId)
      if (this.onScreenShareStarted) {
        this.onScreenShareStarted(data.socketId, data.name, data.id)
      }
      if (data.socketId !== this.socket?.id) {
        this.createScreenShareConnection(data.socketId, data.name, data.id)
      }
    })

    this.socket.on("screen-share-stopped", (data: { socketId: string }) => {
      console.log("Screen sharing stopped by:", data.socketId)
      if (this.onScreenShareStopped) {
        this.onScreenShareStopped(data.socketId)
      }
      this.removeScreenShareConnection(data.socketId)
    })

    this.socket.on("screen-share-offer", async (data: { offer: RTCSessionDescriptionInit; socketId: string }) => {
      console.log("Received screen share offer from:", data.socketId)
      await this.handleScreenShareOffer(data.socketId, data.offer)
    })

    this.socket.on("screen-share-answer", async (data: { answer: RTCSessionDescriptionInit; socketId: string }) => {
      console.log("Received screen share answer from:", data.socketId)
      await this.handleScreenShareAnswer(data.socketId, data.answer)
    })

    this.socket.on("screen-share-ice-candidate", async (data: { candidate: RTCIceCandidateInit; socketId: string }) => {
      console.log("Received screen share ICE candidate from:", data.socketId)
      await this.handleScreenShareIceCandidate(data.socketId, data.candidate)
    })
  }

  /**
   * Join a meeting room and establish WebRTC connections with existing participants
   */
  async joinRoom(meetingId: string, participantId: string, participantName: string, localStream: MediaStream) {
    this.meetingId = meetingId
    this.participantId = participantId
    this.participantName = participantName
    this.localStream = localStream

    if (!this.socket) {
      return
    }

    if (!this.socket.connected) {
      console.log("[WebRTC] Waiting for socket connection...")
      try {
        await new Promise<void>((resolve, reject) => {
          const timeout = setTimeout(() => {
            reject(new Error("Socket connection timeout - Le serveur WebSocket ne répond pas. Vérifiez que le serveur WebSocket est démarré sur le port 8000."))
          }, 10000)
          
          if (this.socket?.connected) {
            clearTimeout(timeout)
            resolve()
            return
          }
          
          const onConnect = () => {
            clearTimeout(timeout)
            this.socket?.off("connect", onConnect)
            this.socket?.off("connect_error", onError)
            resolve()
          }
          
          const onError = (error: any) => {
            clearTimeout(timeout)
            this.socket?.off("connect", onConnect)
            this.socket?.off("connect_error", onError)
            reject(new Error(`Erreur de connexion WebSocket: ${error.message || error}`))
          }
          
          if (this.socket) {
            this.socket.on("connect", onConnect)
            this.socket.on("connect_error", onError)
          }
        })
        console.log("[WebRTC] Socket connected successfully")
      } catch (error: any) {
        throw error
      }
    }

    console.log("[WebRTC] 📤 Emitting 'join-room' event:", { meetingId, participantId, participantName, socketId: this.socket.id })
    this.socket.emit("join-room", {
      meetingId,
      participantId,
      participantName,
    })
    console.log("[WebRTC] ✅ 'join-room' event emitted, waiting for 'room-joined' response...")
  }

  async leaveRoom() {
    this.isLeavingRoom = true

    try {
      if (this.socket && this.meetingId) {
        this.socket.emit("leave-room", {
          meetingId: this.meetingId,
        })
      }
    } catch (error) {
    }

    // Clear all pending connection timeouts
    this.connectionTimeouts.forEach((timeout) => {
      clearTimeout(timeout)
    })
    this.connectionTimeouts.clear()
    this.iceCandidateBuffers.clear()
    
    // Stop all quality monitoring
    this.statsMonitoringIntervals.forEach((interval, socketId) => {
      this.stopQualityMonitoring(socketId)
    })

    // Stop local stream tracks
    if (this.localStream) {
      try {
        this.localStream.getTracks().forEach(track => {
          try {
            track.stop()
          } catch (error) {
          }
        })
      } catch (error) {
      }
      this.localStream = null
    }

    // Stop screen share stream
    if (this.screenShareStream) {
      try {
        this.screenShareStream.getTracks().forEach(track => {
          try {
            track.stop()
          } catch (error) {
          }
        })
      } catch (error) {
      }
      this.screenShareStream = null
    }

    // Close all peer connections efficiently
    const socketIds = Array.from(this.peerConnections.keys())
    socketIds.forEach(socketId => {
      try {
        this.safeRemovePeerConnection(socketId, "leave-room", false)
      } catch (error) {
      }
    })
    this.peerConnections.clear()
    this.cleaningConnections.clear()

    // Close all screen share connections
    this.screenShareConnections.forEach((pc) => {
      try {
        if (pc.connectionState !== 'closed') {
          pc.close()
        }
      } catch (error) {
      }
    })
    this.screenShareConnections.clear()

    this.meetingId = null
    this.participantId = null
    this.participantName = null
    
    this.isLeavingRoom = false
  }

  /**
   * Create optimized peer connection with advanced configuration
   * @param socketId - The socket ID of the remote participant
   * @param name - The name of the remote participant
   * @param id - The ID of the remote participant
   * @param shouldCreateOffer - Whether this client should create and send the offer.
   *                            TRUE when: I am joining a room and connecting to existing participants (room-joined)
   *                            FALSE when: Someone new joins and I'm already in the room (participant-joined)
   *                            This ensures the NEW user always initiates the WebRTC connection to existing users.
   */
  private async createPeerConnection(socketId: string, name: string, id: string, shouldCreateOffer: boolean = true) {
    const mySocketId = this.socket?.id
    console.log("[WebRTC] 🔗 createPeerConnection called for:", name, "socketId:", socketId, "mySocketId:", mySocketId, "shouldCreateOffer:", shouldCreateOffer)

    if (socketId === mySocketId) {
      console.log("[WebRTC] ⚠️  Skipping connection to self:", socketId)
      return
    }

    if (this.peerConnections.has(socketId)) {
      console.log("[WebRTC] ⚠️  Peer connection already exists for:", name, socketId)
      return
    }

    if (!shouldCreateOffer) {
      console.log("[WebRTC] ℹ️  Waiting for offer from new participant:", name, socketId)
      console.log("[WebRTC]   → Creating peer connection but waiting for their offer...")
    } else {
      console.log("[WebRTC] ✅ I will create the offer to existing participant:", name, socketId)
    }
    
    console.log("[WebRTC] 🎬 Creating optimized peer connection to:", name, "socketId:", socketId)
    console.log("[WebRTC]   - LocalStream available:", !!this.localStream)
    if (this.localStream) {
      console.log("[WebRTC]   - LocalStream tracks:", {
        video: this.localStream.getVideoTracks().length,
        audio: this.localStream.getAudioTracks().length
      })
    }

    const peerConnection = new RTCPeerConnection(this.getOptimizedRTCConfiguration())

    // Add local stream tracks with optimization
    if (this.localStream) {
      const videoTracks = this.localStream.getVideoTracks()
      const audioTracks = this.localStream.getAudioTracks()
      console.log("[WebRTC] 📹 Adding local tracks to peer connection for:", socketId)
      console.log("[WebRTC]   - Video tracks:", videoTracks.length, "Audio tracks:", audioTracks.length)
      
      this.localStream.getTracks().forEach((track) => {
        console.log("[WebRTC]   - Adding track:", track.kind, track.id, "enabled:", track.enabled, "readyState:", track.readyState)
        const sender = peerConnection.addTrack(track, this.localStream!)
        // Configure transceiver for optimal video transmission
        const transceiver = peerConnection.getTransceivers().find(t => t.sender === sender)
        if (transceiver && track.kind === "video") {
          this.configureVideoTransceiver(transceiver)
          console.log("[WebRTC]   ✅ Video transceiver configured for:", socketId)
        }
      })
    } else {
      console.warn("[WebRTC] ⚠️  No localStream available when creating peer connection for:", socketId)
      console.warn("[WebRTC]   - Peer connection created without local tracks - will need to add tracks later")
      console.warn("[WebRTC]   - This might happen if room-joined is received before joinRoom sets localStream")
    }

    // Handle remote stream - OPTIMIZED
    peerConnection.ontrack = (event) => {
      console.log("[WebRTC] 🎥 ONTRACK EVENT triggered for:", name, "socketId:", socketId)
      console.log("[WebRTC]   - Event streams count:", event.streams?.length || 0)
      console.log("[WebRTC]   - Event track kind:", event.track?.kind)
      console.log("[WebRTC]   - Event track enabled:", event.track?.enabled)
      
      if (event.streams && event.streams.length > 0) {
        const stream = event.streams[0]
        const videoTracks = stream.getVideoTracks()
        const audioTracks = stream.getAudioTracks()
        
        console.log("[WebRTC] 📹 Stream received from:", name, "socketId:", socketId)
        console.log("[WebRTC]   - Video tracks:", videoTracks.length, "Audio tracks:", audioTracks.length)
        
        // Ensure tracks are enabled
        videoTracks.forEach(track => {
          if (!track.enabled) {
            track.enabled = true
          }
          console.log("[WebRTC]   - Video track:", track.id, "enabled:", track.enabled, "readyState:", track.readyState)
        })
        audioTracks.forEach(track => {
          if (!track.enabled) {
            track.enabled = true
          }
          console.log("[WebRTC]   - Audio track:", track.id, "enabled:", track.enabled, "readyState:", track.readyState)
        })
        
        // Store the stream in peerConnection
        const existingConnection = this.peerConnections.get(socketId)
        if (existingConnection) {
          existingConnection.stream = stream
          console.log("[WebRTC] ✅ Stream stored in peerConnection for:", socketId)
        }
        
        // Call the callback to notify UI
        if (this.onRemoteStream) {
          console.log("[WebRTC]   → Calling onRemoteStream callback for:", name, socketId)
          this.onRemoteStream(socketId, stream)
        } else {
          console.warn("[WebRTC] ⚠️  onRemoteStream callback not set! Stream stored but not delivered to UI")
        }
      } else {
        console.warn("[WebRTC] ⚠️  ontrack event but no streams in event:", event)
      }
    }

    // Optimized ICE candidate handling with buffering
    let iceGatheringComplete = false
    peerConnection.onicecandidate = (event) => {
      if (event.candidate && this.socket && this.socket.connected) {
        // Buffer candidates if connection not ready, flush when ready
        if (!iceGatheringComplete) {
          this.socket.emit("ice-candidate", {
            targetSocketId: socketId,
            candidate: event.candidate,
          })
        } else {
          // Flush buffered candidates
          const buffer = this.iceCandidateBuffers.get(socketId)
          if (buffer && this.socket.connected) {
            buffer.forEach(candidate => {
              this.socket?.emit("ice-candidate", {
                targetSocketId: socketId,
                candidate,
              })
            })
            this.iceCandidateBuffers.delete(socketId)
          }
          if (this.socket.connected) {
            this.socket.emit("ice-candidate", {
              targetSocketId: socketId,
              candidate: event.candidate,
            })
          }
        }
      } else if (!event.candidate) {
        iceGatheringComplete = true
        console.log("[WebRTC] ✅ ICE gathering complete for:", socketId)
      } else if (event.candidate && (!this.socket || !this.socket.connected)) {
        // Buffer candidate if socket is not connected
        const buffer = this.iceCandidateBuffers.get(socketId) || []
        buffer.push(event.candidate)
        this.iceCandidateBuffers.set(socketId, buffer)
        console.log("[WebRTC] ⚠️  Buffering ICE candidate (socket not connected):", socketId)
      }
    }

    // Handle connection state changes - OPTIMIZED
    peerConnection.onconnectionstatechange = () => {
      if (this.isLeavingRoom) {
        return
      }

      const state = peerConnection.connectionState
      const iceState = peerConnection.iceConnectionState
      
      console.log(`[WebRTC] 🔄 Connection state changed for ${name} (${socketId}):`, state, "ICE:", iceState)
      
      if (state === "connected") {
        this.clearConnectionTimeout(socketId)
        console.log(`[WebRTC] ✅ Connected to:`, name, socketId)
        // Ensure quality monitoring is running
        if (!this.statsMonitoringIntervals.has(socketId)) {
          this.startQualityMonitoring(socketId, name)
        }
      } else if (state === "failed") {
        console.warn(`[WebRTC] ❌ Connection failed for:`, name, socketId)
        this.clearConnectionTimeout(socketId)
        if (!this.cleaningConnections.has(socketId)) {
          const timeout = setTimeout(() => {
            const existingConnection = this.peerConnections.get(socketId)
            if (existingConnection && existingConnection.peerConnection.connectionState === "failed") {
              console.warn(`[WebRTC] 🗑️  Connection persistently failed for ${name}, removing participant`)
              this.safeRemovePeerConnection(socketId, "connection-failed")
            }
            this.connectionTimeouts.delete(socketId)
          }, 3000)
          this.connectionTimeouts.set(socketId, timeout)
        }
      } else if (state === "disconnected") {
        console.warn(`[WebRTC] ⚠️  Connection disconnected for:`, name, socketId)
      } else if (state === "closed") {
        console.log(`[WebRTC] 🔒 Peer connection closed for:`, name, socketId, "(this is normal when participant leaves)")
        this.clearConnectionTimeout(socketId)
        if (this.peerConnections.has(socketId) && !this.cleaningConnections.has(socketId)) {
          this.safeRemovePeerConnection(socketId, "connection-closed", false)
        }
      }
    }
    
    // Monitor ICE connection state - OPTIMIZED
    peerConnection.oniceconnectionstatechange = () => {
      if (this.isLeavingRoom) {
        return
      }

      const iceState = peerConnection.iceConnectionState
      console.log(`[WebRTC] 🧊 ICE connection state for ${name} (${socketId}):`, iceState)
      
      if (iceState === "connected" || iceState === "completed") {
        this.clearConnectionTimeout(socketId)
        console.log(`[WebRTC] ✅ ICE connected/completed for:`, name, socketId)
      } else if (iceState === "failed") {
        console.warn(`[WebRTC] ❌ ICE connection failed for:`, name, socketId)
        this.clearConnectionTimeout(socketId)
        if (!this.cleaningConnections.has(socketId)) {
          const timeout = setTimeout(() => {
            const existingConnection = this.peerConnections.get(socketId)
            if (existingConnection && existingConnection.peerConnection.iceConnectionState === "failed") {
              console.warn(`[WebRTC] 🗑️  ICE persistently failed for ${name}, removing participant`)
              this.safeRemovePeerConnection(socketId, "ice-failed")
            }
            this.connectionTimeouts.delete(socketId)
          }, 5000)
          this.connectionTimeouts.set(socketId, timeout)
        }
      } else if (iceState === "disconnected") {
        console.warn(`[WebRTC] ⚠️  ICE disconnected for:`, name, socketId)
      }
    }

    this.peerConnections.set(socketId, {
      peerConnection,
      socketId,
      qualityStats: {
        lastUpdate: Date.now(),
        videoBytesReceived: 0,
        audioBytesReceived: 0,
        packetsLost: 0,
      }
    })
    
    // Start quality monitoring for this connection
    this.startQualityMonitoring(socketId, name)

    // Create and send offer with optimized SDP
    if (shouldCreateOffer) {
      try {
        console.log("[WebRTC] 📤 Creating and sending offer to:", name, socketId)
        const offer = await peerConnection.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        })
        
        // Optimize SDP for low latency
        offer.sdp = this.optimizeSDP(offer.sdp || "")
        
        await peerConnection.setLocalDescription(offer)

        if (this.socket && this.socket.connected) {
          this.socket.emit("offer", {
            targetSocketId: socketId,
            offer: offer,
            meetingId: this.meetingId,
          })
          console.log("[WebRTC] ✅ Offer sent to:", name, socketId)
        } else {
        }
      } catch (error: any) {
        // Clean up on critical error
        if (error.name === "InvalidStateError" || error.name === "NotReadableError") {
          this.safeRemovePeerConnection(socketId, "offer-creation-failed")
        }
      }
    } else {
      console.log("[WebRTC] ⏳ Waiting for offer from:", name, socketId, "(they have priority)")
    }
  }

  /**
   * Optimize SDP for better performance and lower latency
   */
  private optimizeSDP(sdp: string): string {
    let optimizedSDP = sdp
    
    // Ensure low latency settings
    if (!optimizedSDP.includes("x-google-start-bitrate")) {
      optimizedSDP = optimizedSDP.replace(
        /a=mid:video\r\n/g,
        "a=mid:video\r\na=x-google-start-bitrate:800000\r\n"
      )
    }
    
    // Add Google's min bitrate for better quality
    if (!optimizedSDP.includes("x-google-min-bitrate")) {
      optimizedSDP = optimizedSDP.replace(
        /a=x-google-start-bitrate:800000\r\n/g,
        "a=x-google-start-bitrate:800000\r\na=x-google-min-bitrate:400000\r\n"
      )
    }
    
    // Enable adaptive bitrate
    if (!optimizedSDP.includes("google-start-bitrate")) {
      optimizedSDP = optimizedSDP.replace(
        /a=mid:video\r\n/g,
        "a=mid:video\r\na=x-google-start-bitrate:800000\r\na=x-google-min-bitrate:400000\r\n"
      )
    }
    
    return optimizedSDP
  }

  /**
   * Start quality monitoring for a peer connection
   */
  private startQualityMonitoring(socketId: string, name: string) {
    // Clear existing monitoring if any
    this.stopQualityMonitoring(socketId)
    
    const interval = setInterval(async () => {
      const peerConnection = this.peerConnections.get(socketId)
      if (!peerConnection || peerConnection.peerConnection.connectionState === 'closed') {
        this.stopQualityMonitoring(socketId)
        return
      }
      
      try {
        const stats = await peerConnection.peerConnection.getStats()
        let videoBytesReceived = 0
        let audioBytesReceived = 0
        let packetsReceived = 0
        let packetsLost = 0
        
        stats.forEach((report) => {
          if (report.type === 'inbound-rtp') {
            const inboundRtp = report as any
            if (inboundRtp.mediaType === 'video') {
              videoBytesReceived += inboundRtp.bytesReceived || 0
              packetsReceived += inboundRtp.packetsReceived || 0
              packetsLost += inboundRtp.packetsLost || 0
            } else if (inboundRtp.mediaType === 'audio') {
              audioBytesReceived += inboundRtp.bytesReceived || 0
            }
          }
        })
        
        // Update stats
        if (peerConnection.qualityStats) {
          const previousStats = peerConnection.qualityStats
          const timeDiff = Date.now() - previousStats.lastUpdate
          
          peerConnection.qualityStats = {
            lastUpdate: Date.now(),
            videoBytesReceived,
            audioBytesReceived,
            packetsLost,
          }
          
          // Calculate packet loss rate
          const packetLossRate = packetsReceived > 0 ? packetsLost / packetsReceived : 0
          
          // Log quality metrics and adjust quality if needed
          if (packetLossRate > this.HIGH_PACKET_LOSS_THRESHOLD) {
            console.warn(`[WebRTC] 📊 High packet loss detected for ${name} (${socketId}): ${(packetLossRate * 100).toFixed(2)}%`)
            // Trigger quality reduction for outgoing stream (we're receiving from them, but adjust our sending)
            // Note: This would adjust quality for our outgoing stream, not the incoming one
            // For incoming streams, we can only observe, not directly control
          } else if (packetLossRate > this.MEDIUM_PACKET_LOSS_THRESHOLD) {
            console.log(`[WebRTC] 📊 Medium packet loss for ${name} (${socketId}): ${(packetLossRate * 100).toFixed(2)}%`)
          }
          
          // Optional: Adjust our outgoing video quality based on their received quality
          // This is a simplified approach - in production, you'd want bidirectional stats
          if (packetLossRate > this.HIGH_PACKET_LOSS_THRESHOLD) {
            // Adjust quality for all our outgoing connections if we detect issues
            // This helps reduce bandwidth when network is struggling
          }
          
          // Log bandwidth usage
          if (timeDiff > 0) {
            const videoBps = ((videoBytesReceived - previousStats.videoBytesReceived) / timeDiff) * 1000 * 8 // bits per second
            const audioBps = ((audioBytesReceived - previousStats.audioBytesReceived) / timeDiff) * 1000 * 8
            
            if (videoBps > 0 || audioBps > 0) {
              console.log(`[WebRTC] 📊 Bandwidth for ${name}: Video: ${(videoBps / 1000).toFixed(0)} kbps, Audio: ${(audioBps / 1000).toFixed(0)} kbps`)
            }
          }
        }
      } catch (error) {
        console.warn(`[WebRTC] Error getting stats for ${socketId}:`, error)
      }
    }, this.QUALITY_MONITORING_INTERVAL)
    
    this.statsMonitoringIntervals.set(socketId, interval)
  }

  /**
   * Stop quality monitoring for a peer connection
   */
  private stopQualityMonitoring(socketId: string) {
    const interval = this.statsMonitoringIntervals.get(socketId)
    if (interval) {
      clearInterval(interval)
      this.statsMonitoringIntervals.delete(socketId)
    }
  }

  /**
   * Adjust video quality based on connection statistics
   */
  private adjustVideoQuality(socketId: string, packetLossRate: number) {
    const peerConnection = this.peerConnections.get(socketId)
    if (!peerConnection) return
    
    try {
      const senders = peerConnection.peerConnection.getSenders()
      const videoSender = senders.find(s => s.track && s.track.kind === 'video')
      
      if (!videoSender || !videoSender.getParameters) return
      
      const params = videoSender.getParameters()
      if (!params.encodings || params.encodings.length === 0) return
      
      const encoding = params.encodings[0]
      const currentMaxBitrate = encoding.maxBitrate || 2500000
      
      // Reduce quality if packet loss is high
      if (packetLossRate > this.HIGH_PACKET_LOSS_THRESHOLD && currentMaxBitrate > 1000000) {
        const newMaxBitrate = Math.max(1000000, currentMaxBitrate * 0.7) // Reduce by 30%
        encoding.maxBitrate = newMaxBitrate
        console.log(`[WebRTC] 📉 Reducing video quality for ${socketId}: ${(newMaxBitrate / 1000).toFixed(0)} kbps`)
        videoSender.setParameters(params).catch(err => {
          console.warn("[WebRTC] Error adjusting video quality:", err)
        })
      } 
      // Increase quality if packet loss is low
      else if (packetLossRate < this.MEDIUM_PACKET_LOSS_THRESHOLD && currentMaxBitrate < 2500000) {
        const newMaxBitrate = Math.min(2500000, currentMaxBitrate * 1.2) // Increase by 20%
        encoding.maxBitrate = newMaxBitrate
        console.log(`[WebRTC] 📈 Increasing video quality for ${socketId}: ${(newMaxBitrate / 1000).toFixed(0)} kbps`)
        videoSender.setParameters(params).catch(err => {
          console.warn("[WebRTC] Error adjusting video quality:", err)
        })
      }
    } catch (error) {
      console.warn("[WebRTC] Error in adjustVideoQuality:", error)
    }
  }

  private async handleOffer(socketId: string, offer: RTCSessionDescriptionInit) {
    let peerConnection = this.peerConnections.get(socketId)?.peerConnection

    if (!peerConnection) {
      const peerConnection_new = new RTCPeerConnection(this.getOptimizedRTCConfiguration())

      if (this.localStream) {
        this.localStream.getTracks().forEach((track) => {
          const sender = peerConnection_new.addTrack(track, this.localStream!)
          const transceiver = peerConnection_new.getTransceivers().find(t => t.sender === sender)
          if (transceiver && track.kind === "video") {
            this.configureVideoTransceiver(transceiver)
          }
        })
      }

      peerConnection_new.ontrack = (event) => {
        console.log("[WebRTC] 🎥 ONTRACK EVENT (handleOffer) triggered for:", socketId)
        console.log("[WebRTC]   - Event streams count:", event.streams?.length || 0)
        
        if (event.streams && event.streams.length > 0) {
          const stream = event.streams[0]
          const videoTracks = stream.getVideoTracks()
          const audioTracks = stream.getAudioTracks()
          
          console.log("[WebRTC] 📹 Stream received (handleOffer) from:", socketId)
          console.log("[WebRTC]   - Video tracks:", videoTracks.length, "Audio tracks:", audioTracks.length)
          
          // Ensure tracks are enabled
          videoTracks.forEach(track => {
            if (!track.enabled) track.enabled = true
          })
          audioTracks.forEach(track => {
            if (!track.enabled) track.enabled = true
          })
          
          const existingConnection = this.peerConnections.get(socketId)
          if (existingConnection) {
            existingConnection.stream = stream
            console.log("[WebRTC] ✅ Stream stored in peerConnection (handleOffer) for:", socketId)
          }
          
          if (this.onRemoteStream) {
            console.log("[WebRTC]   → Calling onRemoteStream callback for:", socketId)
            this.onRemoteStream(socketId, stream)
          } else {
            console.warn("[WebRTC] ⚠️  onRemoteStream callback not set! Stream stored but not delivered to UI")
          }
        } else {
          console.warn("[WebRTC] ⚠️  ontrack event (handleOffer) but no streams in event:", event)
        }
      }

      peerConnection_new.onicecandidate = (event) => {
        if (event.candidate && this.socket && this.socket.connected) {
          this.socket.emit("ice-candidate", {
            targetSocketId: socketId,
            candidate: event.candidate,
          })
        } else if (event.candidate && (!this.socket || !this.socket.connected)) {
          // Buffer candidate if socket is not connected
          const buffer = this.iceCandidateBuffers.get(socketId) || []
          buffer.push(event.candidate)
          this.iceCandidateBuffers.set(socketId, buffer)
        }
      }

      this.peerConnections.set(socketId, {
        peerConnection: peerConnection_new,
        socketId,
        qualityStats: {
          lastUpdate: Date.now(),
          videoBytesReceived: 0,
          audioBytesReceived: 0,
          packetsLost: 0,
        }
      })
      
      peerConnection = peerConnection_new
      console.log("[WebRTC] ℹ️  Created new peer connection in handleOffer for:", socketId)
      
      // Start quality monitoring for this connection
      this.startQualityMonitoring(socketId, socketId) // Use socketId as name fallback
    }

    try {
      console.log("[WebRTC] 📥 Processing offer from:", socketId)
      
      // Optimize received SDP
      if (offer.sdp) {
        offer.sdp = this.optimizeSDP(offer.sdp)
      }
      
      await peerConnection.setRemoteDescription(new RTCSessionDescription(offer))
      console.log("[WebRTC] ✅ Remote description set for:", socketId)

      const answer = await peerConnection.createAnswer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: true,
      })
      
      // Optimize answer SDP
      answer.sdp = this.optimizeSDP(answer.sdp || "")
      
      await peerConnection.setLocalDescription(answer)
      console.log("[WebRTC] ✅ Answer created and local description set for:", socketId)

      if (this.socket && this.socket.connected) {
        this.socket.emit("answer", {
          targetSocketId: socketId,
          answer: answer,
        })
        console.log("[WebRTC] 📤 Answer sent to:", socketId)
      } else {
      }
      
      setTimeout(() => {
        console.log("[WebRTC] 📊 Connection status after answer for", socketId, ":", {
          connectionState: peerConnection.connectionState,
          iceConnectionState: peerConnection.iceConnectionState,
          signalingState: peerConnection.signalingState
        })
      }, 500)
    } catch (error) {
    }
  }

  private async handleAnswer(socketId: string, answer: RTCSessionDescriptionInit) {
    const peerConnection = this.peerConnections.get(socketId)?.peerConnection

    if (!peerConnection) {
      return
    }

    try {
      // Optimize received SDP
      if (answer.sdp) {
        answer.sdp = this.optimizeSDP(answer.sdp)
      }
      
      await peerConnection.setRemoteDescription(new RTCSessionDescription(answer))
    } catch (error) {
    }
  }

  private async handleIceCandidate(socketId: string, candidate: RTCIceCandidateInit) {
    const peerConnection = this.peerConnections.get(socketId)?.peerConnection

    if (!peerConnection) {
      // Buffer candidate for later if connection doesn't exist yet
      const buffer = this.iceCandidateBuffers.get(socketId) || []
      buffer.push(candidate)
      this.iceCandidateBuffers.set(socketId, buffer)
      console.log("[WebRTC] Buffered ICE candidate for:", socketId, "total buffered:", buffer.length)
      return
    }

    try {
      await peerConnection.addIceCandidate(new RTCIceCandidate(candidate))
    } catch (error) {
    }
  }

  private clearConnectionTimeout(socketId: string) {
    const timeout = this.connectionTimeouts.get(socketId)
    if (timeout) {
      clearTimeout(timeout)
      this.connectionTimeouts.delete(socketId)
    }
  }

  private safeRemovePeerConnection(socketId: string, reason: string = "unknown", notifyUI: boolean = true) {
    if (this.cleaningConnections.has(socketId)) {
      console.log(`[WebRTC] ⚠️  Already cleaning connection for ${socketId}, skipping duplicate cleanup (reason: ${reason})`)
      return
    }

    this.cleaningConnections.add(socketId)
    this.clearConnectionTimeout(socketId)
    this.iceCandidateBuffers.delete(socketId)
    this.stopQualityMonitoring(socketId)

    const peerConnection = this.peerConnections.get(socketId)
    if (!peerConnection) {
      this.cleaningConnections.delete(socketId)
      return
    }

    try {
      if (peerConnection.stream) {
        peerConnection.stream.getTracks().forEach(track => {
          try {
            track.stop()
          } catch (error) {
            console.warn("[WebRTC] Error stopping track:", error)
          }
        })
      }

      if (peerConnection.peerConnection.connectionState !== 'closed') {
        try {
          peerConnection.peerConnection.close()
        } catch (error) {
          console.warn("[WebRTC] Error closing peer connection (may already be closed):", error)
        }
      }

      this.peerConnections.delete(socketId)
      console.log(`[WebRTC] ✅ Removed peer connection for ${socketId} (reason: ${reason})`)
    } catch (error) {
    } finally {
      this.cleaningConnections.delete(socketId)
    }
  }

  private removePeerConnection(socketId: string) {
    this.safeRemovePeerConnection(socketId, "legacy-call")
  }

  /**
   * Update local stream with optimized track handling
   */
  updateLocalStream(stream: MediaStream) {
    this.localStream = stream

    this.peerConnections.forEach((pc) => {
      const senders = pc.peerConnection.getSenders()
      const videoTracks = stream.getVideoTracks()
      const audioTracks = stream.getAudioTracks()
      const videoTrack = videoTracks.length > 0 ? videoTracks[0] : undefined
      const audioTrack = audioTracks.length > 0 ? audioTracks[0] : undefined

      // Update video track sender with optimization
      const videoSender = senders.find(s => s.track && s.track.kind === 'video')
      if (videoSender) {
        if (videoTrack && videoSender.track !== videoTrack) {
          const oldTrack = videoSender.track
          const wasNull = oldTrack === null
          console.log("[WebRTC] 🔄 Replacing video track for:", pc.socketId, "old:", oldTrack?.id || "null", "new:", videoTrack.id)
          videoSender.replaceTrack(videoTrack).then(() => {
            console.log("[WebRTC] ✅ Video track replaced for:", pc.socketId)
            // If we replaced null with a track, trigger renegotiation
            if (wasNull && pc.peerConnection.signalingState === "stable" && this.socket?.connected) {
              console.log("[WebRTC] 🔄 Renegotiating after replacing null with video track for:", pc.socketId)
              pc.peerConnection.createOffer()
                .then(offer => {
                  offer.sdp = this.optimizeSDP(offer.sdp || "")
                  return pc.peerConnection.setLocalDescription(offer)
                })
                .then(() => {
                  if (this.socket?.connected && pc.peerConnection.localDescription) {
                    this.socket.emit("offer", {
                      targetSocketId: pc.socketId,
                      offer: pc.peerConnection.localDescription,
                      meetingId: this.meetingId,
                    })
                    console.log("[WebRTC] ✅ Renegotiation offer sent for:", pc.socketId)
                  }
                })
                .catch(err => {
                })
            }
          }).catch(err => {
          })
          // Reconfigure transceiver after track replacement
          const transceiver = pc.peerConnection.getTransceivers().find(t => t.sender === videoSender)
          if (transceiver) {
            this.configureVideoTransceiver(transceiver)
          }
        } else if (videoTrack && videoSender.track === videoTrack) {
          if (videoSender.track.enabled !== videoTrack.enabled) {
            console.log("[WebRTC] 🔄 Updating video track enabled state for:", pc.socketId, "enabled:", videoTrack.enabled)
            videoSender.track.enabled = videoTrack.enabled
          }
        } else if (!videoTrack) {
          console.log("[WebRTC] 🛑 Removing video track for:", pc.socketId)
          videoSender.replaceTrack(null).catch(err => {
          })
        }
      } else if (videoTrack) {
        console.log("[WebRTC] 📹 Adding video track to peer connection (no existing sender):", pc.socketId)
        const sender = pc.peerConnection.addTrack(videoTrack, stream)
        const transceiver = pc.peerConnection.getTransceivers().find(t => t.sender === sender)
        if (transceiver) {
          this.configureVideoTransceiver(transceiver)
          console.log("[WebRTC] ✅ Video track added and transceiver configured for:", pc.socketId)
          // If connection is stable, create a new offer to negotiate the new track
          // This is necessary when a track is added to an existing peer connection
          if (pc.peerConnection.signalingState === "stable" && this.socket?.connected) {
            console.log("[WebRTC] 🔄 Creating new offer to negotiate newly added video track for:", pc.socketId)
            pc.peerConnection.createOffer()
              .then(offer => {
                offer.sdp = this.optimizeSDP(offer.sdp || "")
                return pc.peerConnection.setLocalDescription(offer)
              })
              .then(() => {
                if (this.socket?.connected && pc.peerConnection.localDescription) {
                  this.socket.emit("offer", {
                    targetSocketId: pc.socketId,
                    offer: pc.peerConnection.localDescription,
                    meetingId: this.meetingId,
                  })
                  console.log("[WebRTC] ✅ New offer sent for video track negotiation to:", pc.socketId)
                }
              })
              .catch(err => {
              })
          }
        }
      }

      // Update audio track sender
      const audioSender = senders.find(s => s.track && s.track.kind === 'audio')
      if (audioSender) {
        if (audioTrack && audioSender.track !== audioTrack) {
          audioSender.replaceTrack(audioTrack).catch(err => {
          })
        } else if (audioTrack && audioSender.track === audioTrack) {
          if (audioSender.track.enabled !== audioTrack.enabled) {
            audioSender.track.enabled = audioTrack.enabled
          }
        } else if (!audioTrack) {
          audioSender.replaceTrack(null).catch(err => {
          })
        }
      } else if (audioTrack) {
        pc.peerConnection.addTrack(audioTrack, stream)
      }
    })
  }

  setOnRemoteStream(callback: (socketId: string, stream: MediaStream) => void) {
    this.onRemoteStream = callback
    // Deliver existing streams immediately
    this.peerConnections.forEach((pc, socketId) => {
      if (pc.stream && this.onRemoteStream) {
        console.log("[WebRTC] 📹 Delivering existing stream for:", socketId)
        this.onRemoteStream(socketId, pc.stream)
      }
    })
  }

  setOnParticipantJoined(callback: (socketId: string, name: string, id: string) => void) {
    this.onParticipantJoined = callback
  }

  setOnParticipantLeft(callback: (socketId: string) => void) {
    this.onParticipantLeft = callback
  }

  setOnParticipantsListUpdated(callback: () => void) {
    this.onParticipantsListUpdated = callback
  }

  disconnect() {
    console.log("[WebRTC] Disconnecting WebRTC client")
    this.leaveRoom()
    if (this.socket) {
      this.socket.disconnect()
      this.socket = null
    }
  }

  getSocketId(): string | undefined {
    return this.socket?.id
  }

  getSocket(): Socket | null {
    return this.socket
  }

  getConnectedPeerSocketIds(): Set<string> {
    const connectedSocketIds = new Set<string>()
    
    // Include all peer connections that exist and are not explicitly closed/failed
    // This ensures participants are visible even while their connections are being established
    this.peerConnections.forEach((peerConnection, socketId) => {
      const connectionState = peerConnection.peerConnection.connectionState
      const iceConnectionState = peerConnection.peerConnection.iceConnectionState
      
      // Include if connection exists and is NOT closed or failed
      // This includes: new, connecting, connected, disconnected (temporary)
      const isNotClosed = connectionState !== "closed" && connectionState !== "failed"
      const iceNotFailed = iceConnectionState !== "failed" && iceConnectionState !== "closed"
      
      if (isNotClosed && iceNotFailed) {
        connectedSocketIds.add(socketId)
        console.log("[WebRTC] ✅ Peer connection exists (not closed/failed):", socketId, "connectionState:", connectionState, "iceState:", iceConnectionState)
      } else {
        console.log("[WebRTC] ❌ Peer connection is closed/failed:", socketId, "connectionState:", connectionState, "iceState:", iceConnectionState)
      }
    })
    
    // Always include self
    if (this.socket?.id) {
      connectedSocketIds.add(this.socket.id)
    }
    
    console.log("[WebRTC] Active peer socket IDs:", Array.from(connectedSocketIds))
    return connectedSocketIds
  }

  // Screen sharing methods (keeping existing implementation)
  async startScreenShare(): Promise<MediaStream | null> {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        throw new Error("getDisplayMedia n'est pas supporté par votre navigateur")
      }

      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      })

      this.screenShareStream = stream
      this.isScreenSharing = true

      if (this.socket && this.meetingId) {
        this.socket.emit("start-screen-share", {
          meetingId: this.meetingId,
        })
      }

      stream.getVideoTracks()[0].onended = () => {
        this.stopScreenShare()
      }

      this.peerConnections.forEach((pc, socketId) => {
        this.createScreenShareConnection(socketId, "", "")
      })

      return stream
    } catch (error) {
      throw error
    }
  }

  async stopScreenShare() {
    if (this.screenShareStream) {
      this.screenShareStream.getTracks().forEach((track) => track.stop())
      this.screenShareStream = null
    }

    this.isScreenSharing = false

    this.screenShareConnections.forEach((pc) => {
      pc.close()
    })
    this.screenShareConnections.clear()

    if (this.socket && this.meetingId) {
      this.socket.emit("stop-screen-share", {
        meetingId: this.meetingId,
      })
    }
  }

  getIsScreenSharing(): boolean {
    return this.isScreenSharing
  }

  private async createScreenShareConnection(socketId: string, name: string, id: string) {
    if (socketId === this.socket?.id) {
      return
    }

    if (this.screenShareConnections.has(socketId)) {
      console.log("Screen share connection already exists for:", socketId)
      return
    }

    if (!this.screenShareStream) {
      console.log("No screen share stream available")
      return
    }

    const peerConnection = new RTCPeerConnection(this.getOptimizedRTCConfiguration())

    this.screenShareStream.getTracks().forEach((track) => {
      peerConnection.addTrack(track, this.screenShareStream!)
    })

    peerConnection.ontrack = (event) => {
      console.log("Received remote screen share stream from:", socketId)
      if (event.streams && event.streams[0]) {
        if (this.onScreenShareStream) {
          this.onScreenShareStream(socketId, event.streams[0])
        }
      }
    }

    peerConnection.onicecandidate = (event) => {
      if (event.candidate && this.socket && this.socket.connected) {
        this.socket.emit("screen-share-ice-candidate", {
          targetSocketId: socketId,
          candidate: event.candidate,
        })
      }
    }

    this.screenShareConnections.set(socketId, peerConnection)

    try {
      const offer = await peerConnection.createOffer()
      await peerConnection.setLocalDescription(offer)

      if (this.socket && this.socket.connected) {
        this.socket.emit("screen-share-offer", {
          targetSocketId: socketId,
          offer: offer,
          meetingId: this.meetingId,
        })
      } else {
      }
    } catch (error) {
    }
  }

  private async handleScreenShareOffer(socketId: string, offer: RTCSessionDescriptionInit) {
    let peerConnection = this.screenShareConnections.get(socketId)

    if (!peerConnection) {
      peerConnection = new RTCPeerConnection(this.getOptimizedRTCConfiguration())

      peerConnection.ontrack = (event) => {
        console.log("Received remote screen share stream from:", socketId)
        if (event.streams && event.streams[0]) {
          if (this.onScreenShareStream) {
            this.onScreenShareStream(socketId, event.streams[0])
          }
        }
      }

      peerConnection.onicecandidate = (event) => {
        if (event.candidate && this.socket && this.socket.connected) {
          this.socket.emit("screen-share-ice-candidate", {
            targetSocketId: socketId,
            candidate: event.candidate,
          })
        }
      }

      this.screenShareConnections.set(socketId, peerConnection)
    }

    try {
      await peerConnection.setRemoteDescription(new RTCSessionDescription(offer))

      const answer = await peerConnection.createAnswer()
      await peerConnection.setLocalDescription(answer)

      if (this.socket) {
        this.socket.emit("screen-share-answer", {
          targetSocketId: socketId,
          answer: answer,
        })
      }
    } catch (error) {
    }
  }

  private async handleScreenShareAnswer(socketId: string, answer: RTCSessionDescriptionInit) {
    const peerConnection = this.screenShareConnections.get(socketId)

    if (!peerConnection) {
      return
    }

    try {
      await peerConnection.setRemoteDescription(new RTCSessionDescription(answer))
    } catch (error) {
    }
  }

  private async handleScreenShareIceCandidate(socketId: string, candidate: RTCIceCandidateInit) {
    const peerConnection = this.screenShareConnections.get(socketId)

    if (!peerConnection) {
      return
    }

    try {
      await peerConnection.addIceCandidate(new RTCIceCandidate(candidate))
    } catch (error) {
    }
  }

  private removeScreenShareConnection(socketId: string) {
    const peerConnection = this.screenShareConnections.get(socketId)
    if (peerConnection) {
      try {
        if (peerConnection.connectionState !== 'closed') {
          peerConnection.close()
        }
      } catch (error) {
      }
      this.screenShareConnections.delete(socketId)
      console.log("[WebRTC] ✅ Removed screen share connection for:", socketId)
    }
  }

  setOnScreenShareStream(callback: (socketId: string, stream: MediaStream) => void) {
    this.onScreenShareStream = callback
  }

  setOnScreenShareStarted(callback: (socketId: string, name: string, id: string) => void) {
    this.onScreenShareStarted = callback
  }

  setOnScreenShareStopped(callback: (socketId: string) => void) {
    this.onScreenShareStopped = callback
  }

  /**
   * Get health status of all peer connections
   * Useful for debugging and monitoring
   */
  getConnectionHealth(): Map<string, {
    connectionState: RTCPeerConnectionState
    iceConnectionState: RTCIceConnectionState
    signalingState: RTCSignalingState
    hasStream: boolean
    qualityStats?: {
      videoBytesReceived: number
      audioBytesReceived: number
      packetsLost: number
    }
  }> {
    const health = new Map()
    
    this.peerConnections.forEach((pc, socketId) => {
      health.set(socketId, {
        connectionState: pc.peerConnection.connectionState,
        iceConnectionState: pc.peerConnection.iceConnectionState,
        signalingState: pc.peerConnection.signalingState,
        hasStream: !!pc.stream,
        qualityStats: pc.qualityStats ? {
          videoBytesReceived: pc.qualityStats.videoBytesReceived,
          audioBytesReceived: pc.qualityStats.audioBytesReceived,
          packetsLost: pc.qualityStats.packetsLost,
        } : undefined,
      })
    })
    
    return health
  }

  /**
   * Check if WebRTC is supported in the current environment
   */
  static isWebRTCSupported(): boolean {
    if (typeof window === "undefined") {
      return false
    }
    
    return !!(
      window.RTCPeerConnection &&
      window.RTCSessionDescription &&
      navigator.mediaDevices &&
      navigator.mediaDevices.getUserMedia
    )
  }

  /**
   * Get WebRTC capabilities and limitations
   */
  static getWebRTCCapabilities(): {
    supported: boolean
    codecs: string[]
    hasVP8: boolean
    hasVP9: boolean
    hasH264: boolean
  } {
    const supported = WebRTCClient.isWebRTCSupported()
    const codecs: string[] = []
    let hasVP8 = false
    let hasVP9 = false
    let hasH264 = false
    
    if (supported && RTCRtpReceiver.getCapabilities) {
      try {
        const videoCapabilities = RTCRtpReceiver.getCapabilities("video")
        if (videoCapabilities && videoCapabilities.codecs) {
          videoCapabilities.codecs.forEach(codec => {
            const mimeType = codec.mimeType
            codecs.push(mimeType)
            if (mimeType.includes("VP8")) hasVP8 = true
            if (mimeType.includes("VP9")) hasVP9 = true
            if (mimeType.includes("H264")) hasH264 = true
          })
        }
      } catch (error) {
        console.warn("[WebRTC] Error getting codec capabilities:", error)
      }
    }
    
    return {
      supported,
      codecs,
      hasVP8,
      hasVP9,
      hasH264,
    }
  }
}
