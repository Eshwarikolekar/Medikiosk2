import unittest
import os
import json
from pathlib import Path
from backend.database import init_db, register_patient, lookup_patient, create_encounter, update_encounter_history, generate_medi_id
from backend.ai_engine import ClinicalRuleEngine, AIEngine
from backend.ocr_engine import parse_laboratory_values, extract_text_from_image, watermark_medical_image
from backend.pdf_generator import generate_clinical_briefing_pdf, generate_thermal_slip_pdf
from backend.config import UPLOADS_DIR

class TestMediKioskBackend(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        init_db()

    def test_medi_id_format(self):
        medi_id = generate_medi_id(2026)
        self.assertTrue(medi_id.startswith("MK-2026-"))
        self.assertEqual(len(medi_id), 14) # MK-2026-XXXXXX is 14 chars (2+1+4+1+6)

    def test_patient_registration_and_lookup(self):
        import time
        unique_phone = f"9{int(time.time()*100) % 1000000000:09d}"
        p = register_patient(
            full_name="Meera Devi",
            age=39,
            gender="Female",
            phone_number=unique_phone,
            primary_language="Hindi"
        )
        self.assertIn("medi_id", p)
        self.assertEqual(p["full_name"], "Meera Devi")

        # Test lookup by phone number
        found = lookup_patient(unique_phone)
        self.assertIsNotNone(found)
        self.assertEqual(found["medi_id"], p["medi_id"])

        # Test lookup by MediID
        found_id = lookup_patient(p["medi_id"])
        self.assertIsNotNone(found_id)
        self.assertEqual(found_id["patient_id"], p["patient_id"])

    def test_ai_engine_turns_and_summary(self):
        engine = AIEngine()
        complaint = "Severe chest pain radiating to left arm with sweating"
        
        # Turn 1
        res1 = engine.process_turn(complaint, [])
        self.assertFalse(res1.get("is_complete"))
        self.assertIn("next_question", res1)

        # Turn 2
        history = [
            {"sender": "ai", "text": res1["next_question"]},
            {"sender": "patient", "text": "Yes it radiates to my left arm and jaw"}
        ]
        res2 = engine.process_turn(complaint, history)
        self.assertFalse(res2.get("is_complete"))

        # Advance turns to trigger summary
        for i in range(4):
            history.append({"sender": "ai", "text": f"Follow-up question {i+1}?"})
            history.append({"sender": "patient", "text": "Started 2 hours ago with severe sweating and breathlessness"})

        final_res = engine.process_turn(complaint, history)
        self.assertTrue(final_res.get("is_complete"))
        self.assertIn("hpi", final_res)
        self.assertIn("duration", final_res)
        self.assertTrue(final_res.get("red_flags_present"))

    def test_ocr_lab_parsing(self):
        synthetic_ocr_text = """
        CLINICAL BIOCHEMISTRY REPORT
        Hemoglobin (Hb): 10.4 g/dL (Reference: 13.0 - 17.0)
        Total WBC Count: 12500 /cumm
        Platelet Count: 1.8 Lakhs /cumm
        Fasting Blood Glucose: 142 mg/dL
        Serum Creatinine: 0.9 mg/dL
        Rx: Tab Paracetamol 650mg, Tab Azithromycin 500mg
        """
        parsed = parse_laboratory_values(synthetic_ocr_text)
        panels = parsed["panels"]
        self.assertIn("Hemoglobin (Hb)", panels)
        self.assertEqual(panels["Hemoglobin (Hb)"]["value"], "10.4")
        self.assertEqual(panels["Hemoglobin (Hb)"]["status"], "LOW")
        self.assertIn("Total WBC Count", panels)
        self.assertEqual(panels["Total WBC Count"]["status"], "HIGH")
        self.assertIn("Fasting Blood Glucose", panels)
        self.assertEqual(panels["Fasting Blood Glucose"]["status"], "HIGH")

    def test_pdf_generation(self):
        patient = {
            "medi_id": "MK-2026-999999",
            "full_name": "Test Patient",
            "age": 45,
            "gender": "Male",
            "phone_number": "9999999999"
        }
        encounter = {
            "encounter_id": "test-enc-uuid",
            "created_at": "2026-10-21 10:30:00",
            "intake_mode": "SELF_KIOSK",
            "department": "General Medicine",
            "assigned_room": "Room 101",
            "chief_complaint": "Persistent fever and headache",
            "ai_extracted_history": {
                "hpi": "Patient presents with continuous fever and headache for 4 days.",
                "duration": "4 days",
                "associated_symptoms": ["Fever", "Headache"],
                "red_flags_present": False
            }
        }
        
        pdf_path = generate_clinical_briefing_pdf(patient, encounter)
        self.assertTrue(os.path.exists(pdf_path))
        self.assertGreater(os.path.getsize(pdf_path), 1000)

        slip_path = generate_thermal_slip_pdf(patient, encounter, 42)
        self.assertTrue(os.path.exists(slip_path))
        self.assertGreater(os.path.getsize(slip_path), 1000)

    def test_authentication(self):
        from backend.database import authenticate_user
        # Valid admin
        admin_user = authenticate_user("admin", "admin123")
        self.assertIsNotNone(admin_user)
        self.assertEqual(admin_user["role"], "ADMIN")

        # Valid doctor
        doc_user = authenticate_user("dr_sharma", "doctor123")
        self.assertIsNotNone(doc_user)
        self.assertEqual(doc_user["role"], "DOCTOR")

        # Invalid password
        bad_pwd = authenticate_user("admin", "wrongpass")
        self.assertIsNone(bad_pwd)

        # Role mismatch check
        wrong_role = authenticate_user("dr_sharma", "doctor123", required_role="ADMIN")
        self.assertIsNone(wrong_role)

    def test_multilingual_marathi_hindi(self):
        engine = AIEngine()
        # Test Marathi complaint matching
        mr_complaint = "छातीत असह्य कळ आणि डाव्या हातात वेदना"
        res_mr = engine.process_turn(mr_complaint, [])
        self.assertFalse(res_mr["is_complete"])
        self.assertIn("next_question", res_mr)
        # Verify question is in Marathi (contains Devanagari characters)
        self.assertTrue(any(ord(c) >= 0x0900 and ord(c) <= 0x097F for c in res_mr["next_question"]))

        # Test Hindi complaint matching
        hi_complaint = "5 दिनों से तेज बुखार और बदन दर्द"
        res_hi = engine.process_turn(hi_complaint, [])
        self.assertFalse(res_hi["is_complete"])
        self.assertIn("next_question", res_hi)
        self.assertTrue(any(ord(c) >= 0x0900 and ord(c) <= 0x097F for c in res_hi["next_question"]))

    def test_staff_assisted_registration(self):
        from fastapi.testclient import TestClient
        from backend.app import app
        import time

        client = TestClient(app)
        unique_phone = f"9{int(time.time()*100) % 1000000000:09d}"
        payload = {
            "full_name": "Tukaram Shinde",
            "age": 62,
            "gender": "Male",
            "phone_number": unique_phone,
            "primary_language": "Marathi",
            "attendant_name": "Ganesh Shinde",
            "attendant_relation": "मुलगा (Son)",
            "department": "Cardiology",
            "assigned_room": "Room 202",
            "priority": "EMERGENCY",
            "chief_complaint": "छातीत तीव्र कळ आणि धाप लागत आहे",
            "vitals": {
                "bp": "160/100",
                "pulse": "96",
                "spo2": "91",
                "temp": "98.6"
            },
            "staff_notes": "Wheelchair provided at Counter 1",
            "assistance_tags": ["WHEELCHAIR", "ELDERLY"],
            "operator_name": "Nurse Rekha"
        }

        response = client.post("/api/staff/register-patient", json=payload)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["success"])
        self.assertEqual(data["patient"]["full_name"], "Tukaram Shinde")
        self.assertEqual(data["patient"]["primary_language"], "Marathi")
        self.assertEqual(data["encounter"]["priority"], "EMERGENCY")
        self.assertEqual(data["encounter"]["assigned_room"], "Room 202")
        self.assertIn("vitals", data["encounter"]["ai_extracted_history"])
        self.assertEqual(data["encounter"]["ai_extracted_history"]["vitals"]["bp"], "160/100")

        # Verify encounter is immediately visible in Admin Queue API
        q_res = client.get("/api/queue")
        self.assertEqual(q_res.status_code, 200)
        q_data = q_res.json()
        matching = [e for e in q_data["queue"] if e["encounter_id"] == data["encounter"]["encounter_id"]]
        self.assertEqual(len(matching), 1)
        self.assertEqual(matching[0]["full_name"], "Tukaram Shinde")
        self.assertEqual(matching[0]["priority"], "EMERGENCY")
        self.assertEqual(matching[0]["department"], "Cardiology")
        self.assertIsNotNone(matching[0].get("token_number"))

    def test_single_doctor_login_and_no_extra_doctors(self):
        from fastapi.testclient import TestClient
        from backend.app import app
        client = TestClient(app)

        # Dr Sharma must succeed
        res_sharma = client.post("/api/auth/login", json={"username": "dr_sharma", "password": "doctor123"})
        self.assertEqual(res_sharma.status_code, 200)
        self.assertTrue(res_sharma.json()["success"])
        self.assertEqual(res_sharma.json()["user"]["username"], "dr_sharma")

        # Dr Verma and Dr Patel must not exist
        res_verma = client.post("/api/auth/login", json={"username": "dr_verma", "password": "doctor123"})
        self.assertEqual(res_verma.status_code, 401)

        res_patel = client.post("/api/auth/login", json={"username": "dr_patel", "password": "doctor123"})
        self.assertEqual(res_patel.status_code, 401)

    def test_token_number_assignment(self):
        import time
        phone = f"9{int(time.time()*1000) % 1000000000:09d}"
        p = register_patient("Token Patient", 28, "Male", phone)
        enc = create_encounter(p["patient_id"], "Routine Checkup")
        self.assertIn("token_number", enc)
        self.assertGreaterEqual(enc["token_number"], 1)

    def test_reception_date_and_month_filtering(self):
        from fastapi.testclient import TestClient
        from backend.app import app
        import datetime
        client = TestClient(app)

        today_str = datetime.datetime.now().strftime("%Y-%m-%d")
        month_str = datetime.datetime.now().strftime("%Y-%m")

        # Test date filter
        res_date = client.get(f"/api/queue?filter_date={today_str}")
        self.assertEqual(res_date.status_code, 200)
        for enc in res_date.json()["queue"]:
            self.assertTrue(enc["created_at"].startswith(today_str))

        # Test month filter
        res_month = client.get(f"/api/queue?filter_month={month_str}")
        self.assertEqual(res_month.status_code, 200)
        for enc in res_month.json()["queue"]:
            self.assertTrue(enc["created_at"].startswith(month_str))

    def test_assisted_desk_to_reception_queue_integration(self):
        """Verifies that all patient details, vitals, attendant, and notes filled by nurse at Assisted Desk reach the Reception Queue"""
        from fastapi.testclient import TestClient
        from backend.app import app
        import time
        client = TestClient(app)

        unique_phone = f"9{int(time.time()*1000) % 1000000000:09d}"
        payload = {
            "full_name": "Savitri Shinde",
            "age": 62,
            "gender": "Female",
            "phone_number": unique_phone,
            "primary_language": "Marathi",
            "attendant_name": "Ganesh Shinde",
            "attendant_relation": "Son",
            "department": "Cardiology",
            "assigned_room": "Room 202",
            "priority": "EMERGENCY",
            "chief_complaint": "Acute chest pain with left arm radiation",
            "vitals": {
                "bp": "164/102",
                "pulse": "104",
                "spo2": "92",
                "temp": "99.0",
                "sugar": "170",
                "weight": "68"
            },
            "staff_notes": "Wheelchair patient brought by son. Urgent ECG indicated.",
            "assistance_tags": ["WHEELCHAIR", "ELDERLY"],
            "operator_name": "Nurse Rekha"
        }

        # 1. Register via Assisted Desk endpoint
        reg_res = client.post("/api/staff/register-patient", json=payload)
        self.assertEqual(reg_res.status_code, 200)
        reg_data = reg_res.json()
        self.assertTrue(reg_data["success"])
        medi_id = reg_data["medi_id"]
        encounter_id = reg_data["encounter"]["encounter_id"]
        self.assertIsNotNone(reg_data["encounter"].get("token_number"))
        self.assertGreater(reg_data["encounter"]["token_number"], 0)
        self.assertEqual(reg_data["encounter"]["status"], "TRIAGED")

        # 2. Query Reception Desk Queue
        queue_res = client.get(f"/api/queue?search={medi_id}")
        self.assertEqual(queue_res.status_code, 200)
        queue_items = queue_res.json()["queue"]
        self.assertTrue(any(e["encounter_id"] == encounter_id for e in queue_items))

        # 3. Verify all clinical and demographic fields received at reception desk
        target = next(e for e in queue_items if e["encounter_id"] == encounter_id)
        self.assertEqual(target["full_name"], "Savitri Shinde")
        self.assertEqual(target["age"], 62)
        self.assertEqual(target["gender"], "Female")
        self.assertEqual(target["department"], "Cardiology")
        self.assertEqual(target["assigned_room"], "Room 202")
        self.assertEqual(target["priority"], "EMERGENCY")
        self.assertEqual(target["status"], "TRIAGED")
        self.assertEqual(target["intake_mode"], "ASSISTED_OPERATOR")
        self.assertEqual(target["chief_complaint"], "Acute chest pain with left arm radiation")

        # Check vitals and nurse history
        ai_hist = target.get("ai_extracted_history") or {}
        self.assertEqual(ai_hist.get("vitals", {}).get("bp"), "164/102")
        self.assertEqual(ai_hist.get("vitals", {}).get("spo2"), "92")
        self.assertEqual(ai_hist.get("attendant", {}).get("name"), "Ganesh Shinde")
        self.assertEqual(ai_hist.get("staff_notes"), "Wheelchair patient brought by son. Urgent ECG indicated.")
        self.assertEqual(ai_hist.get("operator"), "Nurse Rekha")
        self.assertIn("WHEELCHAIR", ai_hist.get("associated_symptoms", []))

    def test_photo_ocr_intelligence_extraction(self):
        sample_photo_text = """
        METRO DIAGNOSTICS & CLINICAL LAB
        Patient: Ramesh Kumar  Date: 2026-10-24
        COMPLETE BLOOD COUNT (CBC):
        Hemoglobin: 9.8 g/dL (Low)
        Total WBC Count: 14500 cells/cu.mm (High)
        Platelet Count: 2.1 Lakhs /cu.mm
        Fasting Blood Glucose: 168 mg/dL (High)
        Serum Creatinine: 1.1 mg/dL
        Blood Pressure: 140/90 mmHg
        Pulse Rate: 88 bpm
        SpO2: 98%
        
        Clinical Impression: Suggestive of Type 2 Diabetes Mellitus with Acute Bacterial Infection
        Rx Prescribed:
        Tab Metformin 500mg BD
        Tab Amoxicillin 625mg TID
        """
        parsed = parse_laboratory_values(sample_photo_text)
        panels = parsed["panels"]
        
        self.assertIn("Hemoglobin (Hb)", panels)
        self.assertEqual(panels["Hemoglobin (Hb)"]["value"], "9.8")
        self.assertEqual(panels["Hemoglobin (Hb)"]["status"], "LOW")

        self.assertIn("Total WBC Count", panels)
        self.assertEqual(panels["Total WBC Count"]["value"], "14500")
        self.assertEqual(panels["Total WBC Count"]["status"], "HIGH")

        self.assertIn("Fasting Blood Glucose", panels)
        self.assertEqual(panels["Fasting Blood Glucose"]["status"], "HIGH")

        self.assertIn("Blood Pressure", panels)
        self.assertEqual(panels["Blood Pressure"]["value"], "140/90")

        # Diagnoses extraction
        self.assertTrue(len(parsed["diagnoses"]) >= 1)
        self.assertTrue(any("Diabetes" in d or "Infection" in d for d in parsed["diagnoses"]))

        # Medications extraction
        self.assertTrue(len(parsed["medications"]) >= 1)
        self.assertTrue(any("Metformin" in m or "Amoxicillin" in m for m in parsed["medications"]))

    def test_database_inspector_api(self):
        from fastapi.testclient import TestClient
        from backend.app import app
        client = TestClient(app)

        # 1. Get tables
        res_tables = client.get("/api/admin/db/tables")
        self.assertEqual(res_tables.status_code, 200)
        table_names = [t["table_name"] for t in res_tables.json()["tables"]]
        self.assertIn("patients", table_names)
        self.assertIn("encounters", table_names)
        self.assertIn("medical_attachments", table_names)

        # 2. Get table rows
        res_rows = client.get("/api/admin/db/table/encounters?limit=10")
        self.assertEqual(res_rows.status_code, 200)
        self.assertTrue(res_rows.json()["success"])
        self.assertIn("columns", res_rows.json())
        self.assertIn("token_number", res_rows.json()["columns"])

        # 3. Read query
        res_query = client.post("/api/admin/db/query", json={"query": "SELECT COUNT(*) AS total FROM encounters"})
        self.assertEqual(res_query.status_code, 200)
        self.assertEqual(res_query.json()["count"], 1)

if __name__ == "__main__":
    unittest.main()

