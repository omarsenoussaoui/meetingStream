import { NextRequest, NextResponse } from "next/server"
import { createMeetingSchema } from "@/lib/validation"
import { meetingDb, generateId } from "@/lib/db"
import { extractTokenFromHeader, verifyToken } from "@/lib/auth"
import { userDb } from "@/lib/db"

export async function POST(request: NextRequest) {
  try {
    // Validate request body
    const body = await request.json()
    const validatedData = createMeetingSchema.parse(body)

    // Authentication is optional - if user is authenticated, use their info, otherwise create anonymous meeting
    const authHeader = request.headers.get("authorization")
    const token = extractTokenFromHeader(authHeader)
    
    let hostId: string = "anonymous"
    let hostName: string = "Organisateur"

    if (token) {
      const decoded = verifyToken(token)
      if (decoded) {
        const user = userDb.findById(decoded.userId)
        if (user) {
          hostId = user.id
          hostName = user.name
        }
      }
    }

    // Determine meeting status and scheduledAt
    let scheduledAt: Date | undefined = undefined
    let status: "scheduled" | "active" = "active"

    if (validatedData.scheduledAt) {
      scheduledAt = new Date(validatedData.scheduledAt)
      status = "scheduled"
    } else {
      // If startNow is true or not specified, start immediately
      status = "active"
    }

    // Generate unique meeting code
    let code: string
    let codeExists = true
    let attempts = 0
    do {
      code = Math.random().toString(36).substring(2, 8).toUpperCase()
      codeExists = meetingDb.findByCode(code) !== undefined
      attempts++
      if (attempts > 10) {
        // Fallback: add timestamp to ensure uniqueness
        code = code + Math.random().toString(36).substring(2, 4).toUpperCase()
        codeExists = false
      }
    } while (codeExists)

    // Create meeting
    const meeting = meetingDb.create({
      id: generateId(),
      title: validatedData.title,
      code,
      hostId,
      hostName,
      createdAt: new Date(),
      scheduledAt,
      duration: validatedData.duration,
      visibility: validatedData.visibility,
      enableChat: validatedData.enableChat,
      enableRecording: validatedData.enableRecording,
      allowScreenShare: validatedData.allowScreenShare,
      participants: [],
      status,
    })

    // Generate meeting link
    const origin = request.headers.get("origin") || request.nextUrl.origin
    const meetingLink = `${origin}/join?code=${code}`

    return NextResponse.json({
      success: true,
      message: "Réunion créée avec succès",
      meeting,
      link: meetingLink,
    })
  } catch (error: any) {
    // Handle Zod validation errors
    if (error.name === "ZodError") {
      const firstError = error.errors[0]
      return NextResponse.json(
        { 
          success: false, 
          message: firstError?.message || "Données invalides" 
        },
        { status: 400 }
      )
    }

    // Handle JSON parse errors
    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { success: false, message: "Format de données invalide" },
        { status: 400 }
      )
    }

    console.error("Create meeting error:", error)
    return NextResponse.json(
      { success: false, message: "Erreur serveur lors de la création de la réunion" },
      { status: 500 }
    )
  }
}

