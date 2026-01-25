"""
MeetStream Backend API - FastAPI Application
Serveur principal qui gère tout : API REST, WebSocket, messages, signalisation WebRTC
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from datetime import datetime
import os
from dotenv import load_dotenv
import socketio

from routers import auth, meetings
from db import init_db

# Load environment variables
load_dotenv()

# Initialize database tables
try:
    init_db()
    print("Database initialized successfully")
except Exception as e:
    print(f"Warning: Database initialization error: {e}")
    print("Make sure MySQL is running and the database exists")

# Create FastAPI app
app = FastAPI(
    title="MeetStream API",
    description="API backend pour l'application MeetStream - Serveur principal unifié",
    version="1.0.0"
)

# Configure CORS - Allow connections from local network
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allow all origins for local network testing
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Create Socket.IO server for WebSocket, chat, and WebRTC signaling
sio = socketio.AsyncServer(
    cors_allowed_origins=["*"],  # Allow all origins for local network testing
    async_mode='asgi',
    logger=False,  # Disable Socket.IO logger to reduce noise
    engineio_logger=False  # Disable Engine.IO logger
)

# Include routers
app.include_router(auth.router, prefix="/api/auth", tags=["auth"])
app.include_router(meetings.router, prefix="/api/meetings", tags=["meetings"])

# Store active connections (in-memory, like Zoom)
rooms = {}  # {meeting_id: {socket_id: participant_info}}
screen_sharing = {}  # {meeting_id: {socket_id: participant_info}} - tracks who is sharing screen


# ==================== WebSocket Events ====================
# Tous les événements WebSocket sont gérés ici dans le serveur principal

@sio.event
async def connect(sid, environ, auth):
    """Handle client connection"""
    print(f"[WebSocket] Client connected: {sid}")
    return True

@sio.event
async def disconnect(sid):
    """Handle client disconnection - with proper error handling for abrupt disconnections"""
    try:
        print(f"[WebSocket] 🔌 Client disconnected: {sid}")
        # Remove from all rooms
        rooms_copy = list(rooms.items())
        for meeting_id, participants in rooms_copy:
            if sid in participants:
                participant_info = participants[sid]
                participant_name = participant_info.get("name", "Unknown")
                participant_id = participant_info.get("id", "unknown")
                
                # Remove from room
                del participants[sid]
                
                # Participants are NOT stored in database - only managed in memory via WebSocket
                print(f"[WebSocket] 🗑️  Removed participant {participant_name} ({participant_id}) from meeting {meeting_id}")
                print(f"[WebSocket]   - Remaining participants in room: {len(participants)}")
                
                # Stop screen sharing if active
                if meeting_id in screen_sharing and sid in screen_sharing[meeting_id]:
                    print(f"[WebSocket]   - Stopping screen share for {participant_name}")
                    del screen_sharing[meeting_id][sid]
                    # Notify ALL participants (via serveur principal) that screen sharing stopped
                    try:
                        await sio.emit("screen-share-stopped", {
                            "socketId": sid
                        }, room=meeting_id)  # Tous reçoivent l'événement du serveur principal
                    except (ConnectionResetError, OSError) as emit_error:
                        # Connection was already closed - this is normal and expected
                        print(f"[WebSocket] ℹ️  Could not emit screen-share-stopped (connection closed): {type(emit_error).__name__}")
                    except Exception as emit_error:
                        print(f"[WebSocket] ⚠️  Unexpected error emitting screen-share-stopped: {emit_error}")
                    # Clean up empty screen sharing
                    if not screen_sharing[meeting_id]:
                        del screen_sharing[meeting_id]
                
                # Notify ALL participants (via serveur principal) - tous reçoivent l'événement
                print(f"[WebSocket] 📢 Emitting 'participant-left' to all participants in room {meeting_id}")
                try:
                    await sio.emit("participant-left", {
                        "socketId": sid,
                        "name": participant_name,
                        "id": participant_id
                    }, room=meeting_id)  # Pas de skip_sid - tous reçoivent l'événement du serveur
                except (ConnectionResetError, OSError) as emit_error:
                    # Connection was already closed - this is normal and expected
                    print(f"[WebSocket] ℹ️  Could not emit participant-left (connection closed): {type(emit_error).__name__}")
                except Exception as emit_error:
                    print(f"[WebSocket] ⚠️  Unexpected error emitting participant-left: {emit_error}")
                
                # Clean up empty rooms
                if not participants:
                    print(f"[WebSocket] 🧹 Cleaning up empty room: {meeting_id}")
                    del rooms[meeting_id]
                else:
                    print(f"[WebSocket] ✅ Room {meeting_id} still has {len(participants)} participant(s)")
                    
    except (ConnectionResetError, OSError) as e:
        # Connection was reset by remote host - this is normal when client closes abruptly
        # These errors occur when the client closes the connection before we finish cleanup
        error_type = type(e).__name__
        if "10054" not in str(e):  # WinError 10054 is expected
            print(f"[WebSocket] ℹ️  Connection reset by client {sid}: {error_type} (normal on abrupt disconnect)")
    except Exception as e:
        # Catch any other unexpected errors during disconnect cleanup
        error_type = type(e).__name__
        # Only log unexpected errors (not connection-related)
        if "Connection" not in error_type and "OSError" not in error_type:
            print(f"[WebSocket] ⚠️  Unexpected error during disconnect cleanup for {sid}: {error_type}: {e}")
            import traceback
            traceback.print_exc()

@sio.on('join-room')
async def join_room(sid, data):
    """Join a meeting room"""
    if not data or not isinstance(data, dict):
        print(f"[WebSocket] ⚠️  Invalid data format from {sid}")
        return
    
    meeting_id = data.get("meetingId")
    participant_name = data.get("participantName")
    participant_id = data.get("participantId")
    
    # Validate required fields
    if not meeting_id or not isinstance(meeting_id, str) or len(meeting_id.strip()) == 0:
        print(f"[WebSocket] ⚠️  Invalid meetingId from {sid}")
        return
    
    if not participant_name or not isinstance(participant_name, str):
        participant_name = "Unknown"
    
    # Sanitize participant name
    participant_name = participant_name.strip()[:100] if participant_name else "Unknown"
    
    if not participant_id or not isinstance(participant_id, str):
        participant_id = f"temp-{sid}"
    
    # Join Socket.IO room - CRITICAL: This allows the client to receive messages broadcast to this room
    sio.enter_room(sid, meeting_id)
    print(f"[WebSocket] ✅ Participant {participant_name} ({sid}) joined Socket.IO room: {meeting_id}")
    
    # Store participant info
    if meeting_id not in rooms:
        rooms[meeting_id] = {}
    
    rooms[meeting_id][sid] = {
        "name": participant_name,
        "id": participant_id,
        "socketId": sid
    }
    
    print(f"[WebSocket] 📋 Participant stored in room {meeting_id}. Total participants: {len(rooms[meeting_id])}")
    
    # Get list of existing participants
    existing_participants = [
        {"socketId": pid, "name": info.get("name", "Unknown"), "id": info.get("id", "unknown")}
        for pid, info in rooms[meeting_id].items()
        if pid != sid
    ]
    
    # Notify the new participant about existing participants (via serveur principal)
    # Le nouveau participant créera des connexions vers les participants existants
    try:
        await sio.emit("room-joined", {
            "meetingId": meeting_id,
            "participants": existing_participants
        }, room=sid)
    except Exception as emit_error:
        print(f"[WebSocket] Error emitting room-joined event: {emit_error}")
        import traceback
        traceback.print_exc()
    
    # Notify ONLY existing participants about the new participant (exclude the new participant)
    # Les participants existants créeront des connexions vers le nouveau participant
    # Cela évite les conflits de négociation WebRTC où les deux côtés créent des offres
    existing_count = len(rooms[meeting_id]) - 1  # Exclude self
    try:
        await sio.emit("participant-joined", {
            "socketId": sid,
            "name": participant_name,
            "id": participant_id
        }, room=meeting_id, skip_sid=sid)  # Exclure le nouveau participant
        print(f"[WebSocket] Participant {participant_name} (socket {sid}) joined room {meeting_id}.")
        print(f"[WebSocket] Emitting 'participant-joined' to {existing_count} existing participants (excluding {sid})")
        print(f"[WebSocket] Room now has {len(rooms[meeting_id])} participants: {list(rooms[meeting_id].keys())}")
    except Exception as emit_error:
        print(f"[WebSocket] Error emitting participant-joined event: {emit_error}")
        import traceback
        traceback.print_exc()

@sio.on('leave-room')
async def leave_room(sid, data):
    """Leave a meeting room"""
    if not data or not isinstance(data, dict):
        print(f"[WebSocket] ⚠️  Invalid data format from {sid}")
        return
    
    meeting_id = data.get("meetingId")
    
    if not meeting_id or not isinstance(meeting_id, str) or len(meeting_id.strip()) == 0:
        print(f"[WebSocket] ⚠️  'leave-room' event received without valid meetingId from {sid}")
        return
    
    meeting_id = meeting_id.strip()
    
    # Remove from room
    if meeting_id in rooms and sid in rooms[meeting_id]:
        participant_info = rooms[meeting_id][sid]
        participant_name = participant_info.get("name", "Unknown")
        participant_id = participant_info.get("id", "unknown")
        
        del rooms[meeting_id][sid]
        sio.leave_room(sid, meeting_id)
        
        # Participants are NOT stored in database - only managed in memory via WebSocket
        print(f"[WebSocket] 👋 Participant {participant_name} ({participant_id}) left room {meeting_id}")
        print(f"[WebSocket]   - Remaining participants in room: {len(rooms[meeting_id])}")
        
        # Stop screen sharing if active
        if meeting_id in screen_sharing and sid in screen_sharing[meeting_id]:
            print(f"[WebSocket]   - Stopping screen share for {participant_name}")
            del screen_sharing[meeting_id][sid]
            # Notify ALL participants that screen sharing stopped
            try:
                await sio.emit("screen-share-stopped", {
                    "socketId": sid
                }, room=meeting_id)  # Tous reçoivent l'événement
            except Exception as emit_error:
                print(f"[WebSocket] Error emitting screen-share-stopped in leave-room: {emit_error}")
                import traceback
                traceback.print_exc()
            # Clean up empty screen sharing
            if not screen_sharing[meeting_id]:
                del screen_sharing[meeting_id]
        
        # Notify ALL participants (via serveur principal) - tous reçoivent l'événement
        print(f"[WebSocket] 📢 Emitting 'participant-left' to all participants in room {meeting_id}")
        try:
            await sio.emit("participant-left", {
                "socketId": sid,
                "name": participant_name,
                "id": participant_id
            }, room=meeting_id)  # Pas de skip_sid - tous reçoivent l'événement du serveur
        except Exception as emit_error:
            print(f"[WebSocket] Error emitting participant-left in leave-room: {emit_error}")
            import traceback
            traceback.print_exc()
        
        # Clean up empty rooms
        if not rooms[meeting_id]:
            print(f"[WebSocket] 🧹 Cleaning up empty room: {meeting_id}")
            del rooms[meeting_id]
        else:
            print(f"[WebSocket] ✅ Room {meeting_id} still has {len(rooms[meeting_id])} participant(s)")
    else:
        print(f"[WebSocket] ⚠️  Participant {sid} not found in room {meeting_id} when trying to leave")

# WebRTC Signaling Events
@sio.on('offer')
async def handle_offer(sid, data):
    """Handle WebRTC offer"""
    try:
        if not data or not isinstance(data, dict):
            print(f"[WebRTC] ⚠️  Invalid offer data format from {sid}")
            return
        
        target_socket_id = data.get("targetSocketId")
        offer = data.get("offer")
        
        if not target_socket_id or not isinstance(target_socket_id, str):
            print(f"[WebRTC] ⚠️  Invalid targetSocketId in offer from {sid}")
            return
        
        if not offer or not isinstance(offer, dict):
            print(f"[WebRTC] ⚠️  Invalid offer format from {sid}")
            return
        
        if target_socket_id and offer:
            await sio.emit("offer", {
                "offer": offer,
                "socketId": sid
            }, room=target_socket_id)
            print(f"[WebRTC] Offer sent from {sid} to {target_socket_id}")
        else:
            print(f"[WebRTC] Invalid offer data from {sid}")
    except Exception as e:
        print(f"[WebRTC] Error handling offer from {sid}: {e}")
        import traceback
        traceback.print_exc()

@sio.on('answer')
async def handle_answer(sid, data):
    """Handle WebRTC answer"""
    try:
        if not data or not isinstance(data, dict):
            print(f"[WebRTC] ⚠️  Invalid answer data format from {sid}")
            return
        
        target_socket_id = data.get("targetSocketId")
        answer = data.get("answer")
        
        if not target_socket_id or not isinstance(target_socket_id, str):
            print(f"[WebRTC] ⚠️  Invalid targetSocketId in answer from {sid}")
            return
        
        if not answer or not isinstance(answer, dict):
            print(f"[WebRTC] ⚠️  Invalid answer format from {sid}")
            return
        
        if target_socket_id and answer:
            await sio.emit("answer", {
                "answer": answer,
                "socketId": sid
            }, room=target_socket_id)
            print(f"[WebRTC] Answer sent from {sid} to {target_socket_id}")
        else:
            print(f"[WebRTC] Invalid answer data from {sid}")
    except Exception as e:
        print(f"[WebRTC] Error handling answer from {sid}: {e}")
        import traceback
        traceback.print_exc()

@sio.on('ice-candidate')
async def handle_ice_candidate(sid, data):
    """Handle ICE candidate"""
    try:
        if not data or not isinstance(data, dict):
            print(f"[WebRTC] ⚠️  Invalid ICE candidate data format from {sid}")
            return
        
        target_socket_id = data.get("targetSocketId")
        candidate = data.get("candidate")
        
        if not target_socket_id or not isinstance(target_socket_id, str):
            print(f"[WebRTC] ⚠️  Invalid targetSocketId in ICE candidate from {sid}")
            return
        
        if not candidate or not isinstance(candidate, dict):
            print(f"[WebRTC] ⚠️  Invalid ICE candidate format from {sid}")
            return
        
        if target_socket_id and candidate:
            await sio.emit("ice-candidate", {
                "candidate": candidate,
                "socketId": sid
            }, room=target_socket_id)
            print(f"[WebRTC] ICE candidate sent from {sid} to {target_socket_id}")
        else:
            print(f"[WebRTC] Invalid ICE candidate data from {sid}")
    except Exception as e:
        print(f"[WebRTC] Error handling ICE candidate from {sid}: {e}")
        import traceback
        traceback.print_exc()

# Screen Sharing Events
@sio.on('start-screen-share')
async def start_screen_share(sid, data):
    """Handle screen sharing start"""
    if not data or not isinstance(data, dict):
        print(f"[ScreenShare] ⚠️  Invalid data format from {sid}")
        return
    
    meeting_id = data.get("meetingId")
    
    if not meeting_id or not isinstance(meeting_id, str) or meeting_id not in rooms or sid not in rooms[meeting_id]:
        print(f"[ScreenShare] ⚠️  Invalid meetingId or participant not in room: {meeting_id}")
        return
    
    # Initialize screen sharing for this meeting if needed
    if meeting_id not in screen_sharing:
        screen_sharing[meeting_id] = {}
    
    participant_info = rooms[meeting_id][sid]
    participant_name = participant_info.get("name", "Unknown")
    participant_id = participant_info.get("id", "unknown")
    
    screen_sharing[meeting_id][sid] = {
        "name": participant_name,
        "id": participant_id,
        "socketId": sid
    }
    
    # Notify all participants in the room that screen sharing started
    try:
        await sio.emit("screen-share-started", {
            "socketId": sid,
            "name": participant_name,
            "id": participant_id
        }, room=meeting_id)
        print(f"[ScreenShare] Screen sharing started by {participant_name} in room {meeting_id}")
    except Exception as emit_error:
        print(f"[ScreenShare] Error emitting screen-share-started event: {emit_error}")
        import traceback
        traceback.print_exc()

@sio.on('stop-screen-share')
async def stop_screen_share(sid, data):
    """Handle screen sharing stop"""
    if not data or not isinstance(data, dict):
        print(f"[ScreenShare] ⚠️  Invalid data format from {sid}")
        return
    
    meeting_id = data.get("meetingId")
    
    if not meeting_id or not isinstance(meeting_id, str) or meeting_id not in screen_sharing:
        return
    
    if sid in screen_sharing[meeting_id]:
        del screen_sharing[meeting_id][sid]
        
        # Notify ALL participants in the room (via serveur principal) that screen sharing stopped
        try:
            await sio.emit("screen-share-stopped", {
                "socketId": sid
            }, room=meeting_id)  # Tous reçoivent l'événement du serveur principal
            print(f"[ScreenShare] Screen sharing stopped by socket {sid} in room {meeting_id}")
        except Exception as emit_error:
            print(f"[ScreenShare] Error emitting screen-share-stopped event: {emit_error}")
            import traceback
            traceback.print_exc()
        
        # Clean up empty screen sharing
        if not screen_sharing[meeting_id]:
            del screen_sharing[meeting_id]

@sio.on('screen-share-offer')
async def screen_share_offer(sid, data):
    """Handle WebRTC offer for screen sharing"""
    try:
        if not data or not isinstance(data, dict):
            print(f"[ScreenShare] ⚠️  Invalid offer data format from {sid}")
            return
        
        target_socket_id = data.get("targetSocketId")
        offer = data.get("offer")
        meeting_id = data.get("meetingId")
        
        if not target_socket_id or not isinstance(target_socket_id, str):
            print(f"[ScreenShare] ⚠️  Invalid targetSocketId in offer from {sid}")
            return
        
        if not offer or not isinstance(offer, dict):
            print(f"[ScreenShare] ⚠️  Invalid offer format from {sid}")
            return
        
        if target_socket_id and offer:
            await sio.emit("screen-share-offer", {
                "offer": offer,
                "socketId": sid
            }, room=target_socket_id)
            print(f"[ScreenShare] Screen share offer sent from {sid} to {target_socket_id}")
    except Exception as e:
        print(f"[ScreenShare] Error handling screen-share-offer: {e}")
        import traceback
        traceback.print_exc()

@sio.on('screen-share-answer')
async def screen_share_answer(sid, data):
    """Handle WebRTC answer for screen sharing"""
    try:
        if not data or not isinstance(data, dict):
            print(f"[ScreenShare] ⚠️  Invalid answer data format from {sid}")
            return
        
        target_socket_id = data.get("targetSocketId")
        answer = data.get("answer")
        
        if not target_socket_id or not isinstance(target_socket_id, str):
            print(f"[ScreenShare] ⚠️  Invalid targetSocketId in answer from {sid}")
            return
        
        if not answer or not isinstance(answer, dict):
            print(f"[ScreenShare] ⚠️  Invalid answer format from {sid}")
            return
        
        if target_socket_id and answer:
            await sio.emit("screen-share-answer", {
                "answer": answer,
                "socketId": sid
            }, room=target_socket_id)
            print(f"[ScreenShare] Screen share answer sent from {sid} to {target_socket_id}")
    except Exception as e:
        print(f"[ScreenShare] Error handling screen-share-answer: {e}")
        import traceback
        traceback.print_exc()

@sio.on('screen-share-ice-candidate')
async def screen_share_ice_candidate(sid, data):
    """Handle ICE candidate for screen sharing"""
    try:
        if not data or not isinstance(data, dict):
            print(f"[ScreenShare] ⚠️  Invalid ICE candidate data format from {sid}")
            return
        
        target_socket_id = data.get("targetSocketId")
        candidate = data.get("candidate")
        
        if not target_socket_id or not isinstance(target_socket_id, str):
            print(f"[ScreenShare] ⚠️  Invalid targetSocketId in ICE candidate from {sid}")
            return
        
        if not candidate or not isinstance(candidate, dict):
            print(f"[ScreenShare] ⚠️  Invalid ICE candidate format from {sid}")
            return
        
        if target_socket_id and candidate:
            await sio.emit("screen-share-ice-candidate", {
                "candidate": candidate,
                "socketId": sid
            }, room=target_socket_id)
            print(f"[ScreenShare] Screen share ICE candidate sent from {sid} to {target_socket_id}")
    except Exception as e:
        print(f"[ScreenShare] Error handling screen-share-ice-candidate: {e}")
        import traceback
        traceback.print_exc()

# Chat Events
@sio.on('chat-message')
async def handle_chat_message(sid, data):
    """Handle chat message from a participant - Tous les messages passent par le serveur principal"""
    try:
        if not data or not isinstance(data, dict):
            print(f"[Chat] ⚠️  Invalid data format from {sid}")
            return
        
        meeting_id = data.get("meetingId")
        message = data.get("message")
        participant_name = data.get("participantName")
        participant_id = data.get("participantId")
        timestamp = data.get("timestamp")
        
        print(f"[Chat] Received chat-message event from {sid}: meetingId={meeting_id}, participantName={participant_name}, message={message[:50] if message else None}...")
        
        # Validate required fields
        if not meeting_id or not isinstance(meeting_id, str) or len(meeting_id.strip()) == 0:
            print(f"[Chat] Error: Invalid meetingId provided")
            return
        
        if not message or not isinstance(message, str) or len(message.strip()) == 0:
            print(f"[Chat] Error: Invalid message provided")
            return
        
        # Sanitize and validate message length
        message = message.strip()
        if len(message) > 5000:  # Limit message length
            message = message[:5000]
        
        if not participant_name or not isinstance(participant_name, str):
            print(f"[Chat] Error: Invalid participantName provided")
            return
        
        # Sanitize participant name
        participant_name = participant_name.strip()[:100] if participant_name else "Unknown"
        
        # Get participant info from room to verify they're in the meeting
        if meeting_id not in rooms:
            print(f"[Chat] Error: Room {meeting_id} does not exist")
            return
        
        if sid not in rooms[meeting_id]:
            print(f"[Chat] Error: Participant {participant_name} (socket {sid}) not in room {meeting_id}")
            print(f"[Chat] Available participants in room: {list(rooms[meeting_id].keys())}")
            return
        
        participant_info = rooms[meeting_id][sid]
        
        # Broadcast message to all participants in the room (including sender)
        # Include socket ID for accurate identification on the client side
        message_data = {
            "message": message,
            "participantName": participant_name,
            "participantId": participant_id or participant_info.get("id"),
            "socketId": sid,  # Critical: Include socket ID for client-side identification
            "timestamp": timestamp or datetime.now().isoformat()
        }
        
        participant_count = len(rooms[meeting_id])
        print(f"[Chat] 📢 Broadcasting message to room {meeting_id} with {participant_count} participant(s)")
        print(f"[Chat]   - From: {participant_name} (socket: {sid}, id: {message_data['participantId']})")
        print(f"[Chat]   - Message: {message[:50]}{'...' if len(message) > 50 else ''}")
        print(f"[Chat]   - Participants in room: {list(rooms[meeting_id].keys())}")
        
        # Check how many clients are actually in the Socket.IO room
        try:
            # Get room from Socket.IO manager
            room = sio.manager.get_room(meeting_id)
            room_size = len(room) if room else 0
            print(f"[Chat]   - Socket.IO room size: {room_size} client(s)")
            if room_size == 0:
                print(f"[Chat] ⚠️  WARNING: Room {meeting_id} exists in memory but has no Socket.IO clients!")
                print(f"[Chat]   - This means clients are not properly joined to the Socket.IO room")
                print(f"[Chat]   - Verify that sio.enter_room() is called for each participant")
        except Exception as room_error:
            print(f"[Chat] ⚠️  Could not get room info: {room_error}")
        
        # Broadcast to all participants in the room (including sender for consistency)
        # ALWAYS use individual socket sends for reliability (room broadcasts can fail silently)
        try:
            participant_socket_ids = list(rooms[meeting_id].keys())
            print(f"[Chat] 📋 Room {meeting_id} contains {len(participant_socket_ids)} participant(s): {participant_socket_ids}")
            
            # Send to each participant individually - this is the most reliable method
            send_count = 0
            failed_sockets = []
            for participant_sid in participant_socket_ids:
                try:
                    # Send directly to this socket ID (each socket is in a room with its own ID)
                    await sio.emit("chat-message-received", message_data, room=participant_sid)
                    send_count += 1
                    print(f"[Chat]   ✓ Sent to socket {participant_sid}")
                except Exception as send_error:
                    failed_sockets.append(participant_sid)
                    print(f"[Chat] ⚠️  Error sending to socket {participant_sid}: {send_error}")
                    import traceback
                    traceback.print_exc()
            
            if failed_sockets:
                print(f"[Chat] ⚠️  Failed to send to {len(failed_sockets)} socket(s): {failed_sockets}")
            
            print(f"[Chat] ✅ Message sent to {send_count}/{len(participant_socket_ids)} participant(s)")
            print(f"[Chat]   - Message data:", {
                "message": message[:50],
                "participantName": participant_name,
                "socketId": sid,
                "timestamp": message_data.get("timestamp")
            })
                            
        except Exception as emit_error:
            print(f"[Chat] ❌ CRITICAL ERROR broadcasting message:", emit_error)
            import traceback
            traceback.print_exc()
        
        # Debug: Log the exact data being sent
        print(f"[Chat] 📤 Message data sent:", {
            "socketId": message_data["socketId"],
            "participantName": message_data["participantName"],
            "participantId": message_data["participantId"],
            "messageLength": len(message_data["message"]),
            "timestamp": message_data["timestamp"],
            "room": meeting_id
        })
    except Exception as e:
        print(f"[Chat] Error handling chat message: {e}")
        import traceback
        traceback.print_exc()

# ==================== FastAPI Routes ====================

@app.get("/")
async def root():
    """Root endpoint"""
    return {
        "message": "MeetStream API - Serveur principal unifié",
        "version": "1.0.0",
        "docs": "/docs",
        "websocket": "Socket.IO disponible sur /socket.io",
        "features": [
            "API REST",
            "WebSocket (signaling WebRTC)",
            "Chat en temps réel",
            "Gestion des participants (mémoire)"
        ]
    }

@app.get("/api/health")
async def health_check():
    """Health check endpoint"""
    return {
        "status": "ok",
        "timestamp": datetime.utcnow().isoformat(),
        "active_rooms": len(rooms),
        "total_participants": sum(len(p) for p in rooms.values())
    }

# Mount Socket.IO app - FastAPI will handle HTTP, Socket.IO will handle WebSocket
# Tous les WebSockets, messages, et signalisation passent maintenant par le serveur principal
socket_app = socketio.ASGIApp(sio, other_asgi_app=app, socketio_path='socket.io')

if __name__ == "__main__":
    import uvicorn
    import logging
    import asyncio
    import sys
    
    # Configure logging to suppress "Invalid HTTP request received" warnings
    # These warnings are harmless - they occur when non-HTTP connections hit the port
    # (port scanners, health checks, or malformed requests)
    logging.getLogger("uvicorn.error").setLevel(logging.ERROR)
    logging.getLogger("uvicorn.access").setLevel(logging.WARNING)
    
    # Suppress asyncio connection reset errors (WinError 10054)
    # These are normal when clients disconnect abruptly and don't need to be logged
    if sys.platform == 'win32':
        import io
        import contextlib
        
        # Custom exception handler for asyncio event loop
        def handle_exception(loop, context):
            """Handle exceptions in asyncio event loop - suppress connection reset errors"""
            exception = context.get('exception')
            if exception:
                # Suppress ConnectionResetError (WinError 10054) - normal on abrupt disconnect
                if isinstance(exception, ConnectionResetError):
                    error_code = getattr(exception, 'winerror', None) or getattr(exception, 'errno', None)
                    if error_code == 10054 or '10054' in str(exception):
                        # This is expected when client closes connection abruptly - ignore it silently
                        return
                # Suppress OSError related to connection shutdown
                if isinstance(exception, OSError):
                    error_code = getattr(exception, 'winerror', None) or getattr(exception, 'errno', None)
                    if error_code == 10054 or '10054' in str(exception) or 'SHUT_RDWR' in str(exception):
                        # This is expected when socket is already closed - ignore it silently
                        return
            
            # For other exceptions, use default handler
            loop.default_exception_handler(context)
        
        # Custom sys.excepthook to suppress ConnectionResetError in tracebacks
        original_excepthook = sys.excepthook
        
        def custom_excepthook(exc_type, exc_value, exc_traceback):
            """Suppress ConnectionResetError (WinError 10054) from being printed"""
            if exc_type == ConnectionResetError:
                error_code = getattr(exc_value, 'winerror', None) or getattr(exc_value, 'errno', None)
                if error_code == 10054 or '10054' in str(exc_value):
                    # Suppress this error - it's expected on abrupt disconnect
                    return
            if exc_type == OSError:
                error_code = getattr(exc_value, 'winerror', None) or getattr(exc_value, 'errno', None)
                if error_code == 10054 or '10054' in str(exc_value) or 'SHUT_RDWR' in str(exc_value):
                    # Suppress this error - it's expected when socket is already closed
                    return
            # For other exceptions, use default handler
            original_excepthook(exc_type, exc_value, exc_traceback)
        
        sys.excepthook = custom_excepthook
        
        # Also add filter to suppress these errors in logs
        class ConnectionResetFilter(logging.Filter):
            """Filter to suppress ConnectionResetError (WinError 10054) in logs"""
            def filter(self, record):
                msg = record.getMessage() if hasattr(record, 'getMessage') else str(record.msg)
                # Suppress messages containing these patterns
                if any(pattern in msg for pattern in ['10054', 'ConnectionResetError', '_call_connection_lost', 'SHUT_RDWR', '_ProactorBasePipeTransport']):
                    return False
                if hasattr(record, 'exc_info') and record.exc_info:
                    exc_type = record.exc_info[0] if record.exc_info else None
                    if exc_type in (ConnectionResetError, OSError):
                        exc_value = record.exc_info[1] if len(record.exc_info) > 1 else None
                        if exc_value:
                            error_code = getattr(exc_value, 'winerror', None) or getattr(exc_value, 'errno', None)
                            if error_code == 10054 or '10054' in str(exc_value) or 'SHUT_RDWR' in str(exc_value):
                                return False
                return True
        
        # Apply filter to all loggers
        root_logger = logging.getLogger()
        root_logger.addFilter(ConnectionResetFilter())
        logging.getLogger('asyncio').addFilter(ConnectionResetFilter())
        logging.getLogger('uvicorn').addFilter(ConnectionResetFilter())
        logging.getLogger('uvicorn.error').addFilter(ConnectionResetFilter())
        
        # Patch uvicorn to set exception handler on the event loop
        original_uvicorn_run = uvicorn.run
        
        def run_with_exception_handler(*args, **kwargs):
            # Set exception handler on the current event loop if it exists
            try:
                loop = asyncio.get_event_loop()
                if loop and not loop.is_closed():
                    loop.set_exception_handler(handle_exception)
            except RuntimeError:
                # No event loop in current thread, will be set when uvicorn creates one
                pass
            
            # Monkey patch Server class to set handler when loop is created
            import uvicorn.server
            original_server_init = uvicorn.server.Server.__init__
            
            def server_init_with_handler(self, config):
                result = original_server_init(self, config)
                # Try to set exception handler after server is initialized
                # The loop might not be created yet, so we'll also patch serve()
                return result
            
            original_server_serve = uvicorn.server.Server.serve
            
            def server_serve_with_handler(self):
                # Set exception handler when server starts serving
                try:
                    if hasattr(self, 'loop') and self.loop:
                        self.loop.set_exception_handler(handle_exception)
                except Exception:
                    pass
                return original_server_serve(self)
            
            uvicorn.server.Server.__init__ = server_init_with_handler
            uvicorn.server.Server.serve = server_serve_with_handler
            
            try:
                return original_uvicorn_run(*args, **kwargs)
            finally:
                # Restore originals
                uvicorn.server.Server.__init__ = original_server_init
                uvicorn.server.Server.serve = original_server_serve
        
        uvicorn.run = run_with_exception_handler
    
    print("=" * 60)
    print("🚀 Serveur principal MeetStream - Tout en un")
    print("=" * 60)
    print("⚠️  Note: Pour HTTPS, utilisez 'python start_network.py'")
    print("✅ API REST: http://0.0.0.0:8000 (ou https:// avec start_network.py)")
    print("✅ WebSocket: ws://0.0.0.0:8000/socket.io (ou wss:// avec start_network.py)")
    print("✅ Chat: Géré via WebSocket")
    print("✅ Signalisation WebRTC: Gérée via WebSocket")
    print("✅ Participants: Gérés en mémoire (comme Zoom)")
    print("=" * 60)
    uvicorn.run(socket_app, host="0.0.0.0", port=8000)


