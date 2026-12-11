

# ══════════════════════════════════════════════════════════════════════════════
# IMPORTS — Libraries this server depends on
# ══════════════════════════════════════════════════════════════════════════════

from fastapi import FastAPI, UploadFile, File, Depends, HTTPException  # FastAPI = the web framework; Depends = dependency injection for auth
from fastapi.middleware.cors import CORSMiddleware    # CORS = lets the frontend (port 3000) talk to backend (port 8000)
from fastapi.responses import StreamingResponse       # For streaming responses (not currently used but available)
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials  # Extract Bearer tokens from request headers
from pydantic import BaseModel                        # BaseModel = defines the shape of request/response JSON
from typing import Optional, List                     # Type hints for optional fields and lists
import requests                                       # HTTP client — used to call the OpenRouter AI API
import os                                             # Access environment variables (like the API key)
import time                                           # Timing — used for the multi-model fallback system
import asyncio                                        # Async support — lets the server handle multiple requests at once
from concurrent.futures import ThreadPoolExecutor, wait, FIRST_COMPLETED  # Run AI calls in parallel threads
import json                                           # Parse JSON responses from the AI models
import re                                             # Regular expressions — text pattern matching and cleaning
import io                                             # In-memory file handling (not heavily used)
import textstat                                       # Readability scoring — calculates Flesch-Kincaid reading level
import fitz                                           # PyMuPDF — extracts text from PDF files
import tempfile                                       # Create temporary files for PDF/DOCX processing
from dotenv import load_dotenv                        # Load the .env file (contains the API key)
import sqlite3                                        # SQLite — lightweight file-based database for user data
import hashlib                                        # Hashing — used for password hashing with SHA-256 + salt
import secrets                                        # Generate secure random tokens and salts
import uuid                                           # Generate unique user IDs
from datetime import datetime, timedelta              # Date/time handling for JWT token expiration
import base64                                         # Base64 encoding for JWT tokens

# Try to import python-docx for Word document support.
# If it's not installed, we set docx = None and handle it gracefully later.
try:
    import docx                                       # python-docx — extracts text from .docx Word documents
except ImportError:
    docx = None

# ══════════════════════════════════════════════════════════════════════════════
# APP SETUP — Create the FastAPI server and configure CORS
# ══════════════════════════════════════════════════════════════════════════════

# Load environment variables from the .env file (OPENROUTER_API_KEY lives there)
load_dotenv()

# Create the FastAPI application instance
app = FastAPI()

# CORS (Cross-Origin Resource Sharing) Middleware
# Without this, the browser would BLOCK requests from localhost:3000 (frontend)
# to localhost:8000 (backend) because they're on different ports.
# allow_origins=["*"] means "accept requests from ANY origin" (fine for development).
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],          # Which origins can make requests (["*"] = any)
    allow_credentials=True,       # Allow cookies and auth headers
    allow_methods=["*"],          # Allow all HTTP methods (GET, POST, etc.)
    allow_headers=["*"],          # Allow all headers
)

# Bearer token security scheme — extracts the JWT from "Authorization: Bearer <token>"
security = HTTPBearer()


# ══════════════════════════════════════════════════════════════════════════════
# DATABASE SETUP — SQLite for user accounts, word banks, and settings
# ══════════════════════════════════════════════════════════════════════════════
# We use SQLite because it's built into Python (no extra server needed).
# The database file (lexiread.db) is created automatically in the backend folder.

# A secret key used to sign JWT tokens. In production, use a proper secret!
# We generate a random one on first run and store it in a file so it persists.
JWT_SECRET_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".jwt_secret")
if os.path.exists(JWT_SECRET_FILE):
    with open(JWT_SECRET_FILE, "r") as f:
        JWT_SECRET = f.read().strip()
else:
    JWT_SECRET = secrets.token_hex(32)  # 64-character random hex string
    with open(JWT_SECRET_FILE, "w") as f:
        f.write(JWT_SECRET)

# Path to the SQLite database file
DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "lexiread.db")


def get_db():
    """
    Get a connection to the SQLite database.
    Each connection is independent — SQLite handles concurrency with file locks.
    """
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row  # Return rows as dict-like objects instead of tuples
    return conn


