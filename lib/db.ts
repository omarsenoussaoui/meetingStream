// Base de données temporaire en mémoire (à remplacer par une vraie DB plus tard)
import type { User, Meeting } from "./types"

// Stockage en mémoire
const users: Map<string, User> = new Map()
const meetings: Map<string, Meeting> = new Map()

// Helper pour générer des IDs
export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`
}

// User operations
export const userDb = {
  create: (user: User): User => {
    users.set(user.id, user)
    return user
  },

  findByEmail: (email: string): User | undefined => {
    return Array.from(users.values()).find((u) => u.email === email)
  },

  findById: (id: string): User | undefined => {
    return users.get(id)
  },

  update: (id: string, updates: Partial<Omit<User, "id" | "email" | "password">>): User | undefined => {
    const user = users.get(id)
    if (!user) return undefined

    const updated = { ...user, ...updates }
    users.set(id, updated)
    return updated
  },

  getAll: (): User[] => {
    return Array.from(users.values())
  },
}

// Meeting operations
export const meetingDb = {
  create: (meeting: Meeting): Meeting => {
    meetings.set(meeting.id, meeting)
    return meeting
  },

  findById: (id: string): Meeting | undefined => {
    return meetings.get(id)
  },

  findByCode: (code: string): Meeting | undefined => {
    const normalizedCode = code.trim().toUpperCase()
    return Array.from(meetings.values()).find((m) => m.code.toUpperCase() === normalizedCode)
  },

  findByHostId: (hostId: string): Meeting[] => {
    return Array.from(meetings.values()).filter((m) => m.hostId === hostId)
  },

  update: (id: string, updates: Partial<Meeting>): Meeting | undefined => {
    const meeting = meetings.get(id)
    if (!meeting) return undefined

    const updated = { ...meeting, ...updates }
    meetings.set(id, updated)
    return updated
  },

  getAll: (): Meeting[] => {
    return Array.from(meetings.values())
  },

  delete: (id: string): boolean => {
    return meetings.delete(id)
  },
}

