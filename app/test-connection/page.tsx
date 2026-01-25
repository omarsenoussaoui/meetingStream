"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { CheckCircle, XCircle, Loader2 } from "lucide-react"

export default function TestConnectionPage() {
  const [testing, setTesting] = useState(false)
  const [results, setResults] = useState<{
    backend?: { success: boolean; message: string; url: string }
    websocket?: { success: boolean; message: string; url: string }
    frontend?: { success: boolean; message: string; url: string }
  }>({})

  const testConnection = async (name: string, url: string, isWebSocket = false) => {
    try {
      if (isWebSocket) {
        // Test WebSocket connection
        return new Promise<{ success: boolean; message: string }>((resolve) => {
          const testSocket = new WebSocket(url.replace('http://', 'ws://'))
          const timeout = setTimeout(() => {
            testSocket.close()
            resolve({ success: false, message: "Timeout après 3 secondes" })
          }, 3000)

          testSocket.onopen = () => {
            clearTimeout(timeout)
            testSocket.close()
            resolve({ success: true, message: "Connexion réussie" })
          }

          testSocket.onerror = () => {
            clearTimeout(timeout)
            resolve({ success: false, message: "Erreur de connexion" })
          }
        })
      } else {
        // Test HTTP connection
        const controller = new AbortController()
        const timeoutId = setTimeout(() => controller.abort(), 3000)

        try {
          const response = await fetch(url, {
            method: 'GET',
            mode: 'cors',
            signal: controller.signal,
          })
          clearTimeout(timeoutId)

          if (response.ok) {
            const data = await response.json().catch(() => ({}))
            return { success: true, message: `Réponse OK: ${JSON.stringify(data)}` }
          } else {
            return { success: false, message: `Erreur HTTP ${response.status}: ${response.statusText}` }
          }
        } catch (error: any) {
          clearTimeout(timeoutId)
          if (error.name === 'AbortError') {
            return { success: false, message: "Timeout - Le serveur ne répond pas" }
          }
          throw error
        }
      }
    } catch (error: any) {
      return {
        success: false,
        message: error.message || "Erreur de connexion",
      }
    }
  }

  const runTests = async () => {
    setTesting(true)
    setResults({})

    const apiURL = typeof window !== "undefined"
      ? localStorage.getItem("api_url") || `http://${localStorage.getItem("local_ip") || "192.168.0.161"}:8000/api`
      : "http://192.168.0.161:8000/api"

    const baseURL = apiURL.replace('/api', '')
    const wsURL = baseURL.replace(':8000', ':8001')

    // Test Backend
    const backendResult = await testConnection("Backend", `${baseURL}/api/health`)
    setResults(prev => ({
      ...prev,
      backend: { ...backendResult, url: `${baseURL}/api/health` },
    }))

    // Test WebSocket
    const wsResult = await testConnection("WebSocket", `${wsURL}`, true)
    setResults(prev => ({
      ...prev,
      websocket: { ...wsResult, url: `${wsURL}` },
    }))

    // Test Frontend (self)
    const frontendResult = await testConnection("Frontend", window.location.origin)
    setResults(prev => ({
      ...prev,
      frontend: { ...frontendResult, url: window.location.origin },
    }))

    setTesting(false)
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-2xl">
        <CardHeader>
          <CardTitle>Test de connectivité réseau</CardTitle>
          <CardDescription>
            Testez la connexion aux serveurs depuis votre appareil
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Button onClick={runTests} disabled={testing} className="w-full">
            {testing ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Test en cours...
              </>
            ) : (
              "Lancer les tests"
            )}
          </Button>

          {Object.keys(results).length > 0 && (
            <div className="space-y-4">
              {results.backend && (
                <div className={`p-4 rounded-lg border ${results.backend.success ? "bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800" : "bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800"}`}>
                  <div className="flex items-start gap-3">
                    {results.backend.success ? (
                      <CheckCircle className="w-5 h-5 text-green-600 dark:text-green-400 mt-0.5" />
                    ) : (
                      <XCircle className="w-5 h-5 text-red-600 dark:text-red-400 mt-0.5" />
                    )}
                    <div className="flex-1">
                      <p className="font-semibold">Backend API (Port 8000)</p>
                      <p className="text-sm text-muted-foreground mt-1">{results.backend.url}</p>
                      <p className={`text-sm mt-2 ${results.backend.success ? "text-green-700 dark:text-green-300" : "text-red-700 dark:text-red-300"}`}>
                        {results.backend.message}
                      </p>
                      {!results.backend.success && (
                        <div className="mt-3 text-xs space-y-1">
                          <p className="font-semibold">Solutions possibles :</p>
                          <ul className="list-disc list-inside space-y-1 ml-2">
                            <li>Vérifiez que le backend est démarré : <code className="bg-background px-1 rounded">python start_network.py</code></li>
                            <li>Ouvrez le port 8000 dans le firewall Windows</li>
                            <li>Vérifiez que vous êtes sur le même réseau Wi-Fi</li>
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {results.websocket && (
                <div className={`p-4 rounded-lg border ${results.websocket.success ? "bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800" : "bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800"}`}>
                  <div className="flex items-start gap-3">
                    {results.websocket.success ? (
                      <CheckCircle className="w-5 h-5 text-green-600 dark:text-green-400 mt-0.5" />
                    ) : (
                      <XCircle className="w-5 h-5 text-red-600 dark:text-red-400 mt-0.5" />
                    )}
                    <div className="flex-1">
                      <p className="font-semibold">WebSocket (Port 8001)</p>
                      <p className="text-sm text-muted-foreground mt-1">{results.websocket.url}</p>
                      <p className={`text-sm mt-2 ${results.websocket.success ? "text-green-700 dark:text-green-300" : "text-red-700 dark:text-red-300"}`}>
                        {results.websocket.message}
                      </p>
                      {!results.websocket.success && (
                        <div className="mt-3 text-xs space-y-1">
                          <p className="font-semibold">Solutions possibles :</p>
                          <ul className="list-disc list-inside space-y-1 ml-2">
                            <li>Vérifiez que le WebSocket est démarré : <code className="bg-background px-1 rounded">python start_websocket_network.py</code></li>
                            <li>Ouvrez le port 8001 dans le firewall Windows</li>
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {results.frontend && (
                <div className={`p-4 rounded-lg border ${results.frontend.success ? "bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800" : "bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800"}`}>
                  <div className="flex items-start gap-3">
                    {results.frontend.success ? (
                      <CheckCircle className="w-5 h-5 text-green-600 dark:text-green-400 mt-0.5" />
                    ) : (
                      <XCircle className="w-5 h-5 text-red-600 dark:text-red-400 mt-0.5" />
                    )}
                    <div className="flex-1">
                      <p className="font-semibold">Frontend</p>
                      <p className="text-sm text-muted-foreground mt-1">{results.frontend.url}</p>
                      <p className={`text-sm mt-2 ${results.frontend.success ? "text-green-700 dark:text-green-300" : "text-red-700 dark:text-red-300"}`}>
                        {results.frontend.message}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="mt-6 p-4 bg-muted rounded-lg text-sm space-y-2">
            <p className="font-semibold">Informations de configuration :</p>
            <div className="space-y-1 text-xs">
              <p>IP configurée : <code className="bg-background px-1 rounded">{typeof window !== "undefined" ? (localStorage.getItem("local_ip") || "192.168.0.161") : "192.168.0.161"}</code></p>
              <p>URL API : <code className="bg-background px-1 rounded">{typeof window !== "undefined" ? (localStorage.getItem("api_url") || "http://192.168.0.161:8000/api") : "http://192.168.0.161:8000/api"}</code></p>
              <p>Votre IP : <code className="bg-background px-1 rounded">{typeof window !== "undefined" ? window.location.hostname : "N/A"}</code></p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

