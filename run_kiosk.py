import sys
import os
import time
import webbrowser
import threading
import uvicorn
from pathlib import Path

# Add project root to sys.path
BASE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE_DIR))

from backend.database import init_db
from backend.seed_data import seed_database
from backend.config import HOST, PORT, TESSERACT_CMD

def open_browser():
    """Wait for server to start and then launch web browser"""
    time.sleep(1.2)
    url = f"http://{HOST}:{PORT}"
    print(f"\n[MediKiosk] Launching web browser at: {url}")
    try:
        webbrowser.open(url)
    except Exception as e:
        print(f"[MediKiosk] Browser launch note: {e}")

def main():
    print("=" * 65)
    print("      MEDIKIOSK - SMART CLINICAL CASE-TAKING & TRIAGE KIOSK      ")
    print("         Apex Govt Outpatient Department (OPD) System           ")
    print("=" * 65)
    
    # 1. Initialize DB and Seed Data
    print("[1/3] Initializing SQLite database and verifying models...")
    init_db()
    seed_database()
    
    # 2. Check Tesseract
    print("[2/3] Checking Tesseract OCR Engine...")
    if os.path.exists(TESSERACT_CMD):
        print(f"      [OK] Tesseract OCR found at: {TESSERACT_CMD}")
    else:
        print(f"      [!] Tesseract OCR not found at default path ({TESSERACT_CMD}). Falling back to PIL.")

    # 3. Start Server & Browser
    print(f"[3/3] Starting MediKiosk FastAPI Server on http://{HOST}:{PORT} ...")
    
    threading.Thread(target=open_browser, daemon=True).start()
    
    uvicorn.run(
        "backend.app:app",
        host=HOST,
        port=PORT,
        reload=True,
        log_level="info"
    )

if __name__ == "__main__":
    main()
