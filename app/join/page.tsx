"use client"

import { useState, useEffect, useCallback } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { ArrowRight, Video, Copy, Loader2, Settings } from "lucide-react"
import { apiClient } from "@/lib/api-client"
import AppNavbar from "@/components/app-navbar"

export default function JoinMeetingPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [joinMode, setJoinMode] = useState<"audio-video" | "audio-only" | "observer">("audio-video")
  const [meetingCode, setMeetingCode] = useState("")
  const [displayName, setDisplayName] = useState("")
  const [joinError, setJoinError] = useState("")
  const [isJoining, setIsJoining] = useState(false)
  const [recentMeetings, setRecentMeetings] = useState<any[]>([])
  const [loadingMeetings, setLoadingMeetings] = useState(true)
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [user, setUser] = useState<{ name: string; email: string } | null>(null)

  // Pre-fill meeting code from URL query parameter
  useEffect(() => {
    const codeParam = searchParams.get("code")
    if (codeParam) {
      setMeetingCode(codeParam)
    }
  }, [searchParams])

  // Load recent meetings function
  const loadRecentMeetings = useCallback(async () => {
    setLoadingMeetings(true)
    try {
      const token = apiClient.getToken()
      // Security: Don't log token in production
      if (process.env.NODE_ENV === "development") {
        console.log("Loading meetings, token:", token ? "present" : "missing")
      }
      if (token) {
      }
      
      const result = await apiClient.listMeetings()
      console.log("List meetings result:", result)
      console.log("Meetings data:", result.data)
      
      if (result.success && result.data?.meetings) {
        console.log("Meetings found:", result.data.meetings.length)
        console.log("Meetings details:", result.data.meetings.map(m => ({ id: m.id, title: m.title, hostName: m.hostName })))
        setRecentMeetings(result.data.meetings)
      } else {
        console.log("No meetings or error:", result.message)
        setRecentMeetings([])
      }
    } catch (error) {
      console.error("Error loading meetings:", error)
      setRecentMeetings([])
    } finally {
      setLoadingMeetings(false)
    }
  }, [])

  // Load user data when authenticated
  const loadUserData = useCallback(async () => {
    try {
      const result = await apiClient.getMe()
      if (result.success && result.data?.user) {
        setUser(result.data.user)
        // Pre-fill display name only if it's currently empty
        setDisplayName(prev => prev.trim() ? prev : result.data.user.name)
      }
    } catch (error) {
      console.error("Error loading user data:", error)
    }
  }, [])

  // Load recent meetings on mount and when component updates
  useEffect(() => {
    // Function to check and update authentication status
    const checkAuthStatus = () => {
      const token = apiClient.getToken()
      setIsAuthenticated(!!token)
      
      if (token) {
        // User is authenticated, load meetings and user data
        loadRecentMeetings()
        loadUserData()
      } else {
        // No token, set empty meetings list and clear user
        setRecentMeetings([])
        setLoadingMeetings(false)
        setUser(null)
      }
    }

    // Initial check
    checkAuthStatus()

    // Listen for auth changes
    const handleAuthChange = () => {
      checkAuthStatus()
    }
    window.addEventListener('auth-changed', handleAuthChange)
    
    // Listen for meeting creation events
    const handleMeetingCreated = () => {
      console.log("Meeting created event received, reloading meetings...")
      const token = apiClient.getToken()
      if (token) {
        loadRecentMeetings()
      }
    }
    window.addEventListener('meeting-created', handleMeetingCreated)

    // Test backend connectivity (silent, don't show errors to user)
    const testBackendConnection = async () => {
      try {
        const apiURL = typeof window !== "undefined" 
          ? localStorage.getItem("api_url") || `http://${localStorage.getItem("local_ip") || "192.168.0.161"}:8000/api`
          : "http://192.168.0.161:8000/api"
        
        const baseURL = apiURL.replace('/api', '')
        const healthURL = `${baseURL}/api/health`
        
        // Use AbortController for timeout
        const controller = new AbortController()
        const timeoutId = setTimeout(() => controller.abort(), 3000) // 3 second timeout
        
        try {
          const response = await fetch(healthURL, {
            method: 'GET',
            mode: 'cors',
            signal: controller.signal,
          })
          
          clearTimeout(timeoutId)
          
          if (response.ok) {
            const data = await response.json()
            console.log("[Backend] Connection test: OK", data)
          } else {
            console.warn("[Backend] Connection test: Failed with status", response.status)
          }
        } catch (fetchError: any) {
          clearTimeout(timeoutId)
          // Silently log, don't throw - this is just a connectivity check
          if (fetchError.name !== 'AbortError') {
            console.warn("[Backend] Connection test failed (this is normal if backend is not running):", fetchError.message)
          }
        }
      } catch (error: any) {
        // Silently ignore - this is just a connectivity check
        console.warn("[Backend] Connection test error (ignored):", error.message)
      }
    }

    // Run test in background, don't block
    testBackendConnection().catch(() => {
      // Ignore any unhandled errors
    })

    return () => {
      window.removeEventListener('auth-changed', handleAuthChange)
      window.removeEventListener('meeting-created', handleMeetingCreated)
    }
  }, [loadRecentMeetings, loadUserData, isAuthenticated])

  const handleJoinMeeting = async () => {
    // Reset error
    setJoinError("")
    
    // Validation
    if (!meetingCode.trim()) {
      setJoinError("Veuillez entrer un code de réunion")
      return
    }
    
    const trimmedName = displayName.trim()
    if (!trimmedName) {
      setJoinError("Veuillez entrer votre nom d'affichage")
      return
    }
    
    if (trimmedName.length < 2) {
      setJoinError("Le nom doit contenir au moins 2 caractères")
      return
    }
    
    if (trimmedName.length > 50) {
      setJoinError("Le nom ne peut pas dépasser 50 caractères")
      return
    }

    setIsJoining(true)

    try {
      // Log API URL for debugging
      const apiURL = typeof window !== "undefined" 
        ? localStorage.getItem("api_url") || `http://${localStorage.getItem("local_ip") || "192.168.0.161"}:8000/api`
        : "http://192.168.0.161:8000/api"
      console.log("[Join Meeting] API URL:", apiURL)
      console.log("[Join Meeting] Code:", meetingCode.trim().toUpperCase())
      console.log("[Join Meeting] Name:", displayName.trim())
      
      // Call the API to join the meeting
      const result = await apiClient.joinMeeting(meetingCode.trim().toUpperCase(), displayName.trim(), joinMode)

      if (!result.success) {
        console.error("[Join Meeting] Error:", result.message)
        // Show detailed error message
        const errorMsg = result.message || "Erreur lors de la jonction à la réunion"
        setJoinError(errorMsg)
        setIsJoining(false)
        return
      }

      // Get the meeting ID from the response
      const meetingId = result.data?.meeting?.id
      if (!meetingId) {
        setJoinError("Erreur: ID de réunion manquant")
        setIsJoining(false)
        return
      }

      // Navigate to the room with meeting ID and participant info
      router.push(`/room/${meetingId}?name=${encodeURIComponent(displayName)}&mode=${joinMode}`)
    } catch (error) {
      console.error("Error joining meeting:", error)
      setJoinError("Une erreur est survenue lors de la jonction")
      setIsJoining(false)
    }
  }

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text)
  }

  return (
    <div className="min-h-screen bg-background">
      <AppNavbar />

      {/* Main Content */}
      <main className="container mx-auto px-4 py-12 max-w-4xl">
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold mb-3 text-balance">Rejoindre une réunion</h1>
          <p className="text-muted-foreground text-lg">Entrez le code de réunion pour participer</p>
        </div>

        <div className="grid gap-8 mb-16">
          {/* Join Meeting Card */}
          <Card className="shadow-lg">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ArrowRight className="w-5 h-5" />
                Rejoindre une réunion
              </CardTitle>
              <CardDescription>Entrez le code de réunion pour rejoindre</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="meeting-code">Code / ID de la réunion</Label>
                <Input
                  id="meeting-code"
                  placeholder="Entrez le code de la réunion"
                  value={meetingCode}
                  onChange={(e) => {
                    setMeetingCode(e.target.value)
                    setJoinError("")
                  }}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="display-name">Votre nom d'affichage <span className="text-red-500">*</span></Label>
                <Input
                  id="display-name"
                  placeholder="Votre nom (affiché dans la réunion)"
                  value={displayName}
                  onChange={(e) => {
                    setDisplayName(e.target.value.trim())
                    setJoinError("")
                  }}
                  required
                  minLength={2}
                  maxLength={50}
                />
                {displayName.length > 0 && displayName.length < 2 && (
                  <p className="text-xs text-red-500">Le nom doit contenir au moins 2 caractères</p>
                )}
              </div>

              <div className="space-y-3">
                <Label>Rejoindre avec</Label>
                <RadioGroup value={joinMode} onValueChange={(value: any) => setJoinMode(value)}>
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="audio-video" id="audio-video" />
                    <Label htmlFor="audio-video" className="font-normal cursor-pointer">
                      Audio + vidéo
                    </Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="audio-only" id="audio-only" />
                    <Label htmlFor="audio-only" className="font-normal cursor-pointer">
                      Audio seulement
                    </Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="observer" id="observer" />
                    <Label htmlFor="observer" className="font-normal cursor-pointer">
                      Observateur (mute audio & vidéo)
                    </Label>
                  </div>
                </RadioGroup>
              </div>

              {joinError && (
                <div className="text-sm text-destructive bg-destructive/10 p-3 rounded-md">
                  <p className="font-semibold mb-1">Erreur de connexion</p>
                  <p className="whitespace-pre-line">{joinError}</p>
                  <p className="text-xs mt-2 text-muted-foreground">
                    Vérifiez que le backend est démarré avec: <code className="bg-background px-1 rounded">python start_network.py</code>
                  </p>
                </div>
              )}

              <Button 
                className="w-full" 
                size="lg" 
                onClick={handleJoinMeeting}
                disabled={isJoining}
              >
                {isJoining ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Connexion...
                  </>
                ) : (
                  <>
                    <ArrowRight className="w-4 h-4 mr-2" />
                    Rejoindre la réunion
                  </>
                )}
              </Button>

              <p className="text-xs text-muted-foreground text-center">
                Vous devez obtenir le code de réunion auprès de l'organisateur.
              </p>
              
              {isAuthenticated && (
                <div className="pt-2 border-t">
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => router.push("/create")}
                  >
                    <Video className="w-4 h-4 mr-2" />
                    Créer une nouvelle réunion
                  </Button>
                </div>
              )}
              
              <div className="pt-2 border-t space-y-2">
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full text-xs"
                  onClick={() => router.push("/ip-config")}
                >
                  <Settings className="w-3 h-3 mr-2" />
                  Configuration réseau (accès mobile)
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full text-xs"
                  onClick={() => router.push("/test-connection")}
                >
                  <Settings className="w-3 h-3 mr-2" />
                  Tester la connexion
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Recent Meetings Section - Only shown if authenticated */}
        {isAuthenticated && (
          <Card>
            <CardHeader>
              <CardTitle>Vos réunions</CardTitle>
              <CardDescription>Vos réunions récentes et à venir</CardDescription>
            </CardHeader>
            <CardContent>
              {loadingMeetings ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                </div>
              ) : recentMeetings.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <p>Aucune réunion récente</p>
                  <p className="text-sm mt-2">
                    <Button
                      variant="link"
                      className="p-0 h-auto"
                      onClick={() => router.push("/create")}
                    >
                      Créez votre première réunion
                    </Button>
                    {" "}pour commencer
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {recentMeetings.map((meeting) => {
                    const meetingDate = meeting.scheduledAt
                      ? new Date(meeting.scheduledAt)
                      : meeting.createdAt
                      ? new Date(meeting.createdAt)
                      : new Date()
                    const dateStr = meetingDate.toLocaleDateString("fr-FR", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })
                    const timeStr = meetingDate.toLocaleTimeString("fr-FR", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                    const formattedDate = `${dateStr}, ${timeStr}`

                    const statusText =
                      meeting.status === "ended"
                        ? "Terminée"
                        : meeting.status === "scheduled"
                        ? "À venir"
                        : "Active"

                    const statusColor =
                      meeting.status === "ended"
                        ? "bg-gray-500/10 text-gray-600 dark:text-gray-400"
                        : meeting.status === "scheduled"
                        ? "bg-blue-500/10 text-blue-600 dark:text-blue-400"
                        : "bg-green-500/10 text-green-600 dark:text-green-400"

                    const meetingLink = `${window.location.origin}/room/${meeting.id}`

                    return (
                      <div
                        key={meeting.id}
                        className="flex items-center justify-between p-4 border rounded-lg hover:bg-accent/50 transition-colors"
                      >
                        <div className="flex-1">
                          <h4 className="font-medium">{meeting.title || "Réunion sans titre"}</h4>
                          <p className="text-sm text-muted-foreground">
                            {formattedDate}
                            {meeting.participantCount > 0 && (
                              <span className="ml-2">• {meeting.participantCount} participant(s)</span>
                            )}
                            {meeting.duration && (
                              <span className="ml-2">• Durée: {meeting.duration}</span>
                            )}
                          </p>
                          <div className="flex items-center gap-2 mt-1">
                            <p className="text-xs text-muted-foreground font-mono">{meeting.code}</p>
                            {meeting.hostName && (
                              <span className="text-xs text-muted-foreground">• Organisateur: {meeting.hostName}</span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`text-xs px-2 py-1 rounded-full ${statusColor}`}>
                            {statusText}
                          </span>
                          {(meeting.status === "active" || meeting.status === "scheduled") && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                const trimmedName = displayName.trim() || user?.name || ""
                                if (!trimmedName || trimmedName.length < 2) {
                                  setJoinError("Veuillez entrer votre nom d'affichage avant de rejoindre")
                                  // Scroll to form
                                  document.getElementById("meeting-code")?.scrollIntoView({ behavior: "smooth" })
                                  // Focus on name input
                                  setTimeout(() => {
                                    document.getElementById("display-name")?.focus()
                                  }, 100)
                                  return
                                }
                                router.push(`/room/${meeting.id}?name=${encodeURIComponent(trimmedName)}&mode=audio-video`)
                              }}
                            >
                              Rejoindre
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => copyToClipboard(meetingLink)}
                            title="Copier le lien"
                          >
                            <Copy className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  )
}
