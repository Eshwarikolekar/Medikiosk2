import os
import json
import uuid
import datetime
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
from backend.database import get_connection, init_db
from backend.config import UPLOADS_DIR, WATERMARKED_DIR

def create_sample_lab_image() -> str:
    """Generates a synthetic laboratory report image to test OCR out of the box"""
    width, height = 700, 500
    img = Image.new("RGB", (width, height), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    
    # Header
    draw.rectangle([(0, 0), (width, 60)], fill=(15, 23, 42))
    draw.text((20, 15), "METRO PATHOLOGY LABS - CLINICAL BIOCHEMISTRY", fill=(255, 255, 255))
    draw.text((20, 38), "Apex Hospital Diagnostic Network | Automated Analyzer", fill=(148, 163, 184))
    
    # Patient Info bar
    draw.rectangle([(20, 80), (width - 20, 120)], fill=(241, 245, 249), outline=(203, 213, 225))
    draw.text((30, 95), "Patient: Rajesh Kumar  |  Age: 48 Y  |  Gender: Male  |  Ref: OPD Medicine", fill=(30, 41, 59))
    
    # Table Header
    y = 145
    draw.rectangle([(20, y), (width - 20, y + 28)], fill=(226, 232, 240))
    draw.text((30, y + 8), "INVESTIGATION", fill=(15, 23, 42))
    draw.text((260, y + 8), "OBSERVED VALUE", fill=(15, 23, 42))
    draw.text((430, y + 8), "REFERENCE RANGE", fill=(15, 23, 42))
    draw.text((590, y + 8), "UNITS", fill=(15, 23, 42))
    
    tests = [
        ("Hemoglobin (Hb)", "10.4", "13.0 - 17.0", "g/dL"),
        ("Total WBC Count", "12500", "4000 - 11000", "/cumm"),
        ("Platelet Count", "1.8 Lakhs", "1.5 - 4.5", "/cumm"),
        ("Fasting Blood Glucose", "142", "70 - 100", "mg/dL"),
        ("Serum Creatinine", "0.9", "0.6 - 1.2", "mg/dL"),
        ("Blood Urea", "32", "15 - 40", "mg/dL"),
    ]
    
    y = 180
    for name, val, ref, unit in tests:
        draw.line([(20, y + 25), (width - 20, y + 25)], fill=(226, 232, 240), width=1)
        draw.text((30, y + 5), name, fill=(15, 23, 42))
        draw.text((260, y + 5), val, fill=(185, 28, 28) if name in ["Hemoglobin (Hb)", "Total WBC Count", "Fasting Blood Glucose"] else (15, 23, 42))
        draw.text((430, y + 5), ref, fill=(71, 85, 105))
        draw.text((590, y + 5), unit, fill=(71, 85, 105))
        y += 35
        
    draw.text((20, 440), "Remarks: Microcytic hypochromic anemia picture. Leukocytosis noted.", fill=(71, 85, 105))
    draw.line([(width - 200, 470), (width - 30, 470)], fill=(71, 85, 105), width=1)
    draw.text((width - 180, 475), "Senior Pathologist", fill=(71, 85, 105))
    
    sample_path = UPLOADS_DIR / "sample_lab_report.jpg"
    img.save(sample_path, "JPEG", quality=95)
    return str(sample_path)

def seed_database(include_sample_patients: bool = False):
    init_db()
    conn = get_connection()
    cursor = conn.cursor()
    
    # 1. Seed Users (Single Doctor & Staff) with passwords
    from backend.database import hash_password
    users = [
        ("u_admin", "admin", "Admin Incharge", "ADMIN", "Hospital Administration", "Room 001", hash_password("admin123")),
        ("u_nurse", "nurse_rekha", "Nurse Rekha Sharma", "NURSE_OPERATOR", "Triage Helpdesk", "Kiosk Desk A", hash_password("nurse123")),
        ("u_doc1", "dr_sharma", "Dr. A. K. Sharma (MD)", "DOCTOR", "General Medicine", "OPD Counter", hash_password("doctor123"))
    ]
    
    for uid, uname, fname, role, dept, room, pwd_hash in users:
        cursor.execute("""
        INSERT OR REPLACE INTO users (user_id, username, full_name, role, department, room_number, password_hash)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (uid, uname, fname, role, dept, room, pwd_hash))
        
    if not include_sample_patients:
        conn.commit()
        conn.close()
        return

    # Check if patients already exist
    cursor.execute("SELECT COUNT(*) FROM patients")
    if cursor.fetchone()[0] > 0:
        conn.commit()
        conn.close()
        print("[Seed] Database already seeded.")
        return
        
    sample_lab_img = create_sample_lab_image()
    
    # 2. Seed Realistic Patients & Encounters
    now = datetime.datetime.now()
    
    # Patient 1: Cardiac Emergency case
    p1_id = str(uuid.uuid4())
    p1_medi_id = "MK-2026-104928"
    cursor.execute("""
    INSERT INTO patients (patient_id, medi_id, full_name, age, gender, phone_number, primary_language, created_at)
    VALUES (?, ?, 'Ramesh Chander', 54, 'Male', '9876543210', 'Hindi', ?)
    """, (p1_id, p1_medi_id, (now - datetime.timedelta(minutes=45)).isoformat()))
    
    e1_id = str(uuid.uuid4())
    ai_hist_1 = {
        "is_complete": True,
        "hpi": "Patient presents with retrosternal crushing chest pain of 2 hours duration radiating to left arm and jaw. Accompanied by profuse diaphoresis and shortness of breath. No relief with rest.",
        "duration": "2 hours",
        "associated_symptoms": ["Dyspnea / Breathlessness", "Diaphoresis / Sweating", "Radiation to Left Arm"],
        "red_flags_present": True
    }
    cursor.execute("""
    INSERT INTO encounters (encounter_id, patient_id, token_number, intake_mode, department, chief_complaint, ai_extracted_history, assigned_doctor_id, assigned_room, priority, status, created_at)
    VALUES (?, ?, 1, 'SELF_KIOSK', 'Cardiology', 'Severe chest pain radiating to left arm with profuse sweating', ?, 'u_doc1', '', 'EMERGENCY', 'WITH_DOCTOR', ?)
    """, (e1_id, p1_id, json.dumps(ai_hist_1), (now - datetime.timedelta(minutes=40)).isoformat()))
    
    # Patient 2: General Medicine with Lab Attachment
    p2_id = str(uuid.uuid4())
    p2_medi_id = "MK-2026-215840"
    cursor.execute("""
    INSERT INTO patients (patient_id, medi_id, full_name, age, gender, phone_number, primary_language, created_at)
    VALUES (?, ?, 'Sunita Devi', 42, 'Female', '9812345678', 'English', ?)
    """, (p2_id, p2_medi_id, (now - datetime.timedelta(minutes=25)).isoformat()))
    
    e2_id = str(uuid.uuid4())
    ai_hist_2 = {
        "is_complete": True,
        "hpi": "Patient reports high-grade continuous fever and productive cough for 5 days. Noticed yellow phlegm and generalized weakness. No blood in sputum.",
        "duration": "5 days",
        "associated_symptoms": ["Fever", "Cough", "Generalized Weakness"],
        "red_flags_present": False
    }
    cursor.execute("""
    INSERT INTO encounters (encounter_id, patient_id, token_number, intake_mode, department, chief_complaint, ai_extracted_history, assigned_doctor_id, assigned_room, priority, status, created_at)
    VALUES (?, ?, 2, 'ASSISTED_OPERATOR', 'General Medicine', 'High fever and productive cough for 5 days', ?, 'u_doc1', '', 'NORMAL', 'TRIAGED', ?)
    """, (e2_id, p2_id, json.dumps(ai_hist_2), (now - datetime.timedelta(minutes=20)).isoformat()))
    
    # Attach sample lab report
    att1_id = str(uuid.uuid4())
    sample_labs = {
        "panels": {
            "Hemoglobin (Hb)": {"value": "10.4", "unit": "g/dL", "status": "LOW", "reference_range": "13.0 - 17.0"},
            "Total WBC Count": {"value": "12500", "unit": "cells/cu.mm", "status": "HIGH", "reference_range": "4000 - 11000"},
            "Platelet Count": {"value": "1.8 Lakhs", "unit": "/cu.mm", "status": "NORMAL", "reference_range": "150000 - 450000"},
            "Fasting Blood Glucose": {"value": "142", "unit": "mg/dL", "status": "HIGH", "reference_range": "70 - 100"},
            "Serum Creatinine": {"value": "0.9", "unit": "mg/dL", "status": "NORMAL", "reference_range": "0.6 - 1.2"}
        },
        "medications": ["Tab Paracetamol 650mg", "Tab Azithromycin 500mg"],
        "raw_text_snippet": "Metro Pathology Labs: Hemoglobin 10.4 g/dL, WBC 12500, Fasting Glucose 142 mg/dL"
    }
    cursor.execute("""
    INSERT INTO medical_attachments (attachment_id, encounter_id, file_type, file_name, file_path, ocr_extracted_text, parsed_lab_values, uploaded_at)
    VALUES (?, ?, 'LAB_REPORT', 'sample_lab_report.jpg', ?, ?, ?, ?)
    """, (att1_id, e2_id, sample_lab_img, sample_labs["raw_text_snippet"], json.dumps(sample_labs), (now - datetime.timedelta(minutes=18)).isoformat()))
    
    # Patient 3: Orthopedics (Completed consultation to showcase returning patient history)
    p3_id = str(uuid.uuid4())
    p3_medi_id = "MK-2026-339102"
    cursor.execute("""
    INSERT INTO patients (patient_id, medi_id, full_name, age, gender, phone_number, primary_language, created_at)
    VALUES (?, ?, 'Amitabh Roy', 36, 'Male', '9765432109', 'English', ?)
    """, (p3_id, p3_medi_id, (now - datetime.timedelta(days=7)).isoformat()))
    
    e3_id = str(uuid.uuid4())
    ai_hist_3 = {
        "is_complete": True,
        "hpi": "History of twist to right knee during sports 1 week ago. Moderate swelling, unable to run, mild tenderness along lateral joint line.",
        "duration": "1 week",
        "associated_symptoms": ["Localized Pain", "Localized Swelling"],
        "red_flags_present": False
    }
    cursor.execute("""
    INSERT INTO encounters (encounter_id, patient_id, token_number, intake_mode, department, chief_complaint, ai_extracted_history, assigned_doctor_id, assigned_room, priority, doctor_notes, diagnosis, status, created_at)
    VALUES (?, ?, 3, 'SELF_KIOSK', 'Orthopedics', 'Right knee pain and swelling after football twist', ?, 'u_doc1', '', 'NORMAL', 'Prescribed Knee brace, Cold pack BID, Tab Aceclofenac 100mg BD x 5d', 'Right Knee Lateral Meniscal Strain', 'COMPLETED', ?)
    """, (e3_id, p3_id, json.dumps(ai_hist_3), (now - datetime.timedelta(days=7)).isoformat()))
    
    conn.commit()
    conn.close()
    print("[Seed] Successfully seeded initial patients, encounters, users, and lab reports.")

if __name__ == "__main__":
    seed_database(include_sample_patients=True)