def init_db():
    """
    Create the database tables if they don't already exist.
    Called once when the server starts up.

    Tables:
      - users: Stores user accounts (id, email, display_name, password hash + salt)
      - word_bank: Stores saved words per user (word, definition, timestamp)
      - user_settings: Stores per-user preferences (theme, font, reading level, etc.)
      - session_history: Stores past simplification sessions per user
    """
    conn = get_db()
    cursor = conn.cursor()

    # Users table — one row per registered account
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,                -- Unique user ID (UUID)
            email TEXT UNIQUE NOT NULL,          -- Email address (must be unique)
            display_name TEXT NOT NULL,          -- User's display name
            password_hash TEXT NOT NULL,         -- SHA-256 hash of (password + salt)
            password_salt TEXT NOT NULL,         -- Random salt to prevent rainbow table attacks
            created_at TEXT NOT NULL             -- When the account was created (ISO format)
        )
    """)

    # Word bank table — each user can save words with definitions
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS word_bank (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL,               -- Which user saved this word
            word TEXT NOT NULL,                   -- The word itself
            definition TEXT NOT NULL,             -- The definition from the AI
            timestamp TEXT NOT NULL,              -- When the word was saved
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    """)

    # User settings table — stores preferences like theme, font, reading level
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS user_settings (
            user_id TEXT PRIMARY KEY,             -- One settings row per user
            settings_json TEXT NOT NULL DEFAULT '{}',  -- JSON blob of all settings
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    """)

    # Session history table — stores past text simplification sessions
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS session_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL,
            original_text TEXT NOT NULL,          -- The original text that was simplified
            simplified_text TEXT NOT NULL,         -- The simplified version
            original_grade TEXT,                   -- Readability grade of original
            simplified_grade TEXT,                 -- Readability grade of simplified
            entry_json TEXT,                       -- Full frontend history entry as JSON (for restoring Library)
            timestamp TEXT NOT NULL,               -- When the session happened
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    """)

    # Reading sessions table — tracks individual reading sessions for analytics
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS reading_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL,
            timestamp TEXT NOT NULL,              -- When the session started (ISO format)
            duration_seconds INTEGER DEFAULT 0,   -- Time spent reading (seconds)
            text_length INTEGER DEFAULT 0,        -- Character count of the text
            words_added INTEGER DEFAULT 0,        -- Words added to word bank during session
            original_grade REAL,                  -- Flesch-Kincaid grade of original text
            simplified_grade REAL,                -- Flesch-Kincaid grade of simplified text
            readability_improvement REAL,         -- Difference (original - simplified)
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    """)

    # Migration: add entry_json column if it doesn't exist (for existing databases)
    try:
        cursor.execute("ALTER TABLE session_history ADD COLUMN entry_json TEXT")
    except Exception:
        pass  # Column already exists

    conn.commit()
    conn.close()


# Initialize the database on server startup
init_db()


# ══════════════════════════════════════════════════════════════════════════════
# PASSWORD HASHING — Secure password storage using SHA-256 + salt
# ══════════════════════════════════════════════════════════════════════════════
# We NEVER store passwords in plain text. Instead:
# 1. Generate a random "salt" (random string)
# 2. Combine password + salt, then hash with SHA-256
# 3. Store the hash and salt (not the password)
# To verify: hash the entered password with the stored salt and compare hashes.

def hash_password(password: str, salt: str = None) -> tuple:
    """
    Hash a password with a salt using SHA-256.

    Args:
        password: The plain text password to hash
        salt: Optional salt string. If not provided, generates a new random one.

    Returns:
        (hash, salt) tuple — store both in the database
    """
    if salt is None:
        salt = secrets.token_hex(16)  # 32-character random salt
    password_hash = hashlib.sha256((password + salt).encode()).hexdigest()
    return password_hash, salt


def verify_password(password: str, stored_hash: str, stored_salt: str) -> bool:
    """
    Check if a password matches its stored hash.

    Args:
        password: The plain text password the user entered
        stored_hash: The hash stored in the database
        stored_salt: The salt stored in the database

    Returns:
        True if the password is correct, False otherwise
    """
    computed_hash = hashlib.sha256((password + stored_salt).encode()).hexdigest()
    return computed_hash == stored_hash


# ══════════════════════════════════════════════════════════════════════════════
# JWT TOKEN HANDLING — JSON Web Tokens for session authentication
# ══════════════════════════════════════════════════════════════════════════════
# JWT tokens are like digital ID cards:
# 1. User logs in with email + password
# 2. Server creates a JWT containing user_id and expiration time
# 3. Frontend stores the JWT and sends it with every request
# 4. Server verifies the JWT to know WHO is making the request
#
# Our JWT is a simple base64-encoded JSON payload + HMAC signature.

def create_token(user_id: str, display_name: str) -> str:
    """
    Create a JWT token for a logged-in user.

    The token contains:
      - user_id: The user's unique ID
      - name: The user's display name
      - exp: Expiration time (7 days from now)
      - iat: When the token was created

    Returns:
        A JWT string the frontend will store and send back with requests
    """
    payload = {
        "user_id": user_id,
        "name": display_name,
        "exp": (datetime.utcnow() + timedelta(days=7)).isoformat(),  # Expires in 7 days
        "iat": datetime.utcnow().isoformat(),  # Issued at
    }
    # Encode payload as base64
    payload_b64 = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode()
    # Create signature using HMAC with our secret key
    signature = hashlib.sha256((payload_b64 + JWT_SECRET).encode()).hexdigest()
    # Token format: payload.signature
    return f"{payload_b64}.{signature}"


def verify_token(token: str) -> dict:
    """
    Verify a JWT token and return its payload.

    Steps:
      1. Split the token into payload and signature
      2. Verify the signature matches (wasn't tampered with)
      3. Check the token hasn't expired

    Args:
        token: The JWT string from the Authorization header

    Returns:
        The decoded payload dict (contains user_id, name, etc.)

    Raises:
        HTTPException 401 if the token is invalid or expired
    """
    try:
        parts = token.split(".")
        if len(parts) != 2:
            raise HTTPException(status_code=401, detail="Invalid token format")

        payload_b64, signature = parts

        # Verify signature
        expected_sig = hashlib.sha256((payload_b64 + JWT_SECRET).encode()).hexdigest()
        if signature != expected_sig:
            raise HTTPException(status_code=401, detail="Invalid token signature")

        # Decode payload
        payload = json.loads(base64.urlsafe_b64decode(payload_b64.encode()).decode())

        # Check expiration
        exp = datetime.fromisoformat(payload["exp"])
        if datetime.utcnow() > exp:
            raise HTTPException(status_code=401, detail="Token expired — please log in again")

        return payload
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid token")


async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)) -> dict:
    """
    FastAPI dependency that extracts and verifies the JWT from the request.

    Usage in endpoints:
        @app.post("/some-endpoint")
        async def some_endpoint(user: dict = Depends(get_current_user)):
            user_id = user["user_id"]

    This automatically returns 401 if no token is provided or the token is invalid.
    """
    return verify_token(credentials.credentials)


# ══════════════════════════════════════════════════════════════════════════════
# AUTH REQUEST/RESPONSE MODELS — Define the shape of auth-related JSON
# ══════════════════════════════════════════════════════════════════════════════

class RegisterRequest(BaseModel):
    """POST /register — Create a new account"""
    email: str              # User's email address
    password: str           # User's chosen password
    display_name: str       # Name to show in the UI (e.g. "Manish")

class LoginRequest(BaseModel):
    """POST /login — Sign in to an existing account"""
    email: str
    password: str

class AuthResponse(BaseModel):
    """Response from /register and /login"""
    token: str              # JWT token to store in localStorage
    user_id: str            # The user's unique ID
    display_name: str       # The user's display name
    email: str              # The user's email

class WordBankSaveRequest(BaseModel):
    """POST /user/wordbank — Save a word to the user's word bank"""
    word: str
    definition: str

class SettingsSaveRequest(BaseModel):
    """POST /user/settings — Save user preferences"""
    settings: dict           # JSON object of all settings

class SessionSaveRequest(BaseModel):
    """POST /user/history — Save a simplification session"""
    entry_json: dict             # Full frontend history entry as JSON

class ReadingSessionRequest(BaseModel):
    """POST /api/reading-session — Log a reading session for analytics"""
    duration_seconds: int = 0        # Time the user spent reading
    text_length: int = 0             # Character count of text
    words_added: int = 0             # Words added to word bank during session
    original_grade: Optional[float] = None   # Flesch-Kincaid grade of original
    simplified_grade: Optional[float] = None # Flesch-Kincaid grade of simplified


# ══════════════════════════════════════════════════════════════════════════════
# AUTH ENDPOINTS — Register and Login
# ══════════════════════════════════════════════════════════════════════════════

@app.post("/register")
async def register(req: RegisterRequest):
    """
    POST /register — Create a new user account.

    Steps:
      1. Check if email already exists
      2. Hash the password with a random salt
      3. Create a new user record in the database
      4. Return a JWT token so the user is immediately logged in
    """
    conn = get_db()
    cursor = conn.cursor()

    # Check if email already exists
    cursor.execute("SELECT id FROM users WHERE email = ?", (req.email.lower(),))
    if cursor.fetchone():
        conn.close()
        raise HTTPException(status_code=400, detail="An account with this email already exists")

    # Validate inputs
    if len(req.password) < 6:
        conn.close()
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")
    if not req.email or "@" not in req.email:
        conn.close()
        raise HTTPException(status_code=400, detail="Please enter a valid email address")
    if not req.display_name.strip():
        conn.close()
        raise HTTPException(status_code=400, detail="Please enter your name")

    # Create user
    user_id = str(uuid.uuid4())
    password_hash, salt = hash_password(req.password)

    cursor.execute(
        "INSERT INTO users (id, email, display_name, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        (user_id, req.email.lower(), req.display_name.strip(), password_hash, salt, datetime.utcnow().isoformat())
    )

    # Create default settings for the user
    cursor.execute(
        "INSERT INTO user_settings (user_id, settings_json) VALUES (?, ?)",
        (user_id, json.dumps({}))
    )

    conn.commit()
    conn.close()

    # Generate JWT token
    token = create_token(user_id, req.display_name.strip())

    return AuthResponse(
        token=token,
        user_id=user_id,
        display_name=req.display_name.strip(),
        email=req.email.lower(),
    )


@app.post("/login")
async def login(req: LoginRequest):
    """
    POST /login — Sign in to an existing account.

    Steps:
      1. Look up user by email
      2. Verify password against stored hash
      3. Return a JWT token
    """
    conn = get_db()
    cursor = conn.cursor()

    cursor.execute("SELECT * FROM users WHERE email = ?", (req.email.lower(),))
    user = cursor.fetchone()
    conn.close()

    if not user:
        raise HTTPException(status_code=401, detail="No account found with this email")

    if not verify_password(req.password, user["password_hash"], user["password_salt"]):
        raise HTTPException(status_code=401, detail="Incorrect password")

    # Generate JWT token
    token = create_token(user["id"], user["display_name"])

    return AuthResponse(
        token=token,
        user_id=user["id"],
        display_name=user["display_name"],
        email=user["email"],
    )


@app.get("/me")
async def get_me(user: dict = Depends(get_current_user)):
    """
    GET /me — Get the currently logged-in user's profile.
    Requires a valid JWT token in the Authorization header.
    """
    return {
        "user_id": user["user_id"],
        "display_name": user["name"],
    }


# ══════════════════════════════════════════════════════════════════════════════
# PER-USER DATA ENDPOINTS — Word Bank, Settings, and Session History
# ══════════════════════════════════════════════════════════════════════════════

@app.get("/user/wordbank")
async def get_wordbank(user: dict = Depends(get_current_user)):
    """GET /user/wordbank — Get all saved words for the logged-in user."""
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(
        "SELECT word, definition, timestamp FROM word_bank WHERE user_id = ? ORDER BY timestamp DESC",
        (user["user_id"],)
    )
    words = [{"word": r["word"], "definition": r["definition"], "timestamp": r["timestamp"]} for r in cursor.fetchall()]
    conn.close()
    return {"words": words}


@app.post("/user/wordbank")
async def save_wordbank(req: WordBankSaveRequest, user: dict = Depends(get_current_user)):
    """POST /user/wordbank — Save a new word to the user's word bank."""
    conn = get_db()
    cursor = conn.cursor()

    # Check if word already exists for this user
    cursor.execute(
        "SELECT id FROM word_bank WHERE user_id = ? AND word = ?",
        (user["user_id"], req.word)
    )
    if cursor.fetchone():
        conn.close()
        return {"status": "already_exists"}

    cursor.execute(
        "INSERT INTO word_bank (user_id, word, definition, timestamp) VALUES (?, ?, ?, ?)",
        (user["user_id"], req.word, req.definition, datetime.utcnow().isoformat())
    )
    conn.commit()
    conn.close()
    return {"status": "saved"}


@app.delete("/user/wordbank/{word}")
async def delete_wordbank(word: str, user: dict = Depends(get_current_user)):
    """DELETE /user/wordbank/{word} — Remove a word from the user's word bank."""
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(
        "DELETE FROM word_bank WHERE user_id = ? AND word = ?",
        (user["user_id"], word)
    )
    conn.commit()
    conn.close()
    return {"status": "deleted"}


@app.get("/user/settings")
async def get_settings(user: dict = Depends(get_current_user)):
    """GET /user/settings — Get the user's saved preferences."""
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT settings_json FROM user_settings WHERE user_id = ?", (user["user_id"],))
    row = cursor.fetchone()
    conn.close()
    if row:
        return {"settings": json.loads(row["settings_json"])}
    return {"settings": {}}


@app.post("/user/settings")
async def save_settings(req: SettingsSaveRequest, user: dict = Depends(get_current_user)):
    """POST /user/settings — Save the user's preferences (theme, font, etc.)."""
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT OR REPLACE INTO user_settings (user_id, settings_json) VALUES (?, ?)",
        (user["user_id"], json.dumps(req.settings))
    )
    conn.commit()
    conn.close()
    return {"status": "saved"}


@app.get("/user/history")
async def get_history(user: dict = Depends(get_current_user)):
    """
    GET /user/history — Get past simplification sessions for the logged-in user.
    Returns full frontend history entries stored as JSON, so the Library view
    can be fully restored when the user logs in on any device.
    """
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(
        "SELECT entry_json FROM session_history WHERE user_id = ? ORDER BY timestamp DESC LIMIT 50",
        (user["user_id"],)
    )
    rows = cursor.fetchall()
    conn.close()
    import json as _json
    sessions = []
    for r in rows:
        if r["entry_json"]:
            try:
                sessions.append(_json.loads(r["entry_json"]))
            except Exception:
                pass
    return {"sessions": sessions}


