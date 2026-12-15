import os
import io
import qrcode
from pathlib import Path
from reportlab.lib.pagesizes import letter, A4
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image as RLImage, HRFlowable
from backend.config import REPORTS_DIR

def generate_qr_image(data: str) -> io.BytesIO:
    """Generates an in-memory QR code image"""
    qr = qrcode.QRCode(
        version=1,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=4,
        border=2,
    )
    qr.add_data(data)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#0f172a", back_color="white")
    
    img_buffer = io.BytesIO()
    img.save(img_buffer, format="PNG")
    img_buffer.seek(0)
    return img_buffer

def generate_clinical_briefing_pdf(patient: dict, encounter: dict, attachments: list = None) -> str:
    """
    Generates a standardized, single-page clinical briefing note for the attending OPD physician.
    Saves to REPORTS_DIR and returns the file path.
    """
    medi_id = patient.get("medi_id", "MK-UNKNOWN")
    encounter_id = encounter.get("encounter_id", "enc")
    filename = f"Clinical_Briefing_{medi_id}_{encounter_id[:8]}.pdf"
    file_path = REPORTS_DIR / filename
    
    doc = SimpleDocTemplate(
        str(file_path),
        pagesize=A4,
        rightMargin=36,
        leftMargin=36,
        topMargin=36,
        bottomMargin=36
    )
    
    styles = getSampleStyleSheet()
    
    # Custom styles
    title_style = ParagraphStyle(
        "DocTitle",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=16,
        leading=18,
        textColor=colors.HexColor("#0f172a")
    )
    subtitle_style = ParagraphStyle(
        "DocSubtitle",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9,
        leading=12,
        textColor=colors.HexColor("#475569")
    )
    section_heading = ParagraphStyle(
        "SectionHeading",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=11,
        leading=14,
        textColor=colors.HexColor("#1e293b"),
        spaceAfter=4
    )
    body_style = ParagraphStyle(
        "DocBody",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9,
        leading=13,
        textColor=colors.HexColor("#334155")
    )
    bold_body = ParagraphStyle(
        "DocBoldBody",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=9,
        leading=13,
        textColor=colors.HexColor("#0f172a")
    )
    alert_style = ParagraphStyle(
        "AlertBody",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=9,
        leading=13,
        textColor=colors.HexColor("#b91c1c")
    )
    
    story = []
    
    token_seq = encounter.get("token_number") or 1

    # 1. Header with Token Number Badge (No QR Code)
    token_badge = [
        Paragraph("QUEUE TOKEN", subtitle_style),
        Paragraph(f"<b>#{token_seq:03d}</b>", title_style)
    ]
    
    header_text = [
        Paragraph("MEDIKIOSK CLINICAL INTAKE BRIEFING", title_style),
        Paragraph("Outpatient Department (OPD) Pre-Consultation Summary | Apex Govt Hospital System", subtitle_style),
        Paragraph(f"Generated: {encounter.get('created_at', '')[:16]} | Intake Mode: {encounter.get('intake_mode', 'SELF_KIOSK')}", subtitle_style)
    ]
    
    header_table = Table([[header_text, token_badge]], colWidths=[420, 100])
    header_table.setStyle(TableStyle([
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('ALIGN', (1,0), (1,0), 'CENTER'),
        ('BACKGROUND', (1,0), (1,0), colors.HexColor("#f0f9ff")),
        ('BOX', (1,0), (1,0), 1, colors.HexColor("#0284c7")),
        ('TOPPADDING', (1,0), (1,0), 6),
        ('BOTTOMPADDING', (1,0), (1,0), 6),
    ]))
    story.append(header_table)
    story.append(Spacer(1, 8))
    story.append(HRFlowable(width="100%", thickness=1.5, color=colors.HexColor("#0284c7"), spaceAfter=10))
    
    # 2. Patient Demographics Bar
    demo_data = [
        [
            Paragraph(f"<b>Patient Name:</b> {patient.get('full_name', '')}", body_style),
            Paragraph(f"<b>Age / Sex:</b> {patient.get('age', '')} yrs / {patient.get('gender', '')}", body_style),
            Paragraph(f"<b>MediID:</b> {medi_id}", bold_body)
        ],
        [
            Paragraph(f"<b>Phone:</b> {patient.get('phone_number', '')}", body_style),
            Paragraph(f"<b>Dept:</b> {encounter.get('department') or 'General Medicine'}", body_style),
            Paragraph(f"<b>Token Number:</b> #{token_seq:03d}", bold_body)
        ]
    ]
    demo_table = Table(demo_data, colWidths=[200, 160, 160])
    demo_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor("#f8fafc")),
        ('BOX', (0,0), (-1,-1), 1, colors.HexColor("#cbd5e1")),
        ('INNERGRID', (0,0), (-1,-1), 0.5, colors.HexColor("#e2e8f0")),
        ('TOPPADDING', (0,0), (-1,-1), 5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 5),
        ('LEFTPADDING', (0,0), (-1,-1), 8),
        ('RIGHTPADDING', (0,0), (-1,-1), 8),
    ]))
    story.append(demo_table)
    story.append(Spacer(1, 10))
    
    # 3. Presenting Complaint & Red Flag Banner
    ai_hist = encounter.get("ai_extracted_history") or {}
    if isinstance(ai_hist, str):
        import json
        try:
            ai_hist = json.loads(ai_hist)
        except Exception:
            ai_hist = {}
            
    red_flag = ai_hist.get("red_flags_present", False)
    
    story.append(Paragraph("1. PRESENTING COMPLAINT & TRIAGE STATUS", section_heading))
    
    status_bg = colors.HexColor("#fef2f2") if red_flag else colors.HexColor("#f0fdf4")
    status_border = colors.HexColor("#ef4444") if red_flag else colors.HexColor("#22c55e")
    status_text = "CRITICAL / HIGH PRIORITY TRIAGE: Potential red flag indicators reported" if red_flag else "ROUTINE TRIAGE: Standard OPD queue flow"
    
    triage_data = [
        [Paragraph(f"<b>Chief Complaint:</b> {encounter.get('chief_complaint', '')}", body_style)],
        [Paragraph(status_text, alert_style if red_flag else bold_body)]
    ]
    triage_table = Table(triage_data, colWidths=[520])
    triage_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), status_bg),
        ('BOX', (0,0), (-1,-1), 1, status_border),
        ('TOPPADDING', (0,0), (-1,-1), 4),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
        ('LEFTPADDING', (0,0), (-1,-1), 8),
    ]))
    story.append(triage_table)
    story.append(Spacer(1, 10))
    
    # 4. Conversational AI Extracted Clinical History (HPI)
    story.append(Paragraph("2. CONVERSATIONAL AI CLINICAL HISTORY (HPI)", section_heading))
    hpi_text = ai_hist.get("hpi", "No detailed HPI recorded.")
    duration_text = ai_hist.get("duration", "Unspecified")
    assoc_symptoms = ", ".join(ai_hist.get("associated_symptoms", [])) or "None reported"
    
    hpi_data = [
        [Paragraph("<b>Duration of Symptoms:</b>", body_style), Paragraph(duration_text, body_style)],
        [Paragraph("<b>Associated Symptoms:</b>", body_style), Paragraph(assoc_symptoms, body_style)],
        [Paragraph("<b>History of Present Illness:</b>", body_style), Paragraph(hpi_text, body_style)],
    ]

    vitals = ai_hist.get("vitals")
    if vitals and isinstance(vitals, dict):
        vitals_list = []
        if vitals.get("bp"): vitals_list.append(f"<b>BP:</b> {vitals['bp']} mmHg")
        if vitals.get("pulse"): vitals_list.append(f"<b>Pulse:</b> {vitals['pulse']} bpm")
        if vitals.get("spo2"): vitals_list.append(f"<b>SpO2:</b> {vitals['spo2']}%")
        if vitals.get("temp"): vitals_list.append(f"<b>Temp:</b> {vitals['temp']} °F")
        if vitals.get("sugar"): vitals_list.append(f"<b>Blood Sugar:</b> {vitals['sugar']} mg/dL")
        if vitals.get("weight"): vitals_list.append(f"<b>Weight:</b> {vitals['weight']} kg")
        if vitals_list:
            hpi_data.append([Paragraph("<b>Triage Vital Signs:</b>", body_style), Paragraph(" &nbsp;|&nbsp; ".join(vitals_list), body_style)])

    if ai_hist.get("attendant") and isinstance(ai_hist["attendant"], dict):
        att = ai_hist["attendant"]
        if att.get("name"):
            hpi_data.append([Paragraph("<b>Accompanying Person:</b>", body_style), Paragraph(f"{att.get('name')} ({att.get('relation', 'Relative')})", body_style)])

    if ai_hist.get("staff_notes"):
        hpi_data.append([Paragraph("<b>Staff Notes / Assistance:</b>", body_style), Paragraph(ai_hist["staff_notes"], body_style)])
    hpi_table = Table(hpi_data, colWidths=[150, 370])
    hpi_table.setStyle(TableStyle([
        ('BOX', (0,0), (-1,-1), 0.5, colors.HexColor("#cbd5e1")),
        ('INNERGRID', (0,0), (-1,-1), 0.5, colors.HexColor("#e2e8f0")),
        ('BACKGROUND', (0,0), (0,-1), colors.HexColor("#f1f5f9")),
        ('TOPPADDING', (0,0), (-1,-1), 5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 5),
        ('LEFTPADDING', (0,0), (-1,-1), 8),
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
    ]))
    story.append(hpi_table)
    story.append(Spacer(1, 10))
    
    # 5. Laboratory Records & OCR Ingestion
    story.append(Paragraph("3. ATTACHED DIAGNOSTICS & OCR-PARSED LAB METRICS", section_heading))
    
    lab_rows = [["Lab Parameter", "Measured Value", "Reference Range", "Clinical Flag"]]
    found_labs = False
    
    if attachments:
        for att in attachments:
            parsed = att.get("parsed_lab_values")
            if isinstance(parsed, str):
                import json
                try:
                    parsed = json.loads(parsed)
                except Exception:
                    parsed = {}
            if parsed and "panels" in parsed:
                for param, data in parsed["panels"].items():
                    found_labs = True
                    flag_color = colors.red if data.get("status") in ["HIGH", "LOW"] else colors.black
                    lab_rows.append([
                        param,
                        f"{data.get('value')} {data.get('unit')}",
                        data.get("reference_range", "-"),
                        data.get("status", "NORMAL")
                    ])
                    
    if not found_labs:
        lab_rows.append(["No physical lab reports scanned for this encounter", "-", "-", "-"])
        
    lab_table = Table(lab_rows, colWidths=[180, 140, 120, 80])
    lab_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor("#0f172a")),
        ('TEXTCOLOR', (0,0), (-1,0), colors.white),
        ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
        ('FONTSIZE', (0,0), (-1,0), 9),
        ('BOX', (0,0), (-1,-1), 0.5, colors.HexColor("#cbd5e1")),
        ('INNERGRID', (0,0), (-1,-1), 0.5, colors.HexColor("#e2e8f0")),
        ('TOPPADDING', (0,0), (-1,-1), 4),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
        ('LEFTPADDING', (0,0), (-1,-1), 8),
    ]))
    story.append(lab_table)
    story.append(Spacer(1, 14))
    
    # 6. Attending Doctor's Prescription & Consultation Notes Box
    story.append(Paragraph("4. PHYSICIAN CONSULTATION & Rx DIRECTIVE", section_heading))
    doc_notes = encounter.get("doctor_notes") or ""
    diag_notes = encounter.get("diagnosis") or ""
    
    rx_content = []
    if diag_notes or doc_notes:
        if diag_notes:
            rx_content.append(Paragraph(f"<b>Provisional Diagnosis:</b> {diag_notes}", bold_body))
        if doc_notes:
            rx_content.append(Paragraph(f"<b>Clinical Notes / Rx:</b> {doc_notes}", body_style))
    else:
        rx_content.append(Paragraph("<i>[ Attending Doctor: Hand-write diagnosis, advice, or Rx below ]</i>", subtitle_style))
        rx_content.append(Spacer(1, 45))
        
    rx_table = Table([[rx_content]], colWidths=[520])
    rx_table.setStyle(TableStyle([
        ('BOX', (0,0), (-1,-1), 1, colors.HexColor("#94a3b8")),
        ('TOPPADDING', (0,0), (-1,-1), 8),
        ('BOTTOMPADDING', (0,0), (-1,-1), 8),
        ('LEFTPADDING', (0,0), (-1,-1), 10),
    ]))
    story.append(rx_table)
    story.append(Spacer(1, 10))
    
    # Doctor Signature Line
    sig_data = [
        [
            Paragraph("MediKiosk Digital Verification: PASS", subtitle_style),
            Paragraph("Attending Physician Signature: _______________________", subtitle_style)
        ]
    ]
    sig_table = Table(sig_data, colWidths=[260, 260])
    sig_table.setStyle(TableStyle([
        ('ALIGN', (1,0), (1,0), 'RIGHT'),
    ]))
    story.append(sig_table)
    
    # Build Document
    doc.build(story)
    return str(file_path)

