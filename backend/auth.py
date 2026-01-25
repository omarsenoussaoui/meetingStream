"""
Authentication utilities - JWT tokens and password hashing
"""
from datetime import datetime, timedelta
from typing import Optional
import jwt
import bcrypt
import os
from dotenv import load_dotenv

load_dotenv()

# JWT Secret (should be in environment variable)
# IMPORTANT: This must match the secret used in Next.js (lib/auth.ts)
# Default secret is "your-secret-key-change-in-production" to match Next.js
JWT_SECRET = os.getenv("JWT_SECRET", "your-secret-key-change-in-production")
JWT_ALGORITHM = "HS256"
JWT_EXPIRATION_HOURS = 24 * 7  # 7 days


def hash_password(password: str) -> str:
    """Hash a password using bcrypt"""
    salt = bcrypt.gensalt()
    hashed = bcrypt.hashpw(password.encode('utf-8'), salt)
    return hashed.decode('utf-8')


def verify_password(password: str, hashed: str) -> bool:
    """Verify a password against a hash"""
    return bcrypt.checkpw(password.encode('utf-8'), hashed.encode('utf-8'))


def generate_token(user_id: str, email: str) -> str:
    """Generate JWT token"""
    payload = {
        "userId": user_id,
        "email": email,
        "exp": datetime.utcnow() + timedelta(hours=JWT_EXPIRATION_HOURS),
        "iat": datetime.utcnow()
    }
    token = jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)
    return token


def verify_token(token: str) -> Optional[dict]:
    """Verify and decode JWT token"""
    try:
        print(f"[DEBUG] Verifying token with secret: {JWT_SECRET[:20]}...")
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        print(f"[DEBUG] Token verified successfully, payload: {payload}")
        return {
            "userId": payload.get("userId"),
            "email": payload.get("email")
        }
    except jwt.ExpiredSignatureError as e:
        print(f"[DEBUG] Token expired: {e}")
        return None
    except jwt.InvalidTokenError as e:
        print(f"[DEBUG] Invalid token: {e}")
        # Try to decode without verification to see what's wrong
        try:
            unverified = jwt.decode(token, options={"verify_signature": False})
            print(f"[DEBUG] Token payload (unverified): {unverified}")
        except Exception as decode_error:
            print(f"[DEBUG] Failed to decode token: {decode_error}")
        return None
    except Exception as e:
        print(f"[DEBUG] Unexpected error verifying token: {e}")
        import traceback
        traceback.print_exc()
        return None


def extract_token_from_header(auth_header: Optional[str]) -> Optional[str]:
    """Extract token from Authorization header"""
    if not auth_header:
        return None
    
    if auth_header.startswith("Bearer "):
        return auth_header[7:]
    
    return None


