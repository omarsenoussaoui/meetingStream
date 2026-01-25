"""
Meeting routes
"""
from fastapi import APIRouter, HTTPException, Header, Request
from fastapi.responses import JSONResponse
from typing import Optional
from datetime import datetime
import random
import string

from models import (
    MeetingCreate, MeetingResponse, JoinMeetingRequest, 
    JoinMeetingResponse, Meeting, Participant, UserResponse
)
from database import db
from auth import verify_token, extract_token_from_header

router = APIRouter()


def get_current_user_id(authorization: Optional[str] = Header(None)) -> Optional[str]:
    """Get current user ID from token (optional)"""
    token = extract_token_from_header(authorization)
    if token:
        print(f"[DEBUG] Token extracted: {token[:20]}...")
        decoded = verify_token(token)
        if decoded:
            user_id = decoded.get("userId")
            print(f"[DEBUG] Token decoded successfully, user_id: {user_id}")
            return user_id
        else:
            print("[DEBUG] Token verification failed")
            # Try to decode without verification to see what's wrong
            try:
                import jwt
                unverified = jwt.decode(token, options={"verify_signature": False})
                print(f"[DEBUG] Token payload (unverified): {unverified}")
            except Exception as e:
                print(f"[DEBUG] Failed to decode token even without verification: {e}")
    else:
        print(f"[DEBUG] No token provided, authorization header: {authorization[:50] if authorization else None}")
    return None


def generate_meeting_code() -> str:
    """Generate unique meeting code (uppercase)"""
    code = ''.join(random.choices(string.ascii_uppercase + string.digits, k=6))
    # Ensure uniqueness (code is already uppercase)
    while db.find_meeting_by_code(code):
        code = ''.join(random.choices(string.ascii_uppercase + string.digits, k=6))
    return code


@router.post("/create", response_model=MeetingResponse)
async def create_meeting(
    meeting_data: MeetingCreate,
    request: Request,
    authorization: Optional[str] = Header(None)
):
    """Create a new meeting"""
    try:
        # Get user info (optional authentication)
        user_id = get_current_user_id(authorization)
        print(f"[DEBUG] Creating meeting - user_id: {user_id}, authorization header: {authorization[:50] if authorization else None}")
        
        if not user_id:
            return JSONResponse(
                status_code=401,
                content={
                    "success": False,
                    "message": "Vous devez être connecté pour créer une réunion"
                }
            )
        
        host_id = user_id
        host_name = "Organisateur"
        
        user = db.find_user_by_id(user_id)
        if user:
            host_name = user["name"]
            print(f"[DEBUG] User found: {host_name}")
        else:
            print(f"[DEBUG] User not found for id: {user_id}")
            return JSONResponse(
                status_code=404,
                content={
                    "success": False,
                    "message": "Utilisateur non trouvé"
                }
            )
        
        # Determine meeting status and scheduled_at
        scheduled_at = None
        status = "active"
        
        if meeting_data.scheduled_at:
            try:
                scheduled_at = datetime.fromisoformat(meeting_data.scheduled_at.replace('Z', '+00:00'))
                status = "scheduled"
            except (ValueError, AttributeError):
                return JSONResponse(
                    status_code=400,
                    content={
                        "success": False,
                        "message": "Format de date invalide"
                    }
                )
        
        # Generate meeting code
        code = generate_meeting_code()
        
        # Create meeting
        meeting = db.create_meeting({
            "code": code,
            "title": meeting_data.title,
            "host_id": host_id,
            "host_name": host_name,
            "scheduled_at": scheduled_at,
            "duration": meeting_data.duration,
            "visibility": meeting_data.visibility,
            "enable_chat": meeting_data.enable_chat,
            "enable_recording": meeting_data.enable_recording,
            "allow_screen_share": meeting_data.allow_screen_share,
            "participants": [],
            "status": status
        })
        
        # Generate meeting link (using room ID instead of code)
        # Get origin from request headers (frontend URL)
        origin = request.headers.get("origin")
        if not origin:
            # Fallback: try to extract from referer or use default
            referer = request.headers.get("referer")
            if referer:
                from urllib.parse import urlparse
                parsed = urlparse(referer)
                origin = f"{parsed.scheme}://{parsed.netloc}"
            else:
                origin = "http://192.168.0.161:3000"
        
        # Ensure we use the frontend URL (not backend)
        if "8000" in origin:
            origin = origin.replace(":8000", ":3000")
        if "/api" in origin:
            origin = origin.replace("/api", "")
        
        meeting_link = f"{origin}/room/{meeting['id']}"
        print(f"[DEBUG] Generated meeting link: {meeting_link}")
        
        return {
            "success": True,
            "message": "Réunion créée avec succès",
            "meeting": meeting,
            "link": meeting_link
        }
    except Exception as e:
        print(f"[ERROR] Error creating meeting: {str(e)}")
        import traceback
        traceback.print_exc()
        # Return proper JSON response instead of raising exception
        return JSONResponse(
            status_code=500,
            content={
                "success": False,
                "message": f"Erreur lors de la création de la réunion: {str(e)}"
            }
        )


