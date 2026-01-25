// Client API helper pour faciliter les appels depuis le frontend

// Get API URL (supports local network access and internet access)
// Par défaut, utilise le serveur centralisé mahdios.ddns.net
function getAPIBaseURL(): string {
  if (typeof window !== "undefined") {
    // Check for manually set URL (has protocol included)
    const storedURL = localStorage.getItem("api_url")
    if (storedURL) {
      return storedURL
    }
    
    // Check for IP/domain in localStorage
    const storedIP = localStorage.getItem("local_ip")
    
    if (storedIP) {
      // Tous les services utilisent maintenant HTTPS
      return `https://${storedIP}:8000/api`
    }
    
    // Auto-detect from current URL if accessing via domain/IP (not localhost)
    const currentHost = window.location.hostname
    if (currentHost && currentHost !== "localhost" && currentHost !== "127.0.0.1") {
      // User is accessing via domain or IP, use that hostname
      return `https://${currentHost}:8000/api`
    }
    
    // Use centralized server domain by default (HTTPS)
    return "https://mahdios.ddns.net:8000/api"
  }
  
  // Server-side rendering fallback
  return process.env.NEXT_PUBLIC_API_URL || "https://mahdios.ddns.net:8000/api"
}

const API_BASE_URL = getAPIBaseURL()

/**
 * API Client for making authenticated requests to the backend
 */
export class ApiClient {
  private token: string | null = null

  /**
   * Set the authentication token
   * @param token - JWT token string or null to clear
   */
  setToken(token: string | null) {
    this.token = token
    if (typeof window !== "undefined") {
      if (token) {
        localStorage.setItem("auth_token", token)
      } else {
        localStorage.removeItem("auth_token")
      }
      // Dispatch custom event to notify components of auth change
      window.dispatchEvent(new Event('auth-changed'))
    }
  }

