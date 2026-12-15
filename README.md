# MediKiosk (Smart Clinical Case-Taking & Triage Kiosk)

**Target Domain:** High-Volume Indian Government Outpatient Departments (OPDs)  
**Academic Level:** Diploma Final Year Mega Project (Computer Engineering)  

---

## 📌 Problem Statement & Solution

Apex and district-level government hospitals handle 4,000–10,000 OPD visits daily. Doctor-patient consultation windows last between 2 and 5 minutes, leaving insufficient time to extract comprehensive clinical histories (Chief Complaint, History of Present Illness, systemic review, past records).

**MediKiosk** acts as a smart pre-consultation intake kiosk that:
1. **Registers & Identifies Patients**: Generates a persistent alphanumeric **MediID** (`MK-YYYY-XXXXXX`) and QR token slip.
2. **Conducts AI Case-Taking**: Asks adaptive follow-up questions one-by-one (onset, severity, radiation, triggers) without diagnosing, then outputs a structured HPI summary with red flag alerts.
3. **Parses Medical Records (OCR)**: Uses OpenCV pre-processing and Tesseract OCR to extract numeric lab panels (Hemoglobin, WBC, Platelets, Fasting Blood Sugar, Creatinine) and watermarks X-rays/injury photos.
4. **Dispatches to OPD Rooms**: Gives receptionists a real-time queue console to manage departments and assign doctor rooms.
5. **Empowers Doctors**: Provides a split-screen EHR cockpit showing clinical summaries, OCR lab values, raw scans, and one-click actions ("Mark Complete", "Refer") plus single-page PDF clinical briefing note generation.

---

## 🚀 Quick Start (Running Locally)

### 1. Launch the System
In the root directory, simply run:
```powershell
python run_kiosk.py
```
This automatically initializes the SQLite database, pre-populates sample OPD encounters, verifies Tesseract OCR, and opens the browser at `http://127.0.0.1:8000`.

### 2. Run Automated Verification Tests
```powershell
python -m unittest discover tests/
```

---

## 👥 Stakeholder Portals

| Role | Access URL / Tab | Key Features |
|---|---|---|
| **Self-Service Patient Kiosk** | Top Tab: `Patient Kiosk` | Large touch targets, English/Hindi language toggle, Web Speech API voice input, 6-step guided intake, interactive AI chat, token slip with QR code. |
| **Assisted Intake Desk** | Top Tab: `Assisted Desk` | Rapid data entry for illiterate/elderly patients by nurse or desk attendant, physical document scanner. |
| **Reception / Admin** | Top Tab: `Reception Admin` | **Password Protected**: Master daily queue, search by MediID/phone, department filter, room dispatching, printable thermal slip. |
| **Attending Doctor** | Top Tab: `Doctor Portal` | **Password Protected**: Split-screen EHR summary, side-by-side OCR lab values & watermarked scans, diagnosis/Rx notes, single-page PDF generator. |

---

## 🔐 Staff Login Credentials

| Role / Staff Member | Username | Default Password | Access Portal |
|---|---|---|---|
| **Hospital Admin** | `admin` | `admin123` | Reception Admin Console |
| **Dr. A. K. Sharma (MD, Gen Med)** | `dr_sharma` | `doctor123` | Doctor Consultation Portal (Single Doctor) |
| **Triage Nurse Rekha** | `nurse_rekha` | `nurse123` | Assisted Intake Desk |

*(Quick-fill demo buttons are integrated directly into the login modal for instant evaluation).*
*(Database Explorer available in header/reception and via `python -m sqlite_web data/medikiosk.db`).*

---

## 🛠️ Technology Stack

- **Backend**: Python FastAPI + Uvicorn (Asynchronous REST API)
- **Database**: SQLite (Relational structure with indexes on `medi_id` and `phone_number`)
- **AI Case-Taking**: Google Gemini 2.5 Flash API + Offline Clinical Rule-Bounded NLP Engine
- **Computer Vision & OCR**: OpenCV (Grayscale, Gaussian Blur, Otsu thresholding) + Tesseract OCR (v5.5.3)
- **Document Generation**: ReportLab (Single-page A4 Clinical Briefing PDFs + Thermal Token Slips with QR Codes)
- **Frontend**: Vanilla CSS3 (Clinical Design System, Glassmorphism, Micro-animations) + Modern JavaScript ES6
