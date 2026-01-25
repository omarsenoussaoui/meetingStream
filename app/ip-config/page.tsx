"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useRouter } from "next/navigation"

export default function IPConfigPage() {
  const router = useRouter()
  const [localIP, setLocalIP] = useState("")
  const [saved, setSaved] = useState(false)
  const [useHTTPS, setUseHTTPS] = useState(false)
  const [publicIP, setPublicIP] = useState<string | null>(null)

  useEffect(() => {
    // Load saved IP or use default server IP
    if (typeof window !== "undefined") {
      const savedIP = localStorage.getItem("local_ip")
      const savedUseHTTPS = localStorage.getItem("use_https") === "true"
      if (savedIP) {
        setLocalIP(savedIP)
        setUseHTTPS(savedUseHTTPS)
      } else {
        // Set default server IP
        setLocalIP("192.168.0.161")
      }
      
      // Try to get public IP
      fetch("https://api.ipify.org?format=json")
        .then(res => res.json())
        .then(data => setPublicIP(data.ip))
        .catch(() => {})
    }
  }, [])

  const handleSave = () => {
    if (typeof window !== "undefined") {
      if (localIP.trim()) {
        // Tous les services utilisent maintenant HTTPS par défaut
        const protocol = "https"
        localStorage.setItem("local_ip", localIP.trim())
        localStorage.setItem("api_url", `${protocol}://${localIP.trim()}:8000/api`)
        localStorage.setItem("websocket_url", `${protocol}://${localIP.trim()}:8000`)  // Port 8000 (serveur principal unifié)
        localStorage.setItem("use_https", "true")
        // Set WebSocket URL in window for WebRTC client
        ;(window as any).__WEBSOCKET_URL__ = `${protocol}://${localIP.trim()}:8000`  // Port 8000 (serveur principal unifié)
        setSaved(true)
        setTimeout(() => {
          router.push("/join")
        }, 1500)
      } else {
        // Clear and use default server IP
        localStorage.removeItem("local_ip")
        localStorage.removeItem("api_url")
        localStorage.removeItem("websocket_url")
        localStorage.removeItem("use_https")
        delete (window as any).__WEBSOCKET_URL__
        setSaved(true)
        setTimeout(() => {
          router.push("/join")
        }, 1500)
      }
    }
  }

  const handleGetPublicIP = async () => {
    try {
      const response = await fetch("https://api.ipify.org?format=json")
      const data = await response.json()
      setLocalIP(data.ip)
      // For public IPs, suggest using HTTPS if frontend is HTTPS
      if (window.location.protocol === "https:") {
        setUseHTTPS(true)
      }
    } catch (error) {
      console.error("Error getting public IP:", error)
      alert("Impossible de récupérer votre IP publique. Entrez-la manuellement.")
    }
  }

  const handleGetLocalIP = async () => {
    try {
      // Try to get IP from a service
      const response = await fetch("https://api.ipify.org?format=json")
      const data = await response.json()
      // This gives public IP, but we need local IP
      // For local IP, user needs to find it manually
      alert("Pour trouver votre IP locale:\n\nWindows: Ouvrez CMD et tapez 'ipconfig'\nCherchez 'IPv4 Address' sous votre connexion réseau\n\nMac/Linux: Ouvrez Terminal et tapez 'ifconfig' ou 'ip addr'\n\nOu utilisez l'IP affichée dans la console du serveur backend")
    } catch (error) {
      console.error("Error getting IP:", error)
    }
  }
  
  const isPublicIP = localIP && /^(\d{1,3}\.){3}\d{1,3}$/.test(localIP) && 
    !localIP.startsWith("192.168.") && 
    !localIP.startsWith("10.") && 
    !localIP.startsWith("172.") &&
    localIP !== "127.0.0.1"

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Configuration réseau</CardTitle>
          <CardDescription>
            Configurez l'adresse IP pour accéder depuis votre téléphone ou internet
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="ip">Adresse IP {isPublicIP ? "publique" : "locale/publique"}</Label>
              {publicIP && (
                <Button 
                  onClick={handleGetPublicIP} 
                  variant="ghost" 
                  size="sm"
                  className="text-xs h-7"
                >
                  Utiliser IP publique ({publicIP})
                </Button>
              )}
            </div>
            <Input
              id="ip"
              type="text"
              placeholder={publicIP || "192.168.0.161 ou 74.57.40.63"}
              value={localIP}
              onChange={(e) => setLocalIP(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {isPublicIP 
                ? "IP publique détectée - Assurez-vous que les ports sont ouverts et redirigés dans votre routeur"
                : "IP locale ou publique. Pour internet, entrez votre IP publique (ex: 74.57.40.63)"}
            </p>
          </div>

          <div className="space-y-2">
            <div className="p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg">
              <p className="text-sm text-blue-800 dark:text-blue-200">
                ✅ <strong>Tous les services utilisent maintenant HTTPS par défaut</strong>
              </p>
              <p className="text-xs text-blue-600 dark:text-blue-300 mt-1">
                Backend, WebSocket et Frontend fonctionnent tous en HTTPS pour éviter les problèmes de Mixed Content.
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            <Button onClick={handleSave} className="flex-1">
              {saved ? "✓ Enregistré" : "Enregistrer"}
            </Button>
            <Button onClick={handleGetLocalIP} variant="outline">
              Aide IP locale
            </Button>
          </div>

          {saved && (
            <div className="p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg text-sm text-green-800 dark:text-green-200">
              Configuration enregistrée ! Redirection...
            </div>
          )}

          <div className="mt-4 p-3 bg-muted rounded-lg text-sm space-y-2">
            <p className="font-semibold">Instructions :</p>
            <ol className="list-decimal list-inside space-y-1 text-xs">
              <li>Démarrez le backend sur <code className="bg-background px-1 rounded">0.0.0.0:8000</code></li>
              <li>Démarrez le WebSocket sur <code className="bg-background px-1 rounded">0.0.0.0:8001</code></li>
              <li>Démarrez le frontend sur <code className="bg-background px-1 rounded">0.0.0.0:3443</code></li>
              {isPublicIP ? (
                <>
                  <li>IP publique configurée : <code className="bg-background px-1 rounded">{localIP}</code></li>
                  <li>Accédez depuis internet : <code className="bg-background px-1 rounded">https://{localIP}:3443</code></li>
                  <li className="text-amber-600 dark:text-amber-400">⚠️ Assurez-vous d'avoir configuré le port forwarding dans votre routeur</li>
                </>
              ) : (
                <>
                  <li>IP configurée : <code className="bg-background px-1 rounded">{localIP || "192.168.0.161"}</code></li>
                  <li>Accédez depuis votre téléphone : <code className="bg-background px-1 rounded">https://{localIP || "192.168.0.161"}:3443</code></li>
                </>
              )}
            </ol>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

