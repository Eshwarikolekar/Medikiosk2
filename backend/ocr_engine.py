import os
import re
import cv2
import numpy as np
import pytesseract
from PIL import Image, ImageDraw, ImageFont
from typing import Dict, Any, Tuple
from pathlib import Path
from backend.config import TESSERACT_CMD, WATERMARKED_DIR

# Set tesseract path
if os.path.exists(TESSERACT_CMD):
    pytesseract.pytesseract.tesseract_cmd = TESSERACT_CMD

def preprocess_image_cv(image_path: str) -> np.ndarray:
    """Preprocess image using OpenCV: Grayscale, Gaussian Blur, and Otsu Thresholding"""
    # Read image
    img = cv2.imread(image_path)
    if img is None:
        raise ValueError(f"Could not read image at {image_path}")

    # Convert to grayscale
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    
    # Gaussian blur to remove noise
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    
    # Otsu thresholding
    _, thresh = cv2.threshold(blurred, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    
    return thresh

def extract_text_from_image(image_path: str) -> str:
    """Extract raw text from photo image using OpenCV preprocessing and robust multi-PSM Tesseract OCR"""
    try:
        preprocessed = preprocess_image_cv(image_path)
        # Try PSM 6 (single uniform block) first
        text = pytesseract.image_to_string(preprocessed, config=r"--oem 3 --psm 6")
        if len(text.strip()) < 15:
            # Fallback to PSM 3 (Fully automatic page segmentation)
            text = pytesseract.image_to_string(preprocessed, config=r"--oem 3 --psm 3")
        if len(text.strip()) < 15:
            # Fallback to PSM 11 (Sparse text with OSD)
            text = pytesseract.image_to_string(preprocessed, config=r"--oem 3 --psm 11")
        return text.strip()
    except Exception as e:
        print(f"[OCREngine] Tesseract extraction warning: {e}. Falling back to direct PIL reading.")
        try:
            raw_img = Image.open(image_path)
            return pytesseract.image_to_string(raw_img).strip()
        except Exception as e2:
            print(f"[OCREngine] Secondary extraction error: {e2}")
            return ""

def parse_laboratory_values(ocr_text: str) -> Dict[str, Any]:
    """Parse laboratory metrics, vitals, clinical impression, and medications from photo OCR text"""
    results = {}
    
    # Comprehensive clinical metric patterns with reference ranges
    LAB_PATTERNS = {
        "Hemoglobin (Hb)": {
            "pattern": r"(?:hemoglobin|hb|hgb)(?:\s*\([a-z0-9\s]+\))?[\s\:\-\=]+([0-9]+(?:\.[0-9]+)?)\s*(?:g\/dl|gm\/dl|gm\%|g\%)?",
            "unit": "g/dL",
            "normal_range": (12.0, 17.0)
        },
        "Total WBC Count": {
            "pattern": r"(?:total\s*wbc\s*count|wbc|tlc|total\s*leukocyte|white\s*blood(?:\s*cells?)?)(?:\s*\([a-z0-9\s]+\))?[\s\:\-\=]+([0-9]{3,6}(?:,[0-9]{3})?)\s*(?:\/cumm|\/ul|cells)?",
            "unit": "cells/cu.mm",
            "normal_range": (4000, 11000)
        },
        "Platelet Count": {
            "pattern": r"(?:platelet\s*count|platelets?|plt)(?:\s*\([a-z0-9\s]+\))?[\s\:\-\=]+([0-9]+(?:\.[0-9]+)?\s*(?:lakh|lacs)?|[0-9]{3,6}(?:,[0-9]{3})?)\s*(?:\/cumm|\/ul)?",
            "unit": "/cu.mm",
            "normal_range": (150000, 450000)
        },
        "Fasting Blood Glucose": {
            "pattern": r"(?:fasting\s*blood\s*(?:glucose|sugar)|fasting\s*glucose|fbs|glucose\s*fasting)(?:\s*\([a-z0-9\s]+\))?[\s\:\-\=]+([0-9]+(?:\.[0-9]+)?)\s*(?:mg\/dl)?",
            "unit": "mg/dL",
            "normal_range": (70.0, 100.0)
        },
        "Post Prandial Glucose": {
            "pattern": r"(?:post\s*prandial\s*(?:blood\s*)?(?:glucose|sugar)|ppbs|glucose\s*pp)(?:\s*\([a-z0-9\s]+\))?[\s\:\-\=]+([0-9]+(?:\.[0-9]+)?)\s*(?:mg\/dl)?",
            "unit": "mg/dL",
            "normal_range": (70.0, 140.0)
        },
        "Random Blood Sugar": {
            "pattern": r"(?:random\s*blood\s*(?:sugar|glucose)|rbs)(?:\s*\([a-z0-9\s]+\))?[\s\:\-\=]+([0-9]+(?:\.[0-9]+)?)\s*(?:mg\/dl)?",
            "unit": "mg/dL",
            "normal_range": (70.0, 140.0)
        },
        "HbA1c": {
            "pattern": r"(?:hba1c|glycated\s*hemoglobin)[\s\:\-\=]+([0-9]+(?:\.[0-9]+)?)\s*(?:\%|\s*percent)?",
            "unit": "%",
            "normal_range": (4.0, 5.6)
        },
        "Serum Creatinine": {
            "pattern": r"(?:serum\s*creatinine|creatinine|creat)(?:\s*\([a-z0-9\s]+\))?[\s\:\-\=]+([0-9]+(?:\.[0-9]+)?)\s*(?:mg\/dl)?",
            "unit": "mg/dL",
            "normal_range": (0.6, 1.3)
        },
        "Blood Urea": {
            "pattern": r"(?:blood\s*urea|urea|bun)(?:\s*\([a-z0-9\s]+\))?[\s\:\-\=]+([0-9]+(?:\.[0-9]+)?)\s*(?:mg\/dl)?",
            "unit": "mg/dL",
            "normal_range": (15.0, 40.0)
        },
        "Total Bilirubin": {
            "pattern": r"(?:total\s*bilirubin|bilirubin\s*total)[\s\:\-\=]+([0-9]+(?:\.[0-9]+)?)\s*(?:mg\/dl)?",
            "unit": "mg/dL",
            "normal_range": (0.2, 1.2)
        },
        "SGOT (AST)": {
            "pattern": r"(?:sgot|ast|aspartate\s*aminotransferase)[\s\:\-\=]+([0-9]+(?:\.[0-9]+)?)\s*(?:u\/l|iu\/l)?",
            "unit": "U/L",
            "normal_range": (5.0, 40.0)
        },
        "SGPT (ALT)": {
            "pattern": r"(?:sgpt|alt|alanine\s*aminotransferase)[\s\:\-\=]+([0-9]+(?:\.[0-9]+)?)\s*(?:u\/l|iu\/l)?",
            "unit": "U/L",
            "normal_range": (5.0, 45.0)
        },
        "Serum Uric Acid": {
            "pattern": r"(?:uric\s*acid)[\s\:\-\=]+([0-9]+(?:\.[0-9]+)?)\s*(?:mg\/dl)?",
            "unit": "mg/dL",
            "normal_range": (3.5, 7.2)
        },
        "Total Cholesterol": {
            "pattern": r"(?:total\s*cholesterol|cholesterol)[\s\:\-\=]+([0-9]+(?:\.[0-9]+)?)\s*(?:mg\/dl)?",
            "unit": "mg/dL",
            "normal_range": (125.0, 200.0)
        },
        "ESR": {
            "pattern": r"(?:esr)(?:\s*\([a-z0-9\s]+\))?[\s\:\-\=]+([0-9]+)\s*(?:mm\/hr)?",
            "unit": "mm/hr",
            "normal_range": (0, 20)
        },
        "SpO2": {
            "pattern": r"(?:spo2|oxygen\s*sat(?:uration)?)[\s\:\-\=]+([0-9]{2,3})\s*(?:\%)?",
            "unit": "%",
            "normal_range": (95.0, 100.0)
        },
        "Pulse Rate": {
            "pattern": r"(?:pulse(?:\s*rate)?|heart\s*rate|pr|hr)[\s\:\-\=]+([0-9]{2,3})\s*(?:bpm)?",
            "unit": "bpm",
            "normal_range": (60.0, 100.0)
        }
    }
    
    full_text_lower = ocr_text.lower()
    
    for lab_name, spec in LAB_PATTERNS.items():
        match = re.search(spec["pattern"], full_text_lower)
        if match:
            raw_val = match.group(1).replace(",", "").strip()
            status = "NORMAL"
            numeric_val = None
            try:
                if "lakh" in raw_val or "lac" in raw_val:
                    num_part = re.search(r"[0-9]+(?:\.[0-9]+)?", raw_val)
                    if num_part:
                        numeric_val = float(num_part.group(0)) * 100000
                else:
                    numeric_val = float(raw_val)
                    
                if numeric_val is not None:
                    low, high = spec["normal_range"]
                    if numeric_val < low:
                        status = "LOW"
                    elif numeric_val > high:
                        status = "HIGH"
            except Exception:
                pass
                
            results[lab_name] = {
                "value": raw_val,
                "unit": spec["unit"],
                "status": status,
                "reference_range": f"{spec['normal_range'][0]} - {spec['normal_range'][1]}"
            }
            
    # Extract Blood Pressure (e.g., 120/80 mmHg)
    bp_match = re.search(r"(?:bp|blood\s*pressure)[\s\:\-\=]+([0-9]{2,3}\s*\/\s*[0-9]{2,3})\s*(?:mm\s*hg)?", full_text_lower)
    if bp_match:
        bp_val = bp_match.group(1).replace(" ", "")
        results["Blood Pressure"] = {
            "value": bp_val,
            "unit": "mmHg",
            "status": "NORMAL",
            "reference_range": "110/70 - 130/85"
        }

    # Extract possible prescription medications
    medications = []
    med_pattern = r"(?:tab|cap|syp|inj|oint|drops?)\.?\s+([A-Za-z0-9\-]+(?:\s+[0-9]+(?:mg|ml|gm|mcg))?(?:\s+(?:od|bd|tid|qid|sos|hs))?)"
    for m in re.finditer(med_pattern, full_text_lower):
        med = m.group(0).strip().title()
        if med not in medications:
            medications.append(med)

    # Extract Clinical Impression / Diagnoses / Remarks from photo report
    diagnoses = []
    diag_patterns = [
        r"(?:impression|provisional\s*diagnosis|diagnosis|conclusion|findings|remarks)[\:\s\-]+([^\n\r]+)",
        r"(?:consistent\s*with|suggestive\s*of|evidence\s*of)[\s\:\-]+([^\n\r]+)"
    ]
    for p in diag_patterns:
        for match in re.finditer(p, ocr_text, flags=re.IGNORECASE):
            raw_diag = match.group(1).strip()
            clean_diag = re.sub(r"[\*\_\#]+", "", raw_diag).strip()
            if len(clean_diag) > 4 and clean_diag not in diagnoses:
                diagnoses.append(clean_diag)
            
    return {
        "panels": results,
        "medications": medications,
        "diagnoses": diagnoses,
        "raw_text_snippet": ocr_text[:1200] if ocr_text else "",
        "full_text": ocr_text
    }

def watermark_medical_image(input_image_path: str, medi_id: str, timestamp_str: str) -> str:
    """Watermarks radiographic/injury image with Patient ID and intake timestamp"""
    img = Image.open(input_image_path).convert("RGBA")
    width, height = img.size
    
    # Create overlay
    overlay = Image.new("RGBA", img.size, (255, 255, 255, 0))
    draw = ImageDraw.Draw(overlay)
    
    # Banner at bottom
    banner_height = max(40, int(height * 0.07))
    banner_box = [(0, height - banner_height), (width, height)]
    draw.rectangle(banner_box, fill=(15, 23, 42, 210)) # Dark slate with transparency
    
    watermark_text = f"MEDIKIOSK RECORD | PATIENT ID: {medi_id} | DATE: {timestamp_str} | CONFIDENTIAL"
    
    # Simple default font
    try:
        font = ImageFont.load_default()
    except Exception:
        font = None
        
    text_pos = (20, height - banner_height + int(banner_height * 0.25))
    draw.text(text_pos, watermark_text, fill=(255, 255, 255, 255), font=font)
    
    # Red accent bar
    draw.rectangle([(0, height - banner_height), (width, height - banner_height + 3)], fill=(220, 38, 38, 255))
    
    # Composite
    watermarked = Image.alpha_composite(img, overlay).convert("RGB")
    
    # Save
    filename = Path(input_image_path).name
    output_filename = f"wm_{filename}"
    output_path = WATERMARKED_DIR / output_filename
    watermarked.save(output_path, "JPEG", quality=90)
    
    return str(output_path)
