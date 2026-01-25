"use client"

import type React from "react"

import { useState, useEffect, useRef } from "react"
import { Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { WebRTCClient } from "@/lib/webrtc-client"
import { logDebug, logError, logWarning } from "@/lib/logger"

/**
 * Represents a chat message in the meeting
 */
interface Message {
  /** Unique message identifier */
  id: string
  /** Display name of the message sender */
  user: string
  /** Message text content */
  text: string
  /** Formatted timestamp of the message */
  time: string
  /** Whether the sender is an admin */
  isAdmin: boolean
  /** Whether this is a system message */
  isSystem: boolean
  /** Whether this message is from the current user */
  isCurrentUser?: boolean
  /** Socket ID of the sender (for duplicate detection) */
  socketId?: string
  /** Participant ID of the sender */
  participantId?: string
}

interface RightMenuProps {
  meetingId: string
  participantName: string
  participantId: string | null
  webrtcClient: WebRTCClient | null
}

export default function RightMenu({ meetingId, participantName, participantId, webrtcClient }: RightMenuProps) {
  const [message, setMessage] = useState("")
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "system-1",
      user: "Système",
      text: "La réunion a commencé",
      time: new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
      isAdmin: false,
      isSystem: true,
    },
  ])
  const [isConnected, setIsConnected] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const scrollAreaRef = useRef<HTMLDivElement>(null)

  // Check socket connection status
  useEffect(() => {
    if (!webrtcClient) {
      setIsConnected(false)
      return
    }

    const socket = webrtcClient.getSocket()
    if (!socket) {
      setIsConnected(false)
      return
    }

    setIsConnected(socket.connected)

    const handleConnect = () => {
      logDebug("[Chat] Socket connected")
      setIsConnected(true)
    }

    const handleDisconnect = () => {
      logDebug("[Chat] Socket disconnected")
      setIsConnected(false)
    }

    socket.on("connect", handleConnect)
    socket.on("disconnect", handleDisconnect)

    return () => {
      socket.off("connect", handleConnect)
      socket.off("disconnect", handleDisconnect)
    }
  }, [webrtcClient])

  // Scroll to bottom when new messages arrive
  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" })
    }
  }, [messages])

  // Debug: Log props changes
  useEffect(() => {
    logDebug("[Chat] Props updated:", {
      meetingId,
      participantName,
      participantId,
      hasWebRTCClient: !!webrtcClient,
      socketConnected: webrtcClient?.getSocket()?.connected
    })
  }, [meetingId, participantName, participantId, webrtcClient])

  // Listen for chat messages from WebSocket
  useEffect(() => {
    console.log("[Chat] ========== SETUP CHAT LISTENER ==========")
    
    if (!webrtcClient || !meetingId) {
      console.log("[Chat] ⏳ WebRTC client or meeting ID not available yet", { webrtcClient: !!webrtcClient, meetingId })
      return
    }

    const socket = webrtcClient.getSocket()
    if (!socket) {
      console.log("[Chat] ⏳ Socket not available yet")
      return
    }

    console.log("[Chat] ✅ All prerequisites met")
    console.log("[Chat]   - Socket connected:", socket.connected)
    console.log("[Chat]   - Socket ID:", socket.id)
    console.log("[Chat]   - Meeting ID:", meetingId)
    console.log("[Chat]   - Participant Name:", participantName)
    
    // Get socket and participant info for closure
    const currentParticipantName = participantName
    
    // Define handler function - MUST be defined before attaching listeners
    const handleChatMessage = (data: any) => {
      // CRITICAL: Always log errors and important events, even in production
      console.log("[Chat] ========== MESSAGE RECEIVED ==========")
      console.log("[Chat] 📨 handleChatMessage CALLED!", data)
      console.log("[Chat]   - Full data:", JSON.stringify(data, null, 2))
      
      if (!data || !data.message) {
        console.error("[Chat] ❌ Invalid message data:", data)
        return
      }
      
      // Get current user's socket ID dynamically (not from closure) to ensure it's always current
      // This is important because socket.id might change on reconnect
      const currentSocketFromClient = webrtcClient?.getSocket()
      const currentSocketId = currentSocketFromClient?.id
      const isCurrentUser = currentSocketId && data.socketId ? data.socketId === currentSocketId : false
      
      console.log("[Chat]   - Current socket ID:", currentSocketId)
      console.log("[Chat]   - Message socket ID:", data.socketId)
      console.log("[Chat]   - Message from:", data.participantName || "Unknown")
      console.log("[Chat]   - Is current user:", isCurrentUser)
      
      const newMessage: Message = {
        id: `msg-${Date.now()}-${data.socketId || 'unknown'}-${Math.random()}`,
        user: isCurrentUser ? "Vous" : (data.participantName || "Inconnu"),
        text: data.message,
        time: data.timestamp 
          ? new Date(data.timestamp).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
          : new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
        isAdmin: false,
        isSystem: false,
        isCurrentUser,
        socketId: data.socketId,
        participantId: data.participantId,
      }
      
      setMessages(prev => {
        // Replace temp message if exists
        const tempIndex = prev.findIndex(m => 
          m.id.startsWith("temp-") && 
          m.socketId === data.socketId && 
          m.text === newMessage.text
        )
        
        if (tempIndex !== -1) {
          logDebug("[Chat] 🔄 Replacing temp message")
          const updated = [...prev]
          updated[tempIndex] = newMessage
          return updated
        }
        
        // STRICT duplicate detection: check if we already have this exact message
        // Use a combination of socketId, message text, and message ID to detect duplicates
        const isDuplicate = prev.some(m => {
          // Must have same socket ID
          if (!m.socketId || !data.socketId || m.socketId !== data.socketId) {
            return false
          }
          
          // Must have same text
          if (m.text !== newMessage.text) {
            return false
          }
          
          // Check if timestamps are very close (within 10 seconds) - account for network delays and formatting
          try {
            const mTime = m.time.includes(":") 
              ? new Date(`2000-01-01 ${m.time}`).getTime()
              : new Date(m.time).getTime()
            const newTime = newMessage.time.includes(":")
              ? new Date(`2000-01-01 ${newMessage.time}`).getTime()
              : new Date(newMessage.time).getTime()
            
            const timeDiff = Math.abs(mTime - newTime)
            if (timeDiff < 10000) { // 10 seconds window
              logDebug("[Chat] ⚠️  Duplicate detected (same socket/text/time):", {
                socketId: data.socketId,
                text: newMessage.text.substring(0, 30),
                timeDiff: timeDiff + "ms"
              })
              return true
            }
          } catch (e) {
            // If timestamp parsing fails, use a simpler check - same socket + text + recent
            // Check if message was added very recently (within last 2 seconds)
            const msgTime = m.id.match(/msg-(\d+)-/)
            const newMsgTime = newMessage.id.match(/msg-(\d+)-/)
            if (msgTime && newMsgTime) {
              const timeDiff = Math.abs(parseInt(msgTime[1]) - parseInt(newMsgTime[1]))
              if (timeDiff < 2000) {
                return true
              }
            }
          }
          return false
        })
        
        if (isDuplicate) {
          console.log("[Chat] ⚠️  Duplicate message rejected (same socket/text/time)")
          return prev
        }
        
        console.log("[Chat] ✅ Adding new message to state")
        console.log("[Chat]   - From:", newMessage.user, "(socketId:", newMessage.socketId, ")")
        console.log("[Chat]   - Text:", newMessage.text.substring(0, 50))
        console.log("[Chat]   - Total messages after add:", prev.length + 1)
        return [...prev, newMessage]
      })
    }

    // Remove ALL existing listeners first
    console.log("[Chat] 🧹 Removing ALL existing 'chat-message-received' listeners")
    socket.off("chat-message-received")
    
    // Attach the listener - ONLY ONE listener to prevent duplicates
    console.log("[Chat] 🔌 Attaching 'chat-message-received' listener (single listener only)")
    console.log("[Chat]   - Socket ID:", socket.id)
    console.log("[Chat]   - Socket connected:", socket.connected)
    console.log("[Chat]   - Meeting ID:", meetingId)
    
    // Add the chat message listener
    socket.on("chat-message-received", handleChatMessage)
    
    // Add a test listener to verify socket is receiving ANY events
    const testListener = (eventName: string, ...args: any[]) => {
      console.log("[Chat] 🧪 TEST: Received event:", eventName, "args:", args)
      if (eventName === "chat-message-received") {
        console.log("[Chat] 🧪 TEST: chat-message-received event detected!")
      }
    }
    socket.onAny(testListener)
    console.log("[Chat]   - Test listener attached (will log ALL events)")
    
    console.log("[Chat] ✅ Listener setup complete - ready to receive messages")
    console.log("[Chat] ========================================")
    
    return () => {
      console.log("[Chat] 🧹 CLEANUP: Removing listeners")
      socket.offAny(testListener)
      if (socket) {
        socket.off("chat-message-received", handleChatMessage)
      }
    }
  }, [webrtcClient, participantName, meetingId])

  const handleSendMessage = () => {
    const messageText = message.trim()
    if (!messageText) {
      logDebug("[Chat] Empty message, not sending")
      return
    }

    if (!webrtcClient) {
      logError("[Chat] WebRTC client not available")
      return
    }

    const socket = webrtcClient.getSocket()
    if (!socket) {
      logError("[Chat] Socket not available")
      return
    }

    if (!socket.connected) {
      logError("[Chat] Socket not connected. State:", socket.disconnected)
      alert("Connexion WebSocket perdue. Veuillez rafraîchir la page.")
      return
    }

    if (!meetingId) {
      logError("[Chat] Meeting ID not available")
      return
    }

    const currentSocketId = socket.id
    const timestamp = new Date().toISOString()
    
    const messageData = {
      meetingId,
      message: messageText,
      participantName,
      participantId,
      timestamp,
    }

    console.log("[Chat] 📤 Sending message via socket:", currentSocketId)
    console.log("[Chat]   - Meeting ID:", meetingId)
    console.log("[Chat]   - Participant:", participantName)
    console.log("[Chat]   - Message:", messageText.substring(0, 50))

    // Send message via WebSocket
    socket.emit("chat-message", messageData, (response: any) => {
      if (response && response.error) {
        console.error("[Chat] ❌ Error from server:", response.error)
        alert(`Erreur lors de l'envoi du message: ${response.error}`)
      } else {
        console.log("[Chat] ✅ Message sent successfully, server response:", response)
      }
    })

    // Add message to local state immediately (optimistic update)
    // The server will broadcast it back with socket ID, but we show it immediately for better UX
    const tempMessage: Message = {
      id: `temp-${Date.now()}-${currentSocketId}`,
      user: "Vous",
      text: messageText,
      time: new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
      isAdmin: false,
      isSystem: false,
      isCurrentUser: true,
      socketId: currentSocketId,
      participantId: participantId || null,
    }
    
    // Add to messages with optimistic update
    // Note: This temporary message will be replaced when the server broadcasts it back
    setMessages(prev => {
      // Check if this temporary message already exists (in case of rapid clicks)
      const exists = prev.some(m => 
        m.id === tempMessage.id || 
        (m.id.startsWith("temp-") && 
         m.socketId === currentSocketId && 
         m.text === tempMessage.text && 
         Math.abs(new Date(m.time).getTime() - new Date(tempMessage.time).getTime()) < 500)
      )
      if (exists) {
        logDebug("[Chat] ⚠️  Temporary message already exists, skipping duplicate")
        return prev
      }
      logDebug("[Chat] 💬 Adding temporary message (will be replaced by server response):", currentSocketId)
      return [...prev, tempMessage]
    })

    // Clear input
    setMessage("")
  }

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      handleSendMessage()
    }
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="p-4 border-b border-gray-300">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900">Chat</h2>
          <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full ${isConnected ? "bg-green-500" : "bg-red-500"}`} />
            <span className="text-xs text-gray-500">
              {isConnected ? "Connecté" : "Déconnecté"}
            </span>
          </div>
        </div>
      </div>

      {/* Messages Area */}
      <ScrollArea className="flex-1 p-4" ref={scrollAreaRef}>
        <div className="space-y-4 pr-2">
          {messages.map((msg) => (
            <div key={msg.id} className="space-y-1">
              <div className="flex items-center gap-2">
                <span
                  className={`text-sm font-semibold ${
                    msg.isSystem 
                      ? "text-gray-500" 
                      : msg.isCurrentUser 
                        ? "text-blue-600" 
                        : msg.isAdmin 
                          ? "text-purple-600" 
                          : "text-gray-900"
                  }`}
                >
                  {msg.user}
                </span>
                {msg.isAdmin && !msg.isSystem && (
                  <Badge variant="secondary" className="text-xs bg-blue-100 text-blue-700">
                    Admin
                  </Badge>
                )}
                <span className="text-xs text-gray-500">{msg.time}</span>
              </div>
              <p className={`text-sm ${msg.isSystem ? "text-gray-500 italic" : msg.isCurrentUser ? "text-gray-800" : "text-gray-700"}`}>
                {msg.text}
              </p>
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>
      </ScrollArea>

      {/* Input Area */}
      <div className="p-4 border-t border-gray-300">
        <div className="flex gap-2">
          <Input
            type="text"
            placeholder="Écrire un message..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyPress={handleKeyPress}
            className="flex-1"
          />
          <Button
            size="icon"
            onClick={handleSendMessage}
            disabled={!message.trim() || !isConnected}
            className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400"
            title={!isConnected ? "Connexion WebSocket perdue" : "Envoyer le message"}
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  )
}
