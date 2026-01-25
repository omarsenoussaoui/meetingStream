"""
Data models for MeetStream API
"""
from typing import Optional, List, Literal
from datetime import datetime
from pydantic import BaseModel, EmailStr, Field


# User Models
class UserBase(BaseModel):
    name: str
    email: EmailStr


class UserCreate(UserBase):
    password: str = Field(..., min_length=6)


class User(UserBase):
    id: str
    created_at: datetime

    class Config:
        from_attributes = True


class UserResponse(UserBase):
    id: str


# Auth Models
class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class UpdateProfileRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)


class AuthResponse(BaseModel):
    success: bool
    message: Optional[str] = None
    user: Optional[UserResponse] = None
    token: Optional[str] = None


# Participant Models
class ParticipantBase(BaseModel):
    name: str
    mode: Literal["audio-video", "audio-only", "observer"]


class Participant(ParticipantBase):
    id: str
    user_id: Optional[str] = None
    joined_at: datetime
    is_host: bool = False

    class Config:
        from_attributes = True
        json_encoders = {
            datetime: lambda v: v.isoformat()
        }


# Meeting Models
class MeetingBase(BaseModel):
    title: str
    visibility: Literal["private", "public"]
    enable_chat: bool = True
    enable_recording: bool = False
    allow_screen_share: bool = True


class MeetingCreate(MeetingBase):
    scheduled_at: Optional[str] = None  # ISO datetime string
    duration: Optional[str] = None


class Meeting(MeetingBase):
    id: str
    code: str
    host_id: Optional[str] = None  # Can be None for anonymous users
    host_name: str
    created_at: datetime
    scheduled_at: Optional[datetime] = None
    duration: Optional[str] = None
    participants: List[Participant] = []
    status: Literal["scheduled", "active", "ended"] = "scheduled"

    class Config:
        from_attributes = True
        json_encoders = {
            datetime: lambda v: v.isoformat()
        }


class MeetingResponse(BaseModel):
    success: bool
    message: Optional[str] = None
    meeting: Optional[Meeting] = None
    link: Optional[str] = None


# Join Meeting Models
class JoinMeetingRequest(BaseModel):
    code: str
    name: str
    mode: Literal["audio-video", "audio-only", "observer"] = "audio-video"


class JoinMeetingResponse(BaseModel):
    success: bool
    message: Optional[str] = None
    meeting: Optional[Meeting] = None
    participant: Optional[Participant] = None


