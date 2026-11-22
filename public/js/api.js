/**
 * Online Examination Management System - Client API Service
 * Handles REST API calls, JWT token persistence, modal helpers & toasts
 */

const API = {
  BASE_URL: '/api',

  // JWT Token Management
  getToken() {
    return localStorage.getItem('exam_jwt_token');
  },

  setToken(token) {
    localStorage.setItem('exam_jwt_token', token);
  },

  removeToken() {
    localStorage.removeItem('exam_jwt_token');
    localStorage.removeItem('exam_user');
  },

  getUser() {
    try {
      const u = localStorage.getItem('exam_user');
      return u ? JSON.parse(u) : null;
    } catch (e) {
      return null;
    }
  },

  setUser(user) {
    localStorage.setItem('exam_user', JSON.stringify(user));
  },

  logout() {
    this.removeToken();
    window.location.href = '/index.html';
  },

  // Generic HTTP Request with JWT Authorization
  async request(endpoint, options = {}) {
    const url = `${this.BASE_URL}${endpoint}`;
    const token = this.getToken();

    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      ...(options.headers || {})
    };

    try {
      const response = await fetch(url, { ...options, headers });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        // If unauthorized or token expired, redirect to login
        if (response.status === 401 && !url.includes('/auth/login') && !url.includes('/auth/register')) {
          this.removeToken();
          this.showToast('Session expired. Please log in again.', 'warning');
          setTimeout(() => {
            window.location.href = '/index.html';
          }, 1200);
        }
        throw new Error(data.message || `Request failed with status ${response.status}`);
      }

      return data;
    } catch (error) {
      console.error(`API Error [${endpoint}]:`, error);
      throw error;
    }
  },

  // HTTP Helper Methods
  get(endpoint) {
    return this.request(endpoint, { method: 'GET' });
  },

  post(endpoint, body) {
    return this.request(endpoint, {
      method: 'POST',
      body: JSON.stringify(body)
    });
  },

  put(endpoint, body) {
    return this.request(endpoint, {
      method: 'PUT',
      body: JSON.stringify(body)
    });
  },

  patch(endpoint, body = {}) {
    return this.request(endpoint, {
      method: 'PATCH',
      body: JSON.stringify(body)
    });
  },

  delete(endpoint) {
    return this.request(endpoint, { method: 'DELETE' });
  },

  // Toast Notifications
  showToast(message, type = 'info') {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      container.className = 'toast-container';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    let icon = 'ℹ️';
    if (type === 'success') icon = '✅';
    if (type === 'error') icon = '❌';
    if (type === 'warning') icon = '⚠️';

    toast.innerHTML = `<span>${icon}</span> <span>${message}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(100%)';
      toast.style.transition = 'all 0.3s ease-out';
      setTimeout(() => toast.remove(), 300);
    }, 3800);
  },

  // Modal Dialog Utilities
  openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) modal.classList.add('active');
  },

  closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) modal.classList.remove('active');
  },

  // Format timestamp helper
  formatDate(dateString) {
    if (!dateString) return '-';
    const date = new Date(dateString);
    return date.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }
};

// Global check for user session in topbar
document.addEventListener('DOMContentLoaded', () => {
  const user = API.getUser();
  const userNavSection = document.getElementById('nav-user-section');
  if (userNavSection && user) {
    const roleClass = (user.role === 'admin' || user.role === 'instructor') ? 'admin' : 'student';
    const roleLabel = (user.role === 'admin' || user.role === 'instructor') ? 'Instructor' : 'Student';
    userNavSection.innerHTML = `
      <div class="user-badge">
        <span>👤 <strong>${user.name}</strong></span>
        <span class="user-role-pill ${roleClass}">${roleLabel}</span>
      </div>
      ${(user.role === 'admin' || user.role === 'instructor') 
        ? '<a href="/admin.html" class="btn btn-secondary btn-sm">Instructor Portal</a>' 
        : '<a href="/dashboard.html" class="btn btn-secondary btn-sm">My Exams</a>'}
      <button onclick="API.logout()" class="btn btn-outline btn-sm">Logout</button>
    `;
  }
});
