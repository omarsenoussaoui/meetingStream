import { NextRequest, NextResponse } from "next/server"
import { extractTokenFromHeader, verifyToken } from "@/lib/auth"
import { userDb } from "@/lib/db"
import { z } from "zod"

const updateProfileSchema = z.object({
  name: z.string().min(1, "Le nom ne peut pas être vide").max(255, "Le nom est trop long"),
})

export async function PATCH(request: NextRequest) {
  return handleUpdate(request)
}

export async function POST(request: NextRequest) {
  return handleUpdate(request)
}

async function handleUpdate(request: NextRequest) {
  try {
    const authHeader = request.headers.get("authorization")
    const token = extractTokenFromHeader(authHeader)

    if (!token) {
      return NextResponse.json(
        { success: false, message: "Token manquant" },
        { status: 401 }
      )
    }

    const decoded = verifyToken(token)
    if (!decoded) {
      return NextResponse.json(
        { success: false, message: "Token invalide" },
        { status: 401 }
      )
    }

    const body = await request.json()
    const validatedData = updateProfileSchema.parse(body)

    const user = userDb.findById(decoded.userId)
    if (!user) {
      return NextResponse.json(
        { success: false, message: "Utilisateur non trouvé" },
        { status: 404 }
      )
    }

    // Update user
    const updatedUser = userDb.update(decoded.userId, {
      name: validatedData.name,
    })

    if (!updatedUser) {
      return NextResponse.json(
        { success: false, message: "Erreur lors de la mise à jour" },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      message: "Profil mis à jour avec succès",
      user: {
        id: updatedUser.id,
        name: updatedUser.name,
        email: updatedUser.email,
      },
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

    console.error("Update profile error:", error)
    return NextResponse.json(
      { success: false, message: "Erreur serveur lors de la mise à jour du profil" },
      { status: 500 }
    )
  }
}