@router.post("/join", response_model=JoinMeetingResponse)
async def join_meeting(join_data: JoinMeetingRequest):
    """Join a meeting by code"""
    # Normalize code
    normalized_code = join_data.code.strip().upper()
    
    # Find meeting
    meeting = db.find_meeting_by_code(normalized_code)
    if not meeting:
        raise HTTPException(
            status_code=404,
            detail="Code de réunion invalide"
        )
    
    # Check if meeting is ended
    if meeting["status"] == "ended":
        raise HTTPException(
            status_code=400,
            detail="Cette réunion est terminée"
        )
    
    # Check if meeting is scheduled for the future
    if meeting["status"] == "scheduled" and meeting.get("scheduled_at"):
        now = datetime.utcnow()
        scheduled_time = meeting["scheduled_at"]
        if isinstance(scheduled_time, str):
            try:
                scheduled_time = datetime.fromisoformat(scheduled_time.replace('Z', '+00:00'))
            except (ValueError, AttributeError) as e:
                # Invalid date format - allow joining if we can't parse the date
                print(f"[WARNING] Invalid scheduled_at format in meeting {meeting.get('id')}: {e}")
                scheduled_time = None
        
        if scheduled_time:
            # Allow joining 5 minutes before scheduled time
            join_window = scheduled_time.timestamp() - (5 * 60)
            
            if now.timestamp() < join_window:
                try:
                    formatted_date = scheduled_time.strftime("%d/%m/%Y à %H:%M")
                except (ValueError, AttributeError):
                    formatted_date = str(scheduled_time)
                raise HTTPException(
                    status_code=400,
                    detail=f"Cette réunion est programmée pour {formatted_date}. Vous pourrez rejoindre 5 minutes avant."
                )
    
    # Participants are NOT saved to database - they are managed in memory via WebSocket
    # Just verify the meeting exists and is accessible
    
    # Update meeting status if needed
    new_status = "active" if meeting["status"] == "scheduled" else meeting["status"]
    if new_status != meeting["status"]:
        updated_meeting = db.update_meeting(meeting["id"], {
            "status": new_status
        })
        if updated_meeting:
            meeting = updated_meeting
    
    # Convert to Pydantic models for response
    from models import Meeting, Participant
    
    # Create a temporary participant object for response (not saved to DB)
    participant_model = Participant(
        id=f"temp-{datetime.utcnow().timestamp()}",
        meeting_id=meeting["id"],
        name=join_data.name.strip(),
        mode=join_data.mode,
        user_id=None,
        is_host=False,
        joined_at=datetime.utcnow()
    )
    
    # Return meeting with empty participants list (participants managed via WebSocket)
    meeting_for_model = meeting.copy()
    meeting_for_model["participants"] = []  # Participants are not stored in DB
    
    meeting_model = Meeting(**meeting_for_model)
    
    return {
        "success": True,
        "message": "Vous avez rejoint la réunion avec succès",
        "meeting": meeting_model,
        "participant": participant_model
    }


@router.get("/join")
async def check_meeting_code(code: str):
    """Check if a meeting code exists"""
    normalized_code = code.strip().upper()
    meeting = db.find_meeting_by_code(normalized_code)
    
    if not meeting:
        return JSONResponse(
            status_code=404,
            content={"success": False, "message": "Code de réunion invalide", "exists": False}
        )
    
    return {
        "success": True,
        "exists": True,
        "meeting": {
            "id": meeting["id"],
            "title": meeting["title"],
            "code": meeting["code"],
            "status": meeting["status"],
            "scheduled_at": meeting["scheduled_at"].isoformat() if meeting.get("scheduled_at") else None,
            "host_name": meeting["host_name"]
        }
    }


