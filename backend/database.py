import sqlite3
import uuid
import datetime
import random
import json
import hashlib
from pathlib import Path
from backend.config import DB_PATH

def hash_password(password: str) -> str:
    """Hashes a password with SHA256 and a fixed clinical salt"""
    salt = "medikiosk_opd_salt_2026"
    return hashlib.sha256(f"{salt}{password}".encode("utf-8")).hexdigest()

def verify_password(password: str, hashed: str) -> bool:
    if not hashed:
        return False
    return hash_password(password) == hashed

def get_connection():
    conn = sqlite3.connect(DB_PATH, timeout=30.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout = 30000;")
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn

def init_db():
    conn = get_connection()
    conn.execute("PRAGMA journal_mode = WAL;")
    cursor = conn.cursor()

    # 1. Patients Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS patients (
        patient_id TEXT PRIMARY KEY,
        medi_id TEXT UNIQUE NOT NULL,
        full_name TEXT NOT NULL,
        age INTEGER NOT NULL,
        gender TEXT NOT NULL,
        phone_number TEXT NOT NULL,
        primary_language TEXT DEFAULT 'English',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """)

    cursor.execute("CREATE INDEX IF NOT EXISTS idx_patients_medi_id ON patients(medi_id);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_patients_phone ON patients(phone_number);")

    # 2. Users Table (Staff & Doctors)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS users (
        user_id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        full_name TEXT NOT NULL,
        password_hash TEXT,
        role TEXT NOT NULL CHECK(role IN ('ADMIN', 'NURSE_OPERATOR', 'DOCTOR')),
        department TEXT,
        room_number TEXT,
        age INTEGER,
        phone_number TEXT,
        degree TEXT,
        certificate_path TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """)

    # Column migrations if existing db lacks newer profile columns
    cursor.execute("PRAGMA table_info(users)")
    user_cols = [r["name"] for r in cursor.fetchall()]
    for col_name, col_def in [
        ("password_hash", "TEXT"),
        ("age", "INTEGER"),
        ("phone_number", "TEXT"),
        ("degree", "TEXT"),
        ("certificate_path", "TEXT"),
    ]:
        if col_name not in user_cols:
            cursor.execute(f"ALTER TABLE users ADD COLUMN {col_name} {col_def};")

    # 3. Encounters Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS encounters (
        encounter_id TEXT PRIMARY KEY,
        patient_id TEXT NOT NULL,
        token_number INTEGER,
        intake_mode TEXT NOT NULL CHECK(intake_mode IN ('SELF_KIOSK', 'ASSISTED_OPERATOR')),
        department TEXT DEFAULT 'General Medicine',
        chief_complaint TEXT NOT NULL,
        ai_extracted_history TEXT,
        assigned_doctor_id TEXT DEFAULT 'u_doc1',
        assigned_room TEXT,
        priority TEXT DEFAULT 'NORMAL',
        doctor_notes TEXT,
        diagnosis TEXT,
        status TEXT NOT NULL CHECK(status IN ('REGISTERED', 'TRIAGED', 'WITH_DOCTOR', 'REFERRED', 'COMPLETED')) DEFAULT 'REGISTERED',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(patient_id) REFERENCES patients(patient_id) ON DELETE CASCADE,
        FOREIGN KEY(assigned_doctor_id) REFERENCES users(user_id)
    );
    """)

    cursor.execute("PRAGMA table_info(encounters)")
    enc_cols = [r["name"] for r in cursor.fetchall()]
    if "token_number" not in enc_cols:
        cursor.execute("ALTER TABLE encounters ADD COLUMN token_number INTEGER;")

    # Migrate legacy encounters table CHECK constraint if 'REFERRED' is missing
    cursor.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='encounters'")
    enc_ddl_row = cursor.fetchone()
    if enc_ddl_row and "'REFERRED'" not in (enc_ddl_row["sql"] or ""):
        cursor.execute("PRAGMA foreign_keys = OFF;")
        cursor.execute("""
        CREATE TABLE encounters_new (
            encounter_id TEXT PRIMARY KEY,
            patient_id TEXT NOT NULL,
            token_number INTEGER,
            intake_mode TEXT NOT NULL CHECK(intake_mode IN ('SELF_KIOSK', 'ASSISTED_OPERATOR')),
            department TEXT DEFAULT 'General Medicine',
            chief_complaint TEXT NOT NULL,
            ai_extracted_history TEXT,
            assigned_doctor_id TEXT DEFAULT 'u_doc1',
            assigned_room TEXT,
            priority TEXT DEFAULT 'NORMAL',
            doctor_notes TEXT,
            diagnosis TEXT,
            status TEXT NOT NULL CHECK(status IN ('REGISTERED', 'TRIAGED', 'WITH_DOCTOR', 'REFERRED', 'COMPLETED')) DEFAULT 'REGISTERED',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(patient_id) REFERENCES patients(patient_id) ON DELETE CASCADE,
            FOREIGN KEY(assigned_doctor_id) REFERENCES users(user_id)
        );
        """)
        cursor.execute("""
        INSERT INTO encounters_new (
            encounter_id, patient_id, token_number, intake_mode, department,
            chief_complaint, ai_extracted_history, assigned_doctor_id, assigned_room,
            priority, doctor_notes, diagnosis, status, created_at
        )
        SELECT
            encounter_id, patient_id, token_number, intake_mode, department,
            chief_complaint, ai_extracted_history, assigned_doctor_id, assigned_room,
            priority, doctor_notes, diagnosis, status, created_at
        FROM encounters;
        """)
        cursor.execute("DROP TABLE encounters;")
        cursor.execute("ALTER TABLE encounters_new RENAME TO encounters;")
        cursor.execute("PRAGMA foreign_keys = ON;")

    # Ensure u_doc1 exists in users before reassigning
    cursor.execute("SELECT user_id FROM users WHERE username = 'dr_sharma'")
    doc1 = cursor.fetchone()
    doc1_id = doc1["user_id"] if doc1 else None

    # Reassign any encounters pointing to extra doctors to doc1_id or NULL
    cursor.execute("SELECT 1 FROM encounters WHERE assigned_doctor_id IN ('u_doc2', 'u_doc3') LIMIT 1")
    if cursor.fetchone():
        cursor.execute("UPDATE encounters SET assigned_doctor_id = ? WHERE assigned_doctor_id IN ('u_doc2', 'u_doc3')", (doc1_id,))

    # Remove extra doctor logins - keep single doctor (dr_sharma) only
    cursor.execute("SELECT 1 FROM users WHERE username IN ('dr_patel', 'dr_verma') LIMIT 1")
    if cursor.fetchone():
        cursor.execute("DELETE FROM users WHERE username IN ('dr_patel', 'dr_verma');")

    # Backfill token_number for any encounter lacking one
    cursor.execute("SELECT encounter_id, created_at FROM encounters WHERE token_number IS NULL ORDER BY created_at ASC")
    untokened = cursor.fetchall()
    for idx, row in enumerate(untokened, 1):
        cursor.execute("UPDATE encounters SET token_number = ? WHERE encounter_id = ?", (idx, row["encounter_id"]))

    cursor.execute("CREATE INDEX IF NOT EXISTS idx_encounters_status ON encounters(status);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_encounters_patient ON encounters(patient_id);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_encounters_token ON encounters(token_number);")

    # 4. Medical Attachments Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS medical_attachments (
        attachment_id TEXT PRIMARY KEY,
        encounter_id TEXT NOT NULL,
        file_type TEXT NOT NULL,
        file_name TEXT NOT NULL,
        file_path TEXT NOT NULL,
        watermarked_path TEXT,
        ocr_extracted_text TEXT,
        parsed_lab_values TEXT,
        uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(encounter_id) REFERENCES encounters(encounter_id) ON DELETE CASCADE
    );
    """)

    # Migrate legacy medical_attachments table if file_type has a restrictive CHECK constraint
    cursor.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='medical_attachments'")
    att_ddl_row = cursor.fetchone()
    if att_ddl_row and "CHECK" in (att_ddl_row["sql"] or "").upper():
        cursor.execute("PRAGMA foreign_keys = OFF;")
        cursor.execute("""
        CREATE TABLE medical_attachments_new (
            attachment_id TEXT PRIMARY KEY,
            encounter_id TEXT NOT NULL,
            file_type TEXT NOT NULL,
            file_name TEXT NOT NULL,
            file_path TEXT NOT NULL,
            watermarked_path TEXT,
            ocr_extracted_text TEXT,
            parsed_lab_values TEXT,
            uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(encounter_id) REFERENCES encounters(encounter_id) ON DELETE CASCADE
        );
        """)
        cursor.execute("""
        INSERT INTO medical_attachments_new (
            attachment_id, encounter_id, file_type, file_name, file_path,
            watermarked_path, ocr_extracted_text, parsed_lab_values, uploaded_at
        )
        SELECT
            attachment_id, encounter_id, file_type, file_name, file_path,
            watermarked_path, ocr_extracted_text, parsed_lab_values, uploaded_at
        FROM medical_attachments;
        """)
        cursor.execute("DROP TABLE medical_attachments;")
        cursor.execute("ALTER TABLE medical_attachments_new RENAME TO medical_attachments;")
        cursor.execute("PRAGMA foreign_keys = ON;")

    conn.commit()
    conn.close()

