// Types pour le backend

export interface User {
  id: string
  name: string
  email: string
  password: string // hashé
  createdAt: Date
}

export interface Meeting {
  id: string
  title: string
  code: string
  hostId: string
  hostName: string
  createdAt: Date
  scheduledAt?: Date
  duration?: string
  visibility: "private" | "public"
  enableChat: boolean
  enableRecording: boolean
  allowScreenShare: boolean
  participants: Participant[]
  status: "scheduled" | "active" | "ended"
}

export interface Participant {
  id: string
  userId?: string
  name: string
  joinedAt: Date
  mode: "audio-video" | "audio-only" | "observer"
  isHost: boolean
}

export interface AuthResponse {
  success: boolean
  message?: string
  user?: {
    id: string
    name: string
    email: string
  }
  token?: string
}

export interface MeetingResponse {
  success: boolean
  message?: string
  meeting?: Meeting
}

export interface LoginRequest {
  email: string
  password: string
}

export interface SignupRequest {
  name: string
  email: string
  password: string
}

export interface CreateMeetingRequest {
  title: string
  scheduledAt?: Date
  duration?: string
  visibility: "private" | "public"
  enableChat: boolean
  enableRecording: boolean
  allowScreenShare: boolean
}

