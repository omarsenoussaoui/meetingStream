"""
Authentication routes
"""
from fastapi import APIRouter, HTTPException, Depends, Header
from typing import Optional
from datetime import datetime

from models import UserCreate, LoginRequest, AuthResponse, UserResponse, UpdateProfileRequest
from database import db
from auth import hash_password, verify_password, generate_token, verify_token, extract_token_from_header

router = APIRouter()


@router.post("/signup", response_model=AuthResponse)
async def signup(user_data: UserCreate):
    """Create a new user account"""
    # Check if user already exists
    existing_user = db.find_user_by_email(user_data.email)
    if existing_user:
        raise HTTPException(
            status_code=409,
            detail="Cet email est déjà utilisé"
        )
    
    # Hash password
    hashed_password = hash_password(user_data.password)
    
    # Create user with password hash
    user = db.create_user({
        "name": user_data.name,
        "email": user_data.email,
        "password_hash": hashed_password
    })
    
    # Generate token
    token = generate_token(user["id"], user["email"])
    
    return {
        "success": True,
        "message": "Compte créé avec succès",
        "user": UserResponse(
            id=user["id"],
            name=user["name"],
            email=user["email"]
        ),
        "token": token
    }


@router.post("/login", response_model=AuthResponse)
async def login(credentials: LoginRequest):
    """Login user"""
    # Find user by email
    user = db.find_user_by_email(credentials.email)
    if not user:
        raise HTTPException(
            status_code=401,
            detail="Email ou mot de passe incorrect"
        )
    
    # Verify password (password hash is now stored in the database)
    stored_password_hash = user.get("password_hash")
    if not stored_password_hash or not verify_password(credentials.password, stored_password_hash):
        raise HTTPException(
            status_code=401,
            detail="Email ou mot de passe incorrect"
        )
    
    # Generate token
    token = generate_token(user["id"], user["email"])
    
    return {
        "success": True,
        "message": "Connexion réussie",
        "user": UserResponse(
            id=user["id"],
            name=user["name"],
            email=user["email"]
        ),
        "token": token
    }


@router.get("/me", response_model=AuthResponse)
async def get_me(authorization: Optional[str] = Header(None)):
    """Get current user information"""
    token = extract_token_from_header(authorization)
    
    if not token:
        raise HTTPException(
            status_code=401,
            detail="Token manquant"
        )
    
    decoded = verify_token(token)
    if not decoded:
        raise HTTPException(
            status_code=401,
            detail="Token invalide"
        )
    
    user = db.find_user_by_id(decoded["userId"])
    if not user:
        raise HTTPException(
            status_code=404,
            detail="Utilisateur non trouvé"
        )
    
    return {
        "success": True,
        "user": UserResponse(
            id=user["id"],
            name=user["name"],
            email=user["email"]
        )
    }


@router.patch("/update", response_model=AuthResponse)
async def update_profile(
    update_data: UpdateProfileRequest,
    authorization: Optional[str] = Header(None)
):
    """Update user profile"""
    token = extract_token_from_header(authorization)
    
    if not token:
        raise HTTPException(
            status_code=401,
            detail="Token manquant"
        )
    
    decoded = verify_token(token)
    if not decoded:
        raise HTTPException(
            status_code=401,
            detail="Token invalide"
        )
    
    user = db.find_user_by_id(decoded["userId"])
    if not user:
        raise HTTPException(
            status_code=404,
            detail="Utilisateur non trouvé"
        )
    
    # Update user
    updated_user = db.update_user(decoded["userId"], {
        "name": update_data.name
    })
    
    if not updated_user:
        raise HTTPException(
            status_code=500,
            detail="Erreur lors de la mise à jour"
        )
    
    return {
        "success": True,
        "message": "Profil mis à jour avec succès",
        "user": UserResponse(
            id=updated_user["id"],
            name=updated_user["name"],
            email=updated_user["email"]
        )
    }

