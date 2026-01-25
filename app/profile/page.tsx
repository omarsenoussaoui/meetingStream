"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Separator } from "@/components/ui/separator"
import { User, Mail, Calendar, Video, Loader2, Save, Edit2, X } from "lucide-react"
import { apiClient } from "@/lib/api-client"
import AppNavbar from "@/components/app-navbar"
import { Alert, AlertDescription } from "@/components/ui/alert"

interface UserData {
  id: string
  name: string
  email: string
}

export default function ProfilePage() {
  const router = useRouter()
  const [user, setUser] = useState<UserData | null>(null)
  const [loading, setLoading] = useState(true)
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  
  // Edit mode states
  const [isEditing, setIsEditing] = useState(false)
  const [editedName, setEditedName] = useState("")
  const [saving, setSaving] = useState(false)

  // Statistics
  const [meetingsCount, setMeetingsCount] = useState(0)
  const [loadingStats, setLoadingStats] = useState(true)

  useEffect(() => {
    const token = apiClient.getToken()
    if (!token) {
      // User not authenticated, redirect to home
      router.push("/")
      return
    }

    setIsAuthenticated(true)
    loadUserData()
    loadStatistics()

    // Listen for auth changes
    const handleAuthChange = () => {
      const newToken = apiClient.getToken()
      if (!newToken) {
        router.push("/")
      } else {
        loadUserData()
        loadStatistics()
      }
    }
    window.addEventListener('auth-changed', handleAuthChange)

    return () => {
      window.removeEventListener('auth-changed', handleAuthChange)
    }
  }, [router])

  const loadUserData = async () => {
    setLoading(true)
    setError("")
    try {
      const result = await apiClient.getMe()
      if (result.success && result.data?.user) {
        setUser(result.data.user)
        setEditedName(result.data.user.name)
      } else {
        setError("Impossible de charger les informations du profil")
        // Token might be invalid
        apiClient.setToken(null)
        router.push("/")
      }
    } catch (err) {
      console.error("Error loading user data:", err)
      setError("Une erreur est survenue lors du chargement du profil")
    } finally {
      setLoading(false)
    }
  }

  const loadStatistics = async () => {
    setLoadingStats(true)
    try {
      const result = await apiClient.listMeetings()
      if (result.success && result.data?.meetings) {
        setMeetingsCount(result.data.meetings.length)
      }
    } catch (err) {
      console.error("Error loading statistics:", err)
    } finally {
      setLoadingStats(false)
    }
  }

  const handleEdit = () => {
    setIsEditing(true)
    setEditedName(user?.name || "")
  }

  const handleCancel = () => {
    setIsEditing(false)
    setEditedName(user?.name || "")
    setError("")
    setSuccess("")
  }

  const handleSave = async () => {
    if (!editedName.trim()) {
      setError("Le nom ne peut pas être vide")
      return
    }

    setSaving(true)
    setError("")
    setSuccess("")

    try {
      const result = await apiClient.updateProfile({ name: editedName.trim() })
      
      if (!result.success) {
        const errorMsg = result.message || "Erreur lors de la mise à jour du profil"
        console.error("Update profile failed:", errorMsg)
        setError(errorMsg)
        setSaving(false)
        return
      }

      if (result.data?.user) {
        setUser(result.data.user)
        setSuccess(result.data.message || "Profil mis à jour avec succès")
        setIsEditing(false)
        
        // Dispatch event to update navbar
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event('auth-changed'))
        }
      } else {
        console.error("Update profile: missing user data in response")
        setError("Erreur: Données utilisateur manquantes")
      }
    } catch (err: any) {
      console.error("Error updating profile:", err)
      const errorMsg = err?.message || "Une erreur est survenue lors de la mise à jour du profil"
      setError(errorMsg)
    } finally {
      setSaving(false)
    }
  }

  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2)
  }

  const formatDate = (dateString: string) => {
    try {
      const date = new Date(dateString)
      return date.toLocaleDateString("fr-FR", {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    } catch {
      return "Date inconnue"
    }
  }

  if (!isAuthenticated || loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-background">
        <AppNavbar />
        <div className="container mx-auto px-4 py-12 max-w-4xl">
          <Card>
            <CardContent className="pt-6">
              <div className="text-center py-8">
                <p className="text-destructive">{error || "Utilisateur non trouvé"}</p>
                <Button onClick={() => router.push("/")} className="mt-4">
                  Retour à l'accueil
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      <AppNavbar />

      <main className="container mx-auto px-4 py-12 max-w-4xl">
        <div className="mb-8">
          <h1 className="text-4xl font-bold mb-2">Mon profil</h1>
          <p className="text-muted-foreground">Gérez vos informations personnelles</p>
        </div>

        <div className="grid gap-6">
          {/* Profile Information Card */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Informations personnelles</CardTitle>
                {!isEditing && (
                  <Button variant="outline" size="sm" onClick={handleEdit}>
                    <Edit2 className="w-4 h-4 mr-2" />
                    Modifier
                  </Button>
                )}
              </div>
              <CardDescription>Vos informations de compte</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Avatar Section */}
              <div className="flex items-center gap-6">
                <Avatar className="h-24 w-24">
                  <AvatarImage src="/placeholder-user.jpg" alt={user.name} />
                  <AvatarFallback className="text-2xl">
                    {getInitials(user.name)}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <h3 className="text-xl font-semibold">{user.name}</h3>
                  <p className="text-sm text-muted-foreground">{user.email}</p>
                </div>
              </div>

              <Separator />

              {/* Alerts */}
              {error && (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
              {success && (
                <Alert className="border-green-500 text-green-700 dark:text-green-400">
                  <AlertDescription>{success}</AlertDescription>
                </Alert>
              )}

              {/* Edit Form */}
              {isEditing ? (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="name">Nom complet</Label>
                    <Input
                      id="name"
                      value={editedName}
                      onChange={(e) => setEditedName(e.target.value)}
                      placeholder="Votre nom"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="email">Adresse e-mail</Label>
                    <Input
                      id="email"
                      value={user.email}
                      disabled
                      className="bg-muted"
                    />
                    <p className="text-xs text-muted-foreground">
                      L'adresse e-mail ne peut pas être modifiée
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <Button onClick={handleSave} disabled={saving}>
                      {saving ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Enregistrement...
                        </>
                      ) : (
                        <>
                          <Save className="w-4 h-4 mr-2" />
                          Enregistrer
                        </>
                      )}
                    </Button>
                    <Button variant="outline" onClick={handleCancel} disabled={saving}>
                      <X className="w-4 h-4 mr-2" />
                      Annuler
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>Nom complet</Label>
                    <div className="flex items-center gap-2">
                      <User className="w-4 h-4 text-muted-foreground" />
                      <p className="text-sm">{user.name}</p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>Adresse e-mail</Label>
                    <div className="flex items-center gap-2">
                      <Mail className="w-4 h-4 text-muted-foreground" />
                      <p className="text-sm">{user.email}</p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>ID utilisateur</Label>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-mono text-muted-foreground">{user.id}</p>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Statistics Card */}
          <Card>
            <CardHeader>
              <CardTitle>Statistiques</CardTitle>
              <CardDescription>Vos activités sur MeetStream</CardDescription>
            </CardHeader>
            <CardContent>
              {loadingStats ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="flex items-center gap-4 p-4 border rounded-lg">
                    <div className="p-3 bg-primary/10 rounded-lg">
                      <Video className="w-6 h-6 text-primary" />
                    </div>
                    <div>
                      <p className="text-2xl font-bold">{meetingsCount}</p>
                      <p className="text-sm text-muted-foreground">Réunions créées</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 p-4 border rounded-lg">
                    <div className="p-3 bg-blue-500/10 rounded-lg">
                      <Calendar className="w-6 h-6 text-blue-500" />
                    </div>
                    <div>
                      <p className="text-2xl font-bold">-</p>
                      <p className="text-sm text-muted-foreground">Réunions à venir</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 p-4 border rounded-lg">
                    <div className="p-3 bg-green-500/10 rounded-lg">
                      <User className="w-6 h-6 text-green-500" />
                    </div>
                    <div>
                      <p className="text-2xl font-bold">-</p>
                      <p className="text-sm text-muted-foreground">Participations</p>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Actions Card */}
          <Card>
            <CardHeader>
              <CardTitle>Actions</CardTitle>
              <CardDescription>Gérer votre compte</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Button
                variant="outline"
                className="w-full justify-start"
                onClick={() => router.push("/create")}
              >
                <Video className="w-4 h-4 mr-2" />
                Créer une nouvelle réunion
              </Button>
              <Button
                variant="outline"
                className="w-full justify-start"
                onClick={() => router.push("/join")}
              >
                <Video className="w-4 h-4 mr-2" />
                Voir mes réunions
              </Button>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  )
}