def generate_thermal_slip_pdf(patient: dict, encounter: dict, queue_seq: int = 1) -> str:
    """Generates a compact thermal/A5 intake queue slip (Token Only, No QR, No Room)"""
    medi_id = patient.get("medi_id", "MK-UNKNOWN")
    filename = f"Token_Slip_{medi_id}.pdf"
    file_path = REPORTS_DIR / filename
    
    token_seq = encounter.get("token_number") or queue_seq or 1
    
    # Half-A4 / Slip dimensions: 280 x 360 pt
    doc = SimpleDocTemplate(
        str(file_path),
        pagesize=(280, 360),
        rightMargin=14,
        leftMargin=14,
        topMargin=14,
        bottomMargin=14
    )
    
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("SlipTitle", fontName="Helvetica-Bold", fontSize=13, alignment=1, textColor=colors.HexColor("#0f172a"))
    center_text = ParagraphStyle("Center", fontName="Helvetica", fontSize=9, alignment=1, textColor=colors.HexColor("#475569"))
    token_num = ParagraphStyle("TokenNum", fontName="Helvetica-Bold", fontSize=32, alignment=1, textColor=colors.HexColor("#0284c7"))
    token_lbl = ParagraphStyle("TokenLbl", fontName="Helvetica-Bold", fontSize=10, alignment=1, textColor=colors.HexColor("#64748b"))
    body_style = ParagraphStyle("SlipBody", fontName="Helvetica", fontSize=8.5, leading=12, textColor=colors.HexColor("#1e293b"))
    bold_body = ParagraphStyle("SlipBoldBody", fontName="Helvetica-Bold", fontSize=8.5, leading=12, textColor=colors.HexColor("#0f172a"))
    
    story = []
    story.append(Paragraph("MEDIKIOSK OPD INTAKE TOKEN", title_style))
    story.append(Paragraph("Apex Govt Hospital | Smart OPD Queue", center_text))
    story.append(Spacer(1, 6))
    story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor("#0284c7"), spaceAfter=8))
    
    story.append(Paragraph("YOUR APPOINTMENT TOKEN NUMBER", token_lbl))
    story.append(Paragraph(f"#{token_seq:03d}", token_num))
    story.append(Spacer(1, 8))
    
    slip_details = [
        [Paragraph("<b>Token Number:</b>", body_style), Paragraph(f"<b>#{token_seq:03d}</b>", bold_body)],
        [Paragraph("<b>MediID:</b>", body_style), Paragraph(str(medi_id or "MK-UNKNOWN"), body_style)],
        [Paragraph("<b>Patient:</b>", body_style), Paragraph(str(patient.get("full_name") or "Unknown"), body_style)],
        [Paragraph("<b>Age / Sex:</b>", body_style), Paragraph(f"{patient.get('age', '-')} / {patient.get('gender', '-')}", body_style)],
        [Paragraph("<b>Department:</b>", body_style), Paragraph(str(encounter.get("department") or "General Medicine"), body_style)],
        [Paragraph("<b>Triage Priority:</b>", body_style), Paragraph(str(encounter.get("priority") or "NORMAL"), body_style)],
        [Paragraph("<b>Date / Time:</b>", body_style), Paragraph(str((encounter.get("created_at") or "")[:16]), body_style)],
    ]
    detail_table = Table(slip_details, colWidths=[90, 160])
    detail_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor("#f8fafc")),
        ('BOX', (0,0), (-1,-1), 0.5, colors.HexColor("#cbd5e1")),
        ('INNERGRID', (0,0), (-1,-1), 0.5, colors.HexColor("#e2e8f0")),
        ('TOPPADDING', (0,0), (-1,-1), 3),
        ('BOTTOMPADDING', (0,0), (-1,-1), 3),
        ('LEFTPADDING', (0,0), (-1,-1), 6),
    ]))
    story.append(detail_table)
    story.append(Spacer(1, 10))
    story.append(Paragraph("Please wait in the OPD lounge until your token number is called for doctor consultation.", center_text))
    
    doc.build(story)
    return str(file_path)
