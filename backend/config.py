"""
Database configuration
"""
import os
from dotenv import load_dotenv

load_dotenv()

# MySQL Database Configuration
# Use localhost for database connection (backend and MySQL are on the same machine)
# The backend server listens on 0.0.0.0 for network access, but DB connection uses localhost
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = int(os.getenv("DB_PORT", 3306))
DB_USER = os.getenv("DB_USER", "root")
DB_PASSWORD = os.getenv("DB_PASSWORD", "")
DB_NAME = os.getenv("DB_NAME", "meetingstream")

# SQLAlchemy Database URL (URL encode password if needed)
from urllib.parse import quote_plus
password_part = f":{quote_plus(DB_PASSWORD)}" if DB_PASSWORD else ""
DATABASE_URL = f"mysql+pymysql://{DB_USER}{password_part}@{DB_HOST}:{DB_PORT}/{DB_NAME}?charset=utf8mb4"