  getToken(): string | null {
    if (typeof window !== "undefined") {
      return localStorage.getItem("auth_token") || this.token
    }
    return this.token
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<{ success: boolean; data?: T; message?: string }> {
    const token = this.getToken()
    const headers: HeadersInit = {
      "Content-Type": "application/json",
      ...options.headers,
    }

    if (token) {
      headers["Authorization"] = `Bearer ${token}`
      // Log token for debugging (only in development)
      if (typeof window !== "undefined" && process.env.NODE_ENV === "development") {
        console.log(`[API] Token being sent: ${token.substring(0, 20)}...`)
      }
    } else {
      if (typeof window !== "undefined" && process.env.NODE_ENV === "development") {
        console.log(`[API] No token available for request to ${endpoint}`)
      }
    }

    // Determine if we should use Next.js API routes or backend Python
    // All endpoints use backend Python to ensure data is stored in MySQL
    // Next.js API routes are only used as fallback if needed
    const useNextJSAPI = false // Use backend Python for everything to store in MySQL
    
    let fullURL: string
    if (useNextJSAPI) {
      // Use Next.js API routes (relative path)
      fullURL = `/api${endpoint}`
    } else {
      // Get current API URL (may change if user updates IP) for backend Python
      const currentAPIURL = getAPIBaseURL()
      fullURL = `${currentAPIURL}${endpoint}`
    }

    // Log for debugging (only in development)
    if (typeof window !== "undefined" && process.env.NODE_ENV === "development") {
      console.log(`[API] Request to: ${fullURL}`)
    }

    try {
      const response = await fetch(fullURL, {
        ...options,
        headers,
        mode: useNextJSAPI ? "same-origin" : "cors", // Next.js routes don't need CORS
      })

      let data
      try {
        data = await response.json()
      } catch (parseError) {
        // If response is not JSON, get text
        const text = await response.text()
        return {
          success: false,
          message: `Erreur serveur: ${response.status} ${response.statusText}`,
        }
      }

      if (!response.ok) {
        // Handle 404 specifically
        if (response.status === 404) {
          return {
            success: false,
            message: `Endpoint non trouvé: ${endpoint}. Vérifiez que le serveur est démarré et que la route existe.`,
          }
        }
        
        // FastAPI returns errors in "detail" field, Next.js in "message"
        const errorMessage = data.detail || data.message || `Erreur ${response.status}: ${response.statusText}`
        return {
          success: false,
          message: typeof errorMessage === 'string' ? errorMessage : JSON.stringify(errorMessage),
        }
      }

      return {
        success: true,
        data,
        message: data.message,
      }
    } catch (error: any) {
      // Get current API URL for error message
      const currentAPIURL = getAPIBaseURL()
      
      // Provide more specific error messages
      let errorMessage = "Impossible de se connecter au serveur"
      
      // Network error or CORS issue
      if (error.name === 'TypeError' || error.message?.includes('fetch') || error.message?.includes('Failed to fetch') || error.message?.includes('NetworkError')) {
        // Check if we're using HTTPS frontend with HTTP backend (mixed content)
        const isHTTPS = typeof window !== "undefined" && window.location.protocol === "https:"
        const isHTTPBackend = currentAPIURL.startsWith("http://")
        
        // Check if using public IP
        const isPublicIP = currentAPIURL.match(/https?:\/\/(\d{1,3}\.){3}\d{1,3}/) && 
                          !currentAPIURL.includes("192.168.") && 
                          !currentAPIURL.includes("127.0.0.1") &&
                          !currentAPIURL.includes("localhost")
        
        if (isHTTPS && isHTTPBackend) {
          errorMessage = `Impossible de se connecter au serveur sur ${currentAPIURL}.\n\n⚠️ Problème de "Mixed Content": Vous utilisez HTTPS pour le frontend mais HTTP pour le backend.\n\nSolutions:\n${isPublicIP ? '1. ✅ Cochez "Utiliser HTTPS" dans /ip-config (si backend HTTPS configuré)\n2. ' : '1. '}Acceptez les exceptions de sécurité dans votre navigateur\n${isPublicIP ? '3. ' : '2. '}Ou configurez le backend en HTTPS (voir INTERNET-ACCESS.md)`
        } else {
          if (isPublicIP) {
            errorMessage = `Impossible de se connecter au serveur sur ${currentAPIURL}.\n\n🔍 Pour l'accès internet, vérifiez:\n- Le backend est démarré avec 'python start_network.py'\n- Le port forwarding 8000 est configuré dans votre routeur\n- Le firewall Windows autorise le port 8000 (exécutez .\\open_all_ports.ps1)\n- Les services sont bien démarrés sur 0.0.0.0 (pas localhost)\n\n💡 Testez avec: .\\test-public-ip.ps1`
          } else {
            errorMessage = `Impossible de se connecter au serveur sur ${currentAPIURL}.\n\nVérifiez que:\n- Le backend est démarré avec 'python start_network.py'\n- Le firewall autorise les connexions sur le port 8000\n- Vous êtes sur le même réseau Wi-Fi`
          }
        }
        
        return {
          success: false,
          message: errorMessage,
        }
      }
      
      return {
        success: false,
        message: `Erreur de connexion: ${error.message || "Erreur inconnue"}`,
      }
    }
  }

  // Auth methods
  async login(email: string, password: string) {
    const result = await this.request<{ token: string; user: any; message: string }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    })

    if (result.success && result.data?.token) {
      this.setToken(result.data.token)
    }

    return result
  }

  async signup(name: string, email: string, password: string) {
    const result = await this.request<{ token: string; user: any; message: string }>("/auth/signup", {
      method: "POST",
      body: JSON.stringify({ name, email, password }),
    })

    if (result.success && result.data?.token) {
      this.setToken(result.data.token)
    }

    return result
  }

  async getMe() {
    return this.request("/auth/me", {
      method: "GET",
    })
  }

  async updateProfile(data: { name: string }) {
    return this.request<{ user: { id: string; name: string; email: string }; message: string }>("/auth/update", {
      method: "PATCH",
      body: JSON.stringify(data),
    })
  }

  // Meeting methods
  async createMeeting(meetingData: {
    title: string
    scheduledAt?: string
    duration?: string
    visibility: "private" | "public"
    enableChat: boolean
    enableRecording: boolean
    allowScreenShare: boolean
  }) {
    return this.request("/meetings/create", {
      method: "POST",
      body: JSON.stringify(meetingData),
    })
  }

  async joinMeeting(code: string, name: string, mode: "audio-video" | "audio-only" | "observer") {
    return this.request("/meetings/join", {
      method: "POST",
      body: JSON.stringify({ code, name, mode }),
    })
  }

  async getMeeting(id: string) {
    return this.request(`/meetings/${id}`, {
      method: "GET",
    })
  }

  async listMeetings() {
    return this.request("/meetings/list", {
      method: "GET",
    })
  }

  async leaveMeeting(meetingId: string, participantName: string) {
    return this.request(`/meetings/${meetingId}/participants/leave`, {
      method: "POST",
      body: JSON.stringify({ name: participantName }),
    })
  }
}

export const apiClient = new ApiClient()

