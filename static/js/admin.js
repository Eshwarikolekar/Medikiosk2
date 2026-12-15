/**
 * MediKiosk - Reception / Admin Management Console Controller
 */
const AdminController = {
  currentQueue: [],
  doctors: [],
  selectedEncounter: null,
  pollTimer: null,
  activeFilters: {
    status: 'ALL',
    department: 'ALL',
    search: '',
    date: '',
    month: ''
  },

  async init() {
    if (!App.currentUser || App.currentUser.role !== 'ADMIN' || !App.authToken) {
      App.attemptRoleSwitch('admin');
      return;
    }
    this.setupEventListeners();
    await this.loadDoctors();
    await this.refreshQueue();
    this.startAutoRefresh();
  },

  async loadDoctors() {
    try {
      const res = await API.getDoctors();
      this.doctors = res.doctors || [];
    } catch (err) {
      this.doctors = [];
    }
  },

  startAutoRefresh() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => {
      const viewAdmin = document.getElementById('view-admin');
      if (viewAdmin && viewAdmin.classList.contains('active')) {
        this.refreshQueue();
      }
    }, 3500);
  },

  setupEventListeners() {
    // Search input
    const searchInput = document.getElementById('admin-search-input');
    if (searchInput) {
      searchInput.oninput = (e) => {
        this.activeFilters.search = e.target.value;
        this.debounce(() => this.refreshQueue(), 300)();
      };
    }

    // Status filter
    const statusSelect = document.getElementById('admin-status-filter');
    if (statusSelect) {
      statusSelect.onchange = (e) => {
        this.setStatusFilter(e.target.value);
      };
    }

    // 1-Click Quick Status Pills
    document.querySelectorAll('#admin-quick-status-pills .filter-pill').forEach(pill => {
      pill.onclick = () => {
        this.setStatusFilter(pill.getAttribute('data-status') || 'ALL');
      };
    });

    // Department filter
    const deptSelect = document.getElementById('admin-dept-filter');
    if (deptSelect) {
      deptSelect.onchange = (e) => {
        this.activeFilters.department = e.target.value;
        this.refreshQueue();
      };
    }

    // Date filter: specific day e.g. 2026-10-24
    const dateInput = document.getElementById('admin-date-filter');
    if (dateInput) {
      dateInput.onchange = (e) => {
        this.activeFilters.date = e.target.value;
        if (e.target.value) {
          const monthInput = document.getElementById('admin-month-filter');
          if (monthInput) monthInput.value = '';
          this.activeFilters.month = '';
        }
        this.refreshQueue();
      };
    }

    // Month filter: e.g. 2026-10
    const monthInput = document.getElementById('admin-month-filter');
    if (monthInput) {
      monthInput.onchange = (e) => {
        this.activeFilters.month = e.target.value;
        if (e.target.value) {
          const dateInput = document.getElementById('admin-date-filter');
          if (dateInput) dateInput.value = '';
          this.activeFilters.date = '';
        }
        this.refreshQueue();
      };
    }

    // Reset date/month filters
    const btnClearDates = document.getElementById('btn-clear-date-filters');
    if (btnClearDates) {
      btnClearDates.onclick = () => {
        this.activeFilters.date = '';
        this.activeFilters.month = '';
        const d = document.getElementById('admin-date-filter');
        const m = document.getElementById('admin-month-filter');
        if (d) d.value = '';
        if (m) m.value = '';
        this.refreshQueue();
      };
    }

    // Assign modal department -> auto-select matching doctor
    const assignDept = document.getElementById('assign-dept');
    if (assignDept) {
      assignDept.onchange = () => {
        this.selectDoctorForDept(assignDept.value);
      };
    }

    // Assign modal save
    const btnSaveAssign = document.getElementById('btn-save-assign');
    if (btnSaveAssign) {
      btnSaveAssign.onclick = () => this.submitAssignment();
    }
  },

  setStatusFilter(status) {
    this.activeFilters.status = status || 'ALL';
    const statusSelect = document.getElementById('admin-status-filter');
    if (statusSelect) statusSelect.value = this.activeFilters.status;

    document.querySelectorAll('#admin-quick-status-pills .filter-pill').forEach(pill => {
      pill.classList.toggle('active', pill.getAttribute('data-status') === this.activeFilters.status);
    });

    this.refreshQueue();
  },

  debounce(func, wait) {
    let timeout;
    return (...args) => {
      clearTimeout(timeout);
      timeout = setTimeout(() => func.apply(this, args), wait);
    };
  },

  async refreshQueue() {
    if (!App.currentUser || App.currentUser.role !== 'ADMIN' || !App.authToken) {
      return;
    }
    try {
      const res = await API.getQueue(this.activeFilters);
      this.currentQueue = res.queue || [];
      this.renderStats();
      this.renderTable();
    } catch (err) {
      if ((err.message || '').toLowerCase().includes('authentication') || (err.message || '').toLowerCase().includes('session') || (err.message || '').toLowerCase().includes('access required')) {
        App.logout();
        App.openLoginModal('ADMIN');
        return;
      }
      App.toast(`Failed to load queue: ${err.message}`, 'error');
    }
  },

  renderStats() {
    const total = this.currentQueue.length;
    const triageWaiting = this.currentQueue.filter(e => e.status === 'REGISTERED' || e.status === 'TRIAGED').length;
    const withDoc = this.currentQueue.filter(e => e.status === 'WITH_DOCTOR').length;
    const emergency = this.currentQueue.filter(e => e.priority === 'EMERGENCY').length;

    const elTotal = document.getElementById('stat-total-today');
    if (elTotal) elTotal.textContent = total;
    const elWaiting = document.getElementById('stat-waiting');
    if (elWaiting) elWaiting.textContent = triageWaiting;
    const elDoc = document.getElementById('stat-with-doc');
    if (elDoc) elDoc.textContent = withDoc;
    const elEmerg = document.getElementById('stat-emerg');
    if (elEmerg) elEmerg.textContent = emergency;
  },

  renderTable() {
    const tbody = document.getElementById('admin-queue-tbody');
    if (!tbody) return;

    tbody.innerHTML = '';
    if (this.currentQueue.length === 0) {
      tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:32px; color:var(--text-muted);">No patient intake records match the active filters.</td></tr>`;
      return;
    }

    this.currentQueue.forEach((item, index) => {
      const tr = document.createElement('tr');
      tr.style.cursor = 'pointer';
      tr.title = 'Click to view complete intake, vitals & nurse notes';
      tr.onclick = (e) => {
        if (!e.target.closest('button')) {
          this.openDetailsModal(item.encounter_id);
        }
      };

      const badgePriorityClass = item.priority === 'EMERGENCY' ? 'badge-emergency' : (item.priority === 'PRIORITY' ? 'badge-priority' : 'badge-routine');
      const statusMap = {
        COMPLETED: { cls: 'badge-routine', label: 'Completed' },
        WITH_DOCTOR: { cls: 'badge-priority', label: 'With Doctor' },
        REFERRED: { cls: 'badge-tests', label: '🧪 Sent for Tests' },
        TRIAGED: { cls: 'badge-neutral', label: 'Waiting' },
        REGISTERED: { cls: 'badge-neutral', label: 'Registered' }
      };
      const statusInfo = statusMap[item.status] || { cls: 'badge-neutral', label: item.status };
      const badgeStatusClass = statusInfo.cls;
      const statusLabel = statusInfo.label;
      const tokNum = item.token_number || (index + 1);

      const isAssisted = item.intake_mode === 'ASSISTED_OPERATOR';
      const originBadge = isAssisted
        ? `<span class="badge" style="background:#e0f2fe; color:#0369a1; border:1px solid #bae6fd; font-size:0.7rem; padding:2px 6px;">🩺 Assisted Desk</span>`
        : `<span class="badge" style="background:#f1f5f9; color:#475569; font-size:0.7rem; padding:2px 6px;">📱 Self Kiosk</span>`;
      const roomText = item.assigned_room ? item.assigned_room : '<span style="color:#94a3b8; font-style:italic;">Pending</span>';

      // Attendant
      const attendant = item.ai_extracted_history?.attendant;
      let attendantHtml = '';
      if (attendant && attendant.name) {
        attendantHtml = `<div style="font-size:0.74rem; color:#166534; background:#f0fdf4; border:1px solid #bbf7d0; border-radius:4px; padding:2px 6px; margin-top:3px; display:inline-block;">
          👥 Attendant: <b>${attendant.name}</b> <span style="color:#15803d;">(${attendant.relation || 'Relative'})</span>
        </div>`;
      }

      // Assistance Tags
      const rawTags = item.ai_extracted_history?.associated_symptoms || [];
      const tagIcons = {
        'WHEELCHAIR': '♿ Wheelchair',
        'ELDERLY': '👴 Elderly / Fall Risk',
        'PEDIATRIC': '👶 Pediatric',
        'TRAUMA': '🩹 Acute Trauma',
        'ILLITERATE': '📖 Cannot Read'
      };
      let tagsHtml = '';
      if (Array.isArray(rawTags) && rawTags.length > 0) {
        tagsHtml = `<div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:4px;">` +
          rawTags.map(t => `<span class="badge badge-priority" style="font-size:0.7rem; padding:1px 5px;">${tagIcons[t] || t}</span>`).join('') +
          `</div>`;
      }

      // Staff Notes
      const staffNotes = item.ai_extracted_history?.staff_notes;
      let notesHtml = '';
      if (staffNotes) {
        notesHtml = `<div style="font-size:0.75rem; color:#92400e; background:#fffbeb; border:1px solid #fde68a; border-radius:4px; padding:3px 6px; margin-top:4px; max-width:280px; word-break:break-word;">
          📝 <b>Nurse Note:</b> ${staffNotes}
        </div>`;
      }

      // Doctor Diagnosis / Test Referral Notes
      let docNotesHtml = '';
      if (item.status === 'REFERRED' || item.doctor_notes || item.diagnosis) {
        const parts = [];
        if (item.diagnosis) parts.push(`<b>Dx:</b> ${item.diagnosis}`);
        if (item.doctor_notes) parts.push(`<b>Tests / Notes:</b> ${item.doctor_notes}`);
        if (parts.length > 0) {
          docNotesHtml = `<div style="font-size:0.75rem; color:#4c1d95; background:#f5f3ff; border:1px solid #ddd6fe; border-radius:4px; padding:4px 7px; margin-top:4px; max-width:280px; word-break:break-word;">
            🧪 ${parts.join(' &bull; ')}
          </div>`;
        }
      }

      // Vitals Chips
      const vitals = item.ai_extracted_history?.vitals || {};
      const vitalsChips = [];

      if (vitals.bp && vitals.bp !== '--') {
        const isHighBp = vitals.bp.includes('/') && parseInt(vitals.bp.split('/')[0]) >= 140;
        vitalsChips.push(`<span class="badge ${isHighBp ? 'badge-emergency' : 'badge-routine'}" style="font-size:0.72rem; padding:2px 5px;">BP ${vitals.bp}</span>`);
      }
      if (vitals.spo2 && vitals.spo2 !== '--') {
        const isLowSpo2 = parseFloat(vitals.spo2) < 95;
        vitalsChips.push(`<span class="badge ${isLowSpo2 ? 'badge-emergency' : 'badge-routine'}" style="font-size:0.72rem; padding:2px 5px;">🫁 SpO2 ${vitals.spo2}%</span>`);
      }
      if (vitals.pulse && vitals.pulse !== '--') {
        const pulseVal = parseFloat(vitals.pulse);
        const isAbnormalPulse = pulseVal > 105 || pulseVal < 55;
        vitalsChips.push(`<span class="badge ${isAbnormalPulse ? 'badge-priority' : 'badge-routine'}" style="font-size:0.72rem; padding:2px 5px;">❤️ ${vitals.pulse} bpm</span>`);
      }
      if (vitals.temp && vitals.temp !== '--') {
        const isFever = parseFloat(vitals.temp) >= 100.4;
        vitalsChips.push(`<span class="badge ${isFever ? 'badge-priority' : 'badge-routine'}" style="font-size:0.72rem; padding:2px 5px;">🌡️ ${vitals.temp}°F</span>`);
      }
      if (vitals.sugar && vitals.sugar !== '--') {
        vitalsChips.push(`<span class="badge badge-neutral" style="font-size:0.72rem; padding:2px 5px;">🩸 Sugar ${vitals.sugar}</span>`);
      }
      if (vitals.weight && vitals.weight !== '--') {
        vitalsChips.push(`<span class="badge badge-neutral" style="font-size:0.72rem; padding:2px 5px;">⚖️ ${vitals.weight} kg</span>`);
      }

      const vitalsHtml = vitalsChips.length > 0
        ? `<div style="display:flex; flex-wrap:wrap; gap:3px; max-width:210px;">${vitalsChips.join('')}</div>`
        : `<span style="font-size:0.75rem; color:#94a3b8; font-style:italic;">No vitals recorded</span>`;

      tr.innerHTML = `
        <td>
          <div style="font-weight:900; font-size:1.15rem; color:#0284c7; background:#e0f2fe; border:1.5px solid #bae6fd; border-radius:8px; padding:4px 10px; display:inline-block; font-family:monospace; letter-spacing:0.02em;">
            #${tokNum.toString().padStart(3, '0')}
          </div>
        </td>
        <td>
          <div style="font-weight:700; color:#0f172a; font-size:0.95rem;">${item.full_name}</div>
          <div style="font-size:0.75rem; color:#64748b; font-family:monospace; margin-top:1px;">${item.medi_id} | ${item.age}y / ${item.gender}</div>
          <div style="font-size:0.75rem; color:#0284c7; font-weight:600; margin-top:2px;">📞 ${item.phone_number || '-'}</div>
          ${attendantHtml}
        </td>
        <td style="font-weight:600; color:#334155;">${item.department}</td>
        <td>
          <div style="font-size:0.88rem; color:#0f172a; font-weight:600;">${item.chief_complaint}</div>
          ${tagsHtml}
          ${notesHtml}
          ${docNotesHtml}
        </td>
        <td>
          ${vitalsHtml}
        </td>
        <td><span class="badge ${badgePriorityClass}">${item.priority}</span></td>
        <td><span class="badge ${badgeStatusClass}">${statusLabel}</span></td>
        <td>
          <div style="font-weight:700; color:#0f172a; font-size:0.92rem;">${roomText}</div>
          ${item.doctor_name ? `<div style="font-size:0.75rem; color:#0369a1; font-weight:600; margin-top:2px;">👨‍⚕️ ${item.doctor_name}</div>` : ''}
          <div style="margin-top:3px;">${originBadge}</div>
        </td>
        <td>
          <div style="display:flex; gap:6px;">
            <button class="btn-icon" title="View Full Intake Vitals & Nurse Notes" onclick="AdminController.openDetailsModal('${item.encounter_id}')">
              <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
            </button>
            <button class="btn-icon" title="Update Triage Room & Priority" onclick="AdminController.openAssignModal('${item.encounter_id}')">
              <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"/></svg>
            </button>
            <button class="btn-icon" title="Print Token Slip" onclick="AdminController.printSlip('${item.encounter_id}')">
              <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"/></svg>
            </button>
            <button class="btn-icon" title="Delete Record" onclick="AdminController.deleteRecord('${item.encounter_id}')">
              <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
            </button>
          </div>
        </td>
      `;
      tbody.appendChild(tr);
    });
  },

  openDetailsModal(encounterId) {
    const enc = this.currentQueue.find(e => e.encounter_id === encounterId);
    if (!enc) return;

    const modal = document.getElementById('reception-details-modal');
    if (!modal) return;

    document.getElementById('rd-patient-name').textContent = enc.full_name;
    const tokNum = enc.token_number || 1;
    document.getElementById('rd-token-badge').textContent = `Token #${tokNum.toString().padStart(3, '0')}`;

    const priorityBadge = document.getElementById('rd-priority-badge');
    priorityBadge.className = `badge ${enc.priority === 'EMERGENCY' ? 'badge-emergency' : (enc.priority === 'PRIORITY' ? 'badge-priority' : 'badge-routine')}`;
    priorityBadge.textContent = enc.priority;

    document.getElementById('rd-patient-meta').textContent = `${enc.medi_id} | ${enc.age} Yrs | ${enc.gender} | Phone: ${enc.phone_number}`;
    document.getElementById('rd-dept-room').textContent = `${enc.department} • ${enc.assigned_room || 'Room Unassigned'}`;

    const isAssisted = enc.intake_mode === 'ASSISTED_OPERATOR';
    const operator = enc.ai_extracted_history?.operator || (isAssisted ? 'Triage Desk Staff' : 'Self Service');
    document.getElementById('rd-intake-origin').textContent = `${isAssisted ? 'Assisted Desk' : 'Self Kiosk'} (Operator: ${operator})`;

    // Attendant
    const attendant = enc.ai_extracted_history?.attendant;
    const attendantCard = document.getElementById('rd-attendant-card');
    if (attendant && attendant.name) {
      attendantCard.style.display = 'block';
      document.getElementById('rd-attendant-text').textContent = `${attendant.name} (${attendant.relation || 'Relative'})`;
    } else {
      attendantCard.style.display = 'none';
    }

    // Vitals Grid
    const vitals = enc.ai_extracted_history?.vitals || {};
    const vitalsGrid = document.getElementById('rd-vitals-grid');
    if (vitalsGrid) {
      const vItems = [
        { label: 'BP', val: vitals.bp || '--', unit: 'mmHg' },
        { label: 'Heart Rate', val: vitals.pulse || '--', unit: 'bpm' },
        { label: 'SpO2', val: vitals.spo2 ? `${vitals.spo2}%` : '--', unit: '' },
        { label: 'Body Temp', val: vitals.temp ? `${vitals.temp}°F` : '--', unit: '' },
        { label: 'Blood Sugar', val: vitals.sugar || '--', unit: 'mg/dL' },
        { label: 'Weight', val: vitals.weight ? `${vitals.weight} kg` : '--', unit: '' }
      ];
      vitalsGrid.innerHTML = vItems.map(vi => `
        <div style="background:#f1f5f9; border:1px solid #cbd5e1; border-radius:6px; padding:6px 8px; text-align:center;">
          <div style="font-size:0.68rem; color:#64748b; font-weight:700; text-transform:uppercase;">${vi.label}</div>
          <div style="font-weight:800; font-size:0.95rem; color:#0f172a; margin-top:2px;">${vi.val} <span style="font-size:0.7rem; font-weight:normal; color:#64748b;">${vi.unit}</span></div>
        </div>
      `).join('');
    }

    // Chief complaint
    document.getElementById('rd-complaint').textContent = enc.chief_complaint || '-';

    // Staff notes
    const notesSec = document.getElementById('rd-notes-section');
    const staffNotes = enc.ai_extracted_history?.staff_notes;
    if (staffNotes) {
      notesSec.style.display = 'block';
      document.getElementById('rd-notes').textContent = staffNotes;
    } else {
      notesSec.style.display = 'none';
    }

    // Doctor / Test notes
    const docNotesSec = document.getElementById('rd-doctor-notes-section');
    const docNotesEl = document.getElementById('rd-doctor-notes');
    if (docNotesSec && docNotesEl) {
      const details = [];
      if (enc.diagnosis) details.push(`Diagnosis: ${enc.diagnosis}`);
      if (enc.doctor_notes) details.push(`Tests / Directives: ${enc.doctor_notes}`);
      if (details.length > 0) {
        docNotesSec.style.display = 'block';
        docNotesEl.textContent = details.join(' | ');
      } else {
        docNotesSec.style.display = 'none';
      }
    }

    // Assistance tags
    const tagsSec = document.getElementById('rd-tags-section');
    const tagsContainer = document.getElementById('rd-tags-container');
    const tags = enc.ai_extracted_history?.associated_symptoms || [];
    if (tags.length > 0) {
      tagsSec.style.display = 'block';
      tagsContainer.innerHTML = tags.map(t => `<span class="badge badge-priority" style="font-size:0.75rem;">🏷️ ${t}</span>`).join('');
    } else {
      tagsSec.style.display = 'none';
    }

    // Slip button
    const btnSlip = document.getElementById('rd-btn-slip');
    if (btnSlip) {
      btnSlip.onclick = () => this.printSlip(enc.encounter_id);
    }

    modal.classList.add('active');
  },

  populateDoctorSelect(selectedDoctorId, department) {
    const docSelect = document.getElementById('assign-doctor');
    if (!docSelect) return;

    docSelect.innerHTML = '';
    if (this.doctors.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'Default Attending Doctor';
      docSelect.appendChild(opt);
      return;
    }

    this.doctors.forEach(doc => {
      const opt = document.createElement('option');
      opt.value = doc.user_id;
      const deg = doc.degree ? ` — ${doc.degree}` : '';
      opt.textContent = `${doc.full_name} (${doc.department || 'General'}${deg})`;
      docSelect.appendChild(opt);
    });

    if (selectedDoctorId && this.doctors.some(d => d.user_id === selectedDoctorId)) {
      docSelect.value = selectedDoctorId;
    } else {
      this.selectDoctorForDept(department);
    }
  },

  selectDoctorForDept(department) {
    const docSelect = document.getElementById('assign-doctor');
    if (!docSelect || this.doctors.length === 0) return;
    const match = this.doctors.find(d => d.department === department);
    if (match) {
      docSelect.value = match.user_id;
    }
  },

  async openAssignModal(encounterId) {
    const enc = this.currentQueue.find(e => e.encounter_id === encounterId);
    if (!enc) return;
    this.selectedEncounter = enc;

    await this.loadDoctors();

    document.getElementById('assign-patient-name').textContent = `${enc.full_name} (${enc.medi_id})`;
    document.getElementById('assign-dept').value = enc.department;
    this.populateDoctorSelect(enc.assigned_doctor_id, enc.department);
    document.getElementById('assign-room').value = enc.assigned_room || 'OPD Room 101';
    document.getElementById('assign-priority').value = enc.priority || 'NORMAL';

    document.getElementById('assign-modal').classList.add('active');
  },

  async submitAssignment() {
    if (!this.selectedEncounter) return;
    const room = document.getElementById('assign-room').value.trim();
    const dept = document.getElementById('assign-dept').value;
    const doctorSelect = document.getElementById('assign-doctor');
    const doctorId = doctorSelect ? doctorSelect.value : null;
    const priority = document.getElementById('assign-priority').value;

    try {
      await API.assignQueue(this.selectedEncounter.encounter_id, {
        assigned_doctor_id: doctorId || null,
        assigned_room: room,
        department: dept,
        priority: priority
      });
      const doctorName = doctorSelect && doctorSelect.selectedIndex >= 0
        ? doctorSelect.options[doctorSelect.selectedIndex].text.split(' (')[0]
        : 'Doctor';
      App.toast(`Assigned ${this.selectedEncounter.full_name} to ${doctorName} (${room})`, 'success');
      document.getElementById('assign-modal').classList.remove('active');
      this.refreshQueue();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },

  async printSlip(encounterId) {
    window.open(`/api/queue/${encounterId}/thermal-slip`, '_blank');
  },

  async deleteRecord(encounterId) {
    if (!confirm('Are you sure you want to remove this intake record?')) return;
    try {
      await API.deleteEncounter(encounterId);
      App.toast('Record removed', 'success');
      this.refreshQueue();
    } catch (err) {
      App.toast(err.message, 'error');
    }
  }
};

