import { NextRequest, NextResponse } from "next/server"
import { meetingDb } from "@/lib/db"

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const meeting = meetingDb.findById(params.id)

    if (!meeting) {
      return NextResponse.json(
        { success: false, message: "Réunion non trouvée" },
        { status: 404 }
      )
    }

    return NextResponse.json({
      success: true,
      meeting,
    })
  } catch (error) {
    console.error("Get meeting error:", error)
    return NextResponse.json(
      { success: false, message: "Erreur serveur" },
      { status: 500 }
    )
  }
}