@app.post("/user/history")
async def save_history(req: SessionSaveRequest, user: dict = Depends(get_current_user)):
    """
    POST /user/history — Save a simplification session to the user's history.
    Stores the full frontend history entry as JSON so the Library can restore it.
    """
    import json as _json
    entry = req.entry_json
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO session_history (user_id, original_text, simplified_text, original_grade, simplified_grade, entry_json, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (
            user["user_id"],
            (entry.get("text") or "")[:5000],
            (entry.get("result", {}).get("simplified_text") or "")[:5000] if isinstance(entry.get("result"), dict) else "",
            entry.get("grade"),
            entry.get("result", {}).get("simplified_grade") if isinstance(entry.get("result"), dict) else None,
            _json.dumps(entry),
            datetime.utcnow().isoformat(),
        )
    )
    conn.commit()
    conn.close()
    return {"status": "saved"}


@app.delete("/user/history")
async def clear_history(user: dict = Depends(get_current_user)):
    """
    DELETE /user/history — Clear all saved sessions for the logged-in user.
    Called when the user clicks "Clear History" in the Library view.
    """
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM session_history WHERE user_id = ?", (user["user_id"],))
    conn.commit()
    conn.close()
    return {"status": "cleared"}


# ══════════════════════════════════════════════════════════════════════════════
# READING LEVEL DEFINITIONS
# ══════════════════════════════════════════════════════════════════════════════
# These define the target reading levels users can choose from.
# Each level has:
#   - label:        Human-readable name shown in the dropdown
#   - flesch_min:   Minimum Flesch reading ease score to aim for
#   - flesch_max:   Maximum Flesch reading ease score to aim for
#   - grade_target: The US school grade level to target
#
# ABOUT FLESCH READING EASE:
#   The Flesch score measures how easy text is to read.
#   Higher score = easier to read:
#     90-100 = Very Easy (a 5th grader can read it)
#     60-69  = Standard (8th-9th graders)
#     30-49  = Difficult (college level)
#     0-29   = Very Difficult (graduate/professional level)

READING_LEVELS = {
    "grade5":  {"label": "Very Easy (Grade 5)",       "flesch_min": 90, "flesch_max": 100, "grade_target": 5},
    "grade6":  {"label": "Easy (Grade 6)",             "flesch_min": 80, "flesch_max": 89,  "grade_target": 6},
    "grade7":  {"label": "Fairly Easy (Grade 7)",      "flesch_min": 70, "flesch_max": 79,  "grade_target": 7},
    "grade8":  {"label": "Standard (Grade 8-9)",       "flesch_min": 60, "flesch_max": 69,  "grade_target": 8},
    "grade10": {"label": "Fairly Difficult (Grade 10-12)", "flesch_min": 50, "flesch_max": 59, "grade_target": 10},
    "college": {"label": "Difficult (College)",        "flesch_min": 30, "flesch_max": 49,  "grade_target": 13},
}

# The default reading level when the user hasn't chosen one
DEFAULT_LEVEL = "grade6"


# ══════════════════════════════════════════════════════════════════════════════
# IN-MEMORY DOCUMENT STORE — For Q&A grounding
# ══════════════════════════════════════════════════════════════════════════════
# When the user uploads or pastes text, we store it here so the /ask endpoint
# can answer questions about it. This is NOT a database — it resets when the
# server restarts. It's just a Python dictionary held in memory.

document_store = {"text": ""}


def get_grade_label(score):
    """
    Convert a Flesch reading ease score into a human-readable grade label.

    For example:
        get_grade_label(85)  →  "Easy (Grade 6)"
        get_grade_label(45)  →  "Difficult (College)"

    This is used throughout the app to show the user what reading level
    their text is at, in plain English rather than just a number.

    Args:
        score (float): The Flesch reading ease score (0-100, higher = easier)

    Returns:
        str: A human-readable label like "Easy (Grade 6)"
    """
    if score >= 90:
        return "Very Easy (Grade 5)"
    elif score >= 80:
        return "Easy (Grade 6)"
    elif score >= 70:
        return "Fairly Easy (Grade 7)"
    elif score >= 60:
        return "Standard (Grade 8-9)"
    elif score >= 50:
        return "Fairly Difficult (Grade 10-12)"
    elif score >= 30:
        return "Difficult (College)"
    else:
        return "Very Difficult (Graduate)"


# ══════════════════════════════════════════════════════════════════════════════
# AI MODEL CONFIGURATION — Multi-Model Fallback System
# ══════════════════════════════════════════════════════════════════════════════
# LexiRead uses FREE models from OpenRouter (an AI API gateway).
# We list multiple models so if one is down or slow, we automatically
# try the next one. This makes the app more reliable.
#
# HOW THE FALLBACK WORKS:
#   1. Try Model #1 (Gemma 4 31B)
#   2. If it hasn't responded after 5 seconds, ALSO start Model #2
#   3. Whichever model responds first wins — we use that answer
#   4. If both fail, try Model #3
#   5. If ALL models fail, fall back to offline simplification (no AI)

MODELS = [
    "google/gemma-4-31b-it:free",           # Primary model — Google Gemma 4 (31 billion parameters)
    "google/gemma-4-26b-a4b-it:free",       # Fallback #1 — Google Gemma 4 (26 billion, mixture-of-experts)
    "nvidia/nemotron-3.5-lightning:free",    # Fallback #2 — Nvidia Nemotron 3.5
]
MAX_SECONDS = 120   # Time limit per AI call (2 minutes)
HEDGE_DELAY = 5    # If a model hasn't answered after 5 seconds, start the next one too


def _call_model(model_id, prompt, api_key, max_tokens, timeout):
    """
    Call ONE AI model via the OpenRouter API and return its text response.

    This is the low-level function that actually sends a request to OpenRouter.
    It's called by call_llm() which manages the multi-model fallback logic.

    HOW IT WORKS:
        1. Build the HTTP request with the API key, model name, and prompt
        2. Send a POST request to OpenRouter's chat completions endpoint
        3. If the model rejects the "reasoning" option, retry without it
        4. Extract the text content from the response
        5. Return the text, or None if anything went wrong

    Args:
        model_id (str):   Which AI model to use, e.g. "google/gemma-4-31b-it:free"
        prompt (str):     The text prompt to send to the model
        api_key (str):    The OpenRouter API key from the .env file
        max_tokens (int): Maximum length of the AI's response
        timeout (float):  How many seconds before we give up waiting

    Returns:
        str or None: The AI's text response, or None if the call failed
    """
    # Set up the HTTP headers — OpenRouter uses Bearer token authentication
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    # Build the request body in OpenAI-compatible format
    # (OpenRouter uses the same format as OpenAI's API)
    data = {
        "model": model_id,
        "messages": [{"role": "user", "content": prompt}],  # The prompt as a "user" message
        "temperature": 0.3,          # Low temperature = more predictable/consistent output
        "max_tokens": max_tokens,
        # Some models have a "reasoning" mode that uses tokens to "think" internally.
        # We disable it because it can use up the entire token budget on thinking
        # and return nothing useful.
        "reasoning": {"enabled": False},
    }

    print(f"[DEBUG] Trying model: {model_id}")
    started = time.monotonic()

    try:
        # Try up to 2 times (the second attempt removes the "reasoning" option if it caused an error)
        for attempt in range(2):
            remaining = max(1.0, timeout - (time.monotonic() - started))

            # Send the HTTP POST request to OpenRouter
            response = requests.post(
                "https://openrouter.ai/api/v1/chat/completions",
                headers=headers,
                json=data,
                timeout=(5, remaining),  # (connect timeout, read timeout)
            )

            print(f"[DEBUG] {model_id} status: {response.status_code}")
            result = response.json()

            # If the model doesn't support the "reasoning" option, remove it and retry
            if response.status_code == 400 and "reasoning" in data:
                print(f"[DEBUG] {model_id} rejected reasoning option, retrying without it")
                data.pop("reasoning")
                continue
            break

        # SUCCESS PATH: Extract the AI's text from the response
        if "choices" in result and result["choices"]:
            choice = result["choices"][0]
            message = choice.get("message") or {}
            content = message.get("content")
            if content and content.strip():
                print(f"[DEBUG] Success with {model_id}, length: {len(content)}")
                return content.strip()
            # The model responded but with empty content (sometimes happens)
            print(f"[DEBUG] {model_id} returned empty content (finish_reason={choice.get('finish_reason')}, "
                  f"message keys={list(message.keys())})")
            return None

        # ERROR PATH: The API returned an error
        error = result.get("error", {})
        print(f"[DEBUG] {model_id} failed: {error.get('message', 'unknown')} {str(error.get('metadata', ''))[:150]}")
    except Exception as e:
        # EXCEPTION: Network error, timeout, JSON parse error, etc.
        print(f"[DEBUG] {model_id} exception: {e}")
    return None


