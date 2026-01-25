"""
SQLAlchemy database models
"""
from sqlalchemy import Column, String, DateTime, Boolean, Text, ForeignKey, JSON
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import relationship
from datetime import datetime
import uuid

Base = declarative_base()


class User(Base):
    """User model"""
    __tablename__ = "users"
    
    id = Column(String(255), primary_key=True, default=lambda: str(uuid.uuid4()))
    name = Column(String(255), nullable=False)
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    
    # Relationships
    meetings = relationship("Meeting", back_populates="host_user", foreign_keys="Meeting.host_id")


class Meeting(Base):
    """Meeting model"""
    __tablename__ = "meetings"
    
    id = Column(String(255), primary_key=True, default=lambda: str(uuid.uuid4()))
    code = Column(String(20), unique=True, nullable=False, index=True)
    title = Column(String(255), nullable=False)
    host_id = Column(String(255), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    host_name = Column(String(255), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    scheduled_at = Column(DateTime, nullable=True)
    duration = Column(String(50), nullable=True)
    visibility = Column(String(20), nullable=False, default="private")  # private, public
    enable_chat = Column(Boolean, default=True, nullable=False)
    enable_recording = Column(Boolean, default=False, nullable=False)
    allow_screen_share = Column(Boolean, default=True, nullable=False)
    status = Column(String(20), default="scheduled", nullable=False)  # scheduled, active, ended
    
    # Relationships
    host_user = relationship("User", foreign_keys=[host_id], back_populates="meetings")
    participants = relationship("Participant", back_populates="meeting", cascade="all, delete-orphan")


class Participant(Base):
    """Participant model"""
    __tablename__ = "participants"
    
    id = Column(String(255), primary_key=True, default=lambda: str(uuid.uuid4()))
    meeting_id = Column(String(255), ForeignKey("meetings.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(255), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    name = Column(String(255), nullable=False)
    mode = Column(String(20), nullable=False, default="audio-video")  # audio-video, audio-only, observer
    joined_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    is_host = Column(Boolean, default=False, nullable=False)
    
    # Relationships
    meeting = relationship("Meeting", back_populates="participants")
    user = relationship("User")

