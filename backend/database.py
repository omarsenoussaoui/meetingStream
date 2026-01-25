"""
Database operations using SQLAlchemy
"""
from typing import Optional, List, Dict, Any
from datetime import datetime
from sqlalchemy.orm import Session
from sqlalchemy import or_
import random
import string

from db_models import User, Meeting, Participant
from db import SessionLocal


class Database:
    """Database operations class"""
    
    def __init__(self):
        pass
    
    def _get_session(self) -> Session:
        """Get database session"""
        return SessionLocal()
    
    # ID Generation (using UUID from db_models, but keeping for backward compatibility)
    def generate_id(self) -> str:
        """Generate unique ID (now handled by UUID in models)"""
        import uuid
        return str(uuid.uuid4())
    
    # User operations
    def create_user(self, user_data: dict) -> Dict[str, Any]:
        """Create a new user"""
        db = self._get_session()
        try:
            user = User(
                name=user_data["name"],
                email=user_data["email"],
                password_hash=user_data.get("password_hash", "")
            )
            db.add(user)
            db.commit()
            db.refresh(user)
            return {
                "id": user.id,
                "name": user.name,
                "email": user.email,
                "created_at": user.created_at
            }
        finally:
            db.close()
    
    def find_user_by_id(self, user_id: str) -> Optional[Dict[str, Any]]:
        """Find user by ID"""
        db = self._get_session()
        try:
            user = db.query(User).filter(User.id == user_id).first()
            if not user:
                return None
            return {
                "id": user.id,
                "name": user.name,
                "email": user.email,
                "created_at": user.created_at,
                "password_hash": user.password_hash
            }
        finally:
            db.close()
    
    def find_user_by_email(self, email: str) -> Optional[Dict[str, Any]]:
        """Find user by email"""
        db = self._get_session()
        try:
            user = db.query(User).filter(User.email == email).first()
            if not user:
                return None
            return {
                "id": user.id,
                "name": user.name,
                "email": user.email,
                "created_at": user.created_at,
                "password_hash": user.password_hash
            }
        finally:
            db.close()
    
    def get_all_users(self) -> List[Dict[str, Any]]:
        """Get all users"""
        db = self._get_session()
        try:
            users = db.query(User).all()
            return [
                {
                    "id": u.id,
                    "name": u.name,
                    "email": u.email,
                    "created_at": u.created_at
                }
                for u in users
            ]
        finally:
            db.close()
    
    def update_user(self, user_id: str, updates: dict) -> Optional[Dict[str, Any]]:
        """Update user information"""
        db = self._get_session()
        try:
            user = db.query(User).filter(User.id == user_id).first()
            if not user:
                return None
            
            # Update only allowed fields
            if "name" in updates:
                user.name = updates["name"]
            
            db.commit()
            db.refresh(user)
            
            return {
                "id": user.id,
                "name": user.name,
                "email": user.email,
                "created_at": user.created_at,
                "password_hash": user.password_hash
            }
        finally:
            db.close()
    
    # Meeting operations
    def create_meeting(self, meeting_data: dict) -> Dict[str, Any]:
        """Create a new meeting"""
        db = self._get_session()
        try:
            # Ensure code is uppercase for case-insensitive matching
            code = meeting_data["code"].strip().upper()
            meeting = Meeting(
                code=code,
                title=meeting_data["title"],
                host_id=meeting_data.get("host_id"),
                host_name=meeting_data["host_name"],
                scheduled_at=meeting_data.get("scheduled_at"),
                duration=meeting_data.get("duration"),
                visibility=meeting_data["visibility"],
                enable_chat=meeting_data.get("enable_chat", True),
                enable_recording=meeting_data.get("enable_recording", False),
                allow_screen_share=meeting_data.get("allow_screen_share", True),
                status=meeting_data.get("status", "scheduled")
            )
            db.add(meeting)
            db.commit()
            db.refresh(meeting)
            
            # Load participants
            participants_data = []
            for p in meeting.participants:
                participants_data.append({
                    "id": p.id,
                    "name": p.name,
                    "mode": p.mode,
                    "user_id": p.user_id,
                    "joined_at": p.joined_at,
                    "is_host": p.is_host
                })
            
            return {
                "id": meeting.id,
                "code": meeting.code,
                "title": meeting.title,
                "host_id": meeting.host_id,
                "host_name": meeting.host_name,
                "created_at": meeting.created_at,
                "scheduled_at": meeting.scheduled_at,
                "duration": meeting.duration,
                "visibility": meeting.visibility,
                "enable_chat": meeting.enable_chat,
                "enable_recording": meeting.enable_recording,
                "allow_screen_share": meeting.allow_screen_share,
                "participants": participants_data,
                "status": meeting.status
            }
        finally:
            db.close()
    
    def find_meeting_by_id(self, meeting_id: str) -> Optional[Dict[str, Any]]:
        """Find meeting by ID"""
        db = self._get_session()
        try:
            meeting = db.query(Meeting).filter(Meeting.id == meeting_id).first()
            if not meeting:
                return None
            
            # Load participants
            participants_data = []
            for p in meeting.participants:
                participants_data.append({
                    "id": p.id,
                    "name": p.name,
                    "mode": p.mode,
                    "user_id": p.user_id,
                    "joined_at": p.joined_at,
                    "is_host": p.is_host
                })
            
            return {
                "id": meeting.id,
                "code": meeting.code,
                "title": meeting.title,
                "host_id": meeting.host_id,
                "host_name": meeting.host_name,
                "created_at": meeting.created_at,
                "scheduled_at": meeting.scheduled_at,
                "duration": meeting.duration,
                "visibility": meeting.visibility,
                "enable_chat": meeting.enable_chat,
                "enable_recording": meeting.enable_recording,
                "allow_screen_share": meeting.allow_screen_share,
                "participants": participants_data,
                "status": meeting.status
            }
        finally:
            db.close()
    
    def find_meeting_by_code(self, code: str) -> Optional[Dict[str, Any]]:
        """Find meeting by code (case-insensitive)"""
        db = self._get_session()
        try:
            normalized_code = code.strip().upper()
            meeting = db.query(Meeting).filter(Meeting.code == normalized_code).first()
            if not meeting:
                return None
            
            # Load participants
            participants_data = []
            for p in meeting.participants:
                participants_data.append({
                    "id": p.id,
                    "name": p.name,
                    "mode": p.mode,
                    "user_id": p.user_id,
                    "joined_at": p.joined_at,
                    "is_host": p.is_host
                })
            
            return {
                "id": meeting.id,
                "code": meeting.code,
                "title": meeting.title,
                "host_id": meeting.host_id,
                "host_name": meeting.host_name,
                "created_at": meeting.created_at,
                "scheduled_at": meeting.scheduled_at,
                "duration": meeting.duration,
                "visibility": meeting.visibility,
                "enable_chat": meeting.enable_chat,
                "enable_recording": meeting.enable_recording,
                "allow_screen_share": meeting.allow_screen_share,
                "participants": participants_data,
                "status": meeting.status
            }
        finally:
            db.close()
    
    def find_meetings_by_host(self, host_id: str) -> List[Dict[str, Any]]:
        """Find meetings by host ID"""
        db = self._get_session()
        try:
            meetings = db.query(Meeting).filter(Meeting.host_id == host_id).all()
            result = []
            for meeting in meetings:
                participants_data = []
                for p in meeting.participants:
                    participants_data.append({
                        "id": p.id,
                        "name": p.name,
                        "mode": p.mode,
                        "user_id": p.user_id,
                        "joined_at": p.joined_at,
                        "is_host": p.is_host
                    })
                
                result.append({
                    "id": meeting.id,
                    "code": meeting.code,
                    "title": meeting.title,
                    "host_id": meeting.host_id,
                    "host_name": meeting.host_name,
                    "created_at": meeting.created_at,
                    "scheduled_at": meeting.scheduled_at,
                    "duration": meeting.duration,
                    "visibility": meeting.visibility,
                    "enable_chat": meeting.enable_chat,
                    "enable_recording": meeting.enable_recording,
                    "allow_screen_share": meeting.allow_screen_share,
                    "participants": participants_data,
                    "status": meeting.status
                })
            return result
        finally:
            db.close()
    
    def update_meeting(self, meeting_id: str, updates: dict) -> Optional[Dict[str, Any]]:
        """Update a meeting"""
        db = self._get_session()
        try:
            meeting = db.query(Meeting).filter(Meeting.id == meeting_id).first()
            if not meeting:
                return None
            
            # Update fields
            for key, value in updates.items():
                if hasattr(meeting, key) and key != "participants":
                    setattr(meeting, key, value)
            
            db.commit()
            db.refresh(meeting)
            
            # Load participants
            participants_data = []
            for p in meeting.participants:
                participants_data.append({
                    "id": p.id,
                    "name": p.name,
                    "mode": p.mode,
                    "user_id": p.user_id,
                    "joined_at": p.joined_at,
                    "is_host": p.is_host
                })
            
            return {
                "id": meeting.id,
                "code": meeting.code,
                "title": meeting.title,
                "host_id": meeting.host_id,
                "host_name": meeting.host_name,
                "created_at": meeting.created_at,
                "scheduled_at": meeting.scheduled_at,
                "duration": meeting.duration,
                "visibility": meeting.visibility,
                "enable_chat": meeting.enable_chat,
                "enable_recording": meeting.enable_recording,
                "allow_screen_share": meeting.allow_screen_share,
                "participants": participants_data,
                "status": meeting.status
            }
        finally:
            db.close()
    
    def get_all_meetings(self) -> List[Dict[str, Any]]:
        """Get all meetings"""
        db = self._get_session()
        try:
            meetings = db.query(Meeting).all()
            result = []
            for meeting in meetings:
                participants_data = []
                for p in meeting.participants:
                    participants_data.append({
                        "id": p.id,
                        "name": p.name,
                        "mode": p.mode,
                        "user_id": p.user_id,
                        "joined_at": p.joined_at,
                        "is_host": p.is_host
                    })
                
                result.append({
                    "id": meeting.id,
                    "code": meeting.code,
                    "title": meeting.title,
                    "host_id": meeting.host_id,
                    "host_name": meeting.host_name,
                    "created_at": meeting.created_at,
                    "scheduled_at": meeting.scheduled_at,
                    "duration": meeting.duration,
                    "visibility": meeting.visibility,
                    "enable_chat": meeting.enable_chat,
                    "enable_recording": meeting.enable_recording,
                    "allow_screen_share": meeting.allow_screen_share,
                    "participants": participants_data,
                    "status": meeting.status
                })
            return result
        finally:
            db.close()
    
    def delete_meeting(self, meeting_id: str) -> bool:
        """Delete a meeting"""
        db = self._get_session()
        try:
            meeting = db.query(Meeting).filter(Meeting.id == meeting_id).first()
            if not meeting:
                return False
            db.delete(meeting)
            db.commit()
            return True
        finally:
            db.close()
    
    # Participant operations
    def generate_participant_id(self) -> str:
        """Generate unique participant ID"""
        import uuid
        return str(uuid.uuid4())
    
    def add_participant_to_meeting(self, meeting_id: str, participant_data: dict) -> Dict[str, Any]:
        """Add a participant to a meeting"""
        db = self._get_session()
        try:
            participant = Participant(
                meeting_id=meeting_id,
                user_id=participant_data.get("user_id"),
                name=participant_data["name"],
                mode=participant_data.get("mode", "audio-video"),
                is_host=participant_data.get("is_host", False)
            )
            db.add(participant)
            db.commit()
            db.refresh(participant)
            return {
                "id": participant.id,
                "name": participant.name,
                "mode": participant.mode,
                "user_id": participant.user_id,
                "joined_at": participant.joined_at,
                "is_host": participant.is_host
            }
        finally:
            db.close()
    
    def update_participant(self, participant_id: str, updates: dict) -> Optional[Dict[str, Any]]:
        """Update a participant"""
        db = self._get_session()
        try:
            participant = db.query(Participant).filter(Participant.id == participant_id).first()
            if not participant:
                return None
            
            for key, value in updates.items():
                if hasattr(participant, key):
                    setattr(participant, key, value)
            
            db.commit()
            db.refresh(participant)
            return {
                "id": participant.id,
                "name": participant.name,
                "mode": participant.mode,
                "user_id": participant.user_id,
                "joined_at": participant.joined_at,
                "is_host": participant.is_host
            }
        finally:
            db.close()
    
    def find_participant_by_name_in_meeting(self, meeting_id: str, name: str) -> Optional[Dict[str, Any]]:
        """Find participant by name in a meeting (case-insensitive)"""
        from sqlalchemy import func
        db = self._get_session()
        try:
            participant = db.query(Participant).filter(
                Participant.meeting_id == meeting_id,
                func.lower(Participant.name) == name.lower().strip()
            ).first()
            if not participant:
                return None
            return {
                "id": participant.id,
                "name": participant.name,
                "mode": participant.mode,
                "user_id": participant.user_id,
                "joined_at": participant.joined_at,
                "is_host": participant.is_host
            }
        finally:
            db.close()
    
    def remove_participant_from_meeting(self, meeting_id: str, participant_id: str) -> bool:
        """Remove a participant from a meeting"""
        db = self._get_session()
        try:
            participant = db.query(Participant).filter(
                Participant.id == participant_id,
                Participant.meeting_id == meeting_id
            ).first()
            if not participant:
                return False
            db.delete(participant)
            db.commit()
            return True
        except Exception as e:
            print(f"[ERROR] Error removing participant: {e}")
            db.rollback()
            return False
        finally:
            db.close()
    
    def remove_participant_by_name_from_meeting(self, meeting_id: str, participant_name: str) -> bool:
        """Remove a participant from a meeting by name"""
        from sqlalchemy import func
        db = self._get_session()
        try:
            participant = db.query(Participant).filter(
                Participant.meeting_id == meeting_id,
                func.lower(Participant.name) == participant_name.lower().strip()
            ).first()
            if not participant:
                return False
            db.delete(participant)
            db.commit()
            return True
        except Exception as e:
            print(f"[ERROR] Error removing participant by name: {e}")
            db.rollback()
            return False
        finally:
            db.close()


# Global database instance
db = Database()
