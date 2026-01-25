# MeetStream Backend - MySQL Setup

This backend uses MySQL as the database. Follow these steps to set up the database.

## Prerequisites

- MySQL Server installed and running
- Python 3.8+

## Setup Steps

### 1. Create MySQL Database

Connect to MySQL and create the database:

```sql
CREATE DATABASE meetingstream CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Or use the command line:

```bash
mysql -u root -p -e "CREATE DATABASE meetingstream CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

### 2. Configure Environment Variables

Create a `.env` file in the `backend` directory:

```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_password_here
DB_NAME=meetingstream

JWT_SECRET=your_jwt_secret_key_here
```

### 3. Install Dependencies

```bash
cd backend
pip install -r requirements.txt
```

### 4. Initialize Database Tables

Run the initialization script to create all tables:

```bash
python init_db.py
```

Or the tables will be created automatically when you start the server (see `main.py`).

### 5. Start the Server

```bash
python main.py
```

The server will start on `http://localhost:8000`

## Database Schema

The database contains three main tables:

- **users**: Stores user accounts
- **meetings**: Stores meeting information
- **participants**: Stores participant information for each meeting

## Troubleshooting

### Connection Error

If you get a connection error, make sure:
- MySQL server is running
- Database credentials in `.env` are correct
- Database exists (run CREATE DATABASE command above)

### Table Creation Error

If tables fail to create:
- Check MySQL user has CREATE TABLE permissions
- Verify database exists
- Check MySQL server logs for errors
