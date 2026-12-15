import os
import re
import hmac
import json
import uuid
import time
import base64
import hashlib
import asyncio
import datetime
from typing import Optional, List, Dict, Any
from pathlib import Path

from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Query, Response, Header
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel

from backend.config import (
    BASE_DIR, UPLOADS_DIR, WATERMARKED_DIR, REPORTS_DIR,
    TESSERACT_CMD, GEMINI_API_KEY, DB_PATH
)
from backend.database import (
    get_connection, init_db, register_patient, lookup_patient,
    create_encounter, update_encounter_history, add_attachment, generate_medi_id,
    authenticate_user, register_doctor, register_admin
)
from backend.seed_data import seed_database
from backend.ai_engine import AIEngine, RED_FLAG_KEYWORDS
from backend.ocr_engine import extract_text_from_image, parse_laboratory_values, watermark_medical_image
from backend.pdf_generator import generate_clinical_briefing_pdf, generate_thermal_slip_pdf
import backend.config as app_config

# Initialize app
app = FastAPI(
    title="MediKiosk API",
    description="Smart Clinical Case-Taking & Triage Kiosk System for Indian OPDs",
    version="1.0.0"
)

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize AI Engine instance
ai_engine = AIEngine()

# Ensure directories exist
UPLOADS_DIR.mkdir(exist_ok=True)
WATERMARKED_DIR.mkdir(exist_ok=True)
REPORTS_DIR.mkdir(exist_ok=True)
DOCTOR_CERTS_DIR = UPLOADS_DIR / "doctor_certificates"
DOCTOR_CERTS_DIR.mkdir(exist_ok=True)
ADMIN_CERTS_DIR = UPLOADS_DIR / "admin_certificates"
ADMIN_CERTS_DIR.mkdir(exist_ok=True)
init_db()
seed_database(include_sample_patients=False)

AUTH_SECRET = os.getenv("MEDIKIOSK_AUTH_SECRET", "medikiosk_session_hmac_secret_2026")

