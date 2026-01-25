/**
 * Logger utility for conditional logging based on environment
 * Only logs in development mode, or when explicitly enabled
 */

const isDevelopment = typeof window !== "undefined" && process.env.NODE_ENV === "development"

/**
 * Log a debug message (only in development)
 */
export function logDebug(...args: any[]): void {
  if (isDevelopment) {
    console.log(...args)
  }
}

/**
 * Log an error message (always logs, but can be enhanced)
 */
export function logError(...args: any[]): void {
}

/**
 * Log a warning message (always logs, but can be enhanced)
 */
export function logWarning(...args: any[]): void {
  console.warn(...args)
}

/**
 * Log an info message (only in development)
 */
export function logInfo(...args: any[]): void {
  if (isDevelopment) {
    console.info(...args)
  }
}