def generate_medi_id(year=None) -> str:
    """Generates unique deterministic MediID in format MK-YYYY-XXXXXX"""
    if year is None:
        year = datetime.datetime.now().year
    
    conn = get_connection()
    cursor = conn.cursor()
    for _ in range(100):
        # 6-digit random number
        seq = random.randint(100000, 999999)
        medi_id = f"MK-{year}-{seq}"
        cursor.execute("SELECT 1 FROM patients WHERE medi_id = ?", (medi_id,))
        if not cursor.fetchone():
            conn.close()
            return medi_id
            
    conn.close()
    return f"MK-{year}-{int(datetime.datetime.now().timestamp()) % 1000000:06d}"

# CRUD operations
def register_patient(full_name: str, age: int, gender: str, phone_number: str, primary_language: str = "English") -> dict:
    patient_id = str(uuid.uuid4())
    medi_id = generate_medi_id()
    now = datetime.datetime.now().isoformat()
    
    conn = get_connection()
    cursor = conn.cursor()
    
    cursor.execute("""
    INSERT INTO patients (patient_id, medi_id, full_name, age, gender, phone_number, primary_language, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """, (patient_id, medi_id, full_name, age, gender, phone_number, primary_language, now))
    
    conn.commit()
    conn.close()
    
    return {
        "patient_id": patient_id,
        "medi_id": medi_id,
        "full_name": full_name,
        "age": age,
        "gender": gender,
        "phone_number": phone_number,
        "primary_language": primary_language,
        "created_at": now
    }

