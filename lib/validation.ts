import { z } from "zod"

// Validation schemas
export const loginSchema = z.object({
  email: z.string().email("Email invalide"),
  password: z.string().min(6, "Le mot de passe doit contenir au moins 6 caractères"),
})

export const signupSchema = z.object({
  name: z.string().min(2, "Le nom doit contenir au moins 2 caractères"),
  email: z.string().email("Email invalide"),
  password: z.string().min(6, "Le mot de passe doit contenir au moins 6 caractères"),
})

export const createMeetingSchema = z.object({
  title: z.string().min(1, "Le titre est requis"),
  scheduledAt: z.string().optional(), // ISO datetime string or empty string
  duration: z.string().optional(),
  visibility: z.enum(["private", "public"]),
  enableChat: z.boolean().default(true),
  enableRecording: z.boolean().default(false),
  allowScreenShare: z.boolean().default(true),
}).refine((data) => {
  // If scheduledAt is provided, it must be a valid date string
  if (data.scheduledAt && data.scheduledAt.trim() !== "") {
    const date = new Date(data.scheduledAt)
    return !isNaN(date.getTime())
  }
  return true
}, {
  message: "La date de programmation est invalide",
  path: ["scheduledAt"],
})

export const joinMeetingSchema = z.object({
  code: z.string().min(1, "Le code de réunion est requis"),
  name: z.string().min(1, "Votre nom est requis"),
  mode: z.enum(["audio-video", "audio-only", "observer"]).default("audio-video"),
})