@router.get("/list")
async def list_meetings(authorization: Optional[str] = Header(None)):
    """List user's meetings (requires authentication)"""
    user_id = get_current_user_id(authorization)
    print(f"[DEBUG] Listing meetings - user_id: {user_id}")
    
    meetings = []
    
    if user_id:
        # Get user's meetings (as host)
        host_meetings = db.find_meetings_by_host(user_id)
        print(f"[DEBUG] Found {len(host_meetings)} meetings as host for user {user_id}")
        meetings.extend(host_meetings)
        
        # Get meetings where user is a participant
        all_meetings = db.get_all_meetings()
        participant_meetings = [
            m for m in all_meetings
            if any(
                (isinstance(p, dict) and p.get("user_id") == user_id) or 
                (hasattr(p, "user_id") and p.user_id == user_id)
                for p in m.get("participants", [])
            )
        ]
        
        # Combine and remove duplicates
        existing_ids = {m["id"] for m in meetings}
        meetings.extend([m for m in participant_meetings if m["id"] not in existing_ids])
    # If not authenticated, return empty list (user must be authenticated to see meetings)
    
    # Sort by creation date (most recent first)
    def get_sort_date(m):
        """Helper function to safely extract date for sorting"""
        created_at = m.get("created_at")
        if isinstance(created_at, datetime):
            return created_at
        elif isinstance(created_at, str):
            try:
                return datetime.fromisoformat(created_at.replace('Z', '+00:00') if 'Z' in created_at else created_at)
            except (ValueError, AttributeError):
                # Invalid date format - use current time as fallback
                return datetime.utcnow()
        else:
            return datetime.utcnow()
    
    meetings.sort(key=get_sort_date, reverse=True)
    
    # Format meetings for response (use camelCase for frontend compatibility)
    formatted_meetings = []
    for m in meetings:
        # Format created_at
        created_at_str = ""
        if m.get("created_at"):
            if isinstance(m["created_at"], datetime):
                created_at_str = m["created_at"].isoformat()
            elif isinstance(m["created_at"], str):
                created_at_str = m["created_at"]
        
        # Format scheduled_at
        scheduled_at_str = None
        if m.get("scheduled_at"):
            if isinstance(m["scheduled_at"], datetime):
                scheduled_at_str = m["scheduled_at"].isoformat()
            elif isinstance(m["scheduled_at"], str):
                scheduled_at_str = m["scheduled_at"]
        
        formatted_meetings.append({
            "id": m["id"],
            "title": m["title"],
            "code": m["code"],
            "hostName": m["host_name"],
            "createdAt": created_at_str,
            "scheduledAt": scheduled_at_str,
            "status": m["status"],
            "duration": m.get("duration"),
            "participantCount": len(m.get("participants", []))
        })
    
    print(f"[DEBUG] Returning {len(formatted_meetings)} meetings")
    return {
        "success": True,
        "meetings": formatted_meetings
    }


@router.delete("/{meeting_id}/participants/{participant_id}")
async def remove_participant(
    meeting_id: str,
    participant_id: str,
    authorization: Optional[str] = Header(None)
):
    """Remove a participant from a meeting"""
    try:
        # Verify meeting exists
        meeting = db.find_meeting_by_id(meeting_id)
        if not meeting:
            return JSONResponse(
                status_code=404,
                content={
                    "success": False,
                    "message": "Réunion non trouvée"
                }
            )
        
        # Remove participant
        success = db.remove_participant_from_meeting(meeting_id, participant_id)
        if not success:
            return JSONResponse(
                status_code=404,
                content={
                    "success": False,
                    "message": "Participant non trouvé"
                }
            )
        
        return {
            "success": True,
            "message": "Participant supprimé avec succès"
        }
    except Exception as e:
        print(f"[ERROR] Error removing participant: {str(e)}")
        import traceback
        traceback.print_exc()
        return JSONResponse(
            status_code=500,
            content={
                "success": False,
                "message": f"Erreur lors de la suppression du participant: {str(e)}"
            }
        )


@router.post("/{meeting_id}/participants/leave")
async def leave_meeting(
    meeting_id: str,
    request: Request,
    authorization: Optional[str] = Header(None)
):
    """Leave a meeting - participants are managed in memory via WebSocket, not in database"""
    try:
        # Verify meeting exists
        meeting = db.find_meeting_by_id(meeting_id)
        if not meeting:
            return JSONResponse(
                status_code=404,
                content={
                    "success": False,
                    "message": "Réunion non trouvée"
                }
            )
        
        # Participants are managed via WebSocket, not database
        # Just return success - the WebSocket will handle the actual removal
        return {
            "success": True,
            "message": "Vous avez quitté la réunion"
        }
    except Exception as e:
        print(f"[ERROR] Error leaving meeting: {str(e)}")
        import traceback
        traceback.print_exc()
        return JSONResponse(
            status_code=500,
            content={
                "success": False,
                "message": f"Erreur lors de la sortie de la réunion: {str(e)}"
            }
        )


@router.get("/{meeting_id}")
async def get_meeting(meeting_id: str):
    """Get meeting details by ID - participants are managed in memory via WebSocket"""
    meeting = db.find_meeting_by_id(meeting_id)
    
    if not meeting:
        raise HTTPException(
            status_code=404,
            detail="Réunion non trouvée"
        )
    
    # Convert to Pydantic model for response
    from models import Meeting
    
    # Participants are managed via WebSocket, not stored in database
    # Return empty participants list - actual participants are managed in memory
    meeting_for_model = meeting.copy()
    meeting_for_model["participants"] = []  # Participants are not stored in DB
    
    meeting_model = Meeting(**meeting_for_model)
    
    return {
        "success": True,
        "meeting": meeting_model
    }

