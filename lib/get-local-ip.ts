/**
 * Get local IP address for network access
 */
export function getLocalIP(): string {
  if (typeof window === "undefined") {
    return "localhost"
  }

  // Try to get from environment variable first
  const envIP = process.env.NEXT_PUBLIC_LOCAL_IP
  if (envIP) {
    return envIP
  }

  // Try to get from localStorage (set by user)
  const storedIP = localStorage.getItem("local_ip")
  if (storedIP) {
    return storedIP
  }

  // Default to server IP
  return "192.168.0.161"
}

export function getWebSocketURL(): string {
  const ip = getLocalIP()
  return `http://${ip}:8001`
}

export function getAPIURL(): string {
  const ip = getLocalIP()
  return `http://${ip}:8000/api`
}

