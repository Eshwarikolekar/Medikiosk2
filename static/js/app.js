/**
 * MediKiosk - Main Application Router & Shell
 * Supports Role Switching, Staff Authentication (Admin/Doctor Passwords), Settings, and Notifications
 */
const App = {
  currentRole: 'kiosk', // 'kiosk', 'assisted', 'admin', 'doctor', 'doctor-register'
  currentUser: null,    // Stores logged in staff: { user_id, username, full_name, role, department, room_number, degree }
  authToken: null,
  pendingRole: null,

  init() {
    this.restoreUserSession();
    this.setupRoleNavigation();
    this.setupAuthModal();
    this.setupDoctorRegistration();
    this.setupAdminRegistration();
    this.setupSettingsModal();
    this.loadSystemStatus();

    // Default to Kiosk mode
    this.switchRole('kiosk');
  },

  restoreUserSession() {
    try {
      const saved = sessionStorage.getItem('medikiosk_staff_user');
      const savedToken = sessionStorage.getItem('medikiosk_auth_token');
      if (saved && savedToken) {
        this.currentUser = JSON.parse(saved);
        this.authToken = savedToken;
        this.updateAuthUserPill();
      } else {
        this.currentUser = null;
        this.authToken = null;
        sessionStorage.removeItem('medikiosk_staff_user');
        sessionStorage.removeItem('medikiosk_auth_token');
      }
    } catch (e) {
      this.currentUser = null;
      this.authToken = null;
    }
  },

  updateAuthUserPill() {
    const pill = document.getElementById('auth-user-pill');
    const nameEl = document.getElementById('auth-user-name');
    if (!pill || !nameEl) return;

    if (this.currentUser) {
      nameEl.textContent = `${this.currentUser.full_name} (${this.currentUser.role})`;
      pill.classList.add('active');
    } else {
      pill.classList.remove('active');
    }
  },

  setupRoleNavigation() {
    const roleBtns = document.querySelectorAll('.role-tab-btn');
    roleBtns.forEach(btn => {
      btn.onclick = () => {
        const role = btn.getAttribute('data-role');
        this.attemptRoleSwitch(role);
      };
    });

    // Logout button
    const btnLogout = document.getElementById('btn-logout');
    if (btnLogout) {
      btnLogout.onclick = () => this.logout();
    }
  },

  attemptRoleSwitch(role) {
    // Check if role requires password authentication
    if (role === 'admin') {
      if (!this.currentUser || this.currentUser.role !== 'ADMIN' || !this.authToken) {
        this.openLoginModal('ADMIN');
        return;
      }
    } else if (role === 'doctor') {
      if (!this.currentUser || this.currentUser.role !== 'DOCTOR' || !this.authToken) {
        this.openLoginModal('DOCTOR');
        return;
      }
    }

    this.switchRole(role);
  },

  openLoginModal(targetRole, prefillUsername = '') {
    this.pendingRole = targetRole.toLowerCase();
    const modal = document.getElementById('login-modal');
    const title = document.getElementById('login-modal-title');
    const badge = document.getElementById('login-target-role');
    const adminRegCta = document.getElementById('admin-register-cta');
    const doctorRegCta = document.getElementById('doctor-register-cta');

    if (targetRole === 'ADMIN') {
      title.textContent = 'Admin / Reception Authentication';
      badge.textContent = 'ADMIN CREDENTIALS REQUIRED';
      badge.className = 'badge badge-priority';
      if (adminRegCta) adminRegCta.style.display = 'block';
      if (doctorRegCta) doctorRegCta.style.display = 'none';
    } else {
      title.textContent = 'Doctor Consultation Login';
      badge.textContent = 'DOCTOR CREDENTIALS REQUIRED';
      badge.className = 'badge badge-emergency';
      if (adminRegCta) adminRegCta.style.display = 'none';
      if (doctorRegCta) doctorRegCta.style.display = 'block';
    }

    document.getElementById('login-username').value = prefillUsername || '';
    document.getElementById('login-password').value = '';
    modal.classList.add('active');
  },

  openDoctorRegistrationPage() {
    const modal = document.getElementById('login-modal');
    if (modal) modal.classList.remove('active');
    this.pendingRole = null;
    this.switchRole('doctor-register');
  },

  openAdminRegistrationPage() {
    const modal = document.getElementById('login-modal');
    if (modal) modal.classList.remove('active');
    this.pendingRole = null;
    this.switchRole('admin-register');
  },

  setupAuthModal() {
    const modal = document.getElementById('login-modal');
    const btnClose = document.getElementById('btn-close-login');
    const form = document.getElementById('staff-login-form');

    if (btnClose) {
      btnClose.onclick = () => {
        this.pendingRole = null;
        modal.classList.remove('active');
        this.switchRole(this.currentRole);
      };
    }

    if (form) {
      form.onsubmit = async (e) => {
        e.preventDefault();
        const username = document.getElementById('login-username').value.trim();
        const password = document.getElementById('login-password').value;
        const requiredRole = this.pendingRole ? this.pendingRole.toUpperCase() : null;

        try {
          const res = await API.login(username, password, requiredRole);
          if (res.success && res.user && res.token) {
            this.currentUser = res.user;
            this.authToken = res.token;
            sessionStorage.setItem('medikiosk_staff_user', JSON.stringify(res.user));
            sessionStorage.setItem('medikiosk_auth_token', res.token);
            this.updateAuthUserPill();
            modal.classList.remove('active');
            this.toast(`Authenticated successfully as ${res.user.full_name}`, 'success');

            const next = this.pendingRole || 'kiosk';
            this.pendingRole = null;
            this.switchRole(next);
          }
        } catch (err) {
          this.toast(err.message || 'Login failed. Invalid credentials.', 'error');
        }
      };
    }
  },

  setupDoctorRegistration() {
    const ageInput = document.getElementById('doc-reg-age');
    if (ageInput) {
      ageInput.oninput = () => {
        ageInput.value = ageInput.value.replace(/\D/g, '').slice(0, 2);
      };
    }

    const phoneInput = document.getElementById('doc-reg-phone');
    if (phoneInput) {
      phoneInput.oninput = () => {
        phoneInput.value = phoneInput.value.replace(/\D/g, '').slice(0, 10);
      };
    }

    const form = document.getElementById('doctor-register-form');
    if (form) {
      form.onsubmit = async (e) => {
        e.preventDefault();
        const fullName = document.getElementById('doc-reg-name').value.trim();
        const ageRaw = document.getElementById('doc-reg-age').value.trim();
        const age = parseInt(ageRaw, 10);
        const phone = document.getElementById('doc-reg-phone').value.trim();
        const dept = document.getElementById('doc-reg-dept').value;
        const degree = document.getElementById('doc-reg-degree').value.trim();
        const certInput = document.getElementById('doc-reg-certificate');
        const certFile = certInput && certInput.files ? certInput.files[0] : null;
        const username = document.getElementById('doc-reg-username').value.trim();
        const password = document.getElementById('doc-reg-password').value;
        const confirmPassword = document.getElementById('doc-reg-confirm-password').value;

        if (!fullName) {
          this.toast('Please enter doctor full name.', 'error');
          return;
        }
        if (!/^\d{2}$/.test(ageRaw) || isNaN(age) || age < 23 || age > 99) {
          this.toast('Doctor age must be between 23 and 99.', 'error');
          return;
        }
        if (!/^\d{10}$/.test(phone)) {
          this.toast('Phone number must be exactly 10 digits.', 'error');
          return;
        }
        if (!degree) {
          this.toast('Please enter your medical degree (e.g. MBBS, MD).', 'error');
          return;
        }
        if (!certFile) {
          this.toast('Please upload your medical registration certificate.', 'error');
          return;
        }
        if (!/^[A-Za-z0-9_.-]{3,32}$/.test(username)) {
          this.toast('Username must be 3-32 characters (letters, numbers, _, ., -).', 'error');
          return;
        }
        if (password.length < 6) {
          this.toast('Password must be at least 6 characters.', 'error');
          return;
        }
        if (password !== confirmPassword) {
          this.toast('Passwords do not match.', 'error');
          return;
        }

        const btnSubmit = document.getElementById('btn-doc-reg-submit');
        if (btnSubmit) {
          btnSubmit.disabled = true;
          btnSubmit.textContent = 'Registering Doctor...';
        }

        const formData = new FormData();
        formData.append('full_name', fullName);
        formData.append('age', String(age));
        formData.append('phone_number', phone);
        formData.append('department', dept);
        formData.append('degree', degree);
        formData.append('certificate', certFile);
        formData.append('username', username);
        formData.append('password', password);

        try {
          const res = await API.registerDoctor(formData);
          if (res.success && res.user) {
            form.reset();
            this.toast(`Doctor account created for ${res.user.full_name}. Please sign in.`, 'success');
            this.switchRole('kiosk');
            this.openLoginModal('DOCTOR', res.user.username);
          }
        } catch (err) {
          this.toast(err.message || 'Doctor registration failed.', 'error');
        } finally {
          if (btnSubmit) {
            btnSubmit.disabled = false;
            btnSubmit.textContent = 'Register Doctor Account →';
          }
        }
      };
    }
  },

  setupAdminRegistration() {
    const ageInput = document.getElementById('adm-reg-age');
    if (ageInput) {
      ageInput.oninput = () => {
        ageInput.value = ageInput.value.replace(/\D/g, '').slice(0, 2);
      };
    }

    const phoneInput = document.getElementById('adm-reg-phone');
    if (phoneInput) {
      phoneInput.oninput = () => {
        phoneInput.value = phoneInput.value.replace(/\D/g, '').slice(0, 10);
      };
    }

    const form = document.getElementById('admin-register-form');
    if (form) {
      form.onsubmit = async (e) => {
        e.preventDefault();
        const fullName = document.getElementById('adm-reg-name').value.trim();
        const ageRaw = document.getElementById('adm-reg-age').value.trim();
        const age = parseInt(ageRaw, 10);
        const phone = document.getElementById('adm-reg-phone').value.trim();
        const room = document.getElementById('adm-reg-room').value.trim() || 'Reception Desk';
        const certInput = document.getElementById('adm-reg-certificate');
        const certFile = certInput && certInput.files ? certInput.files[0] : null;
        const username = document.getElementById('adm-reg-username').value.trim();
        const password = document.getElementById('adm-reg-password').value;
        const confirmPassword = document.getElementById('adm-reg-confirm-password').value;

        if (!fullName) {
          this.toast('Please enter full name.', 'error');
          return;
        }
        if (!/^\d{2}$/.test(ageRaw) || isNaN(age) || age < 18 || age > 99) {
          this.toast('Age must be between 18 and 99.', 'error');
          return;
        }
        if (!/^\d{10}$/.test(phone)) {
          this.toast('Phone number must be exactly 10 digits.', 'error');
          return;
        }
        if (!certFile) {
          this.toast('Please upload your ID / verification document.', 'error');
          return;
        }
        if (!/^[A-Za-z0-9_.-]{3,32}$/.test(username)) {
          this.toast('Username must be 3-32 characters (letters, numbers, _, ., -).', 'error');
          return;
        }
        if (password.length < 6) {
          this.toast('Password must be at least 6 characters.', 'error');
          return;
        }
        if (password !== confirmPassword) {
          this.toast('Passwords do not match.', 'error');
          return;
        }

        const btnSubmit = document.getElementById('btn-adm-reg-submit');
        if (btnSubmit) {
          btnSubmit.disabled = true;
          btnSubmit.textContent = 'Registering Admin...';
        }

        const formData = new FormData();
        formData.append('full_name', fullName);
        formData.append('age', String(age));
        formData.append('phone_number', phone);
        formData.append('room_number', room);
        formData.append('certificate', certFile);
        formData.append('username', username);
        formData.append('password', password);

        try {
          const res = await API.registerAdmin(formData);
          if (res.success && res.user) {
            form.reset();
            this.toast(`Reception Admin account created for ${res.user.full_name}. Please sign in.`, 'success');
            this.switchRole('kiosk');
            this.openLoginModal('ADMIN', res.user.username);
          }
        } catch (err) {
          this.toast(err.message || 'Reception Admin registration failed.', 'error');
        } finally {
          if (btnSubmit) {
            btnSubmit.disabled = false;
            btnSubmit.textContent = 'Register Reception Account →';
          }
        }
      };
    }
  },

  logout() {
    this.currentUser = null;
    this.authToken = null;
    sessionStorage.removeItem('medikiosk_staff_user');
    sessionStorage.removeItem('medikiosk_auth_token');
    this.updateAuthUserPill();
    this.toast('Signed out from staff session', 'info');
    this.switchRole('kiosk');
  },

  async quickLogin(username, password, requiredRole) {
    try {
      const res = await API.login(username, password, requiredRole);
      if (res.success && res.user && res.token) {
        this.currentUser = res.user;
        this.authToken = res.token;
        sessionStorage.setItem('medikiosk_staff_user', JSON.stringify(res.user));
        sessionStorage.setItem('medikiosk_auth_token', res.token);
        this.updateAuthUserPill();
        const modal = document.getElementById('login-modal');
        if (modal) modal.classList.remove('active');
        this.toast(`Authenticated as ${res.user.full_name}`, 'success');

        const next = requiredRole ? requiredRole.toLowerCase() : (this.pendingRole || 'admin');
        this.pendingRole = null;
        this.switchRole(next);
      }
    } catch (err) {
      this.toast(err.message || 'Quick login failed', 'error');
    }
  },

  switchRole(role) {
    this.currentRole = role;

    // Update active tab button
    const tabRole = role === 'doctor-register' ? 'doctor' : (role === 'admin-register' ? 'admin' : role);
    document.querySelectorAll('.role-tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-role') === tabRole);
    });

    // Update portal views
    document.querySelectorAll('.portal-view').forEach(view => {
      view.classList.remove('active');
    });

    const targetView = document.getElementById(`view-${role}`);
    if (targetView) targetView.classList.add('active');

    // Initialize controller for that role
    if (role === 'kiosk') {
      if (typeof KioskController !== 'undefined') KioskController.init('SELF_KIOSK');
    } else if (role === 'assisted') {
      if (typeof StaffAssistedController !== 'undefined') {
        StaffAssistedController.init();
      }
    } else if (role === 'admin') {
      if (typeof AdminController !== 'undefined') {
        AdminController.init();
      }
    } else if (role === 'doctor') {
      if (typeof DoctorController !== 'undefined') {
        DoctorController.init();
      }
    }
  },

  setupSettingsModal() {
    const btnOpenSettings = document.getElementById('btn-open-settings');
    const modalSettings = document.getElementById('settings-modal');
    const btnCloseSettings = document.getElementById('btn-close-settings');
    const btnSaveKey = document.getElementById('btn-save-gemini-key');

    if (btnOpenSettings && modalSettings) {
      btnOpenSettings.onclick = () => {
        this.loadSystemStatus();
        modalSettings.classList.add('active');
      };
    }

    if (btnCloseSettings && modalSettings) {
      btnCloseSettings.onclick = () => {
        modalSettings.classList.remove('active');
      };
    }

    if (btnSaveKey) {
      btnSaveKey.onclick = async () => {
        const key = document.getElementById('settings-gemini-key').value.trim();
        try {
          const res = await API.setGeminiKey(key);
          this.toast(`AI Engine updated: ${res.mode}`, 'success');
          this.loadSystemStatus();
        } catch (err) {
          this.toast(err.message, 'error');
        }
      };
    }

    // Language Toggle (English, Hindi, Marathi)
    const langSelect = document.getElementById('global-lang-select');
    if (langSelect) {
      langSelect.onchange = (e) => {
        const lang = e.target.value;
        KioskController.setLanguage(lang);
        if (typeof StaffAssistedController !== 'undefined') {
          StaffAssistedController.setLanguage(lang);
        }
        const langNames = { en: 'English', hi: 'Hindi (हिन्दी)', mr: 'Marathi (मराठी)' };
        this.toast(`Language: ${langNames[lang] || lang}`, 'success');
      };
    }
  },

  async loadSystemStatus() {
    try {
      const status = await API.getStatus();
      const elAiMode = document.getElementById('status-ai-mode');
      const elOcrMode = document.getElementById('status-ocr-mode');
      const elPatients = document.getElementById('status-total-patients');
      const elEncounters = document.getElementById('status-total-encounters');

      if (elAiMode) elAiMode.textContent = status.ai_engine_mode;
      if (elOcrMode) elOcrMode.textContent = `${status.tesseract_ocr} (Tesseract)`;
      if (elPatients) elPatients.textContent = status.total_patients;
      if (elEncounters) elEncounters.textContent = status.total_encounters;
    } catch (e) {
      console.warn('Status check warning:', e);
    }
  },

  toast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;

    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 250);
    }, 3500);
  }
};

window.App = App;

// Start application when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  App.init();
});