/**
 * Live SQLite Database Inspector Controller
 */
const DbInspectorController = {
  activeTable: 'encounters',
  tables: [],

  async openModal() {
    const modal = document.getElementById('db-inspector-modal');
    if (!modal) return;
    modal.classList.add('active');
    await this.loadTables();
    await this.loadTableData(this.activeTable);
  },

  closeModal() {
    const modal = document.getElementById('db-inspector-modal');
    if (modal) modal.classList.remove('active');
  },

  async loadTables() {
    try {
      const res = await API.getDbTables();
      this.tables = res.tables || [];
      const tabsContainer = document.getElementById('db-table-tabs');
      if (tabsContainer) {
        tabsContainer.innerHTML = '';
        this.tables.forEach(t => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `demo-pill-btn ${this.activeTable === t.table_name ? 'active-pill' : ''}`;
          btn.style.cssText = this.activeTable === t.table_name ?
            'background:#0284c7; color:#fff; border-color:#0284c7; font-weight:700;' :
            'background:#f8fafc; color:#334155; font-weight:600;';
          btn.innerHTML = `${t.table_name} <span class="badge" style="margin-left:4px; font-size:0.7rem; background:${this.activeTable === t.table_name ? '#ffffff33' : '#e2e8f0'}; color:${this.activeTable === t.table_name ? '#fff' : '#475569'};">${t.row_count}</span>`;
          btn.onclick = () => {
            this.activeTable = t.table_name;
            this.loadTables();
            this.loadTableData(t.table_name);
          };
          tabsContainer.appendChild(btn);
        });
      }
    } catch (err) {
      App.toast(`Failed to load DB tables: ${err.message}`, 'error');
    }
  },

  async loadTableData(tableName) {
    const thead = document.getElementById('db-inspector-thead');
    const tbody = document.getElementById('db-inspector-tbody');
    const countInfo = document.getElementById('db-inspector-count');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:20px; color:#64748b;">Loading table records...</td></tr>';

    try {
      const res = await API.getDbTableRows(tableName, 100, 0);
      if (countInfo) countInfo.textContent = `Showing ${res.rows.length} of ${res.total} records in table "${tableName}"`;

      if (thead) {
        thead.innerHTML = '';
        const tr = document.createElement('tr');
        res.columns.forEach(col => {
          const th = document.createElement('th');
          th.textContent = col;
          tr.appendChild(th);
        });
        thead.appendChild(tr);
      }

      tbody.innerHTML = '';
      if (res.rows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${res.columns.length || 1}" style="text-align:center; padding:24px; color:#64748b;">No records found in table "${tableName}".</td></tr>`;
        return;
      }

      res.rows.forEach(row => {
        const tr = document.createElement('tr');
        res.columns.forEach(col => {
          const td = document.createElement('td');
          let val = row[col];
          if (val === null || val === undefined) {
            td.innerHTML = '<span style="color:#94a3b8; font-style:italic;">NULL</span>';
          } else if (typeof val === 'string' && val.length > 80) {
            td.title = val;
            td.textContent = val.slice(0, 80) + '...';
          } else {
            td.textContent = val;
          }
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="10" style="color:#ef4444; padding:16px; text-align:center;">Error: ${err.message}</td></tr>`;
    }
  },

  async executeQuery() {
    const input = document.getElementById('db-custom-query');
    if (!input) return;
    const q = input.value.trim();
    if (!q) return;

    const thead = document.getElementById('db-inspector-thead');
    const tbody = document.getElementById('db-inspector-tbody');
    const countInfo = document.getElementById('db-inspector-count');

    try {
      const res = await API.runDbQuery(q);
      if (countInfo) countInfo.textContent = `Query returned ${res.count} records`;
      if (thead) {
        thead.innerHTML = '';
        const tr = document.createElement('tr');
        res.columns.forEach(col => {
          const th = document.createElement('th');
          th.textContent = col;
          tr.appendChild(th);
        });
        thead.appendChild(tr);
      }
      tbody.innerHTML = '';
      if (res.rows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${res.columns.length || 1}" style="text-align:center; padding:24px; color:#64748b;">Query returned 0 rows.</td></tr>`;
        return;
      }
      res.rows.forEach(row => {
        const tr = document.createElement('tr');
        res.columns.forEach(col => {
          const td = document.createElement('td');
          td.textContent = row[col] !== null ? row[col] : 'NULL';
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
    } catch (err) {
      App.toast(`Query Error: ${err.message}`, 'error');
    }
  }
};

window.AdminController = AdminController;
