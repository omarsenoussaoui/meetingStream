"""
WebSocket server for WebRTC signaling
"""
import socketio
from fastapi import FastAPI
from fastapi.responses import JSONResponse
import uvicorn
from fastapi.middleware.cors import CORSMiddleware

# Create Socket.IO server
sio = socketio.AsyncServer(
    cors_allowed_origins=["*"],  # Allow all origins for local network testing
    async_mode='asgi',
    logger=False,  # Disable Socket.IO logger to reduce noise
    engineio_logger=False  # Disable Engine.IO logger
)

# Create FastAPI app for HTTP endpoints
app = FastAPI(title="WebSocket Server", version="1.0.0")

@app.get("/")
async def root():
    return JSONResponse({"message": "WebSocket server for MeetStream", "status": "running"})

@app.get("/health")
async def health():
    return JSONResponse({"status": "ok"})

# Mount Socket.IO app - FastAPI will handle HTTP, Socket.IO will handle WebSocket
socket_app = socketio.ASGIApp(sio, other_asgi_app=app, socketio_path='socket.io')

# Store active connections
rooms = {}  # {meeting_id: {socket_id: participant_info}}
# Store screen sharing state
screen_sharing = {}  # {meeting_id: {socket_id: participant_info}} - tracks who is sharing screen

@sio.event
async def connect(sid, environ, auth):
    """Handle client connection"""
    print(f"Client connected: {sid}")
    return True

@sio.event
async def disconnect(sid):
    """Handle client disconnection"""
    print(f"Client disconnected: {sid}")
    # Remove from all rooms
    # Create a copy of items() to avoid RuntimeError when modifying during iteration
    rooms_copy = list(rooms.items())
    for meeting_id, participants in rooms_copy:
        if sid in participants:
            participant_info = participants[sid]
            participant_name = participant_info.get("name")
            participant_id = participant_info.get("id")
            
            # Remove from room
            del participants[sid]
            
            # Participants are NOT stored in database - only managed in memory via WebSocket
            print(f"[WebSocket] Removed participant {participant_name} from meeting {meeting_id} (in-memory only)")
            
            # Stop screen sharing if active
            if meeting_id in screen_sharing and sid in screen_sharing[meeting_id]:
                del screen_sharing[meeting_id][sid]
                # Notify other participants that screen sharing stopped
                await sio.emit("screen-share-stopped", {
                    "socketId": sid
                }, room=meeting_id, skip_sid=sid)
                # Clean up empty screen sharing
                if not screen_sharing[meeting_id]:
                    del screen_sharing[meeting_id]
            # Notify other participants
            await sio.emit("participant-left", {
                "socketId": sid
            }, room=meeting_id, skip_sid=sid)
            # Clean up empty rooms
            if not participants:
                del rooms[meeting_id]

@sio.on('join-room')
async def join_room(sid, data):
    """Join a meeting room"""
    meeting_id = data.get("meetingId")
    participant_name = data.get("participantName")
    participant_id = data.get("participantId")
    
    if not meeting_id:
        return
    
    # Join Socket.IO room
    sio.enter_room(sid, meeting_id)
    
    # Store participant info
    if meeting_id not in rooms:
        rooms[meeting_id] = {}
    
    rooms[meeting_id][sid] = {
        "name": participant_name,
        "id": participant_id,
        "socketId": sid
    }
    
    # Get list of existing participants
    existing_participants = [
        {"socketId": pid, "name": info["name"], "id": info["id"]}
        for pid, info in rooms[meeting_id].items()
        if pid != sid
    ]
    
    # Notify the new participant about existing participants
    await sio.emit("room-joined", {
        "meetingId": meeting_id,
        "participants": existing_participants
    }, room=sid)
    
    # Notify other participants about the new participant
    await sio.emit("participant-joined", {
        "socketId": sid,
        "name": participant_name,
        "id": participant_id
    }, room=meeting_id, skip_sid=sid)
    
    print(f"Participant {participant_name} joined room {meeting_id}")

@sio.on('leave-room')
async def leave_room(sid, data):
    """Leave a meeting room"""
    meeting_id = data.get("meetingId")
    
    if meeting_id and meeting_id in rooms:
        if sid in rooms[meeting_id]:
            participant_info = rooms[meeting_id][sid]
            participant_name = participant_info.get("name")
            participant_id = participant_info.get("id")
            
            # Remove from room
            del rooms[meeting_id][sid]
            
            # Participants are NOT stored in database - only managed in memory via WebSocket
            print(f"[WebSocket] Removed participant {participant_name} from meeting {meeting_id} (in-memory only)")
        
        # Notify other participants
        await sio.emit("participant-left", {
            "socketId": sid
        }, room=meeting_id, skip_sid=sid)
        
        # Clean up empty rooms
        if not rooms[meeting_id]:
            del rooms[meeting_id]
    
    sio.leave_room(sid, meeting_id)
    print(f"Participant left room {meeting_id}")

@sio.event
async def offer(sid, data):
    """Handle WebRTC offer"""
    target_socket_id = data.get("targetSocketId")
    offer = data.get("offer")
    meeting_id = data.get("meetingId")
    
    if target_socket_id and offer:
        await sio.emit("offer", {
            "offer": offer,
            "socketId": sid
        }, room=target_socket_id)
        print(f"Offer sent from {sid} to {target_socket_id}")

