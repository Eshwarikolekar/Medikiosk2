"""
MediKiosk Database Web Viewer
Launches an interactive graphical web interface to inspect, query,
and browse all tables and records in medikiosk.db.
URL: http://127.0.0.1:8080
"""
import sys
import webbrowser
import threading
import time
from pathlib import Path

DB_FILE = Path(__file__).resolve().parent / "data" / "medikiosk.db"

def open_browser():
    time.sleep(1.0)
    url = "http://127.0.0.1:8080"
    print(f"\n[MediKiosk DB] Opening browser at: {url}\n")
    try:
        webbrowser.open(url)
    except Exception:
        pass

if __name__ == "__main__":
    from sqlite_web.sqlite_web import main
    print("=" * 60)
    print("       MEDIKIOSK - DATABASE VIEWER & EXPLORER GUI       ")
    print("=" * 60)
    print(f"Database File: {DB_FILE}")
    print("Serving on http://127.0.0.1:8080 (Press Ctrl+C to stop)...")
    
    threading.Thread(target=open_browser, daemon=True).start()
    
    sys.argv = ["sqlite_web", str(DB_FILE), "--port", "8080", "--host", "127.0.0.1"]
    main()
