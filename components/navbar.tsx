"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Video, VideoOff, Mic, MicOff, UserPlus, LogOut, ChevronDown, MessageSquare, Users, Settings, Copy, Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { apiClient } from "@/lib/api-client"
import { useToast } from "@/hooks/use-toast"

interface NavbarProps {
  meetingTitle: string
  meetingCode?: string
  meetingLink?: string
  isCameraOn: boolean
  isMicOn: boolean
  onToggleCamera: () => void
  onToggleMic: () => void
  isChatOpen: boolean
  onToggleChat: () => void
  isLeftMenuOpen: boolean
  onToggleLeftMenu: () => void
  onLeave?: () => void
}

interface UserData {
  id: string
  name: string
  email: string
}

export default function Navbar({
  meetingTitle,
  meetingCode,
  meetingLink,
  isCameraOn,
  isMicOn,
  onToggleCamera,
  onToggleMic,
  isChatOpen,
  onToggleChat,
  isLeftMenuOpen,
  onToggleLeftMenu,
  onLeave,
}: NavbarProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [user, setUser] = useState<UserData | null>(null)
  const [inviteDialogOpen, setInviteDialogOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    // Fetch user data
    const token = apiClient.getToken()
    if (token) {
      apiClient.getMe().then((result) => {
        if (result.success && result.data?.user) {
          setUser(result.data.user)
        }
      })
    }
  }, [])

  const getInitials = (name: string) => {
    if (!name || !name.trim()) {
      return "U"
    }
    return name
      .split(" ")
      .filter((n) => n.length > 0) // Filter out empty strings from multiple spaces
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2) || "U" // Fallback if result is empty
  }

  const handleCopyLink = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      toast({
        title: "Copié !",
        description: "Le lien a été copié dans le presse-papiers",
      })
      setTimeout(() => setCopied(false), 2000)
    } catch (error) {
      toast({
        title: "Erreur",
        description: "Impossible de copier le lien",
        variant: "destructive",
      })
    }
  }

  const handleCopyCode = async () => {
    if (meetingCode) {
      await handleCopyLink(meetingCode)
    }
  }

  const handleLeave = () => {
    if (onLeave) {
      onLeave()
    } else {
      router.push("/")
    }
  }

  const handleLogout = () => {
    apiClient.setToken(null)
    router.push("/")
  }

  const displayName = user?.name || "Utilisateur"
  const displayInitials = user ? getInitials(user.name) : "U"

  return (
    <nav className="h-16 bg-card border-b shadow-sm px-4 md:px-6 flex items-center justify-between">
      {/* Left Section */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <Button
          variant="outline"
          size="icon"
          onClick={onToggleLeftMenu}
          className={
            isLeftMenuOpen
              ? "bg-primary/10 hover:bg-primary/20 border-primary"
              : "bg-background hover:bg-accent"
          }
        >
          <Users className="h-4 w-4" />
        </Button>

        <h1 className="text-lg md:text-xl font-semibold truncate">{meetingTitle}</h1>
        
        {meetingCode && (
          <div className="hidden md:flex items-center gap-2 px-3 py-1 bg-muted rounded-md">
            <span className="text-xs font-mono font-semibold">{meetingCode}</span>
            <Button
              variant="ghost"
              size="icon"
              className="h-5 w-5"
              onClick={handleCopyCode}
            >
              {copied ? (
                <Check className="h-3 w-3" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
            </Button>
          </div>
        )}
      </div>

      {/* Center Section - Controls */}
      <div className="hidden md:flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          onClick={onToggleCamera}
          className={
            isCameraOn
              ? "bg-green-600 hover:bg-green-700 text-white border-green-600 hover:border-green-700"
              : "bg-red-600 hover:bg-red-700 text-white border-red-600 hover:border-red-700"
          }
          title={isCameraOn ? "Désactiver la caméra" : "Activer la caméra"}
        >
          {isCameraOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
        </Button>

        <Button
          variant="outline"
          size="icon"
          onClick={onToggleMic}
          className={
            isMicOn
              ? "bg-green-600 hover:bg-green-700 text-white border-green-600 hover:border-green-700"
              : "bg-red-600 hover:bg-red-700 text-white border-red-600 hover:border-red-700"
          }
          title={isMicOn ? "Désactiver le micro" : "Activer le micro"}
        >
          {isMicOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
        </Button>

        <Button
          variant="outline"
          size="icon"
          onClick={onToggleChat}
          className={isChatOpen ? "bg-primary/10 hover:bg-primary/20 border-primary" : ""}
          title={isChatOpen ? "Fermer le chat" : "Ouvrir le chat"}
        >
          <MessageSquare className="h-4 w-4" />
        </Button>
      </div>

      {/* Right Section */}
      <div className="flex items-center gap-2 md:gap-3">
        {/* Invite Button */}
        <Dialog open={inviteDialogOpen} onOpenChange={setInviteDialogOpen}>
          <DialogTrigger asChild>
            <Button variant="default" size="sm" className="hidden md:flex">
              <UserPlus className="h-4 w-4 mr-2" />
              Inviter
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Inviter des participants</DialogTitle>
              <DialogDescription>
                Partagez le lien ou le code de réunion pour inviter des participants
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              {meetingLink && (
                <div className="space-y-2">
                  <Label>Lien de la réunion</Label>
                  <div className="flex gap-2">
                    <Input value={meetingLink} readOnly className="font-mono text-sm" />
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => handleCopyLink(meetingLink)}
                    >
                      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>
              )}
              {meetingCode && (
                <div className="space-y-2">
                  <Label>Code de la réunion</Label>
                  <div className="flex gap-2">
                    <Input value={meetingCode} readOnly className="font-mono text-lg font-bold text-center" />
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={handleCopyCode}
                    >
                      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>

        {/* Mobile Controls */}
        <div className="flex md:hidden items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            onClick={onToggleCamera}
            className={
              isCameraOn
                ? "bg-green-600 hover:bg-green-700 text-white border-green-600 hover:border-green-700"
                : "bg-red-600 hover:bg-red-700 text-white border-red-600 hover:border-red-700"
            }
            title={isCameraOn ? "Désactiver la caméra" : "Activer la caméra"}
          >
            {isCameraOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={onToggleMic}
            className={
              isMicOn
                ? "bg-green-600 hover:bg-green-700 text-white border-green-600 hover:border-green-700"
                : "bg-red-600 hover:bg-red-700 text-white border-red-600 hover:border-red-700"
            }
            title={isMicOn ? "Désactiver le micro" : "Activer le micro"}
          >
            {isMicOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          </Button>
        </div>

        {/* User Menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="flex items-center gap-2 hover:bg-accent">
              <Avatar className="h-8 w-8">
                <AvatarImage src="/placeholder-user.jpg" alt={displayName} />
                <AvatarFallback>{displayInitials}</AvatarFallback>
              </Avatar>
              <span className="text-sm font-medium hidden lg:inline">{displayName}</span>
              <ChevronDown className="h-4 w-4 opacity-50" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {user && (
              <>
                <div className="px-2 py-1.5">
                  <p className="text-sm font-medium">{user.name}</p>
                  <p className="text-xs text-muted-foreground">{user.email}</p>
                </div>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem onClick={() => setInviteDialogOpen(true)}>
              <UserPlus className="mr-2 h-4 w-4" />
              Inviter
            </DropdownMenuItem>
            <DropdownMenuItem>
              <Settings className="mr-2 h-4 w-4" />
              Paramètres
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {user && (
              <DropdownMenuItem onClick={handleLogout}>
                <LogOut className="mr-2 h-4 w-4" />
                Déconnexion
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Leave Button */}
        <Button variant="destructive" size="sm" onClick={handleLeave}>
          <LogOut className="h-4 w-4 mr-2" />
          <span className="hidden sm:inline">Quitter</span>
        </Button>
      </div>
    </nav>
  )
}