def call_llm(prompt, max_tokens=4000, max_seconds=MAX_SECONDS):
    """
    THE MAIN AI CALLING FUNCTION — with multi-model fallback and hedged requests.

    This is the central function that ALL endpoints use to get AI responses.
    It implements a smart "hedged request" strategy to maximise reliability:

    STRATEGY (hedged concurrent requests):
        1. Start Model #1
        2. If Model #1 hasn't responded after HEDGE_DELAY (5s), ALSO start Model #2
           (Model #1 keeps running — we don't cancel it)
        3. Whichever model responds first WINS — we use that answer
        4. If both fail, start Model #3
        5. If ALL models fail within MAX_SECONDS, return None
           → The calling endpoint then falls back to offline simplification

    WHY HEDGING?
        Free AI models can be slow or overloaded. Instead of waiting for one
        to timeout before trying the next, we run them in parallel after a
        short delay. This dramatically reduces average response time.

    Args:
        prompt (str):       The text prompt to send to the AI
        max_tokens (int):   Maximum response length (default 4000)
        max_seconds (float): Hard time limit (default 120 seconds)

    Returns:
        str or None: The AI's text response, or None if all models failed
    """
    api_key = os.getenv("OPENROUTER_API_KEY")
    deadline = time.monotonic() + max_seconds

    # Create a thread pool — each model call runs in its own thread
    pool = ThreadPoolExecutor(max_workers=len(MODELS))
    pending = set()        # Set of currently-running model calls (Future objects)
    next_idx = 0           # Index of the next model to try from the MODELS list
    last_launch = 0.0      # Timestamp of when we last launched a model call

    try:
        while True:
            now = time.monotonic()

            # TIMEOUT CHECK: Have we exceeded our time budget?
            if now >= deadline:
                print(f"[DEBUG] Hit {max_seconds}s limit")
                return None

            # LAUNCH CHECK: Should we start another model?
            # Launch if: there's a model left to try AND (nothing is running yet OR
            # the last model has been running for HEDGE_DELAY seconds)
            if next_idx < len(MODELS) and (not pending or now - last_launch >= HEDGE_DELAY):
                pending.add(pool.submit(
                    _call_model, MODELS[next_idx], prompt, api_key, max_tokens, deadline - now
                ))
                next_idx += 1
                last_launch = now

            # ALL DONE CHECK: No pending calls and no more models to try
            if not pending:
                print("[DEBUG] All models failed")
                return None

            # WAIT for the first model to finish (or until it's time to hedge)
            wait_for = deadline - now
            if next_idx < len(MODELS):
                # Don't wait longer than HEDGE_DELAY — we might need to start the next model
                wait_for = min(wait_for, max(0.05, HEDGE_DELAY - (now - last_launch)))

            done, pending = wait(pending, timeout=wait_for, return_when=FIRST_COMPLETED)

            # Check completed calls — return the first successful result
            for fut in done:
                result = fut.result()
                if result:
                    return result
    finally:
        # Clean up: shut down the thread pool and cancel any still-running calls
        pool.shutdown(wait=False, cancel_futures=True)


# ══════════════════════════════════════════════════════════════════════════════
# OFFLINE FALLBACK — Used when ALL AI models fail or are too slow
# ══════════════════════════════════════════════════════════════════════════════
# If the AI is unavailable, we still want to give the user SOMETHING useful.
# These functions do basic text simplification without any AI:
#   1. Replace hard words with easier synonyms (EASY_WORDS dictionary)
#   2. Break long sentences into shorter ones (at semicolons, "and", "but")
#   3. Extract frequent words as "key concepts"
#
# The result isn't as good as AI simplification, but it's instant and always works.

# Dictionary of hard words → simpler replacements
# Example: "utilize" → "use", "demonstrate" → "show"
EASY_WORDS = {
    "utilize": "use", "utilise": "use", "demonstrate": "show", "demonstrated": "showed",
    "numerous": "many", "substantial": "large", "fundamental": "basic",
    "subsequently": "then", "therefore": "so", "however": "but",
    "additionally": "also", "furthermore": "also", "approximately": "about",
    "contemporary": "modern", "facilitate": "help", "commence": "start",
    "sufficient": "enough", "regarding": "about", "consequently": "so",
    "nevertheless": "still", "primarily": "mainly", "individuals": "people",
    "obtain": "get", "require": "need", "requires": "needs", "assist": "help",
    "attempt": "try", "purchase": "buy", "indicate": "show", "indicates": "shows",
    "implement": "carry out", "modification": "change", "modifications": "changes",
    "eliminated": "removed", "adolescence": "the teen years",
    "cognitive": "thinking", "compensate": "make up", "environment": "surroundings",
    "capacity": "ability", "remarkable": "amazing", "deliberate": "planned",
    "sustained": "ongoing", "substantially": "greatly", "immutably": "permanently",
    "determined": "set", "continuous": "constant", "experiential": "from experience",
}

# Common words to IGNORE when extracting key concepts.
# Words like "about", "their", "would" appear everywhere but aren't meaningful concepts.
STOPWORDS = set("""about above after again against because before being between could during
every first from further having their there these those through under until where which while
would should other another often often within without also into only over such than then them
they this that were with what when your very most more many much some will just like""".split())


def _match_case(src, dst):
    """
    Preserve the capitalisation of the original word when replacing it.
    If "Utilize" (capital U) → "Use" (capital U).
    If "utilize" (lowercase) → "use" (lowercase).
    """
    return dst.capitalize() if src[:1].isupper() else dst