def lookup_patient(query: str):
    """Lookup patient by MediID or phone number, returns patient info and previous encounters"""
    conn = get_connection()
    cursor = conn.cursor()
    
    q = query.strip()
    cursor.execute("""
    SELECT * FROM patients WHERE medi_id = ? OR phone_number = ? ORDER BY created_at DESC LIMIT 1
    """, (q, q))
    patient_row = cursor.fetchone()
    
    if not patient_row:
        conn.close()
        return None
        
    patient = dict(patient_row)
    
    # Get previous encounters
    cursor.execute("""
    SELECT * FROM encounters WHERE patient_id = ? ORDER BY created_at DESC
    """, (patient["patient_id"],))
    encounters = [dict(r) for r in cursor.fetchall()]
    
    for enc in encounters:
        if enc.get("ai_extracted_history"):
            try:
                enc["ai_extracted_history"] = json.loads(enc["ai_extracted_history"])
            except Exception:
                pass
                
    patient["encounters"] = encounters
    conn.close()
    return patient

def create_encounter(patient_id: str, chief_complaint: str, intake_mode: str = "SELF_KIOSK", department: str = "General Medicine", priority: str = "NORMAL", assigned_room: str = None) -> dict:
    conn = get_connection()
    cursor = conn.cursor()
    
    encounter_id = str(uuid.uuid4())
    now = datetime.datetime.now().isoformat()
    today_prefix = now[:10]
    
    # Calculate sequential daily token number
    cursor.execute("SELECT COALESCE(MAX(token_number), 0) FROM encounters WHERE created_at LIKE ?", (f"{today_prefix}%",))
    max_tok = cursor.fetchone()[0]
    token_number = (max_tok or 0) + 1
    
    # Auto-match attending doctor by department (prefer registered specialist, fallback to u_doc1 or any doctor)
    cursor.execute("""
    SELECT user_id FROM users
    WHERE role = 'DOCTOR' AND department = ?
    ORDER BY CASE WHEN user_id = 'u_doc1' THEN 1 ELSE 0 END, created_at ASC
    LIMIT 1
    """, (department,))
    doc_row = cursor.fetchone()
    if not doc_row:
        cursor.execute("""
        SELECT user_id FROM users
        WHERE role = 'DOCTOR'
        ORDER BY CASE WHEN user_id = 'u_doc1' THEN 0 ELSE 1 END, created_at ASC
        LIMIT 1
        """)
        doc_row = cursor.fetchone()
    assigned_doctor_id = doc_row["user_id"] if doc_row else None
    
    cursor.execute("""
    INSERT INTO encounters (encounter_id, patient_id, token_number, intake_mode, department, chief_complaint, priority, assigned_doctor_id, assigned_room, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'REGISTERED', ?)
    """, (encounter_id, patient_id, token_number, intake_mode, department, chief_complaint, priority, assigned_doctor_id, assigned_room or "", now))
    
    conn.commit()
    conn.close()
    
    return {
        "encounter_id": encounter_id,
        "patient_id": patient_id,
        "token_number": token_number,
        "intake_mode": intake_mode,
        "department": department,
        "chief_complaint": chief_complaint,
        "priority": priority,
        "assigned_doctor_id": assigned_doctor_id,
        "assigned_room": assigned_room or "",
        "status": "REGISTERED",
        "created_at": now
    }

