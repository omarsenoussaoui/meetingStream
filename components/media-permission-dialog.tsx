"use client"

import { useState, useEffect } from "react"
import { Video, Mic, AlertCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

interface MediaPermissionDialogProps {
  open: boolean
  onGranted: (stream: MediaStream) => void
  onDenied: () => void
}

export default function MediaPermissionDialog({
  open,
  onGranted,
  onDenied,
}: MediaPermissionDialogProps) {
  const [requesting, setRequesting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isMediaAvailable, setIsMediaAvailable] = useState<boolean | null>(null)

  // Check if media API is available on mount
  useEffect(() => {
    if (typeof window !== "undefined") {
      const checkMediaAvailability = () => {
        try {
          // Check for modern API
          const hasModernAPI = !!(
            navigator &&
            navigator.mediaDevices &&
            navigator.mediaDevices.getUserMedia
          )
          
          // Check for legacy API as fallback
          const hasLegacyAPI = !!(
            navigator &&
            ((navigator as any).getUserMedia ||
             (navigator as any).webkitGetUserMedia ||
             (navigator as any).mozGetUserMedia ||
             (navigator as any).msGetUserMedia)
          )
          
          const available = hasModernAPI || hasLegacyAPI
          setIsMediaAvailable(available)
          
          if (!available) {
            const isLocalhost = window.location.hostname === "localhost" || 
                               window.location.hostname === "127.0.0.1"
            const isHTTPS = window.location.protocol === "https:"
            const isHTTP = window.location.protocol === "http:"
            
            if (!isHTTPS && !isLocalhost) {
              setError("L'accès à la caméra nécessite HTTPS ou localhost. Vous utilisez actuellement HTTP avec une adresse IP. Veuillez utiliser 'http://localhost:3000' à la place de 'http://192.168.0.161:3000', ou configurez HTTPS.")
            } else {
              setError("L'API de média n'est pas disponible. Veuillez utiliser un navigateur moderne (Chrome, Firefox, Edge, Safari).")
            }
          }
        } catch (err) {
          setIsMediaAvailable(false)
          setError("Impossible de vérifier la disponibilité de l'API de média.")
        }
      }
      checkMediaAvailability()
    }
  }, [])

  const handleRequestPermission = async () => {
    setRequesting(true)
    setError(null)

    try {
      // Check if we're in a browser environment
      if (typeof window === "undefined") {
        throw new Error("Ce code doit s'exécuter dans un navigateur")
      }

      // Check if navigator is available
      if (!navigator) {
        throw new Error("L'objet navigator n'est pas disponible. Veuillez utiliser un navigateur moderne.")
      }

      // Try modern API first
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        // Request camera and microphone permissions using modern API
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
          audio: true,
        })
        
        // Permissions granted - pass the stream to the parent
        onGranted(stream)
        setRequesting(false)
        return
      }

      // Fallback to legacy API
      const getUserMedia = (navigator as any).getUserMedia || 
                          (navigator as any).webkitGetUserMedia || 
                          (navigator as any).mozGetUserMedia ||
                          (navigator as any).msGetUserMedia

      if (!getUserMedia) {
        const isLocalhost = window.location.hostname === "localhost" || 
                           window.location.hostname === "127.0.0.1"
        const isHTTPS = window.location.protocol === "https:"
        
        if (!isHTTPS && !isLocalhost) {
          throw new Error("L'accès à la caméra nécessite HTTPS ou localhost. Vous utilisez HTTP avec une adresse IP. Veuillez utiliser 'http://localhost:3000' à la place.")
        } else {
          throw new Error("Votre navigateur ne supporte pas l'accès à la caméra et au microphone. Veuillez utiliser un navigateur moderne (Chrome, Firefox, Edge, Safari).")
        }
      }

      // Use legacy API with Promise wrapper
      const stream = await new Promise<MediaStream>((resolve, reject) => {
        getUserMedia.call(navigator, {
          video: true,
          audio: true
        }, resolve, reject)
      })
      
      // Permissions granted - pass the stream to the parent
      onGranted(stream)
      setRequesting(false)
    } catch (err: any) {
      handleError(err)
    }
  }

  const handleError = (err: any) => {
    console.error("Permission error:", err)
    let errorMessage = "Une erreur est survenue lors de la demande d'autorisation. Veuillez réessayer."
    
    if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
      errorMessage = "L'accès à la caméra et au microphone a été refusé. Veuillez autoriser l'accès dans les paramètres de votre navigateur."
    } else if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
      errorMessage = "Aucune caméra ou microphone trouvé. Veuillez connecter un périphérique."
    } else if (err.name === "NotReadableError" || err.name === "TrackStartError") {
      errorMessage = "La caméra ou le microphone est déjà utilisé par une autre application. Veuillez fermer les autres applications qui utilisent ces périphériques."
    } else if (err.name === "OverconstrainedError") {
      errorMessage = "Les paramètres demandés ne sont pas supportés par votre périphérique."
    } else if (err.message) {
      errorMessage = `Erreur: ${err.message}`
    }
    
    setError(errorMessage)
    setRequesting(false)
  }

  const handleDeny = () => {
    onDenied()
  }

  return (
    <Dialog open={open} onOpenChange={() => {}}>
      <DialogContent className="sm:max-w-md" onPointerDownOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Video className="h-5 w-5" />
            Autorisation requise
          </DialogTitle>
          <DialogDescription className="pt-2">
            Pour participer à cette réunion, nous avons besoin d'accéder à votre caméra et à votre microphone.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-3">
            <div className="flex items-start gap-3 p-3 bg-muted rounded-lg">
              <Video className="h-5 w-5 text-primary mt-0.5" />
              <div>
                <p className="font-medium text-sm">Caméra</p>
                <p className="text-xs text-muted-foreground">
                  Pour partager votre vidéo avec les autres participants
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3 bg-muted rounded-lg">
              <Mic className="h-5 w-5 text-primary mt-0.5" />
              <div>
                <p className="font-medium text-sm">Microphone</p>
                <p className="text-xs text-muted-foreground">
                  Pour communiquer avec les autres participants
                </p>
              </div>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 p-3 bg-destructive/10 border border-destructive/20 rounded-lg">
              <AlertCircle className="h-4 w-4 text-destructive mt-0.5 flex-shrink-0" />
              <div className="flex-1">
                <p className="text-sm text-destructive font-medium mb-2">{error}</p>
                {error.includes("localhost") && (
                  <div className="text-xs text-destructive/80 space-y-1">
                    <p><strong>Solution :</strong></p>
                    <ul className="list-disc list-inside space-y-1 ml-2">
                      <li>Utilisez <code className="bg-destructive/20 px-1 rounded">http://localhost:3000</code> au lieu de l'adresse IP</li>
                      <li>Ou configurez HTTPS pour votre serveur</li>
                      <li>Les navigateurs modernes exigent HTTPS (ou localhost) pour l'accès à la caméra/microphone</li>
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2 pt-2">
            <Button
              onClick={handleRequestPermission}
              disabled={requesting || isMediaAvailable === false}
              className="w-full"
            >
              {requesting ? "Demande en cours..." : "Autoriser l'accès"}
            </Button>
            <Button
              onClick={handleDeny}
              variant="outline"
              disabled={requesting}
              className="w-full"
            >
              Continuer sans caméra/microphone
            </Button>
          </div>

          <p className="text-xs text-muted-foreground text-center">
            Vous pourrez activer ou désactiver la caméra et le microphone à tout moment pendant la réunion.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  )
}