def local_simplify(text):
    """
    Simplify text WITHOUT using AI — a quick offline fallback.

    This function does two things:
      1. WORD REPLACEMENT: Swaps hard words for easier ones using the EASY_WORDS dictionary
         Example: "utilize numerous techniques" → "use many techniques"

      2. SENTENCE SPLITTING: Breaks long sentences into shorter ones
         Splits at semicolons (;), ", and", and ", but"
         Example: "The cat sat, and the dog ran" → "The cat sat. The dog ran."

    The result is grouped into paragraphs of 2 sentences each for readability.

    Args:
        text (str): The original text to simplify

    Returns:
        str: The simplified text with easier words and shorter sentences
    """
    # Step 1: Normalise whitespace (collapse multiple spaces/newlines into single spaces)
    text = re.sub(r"\s+", " ", text).strip()

    # Step 2: Replace hard words with simpler ones from the EASY_WORDS dictionary
    # Build a regex pattern that matches ANY word in the dictionary
    pattern = re.compile(r"\b(" + "|".join(map(re.escape, EASY_WORDS)) + r")\b", re.IGNORECASE)
    # For each match, replace it with the simpler word (preserving capitalisation)
    text = pattern.sub(lambda m: _match_case(m.group(0), EASY_WORDS[m.group(0).lower()]), text)

    # Step 3: Split long sentences into shorter ones
    out = []
    for sent in re.split(r"(?<=[.!?])\s+", text):  # Split text into individual sentences
        pieces = [sent]
        for _ in range(3):  # Try up to 3 splits per sentence
            last = pieces[-1]
            if len(last.split()) <= 18:  # If the sentence is already short enough, stop
                break
            # Look for natural break points: ";", ", and", ", but"
            # Start searching from 1/4 into the sentence (don't split too early)
            m = re.search(r";\s+|,\s+and\s+|,\s+but\s+", last[len(last) // 4:])
            if not m:
                break
            # Split at the break point
            cut = len(last) // 4 + m.start()
            first = last[:cut].rstrip(" ,;")        # First half, cleaned up
            rest = last[len(last) // 4 + m.end():].strip()  # Second half
            if not rest:
                break
            # Clean up the start of the second sentence
            rest = re.sub(r"^(but|and|so|also|then),\s*", r"\1 ", rest, flags=re.IGNORECASE)
            if "but" in m.group(0):
                rest = "But " + rest[:1].lower() + rest[1:]  # "But the dog..."
            else:
                rest = rest[:1].upper() + rest[1:]           # Capitalise the start
            pieces[-1] = first + "."   # End the first half with a period
            pieces.append(rest)        # Add the second half as a new sentence
        out.extend(pieces)

    # Group sentences into paragraphs of 2 for readability
    return "\n\n".join(" ".join(out[i:i + 2]) for i in range(0, len(out), 2))


def local_key_concepts(text):
    """
    Extract key concepts from text WITHOUT using AI — an offline fallback.

    HOW IT WORKS:
      1. Find all words that are 6+ letters long (short words are usually too generic)
      2. Ignore common stopwords ("about", "through", "would", etc.)
      3. Count how often each word appears
      4. Return the top 5 most frequent words — these are likely the key concepts

    Example:
        "Photosynthesis is the process by which plants convert sunlight..."
        → ["photosynthesis", "process", "plants", "convert", "sunlight"]

    Args:
        text (str): The text to extract concepts from

    Returns:
        list: Up to 5 key concept words, ordered by frequency
    """
    counts, order = {}, []
    # Find all words that are at least 6 characters (longer words are more meaningful)
    for w in re.findall(r"[A-Za-z][A-Za-z-]{5,}", text.lower()):
        if w in STOPWORDS:          # Skip common filler words
            continue
        if w not in counts:
            order.append(w)          # Track the order words first appear
        counts[w] = counts.get(w, 0) + 1  # Count occurrences
    # Sort by frequency (most common first), with ties broken by order of appearance
    ranked = sorted(order, key=lambda w: (-counts[w], order.index(w)))
    return ranked[:5]


# ══════════════════════════════════════════════════════════════════════════════
# REQUEST / RESPONSE MODELS (Pydantic)
# ══════════════════════════════════════════════════════════════════════════════
# These define the exact shape of JSON data that each endpoint expects (Request)
# and returns (Response). Pydantic validates the data automatically — if the
# frontend sends the wrong fields, FastAPI returns a clear error message.
#
# Think of these like TypeScript interfaces or Java classes — they define
# what properties the JSON must have and what types they should be.

# ── /simplify endpoint models ─────────────────────────────────────────────────
class SimplifyRequest(BaseModel):
    text: str                                    # The original text to simplify
    target_level: Optional[str] = DEFAULT_LEVEL  # Which reading level to target (e.g. "grade6")

class SimplifyResponse(BaseModel):
    note: Optional[str] = None           # Warning message (e.g. "AI was too slow, used offline mode")
    original_text: str                   # The original input text
    simplified_text: str                 # The AI-simplified version
    original_reading_level: float        # Flesch score of the original text
    simplified_reading_level: float      # Flesch score of the simplified text
    original_grade: str                  # Human-readable grade of original (e.g. "Difficult (College)")
    simplified_grade: str                # Human-readable grade of simplified (e.g. "Easy (Grade 6)")
    target_level: str                    # Which level was targeted
    target_hit: bool                     # Did we hit the target reading level?
    attempts: int                        # How many simplification attempts (1 = first try, 2-3 = retried)
    key_concepts: list                   # List of key concepts extracted from the text

# ── /define endpoint models ──────────────────────────────────────────────────
class DefineRequest(BaseModel):
    word: str                            # The word to define (for the Word Bank feature)

class DefineResponse(BaseModel):
    word: str                            # The word that was defined
    definition: str                      # A simple, child-friendly definition

# ── /ask endpoint models ─────────────────────────────────────────────────────
class AskRequest(BaseModel):
    question: str                        # The student's question
    document_text: str                   # The document text to answer from (grounding context)

class AskResponse(BaseModel):
    answer: str                          # The AI's answer to the question
    source_excerpt: str                  # The exact quote from the document that supports the answer

# ── /mindmap endpoint models ─────────────────────────────────────────────────
class MindMapRequest(BaseModel):
    text: str                            # The text to generate a mind map from

class MindMapNode(BaseModel):
    id: str                              # Unique ID for this node (e.g. "n1", "n2")
    label: str                           # Short name for the concept (2-4 words)
    description: str                     # One-sentence explanation of the concept
    group: int                           # Group number (1-4) — similar concepts share a group/colour

class MindMapEdge(BaseModel):
    source: str                          # ID of the source node
    target: str                          # ID of the target node
    relationship: str                    # How they connect (e.g. "causes", "is part of")

class MindMapResponse(BaseModel):
    nodes: List[MindMapNode]             # All concept nodes for the mind map
    edges: List[MindMapEdge]             # All connections between nodes

# ── /summarise endpoint models ───────────────────────────────────────────────
class SummariseRequest(BaseModel):
    text: str                                    # The text to summarise
    target_level: Optional[str] = DEFAULT_LEVEL  # Reading level for the summary

class SummariseResponse(BaseModel):
    summary: str                         # The AI-generated summary (3-5 sentences)
    reading_level: float                 # Flesch reading ease score of the summary
    grade: str                           # Human-readable grade label


# ══════════════════════════════════════════════════════════════════════════════
# ENDPOINT: /simplify — THE CORE FEATURE
# ══════════════════════════════════════════════════════════════════════════════
# This is the MAIN endpoint of LexiRead. When the user clicks "Simplify Text":
#   1. The frontend sends the text + target reading level here
#   2. We ask the AI to simplify it to that level
#   3. We check the Flesch score of the result
#   4. If the score isn't in range, we ask the AI to try again (up to 2 retries)
#   5. Return the simplified text + readability scores + key concepts
#
# READABILITY VERIFICATION LOOP:
#   The AI doesn't always nail the target reading level on the first try.
#   So we measure the result with textstat and, if it's too hard or too easy,
#   we send it back to the AI with feedback ("make it simpler" / "more complex").
#   This loop runs up to MAX_RETRIES additional times.

MAX_RETRIES = 2  # Maximum number of re-simplification attempts after the first try

@app.post("/simplify", response_model=SimplifyResponse)
async def simplify_text(request: SimplifyRequest):
    """
    POST /simplify — Simplify text to a target reading level.

    The frontend calls this when the user clicks the "Simplify" button.
    Uses AI with a readability verification loop to hit the target level.
    Falls back to offline simplification if all AI models fail.
    """
    # Look up the target reading level configuration
    level_key = request.target_level if request.target_level in READING_LEVELS else DEFAULT_LEVEL
    level = READING_LEVELS[level_key]
    grade_target = level["grade_target"]    # e.g. 6 for Grade 6
    flesch_min = level["flesch_min"]        # e.g. 80 (minimum acceptable Flesch score)
    flesch_max = level["flesch_max"]        # e.g. 89 (maximum acceptable Flesch score)

    # Store the document text so the /ask endpoint can answer questions about it later
    document_store["text"] = request.text

    # Initialise tracking variables
    simplified = None       # Will hold the simplified text
    attempts = 0            # Count how many simplification attempts we make
    target_hit = False      # Did we successfully hit the target reading level?

    key_concepts = []
    # Scale the max response tokens based on input length (longer text = more tokens needed)
    simplify_max_tokens = min(4000, len(request.text) // 2 + 1200)
    llm_failed = False      # Track if all AI models failed
    note = None             # Optional warning message for the frontend

    # ── THE READABILITY VERIFICATION LOOP ────────────────────────────────────
    # Try up to (1 + MAX_RETRIES) = 3 times to hit the target reading level
    for attempt in range(1 + MAX_RETRIES):
        attempts = attempt + 1  # 1-indexed count for the response

        if attempt == 0:
            # FIRST ATTEMPT: Ask the AI to simplify from scratch
            prompt = f"""You are a reading assistant for students with dyslexia.
Simplify the following academic text to a grade {grade_target} reading level (Flesch reading ease {flesch_min}-{flesch_max}).
Keep the key ideas and meaning, but use shorter sentences and simpler words.
Do not add any extra commentary, just provide the simplified text.
After the simplified text, add one last line in exactly this format:
KEY CONCEPTS: concept one, concept two, concept three (3-5 short key concepts from the text)

Original text:
{request.text}

Simplified text:"""
        else:
            # RETRY ATTEMPT: The previous result wasn't in range.
            # Tell the AI what score it got and ask it to adjust.
            current_score = textstat.flesch_reading_ease(simplified)
            direction = "simpler" if current_score < flesch_min else "more complex"
            prompt = f"""You are a reading assistant for students with dyslexia.
Your previous simplification scored {round(current_score, 1)} on the Flesch reading ease scale.
The target range is {flesch_min}-{flesch_max} (grade {grade_target} level).
Please rewrite the text to be {direction}. Use {'shorter sentences and easier words' if direction == 'simpler' else 'slightly longer sentences'}.
Do not add any extra commentary, just provide the rewritten text.

Text to rewrite:
{simplified}

Rewritten text:"""

        # Send the prompt to the AI (runs in a background thread to keep FastAPI responsive)
        result = await asyncio.to_thread(call_llm, prompt, simplify_max_tokens)
        if not result:
            llm_failed = True  # All AI models failed
            break

        simplified = result

        # Extract key concepts if the AI included them (format: "KEY CONCEPTS: a, b, c")
        if "KEY CONCEPTS:" in simplified.upper():
            idx = simplified.upper().rindex("KEY CONCEPTS:")
            raw_concepts = simplified[idx + len("KEY CONCEPTS:"):]
            simplified = simplified[:idx].strip()  # Remove the KEY CONCEPTS line from the text
            key_concepts = [c.strip(" .*") for c in raw_concepts.split(",") if c.strip(" .*")][:5]

        # Check if the simplified text is in the target Flesch score range
        score = textstat.flesch_reading_ease(simplified)
        if flesch_min <= score <= flesch_max:
            target_hit = True   # Perfect — score is in range
            break
        if score > flesch_max:
            target_hit = True   # Score is ABOVE the target — text is even easier than requested (good enough)
            break
        # If score < flesch_min, the text is still too hard → loop will retry

    # ── OFFLINE FALLBACK ─────────────────────────────────────────────────────
    # If the AI was too slow or busy, still give the user SOMETHING useful
    if llm_failed and simplified is None:
        simplified = local_simplify(request.text)
        note = ("The AI model was too slow or busy, so this is a quick offline simplification "
                "(shorter sentences and easier words). Click Simplify again for the full AI version.")

    # If the AI didn't return key concepts, extract them offline
    if not key_concepts:
        key_concepts = local_key_concepts(request.text)

    # Calculate final readability scores for both original and simplified text
    original_score = textstat.flesch_reading_ease(request.text)
    simplified_score = textstat.flesch_reading_ease(simplified)

    # Return everything the frontend needs to display the results
    return SimplifyResponse(
        original_text=request.text,
        simplified_text=simplified,
        original_reading_level=round(original_score, 1),
        simplified_reading_level=round(simplified_score, 1),
        original_grade=get_grade_label(original_score),
        simplified_grade=get_grade_label(simplified_score),
        target_level=level_key,
        target_hit=target_hit,
        attempts=attempts,
        key_concepts=key_concepts,
        note=note,
    )


# ══════════════════════════════════════════════════════════════════════════════
# ENDPOINT: /define — Word Definitions for the Word Bank
# ══════════════════════════════════════════════════════════════════════════════
# When a user saves a word to their Word Bank (clicking the + button),
# the frontend calls this endpoint to get a simple definition.
# The AI is asked to define the word "in one simple sentence that a
# 10-year-old would understand."

@app.post("/define", response_model=DefineResponse)
async def define_word(request: DefineRequest):
    """POST /define — Get a child-friendly definition of a word."""
    word = request.word.strip()
    prompt = f"""Define the word "{word}" in one simple sentence that a 10-year-old would understand.
Just give the definition, nothing else. Do not start with "The word means" or similar.

Definition:"""

    definition = await asyncio.to_thread(call_llm, prompt)
    if not definition:
        definition = "Could not load definition."

    return DefineResponse(word=word, definition=definition)


# ══════════════════════════════════════════════════════════════════════════════
# ENDPOINT: /ask — Document Q&A (Grounded)
# ══════════════════════════════════════════════════════════════════════════════
# The Q&A Chat feature lets students ask questions about their loaded text.
# This is "grounded" — the AI ONLY answers from the document, not from its
# general knowledge. This prevents hallucination (making up facts).
#
# The AI is also asked to cite the exact sentence from the document that
# supports its answer, so students can verify and learn to find evidence.

@app.post("/ask", response_model=AskResponse)
async def ask_question(request: AskRequest):
    """POST /ask — Answer a student's question using ONLY the provided document text."""
    doc_text = request.document_text.strip()
    if not doc_text:
        return AskResponse(
            answer="Please upload or paste a document first.",
            source_excerpt="",
        )

    # Truncate to first ~3000 characters to stay within the AI's token limits.
    # Free models have small context windows, so we can't send the entire document.
    context = doc_text[:3000]

    prompt = f"""You are Lexi, a friendly and helpful AI reading assistant for students with dyslexia.
You help students understand the document they are reading.

Your personality:
- Warm, encouraging, and patient
- Use simple, clear language appropriate for someone who finds reading challenging
- Keep answers concise but helpful (2-5 sentences)
- Be conversational — acknowledge questions warmly

Rules:
- Answer questions using the document text below as your primary source.
- After factual answers, write "Source:" followed by the relevant sentence from the document.
- If the message is conversational (like "hi", "thanks", "sure", "ok", "hello", "im ready"), respond naturally and kindly. Do NOT say you couldn't find an answer. Just be friendly and offer to help with the text.
- If the question asks about something not in the document but is general knowledge related to the topic, give a brief helpful answer and note it is general knowledge.
- Only say you cannot help if the question is completely unrelated to the document topic AND is not conversational.
- You can suggest features: "Would you like me to summarise this?", "I can create a quiz to test your understanding!", "Want me to create a mind map of the key ideas?"

Document:
{context}

Student's message: {request.question}

Response:"""

    result = await asyncio.to_thread(call_llm, prompt)
    if not result:
        return AskResponse(
            answer="The model returned an empty response. Please try again.",
            source_excerpt="",
        )

    # Try to split the AI's response into answer + source citation.
    # The AI was asked to format its response as: "Answer text. Source: exact quote"
    answer = result
    source_excerpt = ""
    if "Source:" in result:
        parts = result.split("Source:", 1)
        answer = parts[0].strip()
        source_excerpt = parts[1].strip().strip('"').strip("'")
    elif "source:" in result:
        parts = result.split("source:", 1)
        answer = parts[0].strip()
        source_excerpt = parts[1].strip().strip('"').strip("'")

    return AskResponse(answer=answer, source_excerpt=source_excerpt)


# ══════════════════════════════════════════════════════════════════════════════
# ENDPOINT: /mindmap — Mind Map Generation
# ══════════════════════════════════════════════════════════════════════════════
# Generates a visual mind map from text. The AI extracts 5-8 key concepts
# and 4-7 relationships between them. The frontend renders these as
# pill-shaped nodes connected by bezier curves with relationship labels.
#
# The response is a JSON graph structure:
#   nodes = [{id, label, description, group}, ...]
#   edges = [{source, target, relationship}, ...]

@app.post("/mindmap", response_model=MindMapResponse)
async def generate_mindmap(request: MindMapRequest):
    """POST /mindmap — Extract key concepts and relationships from text."""
    text = request.text.strip()[:3000]  # Truncate to stay within token limits

    prompt = f"""Analyze this text and extract the key concepts and how they relate to each other.
Return ONLY valid JSON with no extra text, no markdown, no code fences. The JSON must have:
- "nodes": an array of objects, each with "id" (short unique string like "n1"), "label" (the concept name, 2-4 words max), "description" (one simple sentence explaining this concept), "group" (integer 1-4, group similar concepts together)
- "edges": an array of objects, each with "source" (node id), "target" (node id), "relationship" (2-3 words describing how they connect, like "causes", "is part of", "leads to")

Extract 5-8 concepts and 4-7 connections. Use simple language a child could understand.

Text:
{text}

JSON:"""

    result = await asyncio.to_thread(call_llm, prompt)

    # Default fallback — return empty mind map if AI fails
    default_response = MindMapResponse(nodes=[], edges=[])

    if not result:
        return default_response

    # Try to parse the AI's JSON response into nodes and edges
    try:
        # Strip markdown code fences if the AI wrapped the JSON in ```json ... ```
        cleaned = result.strip()
        if cleaned.startswith("```"):
            cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
            cleaned = re.sub(r"\s*```$", "", cleaned)

        data = json.loads(cleaned)

        nodes = []
        for n in data.get("nodes", []):
            nodes.append(MindMapNode(
                id=n.get("id", ""),
                label=n.get("label", ""),
                description=n.get("description", ""),
                group=n.get("group", 1),
            ))

        # Parse edges (connections between nodes)
        # Only include edges where BOTH source and target nodes actually exist
        edges = []
        node_ids = {n.id for n in nodes}  # Set of valid node IDs for quick lookup
        for e in data.get("edges", []):
            src = e.get("source", "")
            tgt = e.get("target", "")
            if src in node_ids and tgt in node_ids:  # Only add if both nodes exist
                edges.append(MindMapEdge(
                    source=src,
                    target=tgt,
                    relationship=e.get("relationship", "relates to"),
                ))

        return MindMapResponse(nodes=nodes, edges=edges)

    except (json.JSONDecodeError, KeyError, TypeError):
        return default_response


# ══════════════════════════════════════════════════════════════════════════════
# ENDPOINT: /summarise — AI Text Summarisation
# ══════════════════════════════════════════════════════════════════════════════
# Generates a 3-5 sentence summary of the loaded text at the user's
# chosen reading level. Uses simple words and short sentences.

@app.post("/summarise", response_model=SummariseResponse)
async def summarise_text(request: SummariseRequest):
    """POST /summarise — Generate a short summary at the target reading level."""
    level_key = request.target_level if request.target_level in READING_LEVELS else DEFAULT_LEVEL
    level = READING_LEVELS[level_key]
    grade_target = level["grade_target"]

    prompt = f"""You are a reading assistant for students with dyslexia.
Summarise the following text in 3-5 sentences at a grade {grade_target} reading level.
Use simple words and short sentences. Keep all the important ideas.
Do not add any extra commentary, just provide the summary.

Text:
{request.text}

Summary:"""

    summary = await asyncio.to_thread(call_llm, prompt)
    if not summary:
        summary = "The model returned an empty response. Please try again."

    score = textstat.flesch_reading_ease(summary)

    return SummariseResponse(
        summary=summary,
        reading_level=round(score, 1),
        grade=get_grade_label(score),
    )


# ══════════════════════════════════════════════════════════════════════════════
# ENDPOINT: /generate-quiz — Comprehension Quiz Generator
# ══════════════════════════════════════════════════════════════════════════════
# Creates multiple-choice comprehension questions from the loaded text.
# Each question has 4 options (A-D) and an explanation of the correct answer.
# The questions test UNDERSTANDING, not memorisation of exact words —
# this is especially important for dyslexic students who may struggle
# with word-for-word recall but understand concepts well.

# ── Quiz Pydantic models ─────────────────────────────────────────────────────
class QuizQuestion(BaseModel):
    question: str            # The question text
    options: List[str]       # List of 4 answer options (e.g. ["A) ...", "B) ...", ...])
    correct_index: int       # Index of the correct option (0 = A, 1 = B, etc.)
    explanation: str         # Why the correct answer is correct

class QuizRequest(BaseModel):
    text: str                            # The text to generate questions from
    num_questions: Optional[int] = 5     # How many questions to generate (default 5, max 10)

class QuizResponse(BaseModel):
    questions: List[QuizQuestion]        # The generated quiz questions

@app.post("/generate-quiz", response_model=QuizResponse)
async def generate_quiz(request: QuizRequest):
    """POST /generate-quiz — Create comprehension questions from the loaded text."""
    text = request.text.strip()[:3000]           # Truncate to stay within token limits
    num_q = min(request.num_questions or 5, 10)  # Cap at 10 questions maximum

    prompt = f"""You are a reading comprehension quiz creator for students with dyslexia.
Based on the following text, create {num_q} multiple-choice questions to test understanding.

Rules:
- Use simple, clear language
- Each question should have exactly 4 options (A, B, C, D)
- One option must be correct
- Include a brief explanation for the correct answer
- Questions should test understanding, not memorization of exact words

Return ONLY valid JSON with no extra text, no markdown, no code fences. Format:
{{"questions": [
  {{"question": "...", "options": ["A) ...", "B) ...", "C) ...", "D) ..."], "correct_index": 0, "explanation": "..."}},
  ...
]}}

Text:
{text}

JSON:"""

    result = await asyncio.to_thread(call_llm, prompt, max_tokens=4000, max_seconds=30)
    print(f"[QUIZ DEBUG] Raw LLM result length: {len(result) if result else 0}")
    if result:
        print(f"[QUIZ DEBUG] First 300 chars: {result[:300]}")
    if not result:
        return QuizResponse(questions=[])

    try:
        # Clean up the AI's response — it often wraps JSON in markdown code fences
        cleaned = result.strip()
        cleaned = re.sub(r"^```(?:json)?\s*\n?", "", cleaned)   # Remove opening ```json
        cleaned = re.sub(r"\n?\s*```\s*$", "", cleaned)         # Remove closing ```
        # Try to extract JSON object if there's extra text around it
        json_match = re.search(r'\{[\s\S]*\}', cleaned)
        if json_match:
            cleaned = json_match.group(0)

        # Parse the JSON and build QuizQuestion objects
        data = json.loads(cleaned)
        questions = []
        for q in data.get("questions", []):
            opts = q.get("options", [])[:4]  # Take at most 4 options
            if len(opts) < 2:                # Skip questions with fewer than 2 options
                continue
            ci = q.get("correct_index", 0)
            if ci >= len(opts):              # Safety check: don't let correct_index go out of bounds
                ci = 0
            questions.append(QuizQuestion(
                question=q.get("question", ""),
                options=opts,
                correct_index=ci,
                explanation=q.get("explanation", "No explanation provided."),
            ))
        print(f"[QUIZ DEBUG] Parsed {len(questions)} questions")
        return QuizResponse(questions=questions)
    except (json.JSONDecodeError, KeyError, TypeError) as e:
        print(f"[QUIZ DEBUG] JSON parse error: {e}")
        print(f"[QUIZ DEBUG] Cleaned text: {cleaned[:500] if cleaned else 'empty'}")
        return QuizResponse(questions=[])


# ══════════════════════════════════════════════════════════════════════════════
# ENDPOINT: /simplify-multi — Multi-Level Simplification
# ══════════════════════════════════════════════════════════════════════════════
# Generates THREE versions of the same text at different reading levels:
#   - Mild:     Slightly easier (Grade 10, Flesch 50-59)
#   - Moderate: Noticeably easier (Grade 7, Flesch 70-79)
#   - Maximum:  As simple as possible (Grade 5, Flesch 90-100)
#
# This lets users compare levels and choose what works best for them.

# ── Multi-Level Pydantic models ──────────────────────────────────────────────
class MultiLevelRequest(BaseModel):
    text: str                    # The original text to simplify at multiple levels

class SimplificationLevel(BaseModel):
    level: str                   # Level key: "mild", "moderate", or "maximum"
    label: str                   # Human-readable label (e.g. "Mild Simplification")
    text: str                    # The simplified text at this level
    reading_score: float         # Flesch reading ease score
    grade: str                   # Human-readable grade label

class MultiLevelResponse(BaseModel):
    original_text: str           # The original input text
    original_score: float        # Flesch score of the original
    original_grade: str          # Grade label of the original
    levels: List[SimplificationLevel]  # The three simplification levels
    key_concepts: list           # Key concepts extracted from the text

@app.post("/simplify-multi", response_model=MultiLevelResponse)
async def simplify_multi_level(request: MultiLevelRequest):
    """POST /simplify-multi — Simplify text at mild, moderate, and maximum levels."""
    text = request.text.strip()
    original_score = textstat.flesch_reading_ease(text)

    # Define the three simplification levels with their target ranges
    levels_config = [
        {"key": "mild", "label": "Mild Simplification", "grade": 10, "flesch": "50-59"},
        {"key": "moderate", "label": "Moderate Simplification", "grade": 7, "flesch": "70-79"},
        {"key": "maximum", "label": "Maximum Simplification", "grade": 5, "flesch": "90-100"},
    ]

    prompt = f"""You are a reading assistant for students with dyslexia.
Simplify the following text at THREE different levels. Keep the same meaning at each level.

Return ONLY valid JSON with no extra text, no markdown, no code fences. Format:
{{"mild": "<text simplified slightly, grade 10 level, Flesch 50-59>",
 "moderate": "<text simplified more, grade 7 level, Flesch 70-79>",
 "maximum": "<text simplified as much as possible, grade 5 level, Flesch 90-100>",
 "key_concepts": ["concept1", "concept2", "concept3", "concept4", "concept5"]}}

Rules for each level:
- MILD: Replace some hard words, slightly shorten sentences. Keep most of the structure.
- MODERATE: Use simple words, short sentences. Break complex ideas into steps.
- MAXIMUM: Use very simple words a 10-year-old would know. Very short sentences. Explain every idea.

Original text:
{text}

JSON:"""

    # Use a longer timeout (30s) because this prompt asks for THREE versions at once
    result = await asyncio.to_thread(call_llm, prompt, max_tokens=6000, max_seconds=30)

    # OFFLINE FALLBACK: If the AI fails, return just one offline-simplified version
    if not result:
        fallback = local_simplify(text)
        return MultiLevelResponse(
            original_text=text,
            original_score=round(original_score, 1),
            original_grade=get_grade_label(original_score),
            levels=[
                SimplificationLevel(level="mild", label="Mild Simplification",
                    text=fallback, reading_score=round(textstat.flesch_reading_ease(fallback), 1),
                    grade=get_grade_label(textstat.flesch_reading_ease(fallback))),
            ],
            key_concepts=local_key_concepts(text),
        )

    # Parse the AI's JSON response containing all three levels
    try:
        cleaned = result.strip()
        if cleaned.startswith("```"):
            cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)   # Remove code fences
            cleaned = re.sub(r"\s*```$", "", cleaned)
        data = json.loads(cleaned)

        # Build SimplificationLevel objects for each level the AI returned
        levels = []
        for cfg in levels_config:
            simplified_text = data.get(cfg["key"], "")  # Get "mild", "moderate", or "maximum"
            if simplified_text:
                score = textstat.flesch_reading_ease(simplified_text)
                levels.append(SimplificationLevel(
                    level=cfg["key"],
                    label=cfg["label"],
                    text=simplified_text,
                    reading_score=round(score, 1),
                    grade=get_grade_label(score),
                ))

        concepts = data.get("key_concepts", [])[:5]
        if not concepts:
            concepts = local_key_concepts(text)

        return MultiLevelResponse(
            original_text=text,
            original_score=round(original_score, 1),
            original_grade=get_grade_label(original_score),
            levels=levels if levels else [SimplificationLevel(
                level="moderate", label="Moderate Simplification",
                text=local_simplify(text),
                reading_score=round(textstat.flesch_reading_ease(local_simplify(text)), 1),
                grade=get_grade_label(textstat.flesch_reading_ease(local_simplify(text))),
            )],
            key_concepts=concepts,
        )
    except (json.JSONDecodeError, KeyError, TypeError):
        fallback = local_simplify(text)
        return MultiLevelResponse(
            original_text=text,
            original_score=round(original_score, 1),
            original_grade=get_grade_label(original_score),
            levels=[SimplificationLevel(level="moderate", label="Moderate Simplification",
                text=fallback, reading_score=round(textstat.flesch_reading_ease(fallback), 1),
                grade=get_grade_label(textstat.flesch_reading_ease(fallback)))],
            key_concepts=local_key_concepts(text),
        )


# ══════════════════════════════════════════════════════════════════════════════
# ENDPOINT: /upload-file — File Upload (PDF + DOCX + TXT)
# ══════════════════════════════════════════════════════════════════════════════
# Handles file uploads from the frontend. Extracts plain text from:
#   - PDF files (using PyMuPDF / fitz)
#   - DOCX files (using python-docx)
#   - TXT files (decoded directly as UTF-8)
#
# The extracted text is stored in document_store for Q&A grounding,
# and returned to the frontend along with word count and readability scores.

@app.post("/upload-file")
async def upload_file(file: UploadFile = File(...)):
    """POST /upload-file — Extract text from an uploaded PDF, DOCX, or TXT file."""
    filename = file.filename.lower()
    content = await file.read()  # Read the uploaded file into memory

    # ── PDF EXTRACTION (using PyMuPDF) ───────────────────────────────────────
    if filename.endswith(".pdf"):
        # Save to a temporary file (PyMuPDF needs a file path, not bytes)
        with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
            tmp.write(content)
            tmp_path = tmp.name
        # Open the PDF and extract text from every page
        doc = fitz.open(tmp_path)
        text = ""
        for page in doc:
            text += page.get_text()
        doc.close()
        os.unlink(tmp_path)  # Delete the temporary file

    # ── DOCX EXTRACTION (using python-docx) ──────────────────────────────────
    elif filename.endswith(".docx"):
        if docx is None:
            return {"text": "", "error": "python-docx not installed. Run: pip3 install python-docx"}
        # Save to a temporary file (python-docx needs a file path)
        with tempfile.NamedTemporaryFile(delete=False, suffix=".docx") as tmp:
            tmp.write(content)
            tmp_path = tmp.name
        # Extract text from every paragraph in the Word document
        doc = docx.Document(tmp_path)
        text = "\n".join(para.text for para in doc.paragraphs)
        os.unlink(tmp_path)  # Delete the temporary file

    # ── TXT EXTRACTION (direct decode) ───────────────────────────────────────
    elif filename.endswith(".txt"):
        text = content.decode("utf-8", errors="replace")  # Decode bytes → string

    else:
        # Unsupported file type — tell the user what formats we accept
        return {"text": "", "error": f"Unsupported file type: {filename.split('.')[-1]}. Use PDF, DOCX, or TXT."}

    # Store the extracted text for Q&A grounding and return it to the frontend
    extracted = text.strip()
    document_store["text"] = extracted
    return {
        "text": extracted,
        "filename": file.filename,
        "word_count": len(extracted.split()),
        "reading_score": round(textstat.flesch_reading_ease(extracted), 1),
        "grade": get_grade_label(textstat.flesch_reading_ease(extracted)),
    }


# ══════════════════════════════════════════════════════════════════════════════
# ENDPOINT: /upload-pdf — Legacy PDF Upload (Backward Compatibility)
# ══════════════════════════════════════════════════════════════════════════════
# This is an older endpoint that only handles PDF files.
# It's kept for backward compatibility — the newer /upload-file endpoint
# above handles PDF, DOCX, and TXT. New code should use /upload-file instead.

@app.post("/upload-pdf")
async def upload_pdf(file: UploadFile = File(...)):
    """POST /upload-pdf — LEGACY endpoint. Use /upload-file instead."""
    with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
        content = await file.read()
        tmp.write(content)
        tmp_path = tmp.name
    doc = fitz.open(tmp_path)
    text = ""
    for page in doc:
        text += page.get_text()
    doc.close()
    os.unlink(tmp_path)
    extracted = text.strip()
    document_store["text"] = extracted
    return {"text": extracted}


# ══════════════════════════════════════════════════════════════════════════════
# ENDPOINT: /simplify-sentence — Sentence-Level Simplification
# ══════════════════════════════════════════════════════════════════════════════
# When the user clicks on ANY sentence in the simplified text, the frontend
# sends just that ONE sentence here for further simplification.
#
# HOW IT WORKS (user flow):
#   1. User simplifies their full text (via /simplify)
#   2. The simplified text appears on the right side of the reader
#   3. User clicks on a sentence they still find difficult
#   4. A popup appears showing: original sentence vs even-simpler version
#      plus Flesch-Kincaid score comparison (before → after)
#
# This gives students fine-grained control — they can drill down into
# any sentence that's still too hard, without re-simplifying everything.

# ── Sentence-Level Pydantic models ───────────────────────────────────────────
class SentenceSimplifyRequest(BaseModel):
    sentence: str                                # The single sentence to simplify
    target_level: Optional[str] = DEFAULT_LEVEL  # Target reading level

class SentenceSimplifyResponse(BaseModel):
    original: str                # The original sentence
    simplified: str              # The simplified version
    original_score: float        # Flesch score of the original sentence
    simplified_score: float      # Flesch score of the simplified version
    original_grade: str          # Grade label of the original
    simplified_grade: str        # Grade label of the simplified

@app.post("/simplify-sentence", response_model=SentenceSimplifyResponse)
async def simplify_sentence(request: SentenceSimplifyRequest):
    """POST /simplify-sentence — Simplify a single clicked sentence."""
    sentence = request.sentence.strip()
    # Look up the target reading level (fall back to default if invalid)
    level_key = request.target_level if request.target_level in READING_LEVELS else DEFAULT_LEVEL
    level = READING_LEVELS[level_key]

    # Calculate the readability of the ORIGINAL sentence (before simplification)
    original_score = textstat.flesch_reading_ease(sentence)
    original_grade = get_grade_label(original_score)

    prompt = f"""Simplify this single sentence for a reader at {level['label']} reading level.

Rules:
- Use simple, everyday words
- Break into shorter sentences if needed
- Keep the same meaning
- Target Flesch reading ease: {level['flesch_min']}-{level['flesch_max']}
- Return ONLY the simplified sentence(s), nothing else

Original sentence:
{sentence}

Simplified:"""

    # Use a short timeout (15s) and small token limit since it's just one sentence
    result = await asyncio.to_thread(call_llm, prompt, max_tokens=500, max_seconds=15)

    # Fall back to offline simplification if the AI fails
    if not result:
        result = local_simplify(sentence)

    # Clean up the AI's response (remove stray quotes) and calculate readability
    simplified = result.strip().strip('"').strip("'")
    simplified_score = textstat.flesch_reading_ease(simplified)

    return SentenceSimplifyResponse(
        original=sentence,
        simplified=simplified,
        original_score=round(original_score, 1),
        simplified_score=round(simplified_score, 1),
        original_grade=original_grade,
        simplified_grade=get_grade_label(simplified_score),
    )


# ══════════════════════════════════════════════════════════════════════════════
# ENDPOINT: /api/reading-session — Log a Reading Session
# ══════════════════════════════════════════════════════════════════════════════
# Called by the frontend when a user finishes a reading session. Stores
# duration, text length, readability grades, and word bank activity for
# the Reading Analytics dashboard.

@app.post("/api/reading-session")
async def save_reading_session(req: ReadingSessionRequest, user: dict = Depends(get_current_user)):
    """POST /api/reading-session — Save a reading session to the analytics database."""
    improvement = None
    if req.original_grade is not None and req.simplified_grade is not None:
        improvement = round(req.original_grade - req.simplified_grade, 1)
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(
        """INSERT INTO reading_sessions
           (user_id, timestamp, duration_seconds, text_length, words_added,
            original_grade, simplified_grade, readability_improvement)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            user["user_id"],
            datetime.utcnow().isoformat(),
            req.duration_seconds,
            req.text_length,
            req.words_added,
            req.original_grade,
            req.simplified_grade,
            improvement,
        )
    )
    conn.commit()
    conn.close()
    return {"status": "saved"}


# ══════════════════════════════════════════════════════════════════════════════
# ENDPOINT: /api/reading-stats — Aggregated Reading Analytics
# ══════════════════════════════════════════════════════════════════════════════
# Returns aggregated stats for the Reading Analytics dashboard: total sessions,
# reading time, vocabulary growth, readability improvements, and streak data.

@app.get("/api/reading-stats")
async def get_reading_stats(user: dict = Depends(get_current_user)):
    """GET /api/reading-stats — Get aggregated reading analytics for the dashboard."""
    conn = get_db()
    cursor = conn.cursor()

    # Total sessions and time
    cursor.execute(
        "SELECT COUNT(*), COALESCE(SUM(duration_seconds), 0), COALESCE(AVG(readability_improvement), 0) FROM reading_sessions WHERE user_id = ?",
        (user["user_id"],)
    )
    row = cursor.fetchone()
    total_sessions = row[0]
    total_time_seconds = row[1]
    avg_improvement = round(row[2], 1)

    # Word bank size
    cursor.execute("SELECT COUNT(*) FROM word_bank WHERE user_id = ?", (user["user_id"],))
    total_words = cursor.fetchone()[0]

    # Words by day (last 30 days) for vocabulary growth chart
    cursor.execute(
        """SELECT DATE(timestamp) as day, COUNT(*) as cnt
           FROM word_bank WHERE user_id = ?
           GROUP BY DATE(timestamp) ORDER BY day DESC LIMIT 30""",
        (user["user_id"],)
    )
    vocab_by_day = [{"date": r[0], "count": r[1]} for r in cursor.fetchall()]
    vocab_by_day.reverse()

    # Sessions by day (last 30 days) for activity chart
    cursor.execute(
        """SELECT DATE(timestamp) as day, COUNT(*) as cnt, COALESCE(SUM(duration_seconds), 0) as total_time
           FROM reading_sessions WHERE user_id = ?
           GROUP BY DATE(timestamp) ORDER BY day DESC LIMIT 30""",
        (user["user_id"],)
    )
    sessions_by_day = [{"date": r[0], "sessions": r[1], "time": r[2]} for r in cursor.fetchall()]
    sessions_by_day.reverse()

    # Reading streak — count consecutive days with at least 1 session
    cursor.execute(
        "SELECT DISTINCT DATE(timestamp) as day FROM reading_sessions WHERE user_id = ? ORDER BY day DESC",
        (user["user_id"],)
    )
    days = [r[0] for r in cursor.fetchall()]
    streak = 0
    if days:
        from datetime import date
        today = date.today().isoformat()
        # Start streak count from today or yesterday
        check_date = date.today()
        for d in days:
            if d == check_date.isoformat():
                streak += 1
                check_date -= timedelta(days=1)
            elif d == (check_date).isoformat():
                continue
            else:
                break

    # Recent readability improvements
    cursor.execute(
        """SELECT original_grade, simplified_grade, readability_improvement, timestamp
           FROM reading_sessions WHERE user_id = ? AND readability_improvement IS NOT NULL
           ORDER BY timestamp DESC LIMIT 10""",
        (user["user_id"],)
    )
    recent_improvements = [
        {"original": r[0], "simplified": r[1], "improvement": r[2], "date": r[3]}
        for r in cursor.fetchall()
    ]
    recent_improvements.reverse()

    conn.close()

    return {
        "total_sessions": total_sessions,
        "total_time_seconds": total_time_seconds,
        "total_words_learned": total_words,
        "avg_readability_improvement": avg_improvement,
        "reading_streak": streak,
        "vocab_by_day": vocab_by_day,
        "sessions_by_day": sessions_by_day,
        "recent_improvements": recent_improvements,
    }


# ══════════════════════════════════════════════════════════════════════════════
# ENDPOINT: /health — Health Check
# ══════════════════════════════════════════════════════════════════════════════
# A simple endpoint that returns {"status": "ok"} if the server is running.
# Used by monitoring tools and the frontend to check if the backend is alive.

@app.get("/health")
async def health_check():
    """GET /health — Returns 'ok' if the server is running."""
    return {"status": "ok"}
