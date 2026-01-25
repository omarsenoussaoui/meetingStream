import { NextRequest, NextResponse } from "next/server"
import { joinMeetingSchema } from "@/lib/validation"
import { meetingDb, generateId } from "@/lib/db"

// GET route to check if a meeting code is valid (without joining)
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const code = searchParams.get("code")

    if (!code) {
      return NextResponse.json(
        { success: false, message: "Code de réunion requis" },
        { status: 400 }
      )
    }

    const normalizedCode = code.trim().toUpperCase()
    const meeting = meetingDb.findByCode(normalizedCode)

    if (!meeting) {
      return NextResponse.json(
        { success: false, message: "Code de réunion invalide", exists: false },
        { status: 404 }
      )
    }

    // Return basic meeting info (without sensitive data)
    return NextResponse.json({
      success: true,
      exists: true,
      meeting: {
        id: meeting.id,
        title: meeting.title,
        code: meeting.code,
        status: meeting.status,
        scheduledAt: meeting.scheduledAt,
        hostName: meeting.hostName,
      },
    })
  } catch (error) {
    console.error("Check meeting code error:", error)
    return NextResponse.json(
      { success: false, message: "Erreur serveur" },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    // Parse and validate request body
    const body = await request.json()
    const validatedData = joinMeetingSchema.parse(body)

    // Normalize code to uppercase for consistency
    const normalizedCode = validatedData.code.trim().toUpperCase()

    // Find meeting by code (case-insensitive search)
    const meeting = meetingDb.findByCode(normalizedCode)
    
    if (!meeting) {
      return NextResponse.json(
        { success: false, message: "Code de réunion invalide" },
        { status: 404 }
      )
    }

    // Check if meeting is ended
    if (meeting.status === "ended") {
      return NextResponse.json(
        { success: false, message: "Cette réunion est terminée" },
        { status: 400 }
      )
    }

    // Check if meeting is scheduled for the future
    if (meeting.status === "scheduled" && meeting.scheduledAt) {
      const now = new Date()
      const scheduledTime = new Date(meeting.scheduledAt)
      
      // Allow joining 5 minutes before scheduled time
      const joinWindow = new Date(scheduledTime.getTime() - 5 * 60 * 1000)
      
      if (now < joinWindow) {
        return NextResponse.json(
          { 
            success: false, 
            message: `Cette réunion est programmée pour ${scheduledTime.toLocaleString("fr-FR")}. Vous pourrez rejoindre 5 minutes avant.` 
          },
          { status: 400 }
        )
      }
    }

    // Check if user with same name already exists in the meeting
    // (In a real app, you'd check by userId, but for now we check by name)
    const existingParticipant = meeting.participants.find(
      (p) => p.name.toLowerCase() === validatedData.name.trim().toLowerCase()
    )

    let participant
    let updatedMeeting

    if (existingParticipant) {
      // Update existing participant's mode and joinedAt
      participant = {
        ...existingParticipant,
        mode: validatedData.mode,
        joinedAt: new Date(),
      }

      const updatedParticipants = meeting.participants.map((p) =>
        p.id === existingParticipant.id ? participant : p
      )

      updatedMeeting = meetingDb.update(meeting.id, {
        participants: updatedParticipants,
        status: meeting.status === "scheduled" ? "active" : meeting.status,
      })
    } else {
      // Create new participant
      participant = {
        id: generateId(),
        name: validatedData.name.trim(),
        joinedAt: new Date(),
        mode: validatedData.mode,
        isHost: false,
      }

      // Add participant to meeting
      updatedMeeting = meetingDb.update(meeting.id, {
        participants: [...meeting.participants, participant],
        status: meeting.status === "scheduled" ? "active" : meeting.status,
      })
    }

    if (!updatedMeeting) {
      return NextResponse.json(
        { success: false, message: "Erreur lors de la jonction à la réunion" },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      message: "Vous avez rejoint la réunion avec succès",
      meeting: updatedMeeting,
      participant,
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

    console.error("Join meeting error:", error)
    return NextResponse.json(
      { success: false, message: "Erreur serveur lors de la jonction" },
      { status: 500 }
    )
  }
}