def update_encounter_history(encounter_id: str, history_data: dict, priority: str = None):
    conn = get_connection()
    cursor = conn.cursor()
    
    history_json = json.dumps(history_data)
    if priority:
        cursor.execute("""
        UPDATE encounters SET ai_extracted_history = ?, priority = ?, status = 'TRIAGED' WHERE encounter_id = ?
        """, (history_json, priority, encounter_id))
    else:
        cursor.execute("""
        UPDATE encounters SET ai_extracted_history = ?, status = 'TRIAGED' WHERE encounter_id = ?
        """, (history_json, encounter_id))
        
    conn.commit()
    conn.close()

def add_attachment(encounter_id: str, file_type: str, file_name: str, file_path: str, watermarked_path: str = None, ocr_text: str = None, parsed_labs: dict = None) -> dict:
    conn = get_connection()
    cursor = conn.cursor()
    
    attachment_id = str(uuid.uuid4())
    now = datetime.datetime.now().isoformat()
    labs_json = json.dumps(parsed_labs) if parsed_labs else None
    
    cursor.execute("""
    INSERT INTO medical_attachments (attachment_id, encounter_id, file_type, file_name, file_path, watermarked_path, ocr_extracted_text, parsed_lab_values, uploaded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (attachment_id, encounter_id, file_type, file_name, file_path, watermarked_path, ocr_text, labs_json, now))
    
    conn.commit()
    conn.close()
    
    return {
        "attachment_id": attachment_id,
        "encounter_id": encounter_id,
        "file_type": file_type,
        "file_name": file_name,
        "file_path": file_path,
        "watermarked_path": watermarked_path,
        "ocr_extracted_text": ocr_text,
        "parsed_lab_values": parsed_labs,
        "uploaded_at": now
    }

def register_doctor(
    full_name: str,
    age: int,
    phone_number: str,
    degree: str,
    certificate_path: str,
    username: str,
    password: str,
    department: str = "General Medicine",
    room_number: str = "OPD Counter"
) -> dict:
    """Registers a new Doctor user with profile details, certificate, and login credentials."""
    conn = get_connection()
    cursor = conn.cursor()

    clean_username = username.strip()
    cursor.execute("SELECT 1 FROM users WHERE LOWER(username) = LOWER(?)", (clean_username,))
    if cursor.fetchone():
        conn.close()
        raise ValueError("Username already exists. Please choose another username.")

    user_id = f"u_doc_{uuid.uuid4().hex[:10]}"
    pwd_hash = hash_password(password)
    now = datetime.datetime.now().isoformat()

    cursor.execute("""
    INSERT INTO users (
        user_id, username, full_name, password_hash, role,
        department, room_number, age, phone_number, degree, certificate_path, created_at
    )
    VALUES (?, ?, ?, ?, 'DOCTOR', ?, ?, ?, ?, ?, ?, ?)
    """, (
        user_id, clean_username, full_name.strip(), pwd_hash,
        department, room_number, age, phone_number.strip(),
        degree.strip(), certificate_path, now
    ))

    conn.commit()
    conn.close()
    return {
        "user_id": user_id,
        "username": clean_username,
        "full_name": full_name.strip(),
        "role": "DOCTOR",
        "department": department,
        "room_number": room_number,
        "age": age,
        "phone_number": phone_number.strip(),
        "degree": degree.strip(),
        "certificate_path": certificate_path,
        "created_at": now
    }

def register_admin(
    full_name: str,
    age: int,
    phone_number: str,
    certificate_path: str,
    username: str,
    password: str,
    room_number: str = "Reception Desk"
) -> dict:
    """Registers a new Reception Admin user with profile details, ID/certificate, and login credentials."""
    conn = get_connection()
    cursor = conn.cursor()

    clean_username = username.strip()
    cursor.execute("SELECT 1 FROM users WHERE LOWER(username) = LOWER(?)", (clean_username,))
    if cursor.fetchone():
        conn.close()
        raise ValueError("Username already exists. Please choose another username.")

    user_id = f"u_adm_{uuid.uuid4().hex[:10]}"
    pwd_hash = hash_password(password)
    now = datetime.datetime.now().isoformat()

    cursor.execute("""
    INSERT INTO users (
        user_id, username, full_name, password_hash, role,
        department, room_number, age, phone_number, degree, certificate_path, created_at
    )
    VALUES (?, ?, ?, ?, 'ADMIN', 'Hospital Administration', ?, ?, ?, NULL, ?, ?)
    """, (
        user_id, clean_username, full_name.strip(), pwd_hash,
        room_number or "Reception Desk", age, phone_number.strip(),
        certificate_path, now
    ))

    conn.commit()
    conn.close()
    return {
        "user_id": user_id,
        "username": clean_username,
        "full_name": full_name.strip(),
        "role": "ADMIN",
        "department": "Hospital Administration",
        "room_number": room_number or "Reception Desk",
        "age": age,
        "phone_number": phone_number.strip(),
        "certificate_path": certificate_path,
        "created_at": now
    }

def authenticate_user(username: str, password: str, required_role: str = None) -> dict:
    """Authenticates username and password. Returns user dict on success, None on failure."""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("""
    SELECT user_id, username, full_name, role, department, room_number,
           age, phone_number, degree, certificate_path, password_hash
    FROM users WHERE LOWER(username) = LOWER(?)
    """, (username.strip(),))
    row = cursor.fetchone()
    conn.close()
    
    if not row:
        return None
        
    u = dict(row)
    if not verify_password(password, u.get("password_hash")):
        return None
        
    if required_role and u["role"] != required_role:
        return None
        
    # Return user details without password_hash
    u.pop("password_hash", None)
    return u

