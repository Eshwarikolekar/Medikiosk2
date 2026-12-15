/**
 * MediKiosk Client API Service
 */
const API = {
  baseUrl: '',

  async request(endpoint, options = {}) {
    const url = `${this.baseUrl}${endpoint}`;
    const headers = { ...(options.headers || {}) };
    const authToken = sessionStorage.getItem('medikiosk_auth_token');
    if (authToken && !headers['Authorization']) {
      headers['Authorization'] = `Bearer ${authToken}`;
    }

    if (!(options.body instanceof FormData) && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    try {
      const response = await fetch(url, { ...options, headers });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.detail || `Server returned ${response.status}`);
      }
      return await response.json();
    } catch (err) {
      console.error(`API Error [${endpoint}]:`, err);
      throw err;
    }
  },

  // Authentication (Admin & Doctor)
  async login(username, password, requiredRole = null) {
    return this.request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        username: username,
        password: password,
        required_role: requiredRole
      })
    });
  },

  async registerDoctor(formData) {
    return this.request('/api/doctor/register', {
      method: 'POST',
      body: formData
    });
  },

  async registerAdmin(formData) {
    return this.request('/api/admin/register', {
      method: 'POST',
      body: formData
    });
  },

  // Patients
  async registerPatient(patientData) {
    return this.request('/api/patients/register', {
      method: 'POST',
      body: JSON.stringify(patientData)
    });
  },

  async registerStaffAssisted(data) {
    try {
      return await this.request('/api/staff/register-patient', {
        method: 'POST',
        body: JSON.stringify(data)
      });
    } catch (err) {
      console.warn('Direct staff registration route returned error, invoking resilient intake fallback:', err);

      // 1. Check existing patient or register new
      let patient = null;
      try {
        const lookup = await this.lookupPatient(data.phone_number);
        if (lookup && lookup.found && lookup.patient) {
          patient = lookup.patient;
        }
      } catch (e) {
        patient = null;
      }

      if (!patient) {
        const regRes = await this.registerPatient({
          full_name: data.full_name,
          age: data.age,
          gender: data.gender,
          phone_number: data.phone_number,
          primary_language: data.primary_language || 'Marathi'
        });
        patient = regRes.patient;
      }

      // 2. Start encounter with ASSISTED_OPERATOR mode
      const encRes = await this.startEncounter({
        patient_id: patient.patient_id,
        chief_complaint: data.chief_complaint,
        intake_mode: 'ASSISTED_OPERATOR',
        department: data.department || 'General Medicine',
        priority: data.priority || 'NORMAL',
        assigned_room: data.assigned_room || 'Room 101'
      });
      const encounter = encRes.encounter;

      // 3. Finalize clinical triage data & vitals
      const historyData = {
        is_complete: true,
        hpi: `Staff-Assisted Intake. Chief Complaint: ${data.chief_complaint}. ` + (data.staff_notes ? `Staff Notes: ${data.staff_notes}. ` : ''),
        duration: "Recorded at Assisted Desk",
        associated_symptoms: data.assistance_tags || [],
        red_flags_present: data.priority === 'EMERGENCY',
        vitals: data.vitals || {},
        attendant: data.attendant_name ? { name: data.attendant_name, relation: data.attendant_relation } : null,
        staff_notes: data.staff_notes,
        operator: data.operator_name || 'Assisted Desk Staff'
      };

      try {
        await this.finalizeAI(encounter.encounter_id, historyData);
      } catch (e) {
        console.warn('Finalize triage note:', e);
      }

      encounter.priority = data.priority || 'NORMAL';
      encounter.assigned_room = data.assigned_room || 'Room 101';
      encounter.ai_extracted_history = historyData;

      return {
        success: true,
        patient: patient,
        encounter: encounter,
        medi_id: patient.medi_id,
        thermal_slip_url: `/api/queue/${encounter.encounter_id}/thermal-slip`,
        briefing_pdf_url: `/api/doctor/encounter/${encounter.encounter_id}/briefing-pdf`
      };
    }
  },

  async lookupPatient(query) {
    return this.request(`/api/patients/lookup?query=${encodeURIComponent(query)}`);
  },

  async updatePatient(patientId, patientData) {
    return this.request(`/api/patients/${patientId}`, {
      method: 'PUT',
      body: JSON.stringify(patientData)
    });
  },

  // Encounters & AI
  async startEncounter(encounterData) {
    return this.request('/api/encounters/start', {
      method: 'POST',
      body: JSON.stringify(encounterData)
    });
  },

  async chatAI(chiefComplaint, conversationHistory) {
    return this.request('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({
        chief_complaint: chiefComplaint,
        conversation_history: conversationHistory
      })
    });
  },

  async finalizeAI(encounterId, historyData) {
    return this.request(`/api/encounters/${encounterId}/finalize-ai`, {
      method: 'POST',
      body: JSON.stringify({ history_data: historyData })
    });
  },

  // Documents & OCR
  async uploadDocument(formData) {
    return this.request('/api/documents/upload', {
      method: 'POST',
      body: formData
    });
  },

  // Admin Queue
  async getQueue(filters = {}) {
    const params = new URLSearchParams();
    if (filters.status) params.append('status', filters.status);
    if (filters.department) params.append('department', filters.department);
    if (filters.search) params.append('search', filters.search);
    if (filters.date) params.append('filter_date', filters.date);
    if (filters.month) params.append('filter_month', filters.month);
    return this.request(`/api/queue?${params.toString()}`);
  },

  async assignQueue(encounterId, data) {
    return this.request(`/api/queue/${encounterId}/assign`, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  async deleteEncounter(encounterId) {
    return this.request(`/api/encounters/${encounterId}`, {
      method: 'DELETE'
    });
  },

  // Live Database Inspector
  async getDbTables() {
    return this.request('/api/admin/db/tables');
  },

  async getDbTableRows(tableName, limit = 100, offset = 0) {
    return this.request(`/api/admin/db/table/${encodeURIComponent(tableName)}?limit=${limit}&offset=${offset}`);
  },

  async runDbQuery(query) {
    return this.request('/api/admin/db/query', {
      method: 'POST',
      body: JSON.stringify({ query: query })
    });
  },

  // Doctor Portal
  async getDoctors() {
    return this.request('/api/doctors');
  },

  async getDoctorQueue(doctorId = null, department = null) {
    const params = new URLSearchParams();
    if (doctorId) params.append('doctor_id', doctorId);
    if (department) params.append('department', department);
    return this.request(`/api/doctor/queue?${params.toString()}`);
  },

  async getEncounterDetails(encounterId) {
    return this.request(`/api/doctor/encounter/${encounterId}`);
  },

  async doctorAction(encounterId, actionData) {
    return this.request(`/api/doctor/encounter/${encounterId}/action`, {
      method: 'POST',
      body: JSON.stringify(actionData)
    });
  },

  // Status & Key
  async getStatus() {
    return this.request('/api/status');
  },

  async setGeminiKey(apiKey) {
    return this.request('/api/config/gemini-key', {
      method: 'POST',
      body: JSON.stringify({ api_key: apiKey })
    });
  }
};

window.API = API;
