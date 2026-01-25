/**
 * Centralized network configuration utilities
 * Prevents code duplication for URL detection and configuration
 */

/**
 * Get the base API URL (supports local network and internet access)
 * @returns The API base URL with protocol and port
 */
export function getAPIBaseURL(): string {
  if (typeof window !== "undefined") {
    // Check for manually set URL (has protocol included)
    const storedURL = localStorage.getItem("api_url")
    if (storedURL) {
      return storedURL
    }
    
    // Check for IP/domain in localStorage
    const storedIP = localStorage.getItem("local_ip")
    
    if (storedIP) {
      // All services use HTTPS now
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

/**
 * Get the WebSocket URL (supports local network and internet access)
 * @returns The WebSocket URL with protocol and port
 */
export function getWebSocketURL(): string {
  if (typeof window !== "undefined") {
    // First check if explicitly set in window (set by IP config page)
    let wsUrl = (window as any).__WEBSOCKET_URL__
    
    // If not set, check localStorage for stored URL
    if (!wsUrl) {
      wsUrl = localStorage.getItem("websocket_url")
    }
    
    // If still no URL, construct from domain/IP (always HTTPS now)
    // The main server handles everything on port 8000 (REST API + WebSocket)
    if (!wsUrl) {
      const storedIP = localStorage.getItem("local_ip")
      if (storedIP) {
        // All services use HTTPS/WSS on port 8000 (main server)
        wsUrl = `https://${storedIP}:8000`
        // Also store it for consistency
        localStorage.setItem("websocket_url", wsUrl)
        ;(window as any).__WEBSOCKET_URL__ = wsUrl
      } else {
        // Auto-detect domain/IP from current URL if accessing via domain/IP (not localhost)
        const currentHost = typeof window !== "undefined" ? window.location.hostname : null
        if (currentHost && currentHost !== "localhost" && currentHost !== "127.0.0.1") {
          // User is accessing via domain or IP, use that hostname
          wsUrl = `https://${currentHost}:8000`
          localStorage.setItem("websocket_url", wsUrl)
          ;(window as any).__WEBSOCKET_URL__ = wsUrl
        } else {
          // Default: Use centralized server domain (HTTPS) - Port 8000 (main server)
          wsUrl = "https://mahdios.ddns.net:8000"
        }
      }
    } else {
      // If URL is already defined but points to port 8001, update it to 8000
      if (wsUrl.includes(":8001")) {
        wsUrl = wsUrl.replace(":8001", ":8000")
        localStorage.setItem("websocket_url", wsUrl)
        ;(window as any).__WEBSOCKET_URL__ = wsUrl
      }
    }
    return wsUrl
  }
  
  // Fallback if still no URL - Use centralized server
  return "https://mahdios.ddns.net:8000"
}

/**
 * Check if the given IP address is a private/local IP
 * @param ip - The IP address to check
 * @returns True if the IP is private/local
 */
export function isPrivateIP(ip: string): boolean {
  return (
    ip.startsWith("192.168.") ||
    ip.startsWith("10.") ||
    ip.startsWith("172.") ||
    ip === "127.0.0.1" ||
    ip === "localhost"
  )
}