@sio.event
async def answer(sid, data):
    """Handle WebRTC answer"""
    target_socket_id = data.get("targetSocketId")
    answer = data.get("answer")
    
    if target_socket_id and answer:
        await sio.emit("answer", {
            "answer": answer,
            "socketId": sid
        }, room=target_socket_id)
        print(f"Answer sent from {sid} to {target_socket_id}")

@sio.on('ice-candidate')
async def ice_candidate(sid, data):
    """Handle ICE candidate"""
    target_socket_id = data.get("targetSocketId")
    candidate = data.get("candidate")
    
    if target_socket_id and candidate:
        await sio.emit("ice-candidate", {
            "candidate": candidate,
            "socketId": sid
        }, room=target_socket_id)
        print(f"ICE candidate sent from {sid} to {target_socket_id}")

# Screen sharing events
@sio.on('start-screen-share')
async def start_screen_share(sid, data):
    """Handle screen sharing start"""
    meeting_id = data.get("meetingId")
    
    if not meeting_id or meeting_id not in rooms or sid not in rooms[meeting_id]:
        return
    
    # Initialize screen sharing for this meeting if needed
    if meeting_id not in screen_sharing:
        screen_sharing[meeting_id] = {}
    
    participant_info = rooms[meeting_id][sid]
    screen_sharing[meeting_id][sid] = {
        "name": participant_info["name"],
        "id": participant_info["id"],
        "socketId": sid
    }
    
    # Notify all participants in the room that screen sharing started
    await sio.emit("screen-share-started", {
        "socketId": sid,
        "name": participant_info["name"],
        "id": participant_info["id"]
    }, room=meeting_id)
    
    print(f"Screen sharing started by {participant_info['name']} in room {meeting_id}")

@sio.on('stop-screen-share')
async def stop_screen_share(sid, data):
    """Handle screen sharing stop"""
    meeting_id = data.get("meetingId")
    
    if not meeting_id or meeting_id not in screen_sharing:
        return
    
    if sid in screen_sharing[meeting_id]:
        del screen_sharing[meeting_id][sid]
        
        # Notify all participants in the room that screen sharing stopped
        await sio.emit("screen-share-stopped", {
            "socketId": sid
        }, room=meeting_id, skip_sid=sid)
        
        # Clean up empty screen sharing
        if not screen_sharing[meeting_id]:
            del screen_sharing[meeting_id]
        
        print(f"Screen sharing stopped by socket {sid} in room {meeting_id}")

@sio.on('screen-share-offer')
async def screen_share_offer(sid, data):
    """Handle WebRTC offer for screen sharing"""
    target_socket_id = data.get("targetSocketId")
    offer = data.get("offer")
    meeting_id = data.get("meetingId")
    
    if target_socket_id and offer:
        await sio.emit("screen-share-offer", {
            "offer": offer,
            "socketId": sid
        }, room=target_socket_id)
        print(f"Screen share offer sent from {sid} to {target_socket_id}")

@sio.on('screen-share-answer')
async def screen_share_answer(sid, data):
    """Handle WebRTC answer for screen sharing"""
    target_socket_id = data.get("targetSocketId")
    answer = data.get("answer")
    
    if target_socket_id and answer:
        await sio.emit("screen-share-answer", {
            "answer": answer,
            "socketId": sid
        }, room=target_socket_id)
        print(f"Screen share answer sent from {sid} to {target_socket_id}")

@sio.on('screen-share-ice-candidate')
async def screen_share_ice_candidate(sid, data):
    """Handle ICE candidate for screen sharing"""
    target_socket_id = data.get("targetSocketId")
    candidate = data.get("candidate")
    
    if target_socket_id and candidate:
        await sio.emit("screen-share-ice-candidate", {
            "candidate": candidate,
            "socketId": sid
        }, room=target_socket_id)
        print(f"Screen share ICE candidate sent from {sid} to {target_socket_id}")

@sio.on('chat-message')
async def handle_chat_message(sid, data):
    """Handle chat message from a participant"""
    try:
        meeting_id = data.get("meetingId")
        message = data.get("message")
        participant_name = data.get("participantName")
        participant_id = data.get("participantId")
        timestamp = data.get("timestamp")
        
        print(f"[Chat] Received chat-message event from {sid}: meetingId={meeting_id}, participantName={participant_name}, message={message[:50] if message else None}...")
        
        if not meeting_id:
            print(f"[Chat] Error: No meetingId provided")
            return
        
        if not message:
            print(f"[Chat] Error: No message provided")
            return
        
        if not participant_name:
            print(f"[Chat] Error: No participantName provided")
            return
        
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
        message_data = {
            "message": message,
            "participantName": participant_name,
            "participantId": participant_id or participant_info.get("id"),
            "socketId": sid,
            "timestamp": timestamp or None
        }
        
        print(f"[Chat] Broadcasting message to room {meeting_id} with {len(rooms[meeting_id])} participants")
        await sio.emit("chat-message-received", message_data, room=meeting_id)
        
        print(f"[Chat] Successfully broadcasted message from {participant_name} in room {meeting_id}: {message[:50]}...")
    except Exception as e:
        print(f"[Chat] Error handling chat message: {e}")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(socket_app, host="0.0.0.0", port=8001)

