/**
 * MediKiosk - Staff-Assisted Patient Registration & Triage Controller
 * Built specifically for hospital receptionists, triage nurses, and desk staff
 * helping elderly, illiterate, wheelchair, or emergency patients at the intake counter.
 */
const StaffAssistedController = {
  currentLanguage: 'en',
  patientRecord: null,
  lastEncounter: null,

  init() {
    this.currentLanguage = KioskController.language || 'en';
    this.setupEventListeners();
    this.setupVitalAlerts();
    this.updateLanguageUI();
    this.setupAssistedTransliteration();
  },

  setLanguage(lang) {
    this.currentLanguage = lang;
    this.updateLanguageUI();
  },

  updateLanguageUI() {
    const t = KioskController.translations[this.currentLanguage] || KioskController.translations.en;
    document.querySelectorAll('#view-assisted [data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      if (t[key]) el.textContent = t[key];
    });
    document.querySelectorAll('#view-assisted [data-i18n-placeholder]').forEach(el => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (t[key]) el.setAttribute('placeholder', t[key]);
    });
    this.renderStaffQuickChips();
  },

  renderStaffQuickChips() {
    let chipBox = document.getElementById('staff-quick-chips');
    const complaintInput = document.getElementById('staff-complaint-input');
    if (!complaintInput) return;

    if (!chipBox) {
      chipBox = document.createElement('div');
      chipBox.id = 'staff-quick-chips';
      chipBox.style.marginTop = '6px';
      chipBox.style.marginBottom = '10px';
      chipBox.style.display = 'flex';
      chipBox.style.flexWrap = 'wrap';
      chipBox.style.gap = '6px';
      complaintInput.parentNode.insertBefore(chipBox, complaintInput.nextSibling);
    }

    const mrChips = [
      '🌡️ तीव्र ताप', '💨 सतत खोकला', '💔 छातीत कळ', '🤢 तीव्र पोटदुखी',
      '🦴 गुडघेदुखी / फ्रॅक्चर', '😵 चक्कर व अंधारी', '🫁 श्वास घेण्यास त्रास', '🩹 दुखापत / जखम'
    ];
    const enChips = [
      '🌡️ High Fever', '💨 Dry Cough', '💔 Acute Chest Pain', '🤢 Severe Abdominal Pain',
      '🦴 Knee Pain / Trauma', '😵 Dizziness', '🫁 Dyspnea / Breathlessness', '🩹 Acute Trauma / Wound'
    ];

    const activeChips = this.currentLanguage === 'mr' ? mrChips : enChips;
    chipBox.innerHTML = activeChips.map(c => `
      <button type="button" class="demo-pill-btn" style="background:#f8fafc; border:1px solid #cbd5e1; font-size:0.8rem; padding:3px 8px; cursor:pointer;" data-chip="${c}">
        ${c}
      </button>
    `).join('');

    chipBox.querySelectorAll('button').forEach(btn => {
      btn.onclick = () => {
        const text = btn.getAttribute('data-chip').replace(/^[^\s]+\s*/, '');
        if (complaintInput.value.trim()) {
          complaintInput.value = complaintInput.value.trim() + ', ' + text;
        } else {
          complaintInput.value = text;
        }
        complaintInput.dispatchEvent(new Event('input', { bubbles: true }));
        complaintInput.focus();
      };
    });
  },

  setupAssistedTransliteration() {
    const translitDict = {
      'taap': 'ताप', 'tap': 'ताप', 'khokla': 'खोकला', 'khansi': 'खांसी',
      'doke': 'डोके', 'dokedukhi': 'डोकेदुखी', 'pot': 'पोट', 'potat': 'पोटात', 'potdukhi': 'पोटदुखी',
      'chhati': 'छाती', 'chhatit': 'छातीत', 'chakkar': 'चक्कर', 'ulti': 'उलटी', 'gham': 'घाम',
      'shwas': 'श्वास', 'dhap': 'धाप', 'dam': 'दम', 'angdukhi': 'अंगदुखी', 'gudgha': 'गुडघा',
      'gudghe': 'गुडघे', 'sooj': 'सूज', 'paay': 'पाय', 'haat': 'हात', 'jakham': 'जखम',
      'dengue': 'डेंग्यू', 'malaria': 'मलेरिया', 'sugar': 'शुगर', 'bp': 'बीपी'
    };

    const attach = (el) => {
      if (!el || el._assistedTranslit) return;
      el._assistedTranslit = true;
      el.addEventListener('keyup', (e) => {
        if (this.currentLanguage !== 'mr' && this.currentLanguage !== 'hi') return;
        if (e.key === ' ' || e.code === 'Space') {
          const val = el.value;
          const cursorPos = el.selectionStart;
          const leftText = val.slice(0, cursorPos);
          const rightText = val.slice(cursorPos);
          const tokens = leftText.split(/\s+/);
          if (tokens.length >= 2) {
            const rawWord = tokens[tokens.length - 2].toLowerCase().trim();
            const converted = translitDict[rawWord];
            if (converted) {
              const lastPos = leftText.lastIndexOf(tokens[tokens.length - 2]);
              if (lastPos !== -1) {
                const newLeft = leftText.slice(0, lastPos) + converted + leftText.slice(lastPos + tokens[tokens.length - 2].length);
                el.value = newLeft + rightText;
                el.setSelectionRange(newLeft.length, newLeft.length);
                el.dispatchEvent(new Event('input', { bubbles: true }));
              }
            }
          }
        }
      });
    };

    ['staff-patient-name', 'staff-complaint-input', 'staff-notes-input'].forEach(id => {
      attach(document.getElementById(id));
    });
  },

  setupEventListeners() {
    // Demo Preset Buttons for ultra-fast staff demo testing
    const btnCardio = document.getElementById('btn-demo-cardio');
    if (btnCardio) {
      btnCardio.onclick = () => this.fillDemoPreset('cardio');
    }

    const btnFever = document.getElementById('btn-demo-fever');
    if (btnFever) {
      btnFever.onclick = () => this.fillDemoPreset('fever');
    }

    const btnOrtho = document.getElementById('btn-demo-ortho');
    if (btnOrtho) {
      btnOrtho.onclick = () => this.fillDemoPreset('ortho');
    }

    // Department Change -> Auto Update Room
    const deptSelect = document.getElementById('staff-dept-select');
    const roomInput = document.getElementById('staff-room-input');
    if (deptSelect && roomInput) {
      deptSelect.onchange = () => {
        const roomMap = {
          'General Medicine': 'Room 101',
          'Orthopedics': 'Room 104',
          'Cardiology': 'Room 202',
          'Pediatrics': 'Room 108',
          'ENT': 'Room 112'
        };
        roomInput.value = roomMap[deptSelect.value] || 'Room 101';
      };
    }

    // Enforce digits-only on staff age (0-99) and phone (10 digits)
    const staffAgeInput = document.getElementById('staff-patient-age');
    if (staffAgeInput) {
      staffAgeInput.oninput = () => {
        staffAgeInput.value = staffAgeInput.value.replace(/\D/g, '').slice(0, 2);
      };
    }
    const staffPhoneInput = document.getElementById('staff-patient-phone');
    if (staffPhoneInput) {
      staffPhoneInput.oninput = () => {
        staffPhoneInput.value = staffPhoneInput.value.replace(/\D/g, '').slice(0, 10);
      };
    }

    // Main Registration Form Submission
    const form = document.getElementById('staff-assisted-form');
    if (form) {
      form.onsubmit = async (e) => {
        e.preventDefault();
        await this.handleFormSubmit();
      };
    }

    // Clear / Reset Form Button
    const btnReset = document.getElementById('btn-staff-reset');
    if (btnReset) {
      btnReset.onclick = () => this.resetForm();
    }

    // Close Staff Token Modal
    const btnCloseModal = document.getElementById('btn-close-staff-modal');
    if (btnCloseModal) {
      btnCloseModal.onclick = () => {
        document.getElementById('staff-token-modal').classList.remove('active');
        this.resetForm();
      };
    }
  },

  setupVitalAlerts() {
    const bpInput = document.getElementById('vital-bp');
    const spo2Input = document.getElementById('vital-spo2');
    const pulseInput = document.getElementById('vital-pulse');
    const tempInput = document.getElementById('vital-temp');
    const alertBadge = document.getElementById('vitals-alert-badge');

    const checkVitals = () => {
      let isEmergency = false;
      let isPriority = false;
      let warnings = [];

      // Check BP (e.g. 150/95)
      const bpVal = bpInput ? bpInput.value.trim() : '';
      if (bpVal.includes('/')) {
        const parts = bpVal.split('/').map(p => parseInt(p.trim()));
        if (parts[0] >= 160 || parts[1] >= 100) {
          isEmergency = true;
          warnings.push('High BP Crisis');
        } else if (parts[0] >= 140 || parts[1] >= 90) {
          isPriority = true;
          warnings.push('Stage 2 Hypertension');
        }
      }

      // Check SpO2
      const spo2Val = spo2Input ? parseFloat(spo2Input.value) : NaN;
      if (!isNaN(spo2Val)) {
        if (spo2Val < 92) {
          isEmergency = true;
          warnings.push('Hypoxia (SpO2 < 92%)');
        } else if (spo2Val < 95) {
          isPriority = true;
          warnings.push('Low SpO2');
        }
      }

      // Check Temp
      const tempVal = tempInput ? parseFloat(tempInput.value) : NaN;
      if (!isNaN(tempVal) && tempVal >= 102.5) {
        isPriority = true;
        warnings.push('High Fever');
      }

      // Check Pulse
      const pulseVal = pulseInput ? parseFloat(pulseInput.value) : NaN;
      if (!isNaN(pulseVal) && (pulseVal > 115 || pulseVal < 50)) {
        isPriority = true;
        warnings.push('Abnormal Heart Rate');
      }

      if (alertBadge) {
        if (isEmergency) {
          alertBadge.textContent = `⚠️ Critical: ${warnings.join(', ')}`;
          alertBadge.className = 'badge badge-emergency';
          alertBadge.style.display = 'inline-block';
          this.setPriorityLevel('EMERGENCY');
        } else if (isPriority) {
          alertBadge.textContent = `⚡ Warning: ${warnings.join(', ')}`;
          alertBadge.className = 'badge badge-priority';
          alertBadge.style.display = 'inline-block';
          this.setPriorityLevel('PRIORITY');
        } else {
          alertBadge.textContent = 'Normal Vitals';
          alertBadge.className = 'badge badge-routine';
          alertBadge.style.display = 'none';
        }
      }
    };

    [bpInput, spo2Input, pulseInput, tempInput].forEach(inp => {
      if (inp) {
        inp.oninput = checkVitals;
      }
    });
  },

  setPriorityLevel(level) {
    const radios = document.querySelectorAll('input[name="staff-priority"]');
    radios.forEach(r => {
      if (r.value === level) r.checked = true;
    });
  },

  async searchPatient(query) {
    if (!query) {
      App.toast('Please enter a Mobile Number or MediID to search.', 'error');
      return;
    }

    try {
      const res = await API.lookupPatient(query);
      const resultCard = document.getElementById('assisted-lookup-result');
      if (res.found && res.patient) {
        const p = res.patient;
        this.patientRecord = p;

        // Auto-fill form fields
        document.getElementById('staff-patient-name').value = p.full_name;
        document.getElementById('staff-patient-age').value = p.age;
        document.getElementById('staff-patient-gender').value = p.gender;
        document.getElementById('staff-patient-phone').value = p.phone_number;
        if (p.primary_language) {
          const langSelect = document.getElementById('staff-patient-lang');
          if (langSelect) langSelect.value = p.primary_language;
        }

        const visitCount = p.encounters ? p.encounters.length : 0;
        if (resultCard) {
          resultCard.style.display = 'block';
          resultCard.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <div>
                <strong style="color: #0f172a; font-size: 0.95rem;">${p.full_name}</strong>
                <span class="badge badge-priority" style="margin-left: 8px;">${p.medi_id}</span>
                <div style="font-size: 0.8rem; color: #64748b; margin-top: 2px;">
                  ${p.age} Yrs | ${p.gender} | Phone: ${p.phone_number} | Previous OPD Visits: ${visitCount}
                </div>
              </div>
              <button type="button" class="btn-secondary" style="padding: 4px 10px; font-size: 0.8rem;" onclick="document.getElementById('assisted-lookup-result').style.display='none'">Dismiss</button>
            </div>
          `;
        }
        App.toast(`Found returning patient: ${p.full_name} (${p.medi_id})`, 'success');
      } else {
        if (resultCard) {
          resultCard.style.display = 'block';
          resultCard.innerHTML = `
            <div style="color: #dc2626; font-size: 0.85rem; font-weight: 600;">
              No past records found for "${query}". Proceeding as New Patient registration.
            </div>
          `;
        }
        App.toast('No existing patient found. Please enter new registration details.', 'info');
      }
    } catch (err) {
      App.toast(err.message, 'error');
    }
  },

  fillDemoPreset(type) {
    if (type === 'cardio') {
      document.getElementById('staff-patient-name').value = 'Balkrishna Patil';
      document.getElementById('staff-patient-age').value = '64';
      document.getElementById('staff-patient-gender').value = 'Male';
      document.getElementById('staff-patient-phone').value = '9822104523';
      document.getElementById('staff-patient-lang').value = 'Marathi';
      document.getElementById('staff-attendant-name').value = 'Sachin Patil';
      document.getElementById('staff-attendant-rel').value = 'मुलगा (Son)';
      document.getElementById('staff-dept-select').value = 'Cardiology';
      document.getElementById('staff-room-input').value = 'Room 202';
      this.setPriorityLevel('EMERGENCY');

      document.getElementById('vital-bp').value = '158/96';
      document.getElementById('vital-pulse').value = '92';
      document.getElementById('vital-spo2').value = '93';
      document.getElementById('vital-temp').value = '98.4';
      document.getElementById('vital-sugar').value = '148';
      document.getElementById('vital-weight').value = '68';

      document.getElementById('staff-complaint-input').value = 'छातीत असह्य कळ, डाव्या हातात वेदना आणि भरपूर घाम येत आहे (Severe chest tightness radiating to left arm)';
      document.getElementById('staff-notes-input').value = 'व्हीलचेअरवर आणण्यात आले. तातडीने ईसीजी (ECG) कक्षेत पाठवावे.';

      // Check tags
      this.setAssistanceTag('WHEELCHAIR', true);
      this.setAssistanceTag('ELDERLY', true);
      App.toast('Loaded Demo Case: Senior Cardiac Emergency (मराठी/English)', 'info');
    } else if (type === 'fever') {
      document.getElementById('staff-patient-name').value = 'Sunita Deshmukh';
      document.getElementById('staff-patient-age').value = '32';
      document.getElementById('staff-patient-gender').value = 'Female';
      document.getElementById('staff-patient-phone').value = '9876501234';
      document.getElementById('staff-patient-lang').value = 'Marathi';
      document.getElementById('staff-attendant-name').value = 'Anand Deshmukh';
      document.getElementById('staff-attendant-rel').value = 'पती (Spouse)';
      document.getElementById('staff-dept-select').value = 'General Medicine';
      document.getElementById('staff-room-input').value = 'Room 101';
      this.setPriorityLevel('PRIORITY');

      document.getElementById('vital-bp').value = '118/76';
      document.getElementById('vital-pulse').value = '98';
      document.getElementById('vital-spo2').value = '97';
      document.getElementById('vital-temp').value = '102.2';
      document.getElementById('vital-sugar').value = '102';
      document.getElementById('vital-weight').value = '54';

      document.getElementById('staff-complaint-input').value = '४ दिवसांपासून तीव्र ताप, थंडी वाजणे, अंगदुखी आणि सततचा खोकला (High fever 102°F with chills & persistent dry cough)';
      document.getElementById('staff-notes-input').value = 'रुग्ण अत्यंत अशक्त आहे. रक्ततपासणी (CBC / Dengue NS1) शिफारस केली.';

      this.setAssistanceTag('WHEELCHAIR', false);
      this.setAssistanceTag('ELDERLY', false);
      App.toast('Loaded Demo Case: Acute High Fever & Chills Case', 'info');
    } else if (type === 'ortho') {
      document.getElementById('staff-patient-name').value = 'Ramesh Kulkarni';
      document.getElementById('staff-patient-age').value = '56';
      document.getElementById('staff-patient-gender').value = 'Male';
      document.getElementById('staff-patient-phone').value = '9423019842';
      document.getElementById('staff-patient-lang').value = 'Marathi';
      document.getElementById('staff-attendant-name').value = 'Pooja Kulkarni';
      document.getElementById('staff-attendant-rel').value = 'मुलगी (Daughter)';
      document.getElementById('staff-dept-select').value = 'Orthopedics';
      document.getElementById('staff-room-input').value = 'Room 104';
      this.setPriorityLevel('ROUTINE');

      document.getElementById('vital-bp').value = '126/82';
      document.getElementById('vital-pulse').value = '76';
      document.getElementById('vital-spo2').value = '99';
      document.getElementById('vital-temp').value = '98.6';
      document.getElementById('vital-sugar').value = '112';
      document.getElementById('vital-weight').value = '74';

      document.getElementById('staff-complaint-input').value = 'पायऱ्या उतरताना उजवा पाय मुरगळला. गुडघ्यावर प्रचंड सूज आणि चालता येत नाही (Right knee twisted, acute swelling & inability to bear weight)';
      document.getElementById('staff-notes-input').value = 'आधाराने चालत आला. एक्स-रे (X-Ray Right Knee AP/Lat) आवश्यक.';

      this.setAssistanceTag('WHEELCHAIR', true);
      this.setAssistanceTag('ELDERLY', false);
      App.toast('Loaded Demo Case: Ortho Knee Trauma Case', 'info');
    }
  },

  setAssistanceTag(tagValue, checked) {
    const cb = document.querySelector(`input[name="staff-assist-tags"][value="${tagValue}"]`);
    if (cb) cb.checked = checked;
  },

  async handleFormSubmit() {
    const fullName = (document.getElementById('staff-patient-name').value || '').trim();
    const ageRaw = (document.getElementById('staff-patient-age').value || '').trim();
    const age = parseInt(ageRaw, 10);
    const gender = document.getElementById('staff-patient-gender').value || 'Other';
    const phone = (document.getElementById('staff-patient-phone').value || '').trim();

    if (!fullName) {
      App.toast('Please enter the patient full name.', 'error');
      return;
    }
    if (!/^\d{1,2}$/.test(ageRaw) || isNaN(age) || age < 0 || age > 99) {
      App.toast('Please enter a valid age between 0 and 99.', 'error');
      return;
    }
    if (!/^\d{10}$/.test(phone)) {
      App.toast('Please enter a valid 10-digit phone number (numbers only).', 'error');
      return;
    }
    const lang = document.getElementById('staff-patient-lang').value;
    const attendantName = document.getElementById('staff-attendant-name').value.trim();
    const attendantRel = document.getElementById('staff-attendant-rel').value.trim();

    const dept = document.getElementById('staff-dept-select').value;
    const room = document.getElementById('staff-room-input').value.trim() || 'Room 101';

    // Priority radio (map ROUTINE -> NORMAL for clean DB constraint)
    const priorityRadio = document.querySelector('input[name="staff-priority"]:checked');
    const rawPriority = priorityRadio ? priorityRadio.value : 'ROUTINE';
    const priority = rawPriority === 'ROUTINE' ? 'NORMAL' : rawPriority;

    // Vitals
    const vitals = {
      bp: document.getElementById('vital-bp').value.trim(),
      pulse: document.getElementById('vital-pulse').value.trim(),
      spo2: document.getElementById('vital-spo2').value.trim(),
      temp: document.getElementById('vital-temp').value.trim(),
      sugar: document.getElementById('vital-sugar').value.trim(),
      weight: document.getElementById('vital-weight').value.trim()
    };

    // Complaint & notes
    const complaint = document.getElementById('staff-complaint-input').value.trim() || 'General OPD consultation';
    const notes = document.getElementById('staff-notes-input').value.trim();

    // Assistance tags
    const tags = [];
    document.querySelectorAll('input[name="staff-assist-tags"]:checked').forEach(cb => {
      tags.push(cb.value);
    });

    const payload = {
      full_name: fullName,
      age: age,
      gender: gender,
      phone_number: phone,
      primary_language: lang,
      attendant_name: attendantName || null,
      attendant_relation: attendantRel || null,
      department: dept,
      assigned_room: room,
      priority: priority,
      chief_complaint: complaint,
      vitals: vitals,
      staff_notes: notes || null,
      assistance_tags: tags,
      operator_name: App.currentUser ? App.currentUser.full_name : 'Triage Desk Staff'
    };

    const btnSubmit = document.getElementById('btn-staff-submit');
    if (btnSubmit) {
      btnSubmit.disabled = true;
      btnSubmit.textContent = 'Registering & Generating Token...';
    }

    try {
      const res = await API.registerStaffAssisted(payload);
      if (res.success && res.encounter) {
        this.lastEncounter = res.encounter;
        this.patientRecord = res.patient;
        App.toast(`Registration Successful! Token issued for ${res.patient.full_name}`, 'success');
        this.updateStaffBanner(res);
        this.showStaffTokenModal(res);

        // Immediately update Admin and Doctor Queues so record is visible
        if (typeof AdminController !== 'undefined' && typeof AdminController.refreshQueue === 'function') {
          AdminController.refreshQueue();
        }
        if (typeof DoctorController !== 'undefined' && typeof DoctorController.refreshQueue === 'function') {
          DoctorController.refreshQueue();
        }
      }
    } catch (err) {
      App.toast(`Registration Failed: ${err.message}`, 'error');
    } finally {
      if (btnSubmit) {
        btnSubmit.disabled = false;
        btnSubmit.innerHTML = `
          <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" style="width: 20px; height: 20px;"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
          <span data-i18n="registerAndPrintBtn">Register Patient & Issue OPD Token Slip &rarr;</span>
        `;
      }
    }
  },

  updateStaffBanner(data) {
    const banner = document.getElementById('assisted-latest-token-banner');
    if (!banner) return;

    const tokNum = data.encounter.token_number || 1;
    const tokenEl = document.getElementById('assisted-banner-token');
    if (tokenEl) tokenEl.textContent = `#${tokNum.toString().padStart(3, '0')}`;

    const nameEl = document.getElementById('assisted-banner-name');
    if (nameEl) nameEl.textContent = data.patient.full_name;

    const mediidEl = document.getElementById('assisted-banner-mediid');
    if (mediidEl) mediidEl.textContent = data.medi_id;

    const deptEl = document.getElementById('assisted-banner-dept');
    if (deptEl) deptEl.textContent = data.encounter.department;

    const roomEl = document.getElementById('assisted-banner-room');
    if (roomEl) roomEl.textContent = data.encounter.assigned_room || 'Room 101';

    const priEl = document.getElementById('assisted-banner-priority');
    if (priEl) {
      const pri = (data.encounter.priority || 'NORMAL').toUpperCase();
      priEl.textContent = pri;
      priEl.className = `badge ${pri === 'EMERGENCY' ? 'badge-emergency' : (pri === 'PRIORITY' ? 'badge-priority' : 'badge-routine')}`;
    }

    const btnPrint = document.getElementById('btn-assisted-banner-print');
    if (btnPrint) {
      btnPrint.onclick = () => window.open(data.thermal_slip_url, '_blank');
    }

    banner.style.display = 'block';
  },

  showStaffTokenModal(data) {
    const modal = document.getElementById('staff-token-modal');
    if (!modal) return;

    document.getElementById('staff-modal-mediid').textContent = data.medi_id;
    document.getElementById('staff-modal-name').textContent = data.patient.full_name;
    document.getElementById('staff-modal-dept').textContent = data.encounter.department;

    const tokenSeqEl = document.getElementById('staff-modal-token');
    if (tokenSeqEl) {
      const tokNum = data.encounter.token_number || 1;
      tokenSeqEl.textContent = `#${tokNum.toString().padStart(3, '0')}`;
    }

    const roomEl = document.getElementById('staff-modal-room');
    if (roomEl) {
      roomEl.textContent = data.encounter.assigned_room || 'Room 101';
    }

    const priBadge = document.getElementById('staff-modal-priority');
    if (priBadge) {
      const pri = (data.encounter.priority || 'NORMAL').toUpperCase();
      priBadge.textContent = pri;
      priBadge.className = `badge ${pri === 'EMERGENCY' ? 'badge-emergency' : (pri === 'PRIORITY' ? 'badge-priority' : 'badge-routine')}`;
    }

    const btnPrint = document.getElementById('btn-staff-modal-print');
    if (btnPrint) {
      btnPrint.onclick = () => {
        window.open(data.thermal_slip_url, '_blank');
      };
    }

    const btnPdf = document.getElementById('btn-staff-modal-pdf');
    if (btnPdf) {
      btnPdf.onclick = () => {
        window.open(data.briefing_pdf_url, '_blank');
      };
    }

    modal.classList.add('active');
  },

  resetForm() {
    this.patientRecord = null;
    const form = document.getElementById('staff-assisted-form');
    if (form) form.reset();

    const alertBadge = document.getElementById('vitals-alert-badge');
    if (alertBadge) alertBadge.style.display = 'none';

    const roomInput = document.getElementById('staff-room-input');
    if (roomInput) roomInput.value = 'Room 101';

    this.setPriorityLevel('ROUTINE');
  }
};

window.StaffAssistedController = StaffAssistedController;

// Ensure event listeners are attached early
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => StaffAssistedController.setupEventListeners());
} else {
  StaffAssistedController.setupEventListeners();
}
