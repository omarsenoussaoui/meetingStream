import { NextRequest, NextResponse } from "next/server"
import { meetingDb } from "@/lib/db"
import { extractTokenFromHeader, verifyToken } from "@/lib/auth"
import { userDb } from "@/lib/db"

export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get("authorization")
    const token = extractTokenFromHeader(authHeader)

    let meetings: any[] = []

    if (token) {
      // If authenticated, return user's meetings
      const decoded = verifyToken(token)
      if (decoded) {
        const user = userDb.findById(decoded.userId)
        if (user) {
          // Get user's meetings (as host)
          const userMeetings = meetingDb.findByHostId(user.id)

          // Also get meetings where user is a participant
          const allMeetings = meetingDb.getAll()
          const participantMeetings = allMeetings.filter((m) =>
            m.participants.some((p) => p.userId === user.id)
          )

          // Combine and remove duplicates
          meetings = [
            ...userMeetings,
            ...participantMeetings.filter((m) => !userMeetings.find((um) => um.id === m.id)),
          ]
        }
      }
    }

    // Sort by creation date (most recent first)
    meetings = meetings.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())

    // Format meetings for response (exclude sensitive data)
    const formattedMeetings = meetings.map((meeting) => ({
      id: meeting.id,
      title: meeting.title,
      code: meeting.code,
      hostName: meeting.hostName,
      createdAt: meeting.createdAt,
      scheduledAt: meeting.scheduledAt,
      status: meeting.status,
      duration: meeting.duration,
      participantCount: meeting.participants?.length || 0,
    }))

    return NextResponse.json({
      success: true,
      meetings: formattedMeetings,
    })
  } catch (error) {
    console.error("List meetings error:", error)
    return NextResponse.json(
      { success: false, message: "Erreur serveur" },
      { status: 500 }
    )
  }
}

