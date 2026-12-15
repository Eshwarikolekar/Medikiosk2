"""
MediKiosk CLI Database Viewer
Prints formatted tables from medikiosk.db directly to your terminal.
Usage:
    python dump_db.py              # Dumps all tables
    python dump_db.py encounters   # Dumps specific table
"""
import sys
import sqlite3
from pathlib import Path
from tabulate import tabulate

# Ensure UTF-8 output on Windows consoles
if hasattr(sys.stdout, 'reconfigure'):
    try:
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    except Exception:
        pass

DB_FILE = Path(__file__).resolve().parent / "data" / "medikiosk.db"

def inspect_db(target_table=None):
    if not DB_FILE.exists():
        print(f"Database file not found at: {DB_FILE}")
        return

    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()

    cursor.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    tables = [r[0] for r in cursor.fetchall()]

    if target_table:
        if target_table not in tables:
            print(f"Table '{target_table}' not found. Available tables: {tables}")
            conn.close()
            return
        tables = [target_table]

    print("\n" + "=" * 70)
    print("           MEDIKIOSK SQLITE DATABASE SUMMARY            ")
    print("=" * 70)
    print(f"Database File: {DB_FILE}\n")

    for tbl in tables:
        cursor.execute(f"SELECT COUNT(*) FROM {tbl}")
        cnt = cursor.fetchone()[0]
        print(f"\nTABLE: [{tbl.upper()}] (Total Rows: {cnt})")
        print("-" * 70)

        cursor.execute(f"SELECT * FROM {tbl} ORDER BY 1 DESC LIMIT 10")
        rows = cursor.fetchall()
        if not rows:
            print("  (Empty table)")
            continue

        headers = rows[0].keys()
        formatted_rows = []
        for r in rows:
            formatted_row = []
            for h in headers:
                val = r[h]
                if val is None:
                    formatted_row.append("NULL")
                elif isinstance(val, str) and len(val) > 40:
                    formatted_row.append(val[:37] + "...")
                else:
                    formatted_row.append(val)
            formatted_rows.append(formatted_row)

        try:
            print(tabulate(formatted_rows, headers=headers, tablefmt="grid"))
        except Exception:
            print(tabulate(formatted_rows, headers=headers, tablefmt="plain"))

    conn.close()
    print("\n" + "=" * 70 + "\n")

if __name__ == "__main__":
    tbl = sys.argv[1] if len(sys.argv) > 1 else None
    inspect_db(tbl)
