"use client"

import { useState, useEffect, useCallback } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { UserPlus, Copy, Check, Calendar, Clock, Loader2 } from "lucide-react"
import { apiClient } from "@/lib/api-client"
import AppNavbar from "@/components/app-navbar"

export default function CreateMeetingPage() {
  const router = useRouter()
  const [meetingTitle, setMeetingTitle] = useState("")
  const [meetingDate, setMeetingDate] = useState("")
  const [meetingTime, setMeetingTime] = useState("")
  const [startNow, setStartNow] = useState(false)
  const [duration, setDuration] = useState("1h")
  const [visibility, setVisibility] = useState<"private" | "public">("private")
  const [enableChat, setEnableChat] = useState(true)
  const [enableRecording, setEnableRecording] = useState(false)
  const [allowScreenShare, setAllowScreenShare] = useState(true)
  const [createdMeeting, setCreatedMeeting] = useState<{ id: string; code: string; link: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [createError, setCreateError] = useState("")
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [loading, setLoading] = useState(true)
  const [hostName, setHostName] = useState("")

  // Check authentication on mount
  useEffect(() => {
    const token = apiClient.getToken()
    if (!token) {
      // User not authenticated, redirect to home
      router.push("/")
      return
    }

    setIsAuthenticated(true)
    setLoading(false)

    // Listen for auth changes
    const handleAuthChange = () => {
      const newToken = apiClient.getToken()
      if (!newToken) {
        router.push("/")
      }
    }
    window.addEventListener('auth-changed', handleAuthChange)

    return () => {
      window.removeEventListener('auth-changed', handleAuthChange)
    }
  }, [router])

  const handleCreateMeeting = async () => {
    // Reset errors
    setCreateError("")
    
    // Validation
    if (!meetingTitle.trim()) {
      setCreateError("Veuillez entrer un titre pour la réunion")
      return
    }

    setIsCreating(true)

    try {
      // Prepare scheduledAt if date and time are provided
      let scheduledAt: string | undefined = undefined
      if (!startNow && meetingDate && meetingTime) {
        const dateTimeString = `${meetingDate}T${meetingTime}:00`
        scheduledAt = new Date(dateTimeString).toISOString()
      } else if (!startNow && meetingDate) {
        // If only date is provided, use current time
        const dateTimeString = `${meetingDate}T${new Date().toTimeString().slice(0, 5)}:00`
        scheduledAt = new Date(dateTimeString).toISOString()
      }

      // Check if user is authenticated
      const token = apiClient.getToken()
      // Security: Don't log token in production
      if (process.env.NODE_ENV === "development") {
        console.log("Creating meeting, user authenticated:", token ? "yes" : "no")
      }
      
      if (!token) {
        setCreateError("Vous devez être connecté pour créer une réunion. Veuillez vous connecter d'abord.")
        setIsCreating(false)
        return
      }
      
      // Call the API to create the meeting
      const result = await apiClient.createMeeting({
        title: meetingTitle.trim(),
        scheduledAt,
        duration: duration === "custom" ? undefined : duration,
        visibility,
        enableChat,
        enableRecording,
        allowScreenShare,
      })

      console.log("Create meeting result:", result)
      console.log("Meeting created with host_id:", result.data?.meeting?.host_id || "unknown")

      if (!result.success) {
        setCreateError(result.message || "Erreur lors de la création de la réunion")
        setIsCreating(false)
        return
      }

      const meeting = result.data?.meeting
      const link = `${window.location.origin}/room/${meeting?.id}`

      if (!meeting) {
        setCreateError("Erreur: Réunion créée mais données manquantes")
        setIsCreating(false)
        return
      }

      console.log("Meeting created successfully:", meeting.id, meeting.code)

      setCreatedMeeting({
        id: meeting.id,
        code: meeting.code,
        link: link,
      })

      // Reset form
      setIsCreating(false)
      
      // Dispatch event to reload meetings list in other pages
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event('meeting-created'))
      }
    } catch (error) {
      console.error("Error creating meeting:", error)
      setCreateError("Une erreur est survenue lors de la création de la réunion")
      setIsCreating(false)
    }
  }

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const resetForm = () => {
    setCreatedMeeting(null)
    setMeetingTitle("")
    setMeetingDate("")
    setMeetingTime("")
    setStartNow(false)
    setDuration("1h")
    setVisibility("private")
    setEnableChat(true)
    setEnableRecording(false)
    setAllowScreenShare(true)
    setCreateError("")
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  if (!isAuthenticated) {
    return null
  }

  return (
    <div className="min-h-screen bg-background">
      <AppNavbar />

      {/* Main Content */}
      <main className="container mx-auto px-4 py-12 max-w-3xl">
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold mb-3 text-balance">Créer une nouvelle réunion</h1>
          <p className="text-muted-foreground text-lg">Configurez et lancez votre réunion</p>
        </div>

        <Card className="shadow-lg">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserPlus className="w-5 h-5" />
              Configuration de la réunion
            </CardTitle>
            <CardDescription>Remplissez les informations pour créer votre réunion</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!createdMeeting ? (
              <>
                <div className="space-y-2">
                  <Label htmlFor="meeting-title">Titre de la réunion</Label>
                  <Input
                    id="meeting-title"
                    placeholder="Ex : Réunion d'équipe, Cours en ligne..."
                    value={meetingTitle}
                    onChange={(e) => setMeetingTitle(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="start-now"
                      checked={startNow}
                      onCheckedChange={(checked) => setStartNow(checked as boolean)}
                    />
                    <Label htmlFor="start-now" className="font-normal cursor-pointer">
                      Démarrer maintenant
                    </Label>
                  </div>
                </div>

                {!startNow && (
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="meeting-date">
                        <Calendar className="w-4 h-4 inline mr-1" />
                        Date
                      </Label>
                      <Input
                        id="meeting-date"
                        type="date"
                        value={meetingDate}
                        onChange={(e) => setMeetingDate(e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="meeting-time">
                        <Clock className="w-4 h-4 inline mr-1" />
                        Heure
                      </Label>
                      <Input
                        id="meeting-time"
                        type="time"
                        value={meetingTime}
                        onChange={(e) => setMeetingTime(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="duration">Durée estimée</Label>
                  <Select value={duration} onValueChange={setDuration}>
                    <SelectTrigger id="duration">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="30min">30 minutes</SelectItem>
                      <SelectItem value="1h">1 heure</SelectItem>
                      <SelectItem value="1h30">1h 30min</SelectItem>
                      <SelectItem value="2h">2 heures</SelectItem>
                      <SelectItem value="custom">Personnalisée</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {createError && (
                  <div className="text-sm text-destructive bg-destructive/10 p-3 rounded-md">
                    {createError}
                  </div>
                )}

                <Button 
                  className="w-full" 
                  size="lg" 
                  onClick={handleCreateMeeting}
                  disabled={isCreating}
                >
                  {isCreating ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Création en cours...
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4 mr-2" />
                      Créer la réunion
                    </>
                  )}
                </Button>
              </>
            ) : (
              <div className="space-y-4">
                <div className="bg-green-500/10 border border-green-500/20 rounded-lg p-4 text-center">
                  <Check className="w-12 h-12 text-green-500 mx-auto mb-2" />
                  <p className="font-semibold text-green-700 dark:text-green-400">
                    Votre réunion a été créée avec succès !
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="space-y-2">
                    <Label className="text-xs text-muted-foreground">Code de la réunion</Label>
                    <div className="flex gap-2">
                      <Input value={createdMeeting.code} readOnly className="font-mono" />
                      <Button variant="outline" size="icon" onClick={() => copyToClipboard(createdMeeting.code)}>
                        {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs text-muted-foreground">Lien de la réunion</Label>
                    <div className="flex gap-2">
                      <Input value={createdMeeting.link} readOnly className="text-xs" />
                      <Button variant="outline" size="icon" onClick={() => copyToClipboard(createdMeeting.link)}>
                        {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      </Button>
                    </div>
                  </div>
                </div>

                  <div className="space-y-2">
                    <Label htmlFor="host-name">Votre nom <span className="text-red-500">*</span></Label>
                    <Input
                      id="host-name"
                      placeholder="Votre nom (affiché dans la réunion)"
                      value={hostName}
                      onChange={(e) => setHostName(e.target.value.trim())}
                      required
                      minLength={2}
                      maxLength={50}
                    />
                    {hostName.length > 0 && hostName.length < 2 && (
                      <p className="text-xs text-red-500">Le nom doit contenir au moins 2 caractères</p>
                    )}
                  </div>

                  <div className="flex gap-2">
                  <Button 
                    className="flex-1" 
                    onClick={() => {
                      const trimmedName = hostName.trim()
                      if (!trimmedName || trimmedName.length < 2) {
                        alert("Veuillez entrer votre nom (au moins 2 caractères) avant de rejoindre la réunion")
                        return
                      }
                      router.push(`/room/${createdMeeting.id}?name=${encodeURIComponent(trimmedName)}&mode=audio-video`)
                    }}
                    disabled={!hostName.trim() || hostName.trim().length < 2}
                  >
                    Rejoindre maintenant
                  </Button>
                  <Button
                    variant="outline"
                    className="flex-1 bg-transparent"
                    onClick={resetForm}
                  >
                    Créer une autre
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  )
}

