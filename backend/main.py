from datetime import date, datetime
from hashlib import sha256
from pathlib import Path
from secrets import token_urlsafe
import sqlite3
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "hospital_queue.db"
FRONTEND_DIST = BASE_DIR.parent / "frontend" / "dist"

app = FastAPI(title="CareRoute Hospital Queue API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

security = HTTPBearer(auto_error=False)
sessions: dict[str, int] = {}


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=80)
    email: str = Field(min_length=5, max_length=120)
    password: str = Field(min_length=6, max_length=120)


class LoginRequest(BaseModel):
    email: str = Field(min_length=5, max_length=120)
    password: str = Field(min_length=1, max_length=120)


class AppointmentRequest(BaseModel):
    hospital_id: int
    doctor_id: int
    appointment_date: str
    appointment_time: str
    notes: str = Field(default="", max_length=300)


class StatusRequest(BaseModel):
    status: str


def password_hash(password: str) -> str:
    return sha256(password.encode("utf-8")).hexdigest()


def db_connection() -> sqlite3.Connection:
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def row_to_dict(row: sqlite3.Row | None) -> dict[str, Any] | None:
    return dict(row) if row else None


def init_db() -> None:
    with db_connection() as db:
        db.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                full_name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'patient',
                hospital_id INTEGER,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (hospital_id) REFERENCES hospitals(id)
            );
            CREATE TABLE IF NOT EXISTS hospitals (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                city TEXT NOT NULL,
                address TEXT NOT NULL,
                phone TEXT NOT NULL,
                specialties TEXT NOT NULL,
                open_hours TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS doctors (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                hospital_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                specialty TEXT NOT NULL,
                experience TEXT NOT NULL,
                availability TEXT NOT NULL,
                FOREIGN KEY (hospital_id) REFERENCES hospitals(id)
            );
            CREATE TABLE IF NOT EXISTS appointments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                patient_id INTEGER NOT NULL,
                hospital_id INTEGER NOT NULL,
                doctor_id INTEGER NOT NULL,
                appointment_date TEXT NOT NULL,
                appointment_time TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Confirmed',
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (patient_id) REFERENCES users(id),
                FOREIGN KEY (hospital_id) REFERENCES hospitals(id),
                FOREIGN KEY (doctor_id) REFERENCES doctors(id)
            );
            CREATE TABLE IF NOT EXISTS queue_tokens (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                appointment_id INTEGER NOT NULL UNIQUE,
                token TEXT NOT NULL,
                issued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE CASCADE
            );
            """
        )
        hospital_count = db.execute("SELECT COUNT(*) AS count FROM hospitals").fetchone()["count"]
        if hospital_count == 0:
            hospitals = [
                ("Northstar Medical Centre", "Pune", "18 River Road, Shivajinagar", "+91 20 4000 1200", "Cardiology · Neurology · General Care", "Open daily · 7:00 AM – 10:00 PM"),
                ("Harborview Multispeciality", "Mumbai", "44 Coastline Avenue, Bandra", "+91 22 4000 2300", "Orthopedics · Pediatrics · Dermatology", "Mon–Sat · 8:00 AM – 9:00 PM"),
                ("Greenline Community Hospital", "Bengaluru", "6 Lakeview Street, Indiranagar", "+91 80 4000 3400", "Women’s Health · ENT · General Care", "Open daily · 8:00 AM – 8:00 PM"),
            ]
            db.executemany(
                "INSERT INTO hospitals (name, city, address, phone, specialties, open_hours) VALUES (?, ?, ?, ?, ?, ?)",
                hospitals,
            )
            doctors = [
                (1, "Dr. Aisha Mehta", "Cardiologist", "12 years", "Mon, Wed, Fri · 9:00 AM – 1:00 PM"),
                (1, "Dr. Rohan Kulkarni", "Neurologist", "9 years", "Tue, Thu · 2:00 PM – 6:00 PM"),
                (1, "Dr. Nandita Shah", "General Physician", "15 years", "Mon–Sat · 10:00 AM – 4:00 PM"),
                (2, "Dr. Kabir Rao", "Orthopedic Surgeon", "11 years", "Mon, Tue, Thu · 9:00 AM – 2:00 PM"),
                (2, "Dr. Isha Fernandes", "Pediatrician", "8 years", "Wed–Sun · 11:00 AM – 5:00 PM"),
                (2, "Dr. Zoya Khan", "Dermatologist", "7 years", "Mon, Fri · 3:00 PM – 7:00 PM"),
                (3, "Dr. Arjun Nair", "ENT Specialist", "10 years", "Mon–Fri · 8:30 AM – 12:30 PM"),
                (3, "Dr. Kavya Iyer", "Women’s Health", "13 years", "Tue, Thu, Sat · 10:00 AM – 3:00 PM"),
                (3, "Dr. Sameer Joshi", "General Physician", "6 years", "Mon–Sat · 1:00 PM – 6:00 PM"),
            ]
            db.executemany(
                "INSERT INTO doctors (hospital_id, name, specialty, experience, availability) VALUES (?, ?, ?, ?, ?)",
                doctors,
            )
        admin = db.execute("SELECT id FROM users WHERE email = ?", ("admin@carebridge.test",)).fetchone()
        if not admin:
            db.execute(
                "INSERT INTO users (full_name, email, password_hash, role, hospital_id) VALUES (?, ?, ?, 'admin', ?)",
                ("CareRoute Hospital Admin", "admin@carebridge.test", password_hash("admin123"), 1),
            )


init_db()


def get_current_user(credentials: HTTPAuthorizationCredentials | None = Depends(security)) -> dict[str, Any]:
    if not credentials or credentials.credentials not in sessions:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Please log in to continue.")
    user_id = sessions[credentials.credentials]
    with db_connection() as db:
        user = db.execute(
            "SELECT id, full_name, email, role, hospital_id FROM users WHERE id = ?", (user_id,)
        ).fetchone()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Your session is no longer valid.")
    return dict(user)


def get_admin_user(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    if user["role"] != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Hospital admin access is required.")
    return user


def hospital_payload(row: sqlite3.Row) -> dict[str, Any]:
    item = dict(row)
    item["specialties"] = [part.strip() for part in item["specialties"].split("·")]
    return item


def appointment_payload(row: sqlite3.Row) -> dict[str, Any]:
    item = dict(row)
    item["queue_token"] = item.pop("queue_token", None)
    return item


def create_queue_token(db: sqlite3.Connection, appointment_id: int, hospital_id: int) -> str:
    existing = db.execute("SELECT token FROM queue_tokens WHERE appointment_id = ?", (appointment_id,)).fetchone()
    if existing:
        return existing["token"]
    count = db.execute(
        "SELECT COUNT(*) AS count FROM queue_tokens qt JOIN appointments a ON a.id = qt.appointment_id WHERE a.hospital_id = ? AND a.appointment_date = (SELECT appointment_date FROM appointments WHERE id = ?)",
        (hospital_id, appointment_id),
    ).fetchone()["count"]
    token = f"Q{hospital_id}-{count + 1:03d}"
    db.execute("INSERT INTO queue_tokens (appointment_id, token) VALUES (?, ?)", (appointment_id, token))
    return token


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "CareRoute API"}


@app.post("/api/auth/register")
def register(payload: RegisterRequest) -> dict[str, Any]:
    email = payload.email.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(status_code=422, detail="Enter a valid email address.")
    with db_connection() as db:
        try:
            cursor = db.execute(
                "INSERT INTO users (full_name, email, password_hash) VALUES (?, ?, ?)",
                (payload.full_name.strip(), email, password_hash(payload.password)),
            )
        except sqlite3.IntegrityError:
            raise HTTPException(status_code=409, detail="An account with this email already exists.")
        return {"message": "Account created", "user": {"id": cursor.lastrowid, "full_name": payload.full_name.strip(), "email": email, "role": "patient"}}


@app.post("/api/auth/login")
def login(payload: LoginRequest) -> dict[str, Any]:
    with db_connection() as db:
        user = db.execute(
            "SELECT id, full_name, email, password_hash, role, hospital_id FROM users WHERE email = ?",
            (payload.email.strip().lower(),),
        ).fetchone()
    if not user or user["password_hash"] != password_hash(payload.password):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    token = token_urlsafe(32)
    sessions[token] = user["id"]
    return {
        "token": token,
        "user": {"id": user["id"], "full_name": user["full_name"], "email": user["email"], "role": user["role"], "hospital_id": user["hospital_id"]},
    }


@app.get("/api/hospitals")
def get_hospitals() -> list[dict[str, Any]]:
    with db_connection() as db:
        rows = db.execute("SELECT * FROM hospitals ORDER BY name").fetchall()
    return [hospital_payload(row) for row in rows]


@app.get("/api/hospitals/{hospital_id}/doctors")
def get_doctors(hospital_id: int) -> list[dict[str, Any]]:
    with db_connection() as db:
        hospital = db.execute("SELECT id FROM hospitals WHERE id = ?", (hospital_id,)).fetchone()
        if not hospital:
            raise HTTPException(status_code=404, detail="Hospital not found.")
        rows = db.execute("SELECT * FROM doctors WHERE hospital_id = ? ORDER BY name", (hospital_id,)).fetchall()
    return [dict(row) for row in rows]


@app.post("/api/appointments")
def book_appointment(payload: AppointmentRequest, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    if user["role"] != "patient":
        raise HTTPException(status_code=403, detail="Only patients can book appointments.")
    try:
        appointment_day = date.fromisoformat(payload.appointment_date)
    except ValueError:
        raise HTTPException(status_code=422, detail="Choose a valid appointment date.")
    if appointment_day < date.today():
        raise HTTPException(status_code=422, detail="Appointments cannot be booked in the past.")
    with db_connection() as db:
        doctor = db.execute(
            "SELECT id, hospital_id, name FROM doctors WHERE id = ? AND hospital_id = ?",
            (payload.doctor_id, payload.hospital_id),
        ).fetchone()
        if not doctor:
            raise HTTPException(status_code=400, detail="That doctor is not part of the selected hospital.")
        cursor = db.execute(
            "INSERT INTO appointments (patient_id, hospital_id, doctor_id, appointment_date, appointment_time, status, notes) VALUES (?, ?, ?, ?, ?, 'Confirmed', ?)",
            (user["id"], payload.hospital_id, payload.doctor_id, payload.appointment_date, payload.appointment_time, payload.notes.strip()),
        )
        token = create_queue_token(db, cursor.lastrowid, payload.hospital_id)
        row = db.execute(
            "SELECT a.id, a.appointment_date, a.appointment_time, a.status, a.notes, h.name AS hospital_name, h.city, d.name AS doctor_name, d.specialty, q.token AS queue_token FROM appointments a JOIN hospitals h ON h.id = a.hospital_id JOIN doctors d ON d.id = a.doctor_id LEFT JOIN queue_tokens q ON q.appointment_id = a.id WHERE a.id = ?",
            (cursor.lastrowid,),
        ).fetchone()
    result = appointment_payload(row)
    result["queue_token"] = token
    return {"message": "Appointment booked", "appointment": result}


@app.get("/api/appointments/me")
def get_my_appointments(user: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    with db_connection() as db:
        rows = db.execute(
            "SELECT a.id, a.appointment_date, a.appointment_time, a.status, a.notes, h.name AS hospital_name, h.city, d.name AS doctor_name, d.specialty, q.token AS queue_token FROM appointments a JOIN hospitals h ON h.id = a.hospital_id JOIN doctors d ON d.id = a.doctor_id LEFT JOIN queue_tokens q ON q.appointment_id = a.id WHERE a.patient_id = ? ORDER BY a.appointment_date DESC, a.appointment_time DESC",
            (user["id"],),
        ).fetchall()
    return [appointment_payload(row) for row in rows]


@app.patch("/api/appointments/{appointment_id}/cancel")
def cancel_appointment(appointment_id: int, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, str]:
    with db_connection() as db:
        appointment = db.execute(
            "SELECT id, status FROM appointments WHERE id = ? AND patient_id = ?", (appointment_id, user["id"])
        ).fetchone()
        if not appointment:
            raise HTTPException(status_code=404, detail="Appointment not found.")
        if appointment["status"] in {"Completed", "Cancelled"}:
            raise HTTPException(status_code=400, detail="This appointment cannot be cancelled.")
        db.execute("UPDATE appointments SET status = 'Cancelled' WHERE id = ?", (appointment_id,))
    return {"message": "Appointment cancelled"}


@app.get("/api/admin/appointments")
def get_admin_appointments(
    hospital_id: int | None = Query(default=None),
    user: dict[str, Any] = Depends(get_admin_user),
) -> list[dict[str, Any]]:
    query = "SELECT a.id, a.appointment_date, a.appointment_time, a.status, a.notes, h.name AS hospital_name, h.city, d.name AS doctor_name, d.specialty, u.full_name AS patient_name, u.email AS patient_email, q.token AS queue_token FROM appointments a JOIN hospitals h ON h.id = a.hospital_id JOIN doctors d ON d.id = a.doctor_id JOIN users u ON u.id = a.patient_id LEFT JOIN queue_tokens q ON q.appointment_id = a.id"
    params: list[Any] = []
    clauses: list[str] = []
    if user.get("hospital_id"):
        clauses.append("a.hospital_id = ?")
        params.append(user["hospital_id"])
    if hospital_id:
        clauses.append("a.hospital_id = ?")
        params.append(hospital_id)
    if clauses:
        query += " WHERE " + " AND ".join(clauses)
    query += " ORDER BY a.appointment_date DESC, a.appointment_time DESC"
    with db_connection() as db:
        rows = db.execute(query, params).fetchall()
    return [appointment_payload(row) for row in rows]


@app.patch("/api/admin/appointments/{appointment_id}/status")
def update_status(
    appointment_id: int,
    payload: StatusRequest,
    user: dict[str, Any] = Depends(get_admin_user),
) -> dict[str, Any]:
    allowed = {"Confirmed", "Checked In", "Completed", "Cancelled", "No Show"}
    if payload.status not in allowed:
        raise HTTPException(status_code=422, detail="Choose a valid appointment status.")
    with db_connection() as db:
        appointment = db.execute(
            "SELECT id, hospital_id, status FROM appointments WHERE id = ?", (appointment_id,)
        ).fetchone()
        if not appointment:
            raise HTTPException(status_code=404, detail="Appointment not found.")
        if user.get("hospital_id") and appointment["hospital_id"] != user["hospital_id"]:
            raise HTTPException(status_code=403, detail="You can only manage your hospital's appointments.")
        db.execute("UPDATE appointments SET status = ? WHERE id = ?", (payload.status, appointment_id))
        if payload.status == "Confirmed":
            create_queue_token(db, appointment_id, appointment["hospital_id"])
    return {"message": "Appointment status updated", "status": payload.status}


if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{full_path:path}")
    def serve_react_app(full_path: str):
        if full_path.startswith("api"):
            raise HTTPException(status_code=404, detail="API route not found.")
        requested_file = FRONTEND_DIST / full_path
        if requested_file.is_file():
            return FileResponse(requested_file)
        return FileResponse(FRONTEND_DIST / "index.html")