def create_auth_token(user: Dict[str, Any], ttl_seconds: int = 86400) -> str:
    payload = {
        "user_id": user["user_id"],
        "username": user["username"],
        "role": user["role"],
        "exp": int(time.time()) + ttl_seconds,
    }
    encoded = base64.urlsafe_b64encode(json.dumps(payload).encode("utf-8")).decode("utf-8")
    sig = hmac.new(AUTH_SECRET.encode("utf-8"), encoded.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{encoded}.{sig}"

def verify_auth_token(token: Optional[str], required_role: Optional[str] = None) -> Dict[str, Any]:
    if not token or "." not in token:
        raise HTTPException(status_code=401, detail="Authentication required.")
    encoded, sig = token.split(".", 1)
    expected_sig = hmac.new(AUTH_SECRET.encode("utf-8"), encoded.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected_sig):
        raise HTTPException(status_code=401, detail="Invalid session token.")
    try:
        payload = json.loads(base64.urlsafe_b64decode(encoded.encode("utf-8")).decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=401, detail="Malformed session token.")
    if payload.get("exp", 0) < int(time.time()):
        raise HTTPException(status_code=401, detail="Session expired. Please sign in again.")
    if required_role and payload.get("role") != required_role:
        raise HTTPException(status_code=403, detail=f"{required_role} access required.")
    return payload

def extract_bearer_token(authorization: Optional[str], token_param: Optional[str] = None) -> Optional[str]:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    return token_param

# Request Models
class PatientRegisterRequest(BaseModel):
    full_name: str
    age: int
    gender: str
    phone_number: str
    primary_language: Optional[str] = "English"

class EncounterStartRequest(BaseModel):
    patient_id: str
    chief_complaint: str
    intake_mode: Optional[str] = "SELF_KIOSK"
    department: Optional[str] = "General Medicine"
    priority: Optional[str] = "NORMAL"
    assigned_room: Optional[str] = None

class StaffAssistedRegisterRequest(BaseModel):
    full_name: str
    age: int
    gender: str
    phone_number: str
    primary_language: Optional[str] = "Marathi"
    attendant_name: Optional[str] = None
    attendant_relation: Optional[str] = None
    department: Optional[str] = "General Medicine"
    assigned_room: Optional[str] = None
    priority: Optional[str] = "NORMAL"
    chief_complaint: str
    vitals: Optional[Dict[str, Any]] = None
    staff_notes: Optional[str] = None
    assistance_tags: Optional[List[str]] = None
    operator_name: Optional[str] = "Assisted Desk Staff"

class AIChatRequest(BaseModel):
    chief_complaint: str
    conversation_history: List[Dict[str, str]]

class FinalizeAIRequest(BaseModel):
    history_data: Dict[str, Any]

class AssignQueueRequest(BaseModel):
    assigned_doctor_id: Optional[str] = None
    assigned_room: Optional[str] = None
    department: Optional[str] = None
    priority: Optional[str] = None

class DoctorActionRequest(BaseModel):
    status: str # WITH_DOCTOR, COMPLETED, REFERRED
    doctor_notes: Optional[str] = None
    diagnosis: Optional[str] = None

class GeminiKeyRequest(BaseModel):
    api_key: str

class LoginRequest(BaseModel):
    username: str
    password: str
    required_role: Optional[str] = None

# ----------------- 0. AUTHENTICATION (ADMIN & DOCTOR) -----------------

@app.post("/api/auth/login")
def api_login(req: LoginRequest):
    user = authenticate_user(req.username, req.password, req.required_role)
    if not user:
        raise HTTPException(
            status_code=401, 
            detail="Invalid credentials. Please verify your username and password."
        )
    token = create_auth_token(user)
    return {"success": True, "user": user, "token": token}

@app.get("/api/doctors")
def api_list_doctors():
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("""
    SELECT user_id, username, full_name, department, room_number, degree
    FROM users
    WHERE role = 'DOCTOR'
    ORDER BY CASE WHEN user_id = 'u_doc1' THEN 1 ELSE 0 END, full_name ASC
    """)
    doctors = [dict(r) for r in cursor.fetchall()]
    conn.close()
    return {"doctors": doctors}

@app.post("/api/doctor/register")
async def api_register_doctor(
    full_name: str = Form(...),
    age: int = Form(...),
    phone_number: str = Form(...),
    degree: str = Form(...),
    department: str = Form("General Medicine"),
    username: str = Form(...),
    password: str = Form(...),
    certificate: UploadFile = File(...)
):
    clean_name = (full_name or "").strip()
    clean_phone = (phone_number or "").strip()
    clean_degree = (degree or "").strip()
    clean_username = (username or "").strip()

    if not clean_name:
        raise HTTPException(status_code=400, detail="Doctor full name is required.")
    if age < 23 or age > 99:
        raise HTTPException(status_code=400, detail="Doctor age must be between 23 and 99.")
    if not re.fullmatch(r"\d{10}", clean_phone):
        raise HTTPException(status_code=400, detail="Phone number must be exactly 10 digits.")
    if not clean_degree:
        raise HTTPException(status_code=400, detail="Medical degree is required.")
    if not re.fullmatch(r"[A-Za-z0-9_.-]{3,32}", clean_username):
        raise HTTPException(status_code=400, detail="Username must be 3-32 characters (letters, numbers, _, ., -).")
    if len(password or "") < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters long.")

    cert_name = Path(certificate.filename or "").name
    cert_ext = Path(cert_name).suffix.lower()
    if not cert_name or cert_ext not in {".jpg", ".jpeg", ".png", ".webp", ".pdf"}:
        raise HTTPException(status_code=400, detail="Certificate file must be JPG, PNG, WEBP, or PDF.")

    cert_content = await certificate.read()
    if not cert_content:
        raise HTTPException(status_code=400, detail="Uploaded certificate file is empty.")

    saved_cert_name = f"{uuid.uuid4().hex[:10]}_{cert_name}"
    saved_cert_path = DOCTOR_CERTS_DIR / saved_cert_name
    with open(saved_cert_path, "wb") as f:
        f.write(cert_content)

    relative_cert_path = f"/uploads/doctor_certificates/{saved_cert_name}"
    try:
        doctor_user = register_doctor(
            full_name=clean_name,
            age=age,
            phone_number=clean_phone,
            degree=clean_degree,
            certificate_path=relative_cert_path,
            username=clean_username,
            password=password,
            department=department or "General Medicine",
        )
    except ValueError as err:
        if saved_cert_path.exists():
            saved_cert_path.unlink()
        raise HTTPException(status_code=400, detail=str(err))

    return {"success": True, "user": doctor_user}

@app.post("/api/admin/register")
async def api_register_admin(
    full_name: str = Form(...),
    age: int = Form(...),
    phone_number: str = Form(...),
    room_number: str = Form("Reception Desk"),
    username: str = Form(...),
    password: str = Form(...),
    certificate: UploadFile = File(...)
):
    clean_name = (full_name or "").strip()
    clean_phone = (phone_number or "").strip()
    clean_room = (room_number or "Reception Desk").strip()
    clean_username = (username or "").strip()

    if not clean_name:
        raise HTTPException(status_code=400, detail="Full name is required.")
    if age < 18 or age > 99:
        raise HTTPException(status_code=400, detail="Age must be between 18 and 99.")
    if not re.fullmatch(r"\d{10}", clean_phone):
        raise HTTPException(status_code=400, detail="Phone number must be exactly 10 digits.")
    if not re.fullmatch(r"[A-Za-z0-9_.-]{3,32}", clean_username):
        raise HTTPException(status_code=400, detail="Username must be 3-32 characters (letters, numbers, _, ., -).")
    if len(password or "") < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters long.")

    cert_name = Path(certificate.filename or "").name
    cert_ext = Path(cert_name).suffix.lower()
    if not cert_name or cert_ext not in {".jpg", ".jpeg", ".png", ".webp", ".pdf"}:
        raise HTTPException(status_code=400, detail="ID / verification document must be JPG, PNG, WEBP, or PDF.")

    cert_content = await certificate.read()
    if not cert_content:
        raise HTTPException(status_code=400, detail="Uploaded document is empty.")

    saved_cert_name = f"{uuid.uuid4().hex[:10]}_{cert_name}"
    saved_cert_path = ADMIN_CERTS_DIR / saved_cert_name
    with open(saved_cert_path, "wb") as f:
        f.write(cert_content)

    relative_cert_path = f"/uploads/admin_certificates/{saved_cert_name}"
    try:
        admin_user = register_admin(
            full_name=clean_name,
            age=age,
            phone_number=clean_phone,
            certificate_path=relative_cert_path,
            username=clean_username,
            password=password,
            room_number=clean_room,
        )
    except ValueError as err:
        if saved_cert_path.exists():
            saved_cert_path.unlink()
        raise HTTPException(status_code=400, detail=str(err))

    return {"success": True, "user": admin_user}


def validate_patient_fields(full_name: str, age: int, phone_number: str) -> tuple[str, int, str]:
    clean_name = (full_name or "").strip()
    clean_phone = (phone_number or "").strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Full name is required.")
    if age < 0 or age > 99:
        raise HTTPException(status_code=400, detail="Age must be between 0 and 99.")
    if not re.fullmatch(r"\d{10}", clean_phone):
        raise HTTPException(status_code=400, detail="Phone number must be exactly 10 digits.")
    return clean_name, age, clean_phone

# ----------------- 1. PATIENT REGISTRATION & LOOKUP -----------------

@app.post("/api/patients/register")
def api_register_patient(req: PatientRegisterRequest):
    clean_name, age, clean_phone = validate_patient_fields(req.full_name, req.age, req.phone_number)
    
    patient = register_patient(
        full_name=clean_name,
        age=age,
        gender=req.gender,
        phone_number=clean_phone,
        primary_language=req.primary_language or "English"
    )
    return {"success": True, "patient": patient}

@app.get("/api/patients/lookup")
def api_lookup_patient(query: str = Query(..., min_length=2)):
    patient = lookup_patient(query)
    if not patient:
        return {"found": False, "message": "No patient found matching MediID or Phone Number"}
    return {"found": True, "patient": patient}

@app.put("/api/patients/{patient_id}")
def api_update_patient(patient_id: str, req: PatientRegisterRequest):
    clean_name, age, clean_phone = validate_patient_fields(req.full_name, req.age, req.phone_number)
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("""
    UPDATE patients SET full_name = ?, age = ?, gender = ?, phone_number = ?, primary_language = ?
    WHERE patient_id = ?
    """, (clean_name, age, req.gender, clean_phone, req.primary_language, patient_id))
    conn.commit()
    conn.close()
    return {"success": True, "message": "Patient demographics updated."}

# ----------------- 2. ENCOUNTERS & AI CASE-TAKING -----------------

@app.post("/api/encounters/start")
def api_start_encounter(req: EncounterStartRequest):
    priority = (req.priority or "NORMAL").upper()
    complaint_lower = (req.chief_complaint or "").lower()
    if any(rf in complaint_lower for rf in RED_FLAG_KEYWORDS):
        priority = "EMERGENCY"

    encounter = create_encounter(
        patient_id=req.patient_id,
        chief_complaint=req.chief_complaint,
        intake_mode=req.intake_mode or "SELF_KIOSK",
        department=req.department or "General Medicine",
        priority=priority,
        assigned_room=req.assigned_room
    )
    return {"success": True, "encounter": encounter}

@app.post("/api/staff/register-patient")
def api_staff_register_patient(req: StaffAssistedRegisterRequest):
    clean_name, age, phone = validate_patient_fields(req.full_name, req.age, req.phone_number)
    existing = lookup_patient(phone)
    if existing:
        patient_id = existing["patient_id"]
        medi_id = existing["medi_id"]
        conn = get_connection()
        cursor = conn.cursor()
        cursor.execute("""
        UPDATE patients SET full_name = ?, age = ?, gender = ?, primary_language = ?
        WHERE patient_id = ?
        """, (clean_name, age, req.gender, req.primary_language or "Marathi", patient_id))
        conn.commit()
        conn.close()
        patient = {
            "patient_id": patient_id,
            "medi_id": medi_id,
            "full_name": clean_name,
            "age": age,
            "gender": req.gender,
            "phone_number": phone,
            "primary_language": req.primary_language or "Marathi"
        }
    else:
        patient = register_patient(
            full_name=clean_name,
            age=age,
            gender=req.gender,
            phone_number=phone,
            primary_language=req.primary_language or "Marathi"
        )
        patient_id = patient["patient_id"]
        medi_id = patient["medi_id"]

    priority = (req.priority or "NORMAL").upper()
    if priority not in ["NORMAL", "PRIORITY", "EMERGENCY"]:
        priority = "NORMAL"

    encounter = create_encounter(
        patient_id=patient_id,
        chief_complaint=req.chief_complaint.strip() or "General medical examination",
        intake_mode="ASSISTED_OPERATOR",
        department=req.department or "General Medicine",
        priority=priority,
        assigned_room=req.assigned_room
    )
    encounter_id = encounter["encounter_id"]

    tags_str = ", ".join(req.assistance_tags) if req.assistance_tags else "None"
    history_summary = {
        "is_complete": True,
        "hpi": f"Staff-Assisted Intake at OPD Counter. Chief Complaint: {req.chief_complaint}. " + 
               (f"Staff Notes: {req.staff_notes}. " if req.staff_notes else "") + 
               (f"Assistance Tags: {tags_str}." if req.assistance_tags else ""),
        "duration": "Recorded at Assisted Desk",
        "associated_symptoms": req.assistance_tags or [],
        "red_flags_present": priority == "EMERGENCY",
        "vitals": req.vitals or {},
        "attendant": {
            "name": req.attendant_name,
            "relation": req.attendant_relation
        } if req.attendant_name else None,
        "staff_notes": req.staff_notes,
        "operator": req.operator_name or "Assisted Desk Staff"
    }

    update_encounter_history(encounter_id, history_summary, priority=priority)
    encounter["ai_extracted_history"] = history_summary
    encounter["priority"] = priority
    encounter["status"] = "TRIAGED"

    return {
        "success": True,
        "patient": patient,
        "encounter": encounter,
        "medi_id": medi_id,
        "thermal_slip_url": f"/api/queue/{encounter_id}/thermal-slip",
        "briefing_pdf_url": f"/api/doctor/encounter/{encounter_id}/briefing-pdf"
    }

@app.post("/api/ai/chat")
def api_ai_chat(req: AIChatRequest):
    """Processes conversational turns according to PDR rules"""
    response_data = ai_engine.process_turn(req.chief_complaint, req.conversation_history)
    return response_data

@app.post("/api/encounters/{encounter_id}/finalize-ai")
def api_finalize_ai(encounter_id: str, req: FinalizeAIRequest):
    priority = "EMERGENCY" if req.history_data.get("red_flags_present") else None
        
    update_encounter_history(encounter_id, req.history_data, priority=priority)
    return {"success": True, "encounter_id": encounter_id, "priority": priority or "PRESERVED"}

# ----------------- 3. DOCUMENT & OCR INGESTION -----------------

@app.post("/api/documents/upload")
async def api_upload_document(
    file: UploadFile = File(...),
    encounter_id: str = Form(...),
    file_type: str = Form(...) # LAB_REPORT, PRESCRIPTION, XRAY, INJURY_PHOTO, OTHER
):
    # Fetch encounter and patient for MediID
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("""
    SELECT e.*, p.medi_id, p.full_name FROM encounters e 
    JOIN patients p ON e.patient_id = p.patient_id 
    WHERE e.encounter_id = ?
    """, (encounter_id,))
    row = cursor.fetchone()
    conn.close()
    
    if not row:
        raise HTTPException(status_code=404, detail="Encounter not found")
        
    medi_id = row["medi_id"]
    timestamp_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    
    # Save original file safely
    safe_filename = Path(file.filename or "report.jpg").name
    file_ext = Path(safe_filename).suffix.lower() or ".jpg"
    unique_name = f"{uuid.uuid4().hex[:10]}_{safe_filename}"
    saved_path = UPLOADS_DIR / unique_name
    
    with open(saved_path, "wb") as f:
        content = await file.read()
        f.write(content)
        
    ocr_text = ""
    parsed_labs = {}
    watermarked_path = None
    
    # Check if uploaded file is an image format (photo report, scan, prescription, xray)
    is_image = file_ext in [".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tiff"]
    
    # OCR Pipeline for image uploads (run in worker thread so event loop stays responsive)
    if is_image:
        try:
            ocr_text = await asyncio.to_thread(extract_text_from_image, str(saved_path))
            parsed_labs = parse_laboratory_values(ocr_text)
        except Exception as e:
            ocr_text = f"OCR Processing note: {str(e)}"
            parsed_labs = {"panels": {}, "medications": [], "diagnoses": []}
            
    # Watermarking for X-Rays & Injury Photos (images only)
    if is_image and file_type in ["XRAY", "INJURY_PHOTO"]:
        try:
            wm_full_path = await asyncio.to_thread(watermark_medical_image, str(saved_path), medi_id, timestamp_str)
            watermarked_path = f"/uploads/watermarked/{Path(wm_full_path).name}"
        except Exception as e:
            print(f"[Watermark] Error: {e}")
            watermarked_path = f"/uploads/{unique_name}"
            
    # Add to DB
    relative_file_path = f"/uploads/{unique_name}"
    attachment = add_attachment(
        encounter_id=encounter_id,
        file_type=file_type,
        file_name=safe_filename,
        file_path=relative_file_path,
        watermarked_path=watermarked_path,
        ocr_text=ocr_text,
        parsed_labs=parsed_labs
    )
    
    return {"success": True, "attachment": attachment}

# ----------------- 4. RECEPTION / ADMIN QUEUE & DATABASE EXPLORER -----------------

@app.get("/api/queue")
def api_get_queue(
    status: Optional[str] = None,
    department: Optional[str] = None,
    search: Optional[str] = None,
    filter_date: Optional[str] = None,
    filter_month: Optional[str] = None,
    authorization: Optional[str] = Header(default=None)
):
    if authorization:
        verify_auth_token(extract_bearer_token(authorization), required_role="ADMIN")
    conn = get_connection()
    cursor = conn.cursor()
    
    query = """
    SELECT e.*, p.medi_id, p.full_name, p.age, p.gender, p.phone_number,
           u.full_name AS doctor_name
    FROM encounters e
    JOIN patients p ON e.patient_id = p.patient_id
    LEFT JOIN users u ON e.assigned_doctor_id = u.user_id
    WHERE 1=1
    """
    params = []
    
    if status and status != "ALL":
        if status == "WAITING":
            query += " AND e.status IN ('REGISTERED', 'TRIAGED')"
        else:
            query += " AND e.status = ?"
            params.append(status)
        
    if department and department != "ALL":
        query += " AND e.department = ?"
        params.append(department)
        
    if search:
        s = f"%{search.strip()}%"
        query += " AND (p.medi_id LIKE ? OR p.full_name LIKE ? OR p.phone_number LIKE ?)"
        params.extend([s, s, s])

    # Date filter: exact date e.g. "2026-10-24"
    if filter_date and filter_date.strip():
        query += " AND e.created_at LIKE ?"
        params.append(f"{filter_date.strip()}%")

    # Month filter: e.g. "2026-10"
    if filter_month and filter_month.strip():
        query += " AND e.created_at LIKE ?"
        params.append(f"{filter_month.strip()}%")
        
    query += """ ORDER BY 
        CASE WHEN e.status = 'REFERRED' THEN 1 WHEN e.status = 'COMPLETED' THEN 3 ELSE 2 END,
        COALESCE(e.token_number, 0) DESC,
        e.created_at DESC
    """
    
    cursor.execute(query, params)
    rows = cursor.fetchall()
    
    encounters = []
    for r in rows:
        enc = dict(r)
        if enc.get("ai_extracted_history"):
            try:
                enc["ai_extracted_history"] = json.loads(enc["ai_extracted_history"])
            except Exception:
                pass
        encounters.append(enc)
        
    conn.close()
    return {"total": len(encounters), "queue": encounters}

# --- Database Inspection Endpoints for Backend Visibility ---
@app.get("/api/admin/db/tables")
def api_get_db_tables():
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    tables = [r[0] for r in cursor.fetchall()]
    result = []
    for tbl in tables:
        cursor.execute(f"SELECT COUNT(*) FROM {tbl}")
        cnt = cursor.fetchone()[0]
        cursor.execute(f"PRAGMA table_info({tbl})")
        columns = [dict(c) for c in cursor.fetchall()]
        result.append({
            "table_name": tbl,
            "row_count": cnt,
            "columns": columns
        })
    conn.close()
    return {"success": True, "tables": result, "db_path": str(DB_PATH)}

@app.get("/api/admin/db/table/{table_name}")
def api_get_db_table_rows(table_name: str, limit: int = 100, offset: int = 0):
    allowed_tables = ["patients", "encounters", "medical_attachments", "users"]
    if table_name not in allowed_tables:
        raise HTTPException(status_code=400, detail=f"Table {table_name} not accessible in explorer.")
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute(f"SELECT COUNT(*) FROM {table_name}")
    total = cursor.fetchone()[0]
    cursor.execute(f"PRAGMA table_info({table_name})")
    columns = [c["name"] for c in cursor.fetchall()]
    cursor.execute(f"SELECT * FROM {table_name} ORDER BY 1 DESC LIMIT ? OFFSET ?", (limit, offset))
    rows = [dict(r) for r in cursor.fetchall()]
    conn.close()
    return {
        "success": True,
        "table_name": table_name,
        "total": total,
        "columns": columns,
        "rows": rows
    }

@app.post("/api/admin/db/query")
def api_run_db_query(req: Dict[str, Any]):
    query = req.get("query", "").strip()
    if not query:
        raise HTTPException(status_code=400, detail="Query cannot be empty.")
    # Safe read-only checks
    clean_q = query.lower()
    if not (clean_q.startswith("select") or clean_q.startswith("pragma")):
        raise HTTPException(status_code=400, detail="Only SELECT or PRAGMA read queries are permitted in the live inspector.")
    
    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(query)
        rows = [dict(r) for r in cursor.fetchmany(100)]
        cols = [c[0] for c in cursor.description] if cursor.description else []
        conn.close()
        return {"success": True, "columns": cols, "rows": rows, "count": len(rows)}
    except Exception as e:
        conn.close()
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/api/queue/{encounter_id}/assign")
def api_assign_queue(
    encounter_id: str,
    req: AssignQueueRequest,
    authorization: Optional[str] = Header(default=None)
):
    if authorization:
        verify_auth_token(extract_bearer_token(authorization), required_role="ADMIN")
    conn = get_connection()
    cursor = conn.cursor()
    
    updates = []
    params = []
    
    if req.assigned_doctor_id is not None:
        updates.append("assigned_doctor_id = ?")
        params.append(req.assigned_doctor_id)
        
    if req.assigned_room is not None:
        updates.append("assigned_room = ?")
        params.append(req.assigned_room)
        
    if req.department is not None:
        updates.append("department = ?")
        params.append(req.department)
        
    if req.priority is not None:
        updates.append("priority = ?")
        params.append(req.priority)
        
    # Mark status as WITH_DOCTOR if assigned
    if req.assigned_doctor_id or req.assigned_room:
        updates.append("status = 'WITH_DOCTOR'")
        
    if updates:
        sql = f"UPDATE encounters SET {', '.join(updates)} WHERE encounter_id = ?"
        params.append(encounter_id)
        cursor.execute(sql, params)
        conn.commit()
        
    conn.close()
    return {"success": True, "message": "Encounter queue assignment updated."}

@app.delete("/api/encounters/{encounter_id}")
def api_delete_encounter(encounter_id: str):
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM encounters WHERE encounter_id = ?", (encounter_id,))
    conn.commit()
    conn.close()
    return {"success": True, "message": "Encounter deleted."}

@app.get("/api/queue/{encounter_id}/thermal-slip")
def api_get_thermal_slip(encounter_id: str):
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("""
    SELECT e.*, p.medi_id, p.full_name, p.age, p.gender FROM encounters e
    JOIN patients p ON e.patient_id = p.patient_id
    WHERE e.encounter_id = ?
    """, (encounter_id,))
    row = cursor.fetchone()
    conn.close()
    
    if not row:
        raise HTTPException(status_code=404, detail="Encounter not found")
        
    enc = dict(row)
    patient = {
        "medi_id": enc["medi_id"],
        "full_name": enc["full_name"],
        "age": enc["age"],
        "gender": enc["gender"]
    }
    
    queue_seq = enc.get("token_number") or 1
    pdf_path = generate_thermal_slip_pdf(patient, enc, queue_seq=queue_seq)
    return FileResponse(pdf_path, media_type="application/pdf", filename=Path(pdf_path).name)

# ----------------- 5. DOCTOR CLINICAL DASHBOARD -----------------

@app.get("/api/doctor/queue")
def api_doctor_queue(
    doctor_id: Optional[str] = None,
    department: Optional[str] = None,
    authorization: Optional[str] = Header(default=None),
    token: Optional[str] = Query(default=None)
):
    auth_payload = verify_auth_token(extract_bearer_token(authorization, token), required_role="DOCTOR")
    logged_in_doc_id = auth_payload.get("user_id")

    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute("SELECT department FROM users WHERE user_id = ?", (logged_in_doc_id,))
    doc_row = cursor.fetchone()
    logged_in_doc_dept = doc_row["department"] if doc_row and doc_row["department"] else None

    target_doc_id = logged_in_doc_id
    
    query = """
    SELECT e.*, p.medi_id, p.full_name, p.age, p.gender, p.phone_number
    FROM encounters e
    JOIN patients p ON e.patient_id = p.patient_id
    WHERE (
        (e.status = 'WITH_DOCTOR' AND (e.assigned_doctor_id = ? OR e.assigned_doctor_id IS NULL))
        OR (
            e.status IN ('REGISTERED', 'TRIAGED')
            AND e.priority IN ('EMERGENCY', 'PRIORITY')
            AND (e.assigned_doctor_id = ? OR e.assigned_doctor_id IS NULL OR (? IS NOT NULL AND e.department = ?))
        )
    )
    """
    params = [target_doc_id, target_doc_id, logged_in_doc_dept, logged_in_doc_dept]
    if department:
        query += " AND e.department = ?"
        params.append(department)
        
    query += " ORDER BY CASE WHEN e.priority = 'EMERGENCY' THEN 1 WHEN e.priority = 'PRIORITY' THEN 2 ELSE 3 END, e.created_at ASC"
    cursor.execute(query, params)
    rows = cursor.fetchall()
    
    encounters = []
    for r in rows:
        enc = dict(r)
        if enc.get("ai_extracted_history"):
            try:
                enc["ai_extracted_history"] = json.loads(enc["ai_extracted_history"])
            except Exception:
                pass
        encounters.append(enc)
        
    conn.close()
    return {"queue": encounters}

@app.get("/api/doctor/encounter/{encounter_id}")
def api_get_encounter_details(
    encounter_id: str,
    authorization: Optional[str] = Header(default=None),
    token: Optional[str] = Query(default=None)
):
    verify_auth_token(extract_bearer_token(authorization, token), required_role="DOCTOR")
    conn = get_connection()
    cursor = conn.cursor()
    
    cursor.execute("""
    SELECT e.*, p.medi_id, p.full_name, p.age, p.gender, p.phone_number, p.primary_language,
           u.full_name AS doctor_name, u.room_number
    FROM encounters e
    JOIN patients p ON e.patient_id = p.patient_id
    LEFT JOIN users u ON e.assigned_doctor_id = u.user_id
    WHERE e.encounter_id = ?
    """, (encounter_id,))
    row = cursor.fetchone()
    
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Encounter not found")
        
    enc = dict(row)
    if enc.get("ai_extracted_history"):
        try:
            enc["ai_extracted_history"] = json.loads(enc["ai_extracted_history"])
        except Exception:
            pass
            
    # Attachments
    cursor.execute("""
    SELECT * FROM medical_attachments WHERE encounter_id = ? ORDER BY uploaded_at ASC
    """, (encounter_id,))
    att_rows = cursor.fetchall()
    attachments = []
    for a in att_rows:
        att = dict(a)
        if att.get("parsed_lab_values"):
            try:
                att["parsed_lab_values"] = json.loads(att["parsed_lab_values"])
            except Exception:
                pass
        attachments.append(att)
        
    enc["attachments"] = attachments
    conn.close()
    return enc

@app.post("/api/doctor/encounter/{encounter_id}/action")
def api_doctor_action(
    encounter_id: str,
    req: DoctorActionRequest,
    authorization: Optional[str] = Header(default=None),
    token: Optional[str] = Query(default=None)
):
    verify_auth_token(extract_bearer_token(authorization, token), required_role="DOCTOR")
    allowed_statuses = {"REGISTERED", "TRIAGED", "WITH_DOCTOR", "REFERRED", "COMPLETED"}
    if req.status not in allowed_statuses:
        raise HTTPException(status_code=400, detail=f"Invalid status: {req.status}")

    conn = get_connection()
    cursor = conn.cursor()
    if req.status == "REFERRED":
        cursor.execute("""
        UPDATE encounters
        SET status = ?, doctor_notes = ?, diagnosis = ?, assigned_room = 'Reception / Tests'
        WHERE encounter_id = ?
        """, (req.status, req.doctor_notes, req.diagnosis, encounter_id))
    else:
        cursor.execute("""
        UPDATE encounters SET status = ?, doctor_notes = ?, diagnosis = ?
        WHERE encounter_id = ?
        """, (req.status, req.doctor_notes, req.diagnosis, encounter_id))
    conn.commit()
    conn.close()
    return {"success": True, "message": f"Consultation updated to {req.status}"}

@app.get("/api/doctor/encounter/{encounter_id}/briefing-pdf")
def api_get_briefing_pdf(
    encounter_id: str,
    authorization: Optional[str] = Header(default=None),
    token: Optional[str] = Query(default=None)
):
    auth_token = extract_bearer_token(authorization, token)
    verify_auth_token(auth_token, required_role="DOCTOR")
    enc_details = api_get_encounter_details(encounter_id, authorization=authorization, token=token)
    patient = {
        "medi_id": enc_details["medi_id"],
        "full_name": enc_details["full_name"],
        "age": enc_details["age"],
        "gender": enc_details["gender"],
        "phone_number": enc_details["phone_number"]
    }
    attachments = enc_details.get("attachments", [])
    
    pdf_path = generate_clinical_briefing_pdf(patient, enc_details, attachments)
    return FileResponse(pdf_path, media_type="application/pdf", filename=Path(pdf_path).name)

# ----------------- 6. CONFIG & SYSTEM STATUS -----------------

@app.get("/api/status")
def api_get_status():
    tess_available = os.path.exists(TESSERACT_CMD)
    gemini_configured = bool(ai_engine.api_key)
    
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT COUNT(*) FROM patients")
    total_patients = cursor.fetchone()[0]
    cursor.execute("SELECT COUNT(*) FROM encounters")
    total_encounters = cursor.fetchone()[0]
    cursor.execute("SELECT COUNT(*) FROM encounters WHERE status = 'COMPLETED'")
    completed_consultations = cursor.fetchone()[0]
    conn.close()
    
    return {
        "tesseract_ocr": "Ready" if tess_available else "Not Configured",
        "tesseract_path": TESSERACT_CMD,
        "ai_engine_mode": "Gemini 2.5 Flash" if gemini_configured else "Clinical Rule-Bounded NLP (Offline Fallback)",
        "gemini_api_key_set": gemini_configured,
        "total_patients": total_patients,
        "total_encounters": total_encounters,
        "completed_consultations": completed_consultations
    }

@app.post("/api/config/gemini-key")
def api_set_gemini_key(req: GeminiKeyRequest):
    global ai_engine
    new_key = req.api_key.strip()
    ai_engine = AIEngine(api_key=new_key)
    return {
        "success": True,
        "mode": "Gemini 2.5 Flash" if new_key else "Clinical Rule NLP Fallback"
    }

# ----------------- STATIC MOUNTINGS -----------------

# Mount uploads
app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")
app.mount("/reports", StaticFiles(directory=str(REPORTS_DIR)), name="reports")

# Mount frontend static
STATIC_DIR = BASE_DIR / "static"
STATIC_DIR.mkdir(exist_ok=True)
app.mount("/", StaticFiles(directory=str(STATIC_DIR), html=True), name="static")
