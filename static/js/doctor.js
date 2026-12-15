/**
 * MediKiosk - Doctor Clinical Dashboard Controller (Split Screen Layout)
 */
const DoctorController = {
  currentQueue: [],
  activeEncounter: null,
  pollTimer: null,

  async init() {
    if (!App.currentUser || App.currentUser.role !== 'DOCTOR' || !App.authToken) {
      App.attemptRoleSwitch('doctor');
      return;
    }
    this.renderDoctorBadge();
    this.setupEventListeners();
    await this.refreshQueue();
    this.startAutoRefresh();
  },

  renderDoctorBadge() {
    const badge = document.getElementById('doc-profile-banner');
    if (!badge || !App.currentUser) return;
    const deptText = App.currentUser.department ? ` • ${App.currentUser.department}` : '';
    const degreeText = App.currentUser.degree ? ` • ${App.currentUser.degree}` : '';
    badge.textContent = `${App.currentUser.full_name}${deptText}${degreeText}`;
  },

  startAutoRefresh() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => {
      const viewDoc = document.getElementById('view-doctor');
      if (viewDoc && viewDoc.classList.contains('active')) {
        this.refreshQueue();
      }
    }, 3500);
  },

  setupEventListeners() {
    const btnComplete = document.getElementById('btn-doc-complete');
    if (btnComplete) {
      btnComplete.onclick = () => this.handleAction('COMPLETED');
    }

    const btnRefer = document.getElementById('btn-doc-refer');
    if (btnRefer) {
      btnRefer.onclick = () => this.handleAction('REFERRED');
    }

    const btnPdf = document.getElementById('btn-doc-pdf');
    if (btnPdf) {
      btnPdf.onclick = () => {
        if (!this.activeEncounter) return;
        const tok = encodeURIComponent(App.authToken || '');
        window.open(`/api/doctor/encounter/${this.activeEncounter.encounter_id}/briefing-pdf?token=${tok}`, '_blank');
      };
    }
  },

  async refreshQueue() {
    if (!App.currentUser || App.currentUser.role !== 'DOCTOR' || !App.authToken) {
      return;
    }
    try {
      const res = await API.getDoctorQueue();
      this.currentQueue = res.queue || [];
      this.renderQueueList();

      if (this.activeEncounter) {
        const stillInQueue = this.currentQueue.some(item => item.encounter_id === this.activeEncounter.encounter_id);
        if (!stillInQueue) {
          this.activeEncounter = null;
        }
      }

      // Auto select first patient if none active, or clear view if queue is empty
      if (this.currentQueue.length > 0 && !this.activeEncounter) {
        this.selectPatient(this.currentQueue[0].encounter_id);
      } else if (this.currentQueue.length === 0) {
        this.activeEncounter = null;
        this.clearActiveEncounter();
      }
    } catch (err) {
      if ((err.message || '').toLowerCase().includes('authentication') || (err.message || '').toLowerCase().includes('session') || (err.message || '').toLowerCase().includes('access required')) {
        App.logout();
        App.openLoginModal('DOCTOR');
        return;
      }
      App.toast(`Failed to load doctor queue: ${err.message}`, 'error');
    }
  },

  clearActiveEncounter() {
    document.getElementById('doc-patient-name').textContent = '-';
    document.getElementById('doc-medi-id').textContent = '-';
    const tokEl = document.getElementById('doc-token-display');
    if (tokEl) tokEl.textContent = 'Token #---';
    document.getElementById('doc-patient-info').textContent = '-';

    const badgePriority = document.getElementById('doc-priority-badge');
    if (badgePriority) {
      badgePriority.className = 'badge badge-routine';
      badgePriority.textContent = 'ROUTINE TRIAGE';
    }

    document.getElementById('doc-chief-complaint').textContent = '-';
    document.getElementById('doc-ai-hpi').textContent = '-';
    document.getElementById('doc-ai-duration').textContent = '-';

    const alertBanner = document.getElementById('doc-red-flag-banner');
    if (alertBanner) alertBanner.style.display = 'none';

    const assocContainer = document.getElementById('doc-associated-symptoms');
    if (assocContainer) assocContainer.innerHTML = '-';

    document.getElementById('doc-diagnosis-input').value = '';
    document.getElementById('doc-notes-input').value = '';

    this.renderAttachmentsAndOCR([]);
  },

  createQueueCard(item, index) {
    const card = document.createElement('div');
    const isUrgent = item.priority === 'EMERGENCY' || item.priority === 'PRIORITY';
    card.className = `patient-queue-card ${isUrgent ? 'urgent-card' : ''} ${this.activeEncounter?.encounter_id === item.encounter_id ? 'active' : ''}`;

    const badgeClass = item.priority === 'EMERGENCY' ? 'badge-emergency' : (item.priority === 'PRIORITY' ? 'badge-priority' : 'badge-routine');
    const tokNum = item.token_number || (index + 1);
    const sourceText = item.assigned_room
      ? `Room: ${item.assigned_room}`
      : (isUrgent ? 'Direct Urgent Alert' : 'Assigned by Reception');

    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:4px;">
        <span style="font-weight:700; color:#0f172a;">
          <span style="color:#0284c7; font-weight:800; margin-right:6px;">#${tokNum.toString().padStart(3, '0')}</span>
          ${item.full_name}
        </span>
        <span class="badge ${badgeClass}">${item.priority}</span>
      </div>
      <div style="font-size:0.75rem; color:#64748b; font-family:monospace; margin-bottom:4px;">
        ${item.medi_id} | ${item.age}y / ${item.gender}
      </div>
      <div style="font-size:0.85rem; color:#334155; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-bottom:4px;">
        ${item.chief_complaint}
      </div>
      <div style="font-size:0.72rem; font-weight:600; color:${isUrgent ? '#b91c1c' : '#0369a1'};">
        ${item.department} &bull; ${sourceText}
      </div>
    `;
    card.onclick = () => this.selectPatient(item.encounter_id);
    return card;
  },

  renderQueueList() {
    const emergencyList = document.getElementById('doctor-emergency-list');
    const assignedList = document.getElementById('doctor-assigned-list');
    const emergCount = document.getElementById('doc-emerg-count');
    const assignedCount = document.getElementById('doc-assigned-count');
    if (!emergencyList || !assignedList) return;

    const urgentCases = this.currentQueue.filter(item => item.priority === 'EMERGENCY' || item.priority === 'PRIORITY');
    const adminSentCases = this.currentQueue.filter(item => item.priority !== 'EMERGENCY' && item.priority !== 'PRIORITY');

    if (emergCount) emergCount.textContent = urgentCases.length;
    if (assignedCount) assignedCount.textContent = adminSentCases.length;

    emergencyList.innerHTML = '';
    if (urgentCases.length === 0) {
      emergencyList.innerHTML = `<div style="color:var(--text-muted); font-size:0.8rem; padding:10px; text-align:center;">No emergency or high-priority cases.</div>`;
    } else {
      urgentCases.forEach((item, index) => {
        emergencyList.appendChild(this.createQueueCard(item, index));
      });
    }

    assignedList.innerHTML = '';
    if (adminSentCases.length === 0) {
      assignedList.innerHTML = `<div style="color:var(--text-muted); font-size:0.8rem; padding:10px; text-align:center;">No routine patients sent by Reception.</div>`;
    } else {
      adminSentCases.forEach((item, index) => {
        assignedList.appendChild(this.createQueueCard(item, index));
      });
    }
  },

  async selectPatient(encounterId) {
    try {
      const details = await API.getEncounterDetails(encounterId);
      this.activeEncounter = details;
      this.renderQueueList();
      this.renderEncounterDetails(details);
    } catch (err) {
      App.toast(`Failed to load patient details: ${err.message}`, 'error');
    }
  },

  renderEncounterDetails(enc) {
    // 1. Demographics Bar
    document.getElementById('doc-patient-name').textContent = enc.full_name;
    document.getElementById('doc-medi-id').textContent = enc.medi_id;

    const tokEl = document.getElementById('doc-token-display');
    if (tokEl) {
      const tokNum = enc.token_number || 1;
      tokEl.textContent = `Token #${tokNum.toString().padStart(3, '0')}`;
    }

    document.getElementById('doc-patient-info').textContent = `${enc.age} Yrs / ${enc.gender} | Phone: ${enc.phone_number} | Language: ${enc.primary_language || 'English'}`;

    // Priority badge
    const badgePriority = document.getElementById('doc-priority-badge');
    badgePriority.className = `badge ${enc.priority === 'EMERGENCY' ? 'badge-emergency' : (enc.priority === 'PRIORITY' ? 'badge-priority' : 'badge-routine')}`;
    badgePriority.textContent = `${enc.priority} TRIAGE`;

    // 2. Presenting Complaint
    document.getElementById('doc-chief-complaint').textContent = enc.chief_complaint;

    // 3. AI Extracted Clinical History (HPI)
    const aiHist = enc.ai_extracted_history || {};
    document.getElementById('doc-ai-hpi').textContent = aiHist.hpi || 'No structured HPI generated.';
    document.getElementById('doc-ai-duration').textContent = aiHist.duration || 'Not specified';

    // Red flags warning banner
    const alertBanner = document.getElementById('doc-red-flag-banner');
    if (aiHist.red_flags_present) {
      alertBanner.style.display = 'block';
    } else {
      alertBanner.style.display = 'none';
    }

    // Associated symptoms
    const assocContainer = document.getElementById('doc-associated-symptoms');
    assocContainer.innerHTML = '';
    const symptoms = aiHist.associated_symptoms || [];
    if (symptoms.length === 0) {
      assocContainer.innerHTML = '<span style="color:#64748b; font-size:0.85rem;">None reported</span>';
    } else {
      symptoms.forEach(s => {
        const span = document.createElement('span');
        span.className = 'badge badge-neutral';
        span.style.background = '#f0f9ff';
        span.style.color = '#0284c7';
        span.style.border = '1px solid #bae6fd';
        span.textContent = s;
        assocContainer.appendChild(span);
      });
    }

    // 4. Diagnostic Attachments & Photo OCR Intelligence Panel
    this.renderAttachmentsAndOCR(enc.attachments || []);

    // 5. Notes & Diagnosis fields
    document.getElementById('doc-diagnosis-input').value = enc.diagnosis || '';
    document.getElementById('doc-notes-input').value = enc.doctor_notes || '';
  },

  renderAttachmentsAndOCR(attachments) {
    const tableBody = document.getElementById('doc-ocr-tbody');
    const imagePreview = document.getElementById('doc-image-preview');
    const photoIntelContainer = document.getElementById('doc-photo-intelligence');

    tableBody.innerHTML = '';
    imagePreview.innerHTML = '';
    if (photoIntelContainer) photoIntelContainer.innerHTML = '';

    let foundLabs = false;
    let foundImages = false;
    let allExtractedDiagnoses = [];
    let allExtractedMeds = [];
    let allTranscripts = [];

    attachments.forEach(att => {
      let labs = att.parsed_lab_values;
      if (typeof labs === 'string') {
        try { labs = JSON.parse(labs); } catch (e) { labs = null; }
      }

      // Check for lab panels
      if (labs && labs.panels && Object.keys(labs.panels).length > 0) {
        for (const [param, val] of Object.entries(labs.panels)) {
          foundLabs = true;
          const tr = document.createElement('tr');
          const flagClass = val.status === 'HIGH' ? 'flag-high' : (val.status === 'LOW' ? 'flag-low' : 'flag-normal');
          tr.innerHTML = `
            <td style="font-weight:700; color:#0f172a;">${param}</td>
            <td style="font-weight:700; color:#0284c7;">${val.value} ${val.unit}</td>
            <td style="color:#64748b;">${val.reference_range}</td>
            <td><span class="${flagClass}">${val.status}</span></td>
          `;
          tableBody.appendChild(tr);
        }
      }

      // Aggregate diagnoses and medications from photo reports
      if (labs && labs.diagnoses && labs.diagnoses.length > 0) {
        allExtractedDiagnoses.push(...labs.diagnoses);
      }
      if (labs && labs.medications && labs.medications.length > 0) {
        allExtractedMeds.push(...labs.medications);
      }
      if (att.ocr_extracted_text && att.ocr_extracted_text.trim().length > 10) {
        allTranscripts.push({
          fileName: att.file_name,
          text: att.ocr_extracted_text.trim()
        });
      }

      // Check for images
      if (att.file_path) {
        foundImages = true;
        const displayPath = att.watermarked_path || att.file_path;
        const wrapper = document.createElement('div');
        wrapper.style.marginBottom = '14px';
        wrapper.innerHTML = `
          <div style="font-size:0.75rem; color:var(--text-muted); margin-bottom:4px; display:flex; justify-content:space-between;">
            <span><b>${att.file_name}</b> (${att.file_type})</span>
            ${att.watermarked_path ? '<span style="color:#34d399; font-weight:700;">Watermarked</span>' : '<span style="color:#0284c7;">Photo Report</span>'}
          </div>
          <a href="${displayPath}" target="_blank">
            <img src="${displayPath}" style="width:100%; max-height:220px; object-fit:contain; background:#0f172a; border-radius:var(--radius-sm); border:1px solid var(--border-subtle); cursor:pointer;" title="Click to view full photo"/>
          </a>
        `;
        imagePreview.appendChild(wrapper);
      }
    });

    // Populate Photo Intelligence block if diagnoses, meds, or text extracted
    if (photoIntelContainer) {
      if (allExtractedDiagnoses.length > 0 || allExtractedMeds.length > 0 || allTranscripts.length > 0) {
        let intelHtml = `
          <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:var(--radius-sm); padding:12px; margin-bottom:14px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
              <span style="font-size:0.8rem; font-weight:800; color:#166534; text-transform:uppercase;">
                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" style="width:14px; height:14px; display:inline; vertical-align:middle; margin-right:4px;"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                Photo Report Acquired Details
              </span>
              <button type="button" class="btn-primary" style="padding:4px 8px; font-size:0.75rem;" onclick="DoctorController.applyPhotoDetails()">
                Apply to Consultation Notes &rarr;
              </button>
            </div>
        `;

        if (allExtractedDiagnoses.length > 0) {
          intelHtml += `
            <div style="margin-bottom:6px;">
              <span style="font-size:0.75rem; font-weight:700; color:#14532d;">Extracted Findings / Diagnosis:</span>
              <div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:2px;">
                ${allExtractedDiagnoses.map(d => `<span class="badge" style="background:#dcfce7; color:#15803d; border:1px solid #86efac;">${d}</span>`).join('')}
              </div>
            </div>
          `;
        }

        if (allExtractedMeds.length > 0) {
          intelHtml += `
            <div style="margin-bottom:6px;">
              <span style="font-size:0.75rem; font-weight:700; color:#14532d;">Detected Medications:</span>
              <div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:2px;">
                ${allExtractedMeds.map(m => `<span class="badge" style="background:#e0f2fe; color:#0369a1; border:1px solid #7dd3fc;">${m}</span>`).join('')}
              </div>
            </div>
          `;
        }

        if (allTranscripts.length > 0) {
          intelHtml += `
            <details style="margin-top:6px; font-size:0.78rem; color:#334155;">
              <summary style="cursor:pointer; font-weight:700; color:#047857;">View Full OCR Photo Transcript</summary>
              <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:4px; padding:8px; margin-top:4px; max-height:140px; overflow-y:auto; font-family:monospace; font-size:0.75rem; white-space:pre-wrap;">
                ${allTranscripts.map(t => `<b>[${t.fileName}]</b>:\n${t.text}`).join('\n\n')}
              </div>
            </details>
          `;
        }

        intelHtml += `</div>`;
        photoIntelContainer.innerHTML = intelHtml;
      }
    }

    if (!foundLabs) {
      tableBody.innerHTML = `<tr><td colspan="4" style="color:var(--text-muted); padding:16px; text-align:center;">No laboratory metrics extracted for this encounter.</td></tr>`;
    }
    if (!foundImages) {
      imagePreview.innerHTML = `<div style="color:var(--text-muted); padding:16px; text-align:center; border:1px dashed var(--border-subtle); border-radius:var(--radius-sm);">No X-ray or physical scans uploaded.</div>`;
    }
  },

  applyPhotoDetails() {
    if (!this.activeEncounter) return;
    const diagInput = document.getElementById('doc-diagnosis-input');
    const notesInput = document.getElementById('doc-notes-input');

    let diagList = [];
    let medList = [];
    let labsSummary = [];

    (this.activeEncounter.attachments || []).forEach(att => {
      let labs = att.parsed_lab_values;
      if (typeof labs === 'string') {
        try { labs = JSON.parse(labs); } catch (e) { labs = null; }
      }
      if (labs) {
        if (labs.diagnoses) diagList.push(...labs.diagnoses);
        if (labs.medications) medList.push(...labs.medications);
        if (labs.panels) {
          for (const [k, v] of Object.entries(labs.panels)) {
            if (v.status === 'HIGH' || v.status === 'LOW') {
              labsSummary.push(`${k}: ${v.value} ${v.unit} (${v.status})`);
            }
          }
        }
      }
    });

    if (diagList.length > 0 && diagInput) {
      diagInput.value = diagList.join('; ');
    }
    if (notesInput) {
      let notes = notesInput.value.trim();
      let extra = [];
      if (labsSummary.length > 0) extra.push(`Abnormal Lab Values from Scanned Report: ${labsSummary.join(', ')}.`);
      if (medList.length > 0) extra.push(`Report Medications: ${medList.join(', ')}.`);
      if (extra.length > 0) {
        notesInput.value = notes ? `${notes}\n\n[Photo Report Findings]\n${extra.join('\n')}` : `[Photo Report Findings]\n${extra.join('\n')}`;
      }
    }
    App.toast('Extracted report details populated into Diagnosis & Notes!', 'success');
  },

  async handleAction(newStatus) {
    if (!this.activeEncounter) return;
    const diagnosis = document.getElementById('doc-diagnosis-input').value.trim();
    const notes = document.getElementById('doc-notes-input').value.trim();

    try {
      await API.doctorAction(this.activeEncounter.encounter_id, {
        status: newStatus,
        diagnosis: diagnosis,
        doctor_notes: notes
      });
      if (newStatus === 'REFERRED') {
        App.toast('Patient sent to Reception Desk for tests!', 'success');
      } else {
        App.toast('Visit marked as complete!', 'success');
      }
      this.activeEncounter = null;
      await this.refreshQueue();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }
};

window.DoctorController = DoctorController;
