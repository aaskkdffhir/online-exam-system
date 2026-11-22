/**
 * Authentication Module (Login & Registration)
 */

let currentAuthMode = 'login'; // 'login' or 'register'

function setAuthMode(mode) {
  currentAuthMode = mode;
  const loginTab = document.getElementById('tab-login');
  const registerTab = document.getElementById('tab-register');
  const registerFields = document.getElementById('register-fields');
  const submitBtn = document.getElementById('auth-submit-btn');
  const authTitle = document.getElementById('auth-card-title');

  if (mode === 'login') {
    loginTab.classList.add('active');
    registerTab.classList.remove('active');
    registerFields.style.display = 'none';
    submitBtn.textContent = 'Sign In to Portal';
    authTitle.textContent = 'Welcome Back';
  } else {
    loginTab.classList.remove('active');
    registerTab.classList.add('active');
    registerFields.style.display = 'block';
    submitBtn.textContent = 'Create Account';
    authTitle.textContent = 'Register for Examination';
  }
}

// Quick fill credentials for seamless review
function quickFill(role) {
  setAuthMode('login');
  const emailInput = document.getElementById('auth-email');
  const passwordInput = document.getElementById('auth-password');

  if (role === 'admin') {
    emailInput.value = 'admin@exam.com';
    passwordInput.value = 'admin123';
    API.showToast('Instructor credentials filled. Click Sign In!', 'info');
  } else {
    emailInput.value = 'student@exam.com';
    passwordInput.value = 'student123';
    API.showToast('Student credentials filled. Click Sign In!', 'info');
  }
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const submitBtn = document.getElementById('auth-submit-btn');
  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;

  submitBtn.disabled = true;
  submitBtn.textContent = 'Authenticating...';

  try {
    if (currentAuthMode === 'login') {
      const data = await API.post('/auth/login', { email, password });
      API.setToken(data.token);
      API.setUser(data.user);
      API.showToast('Login successful! Redirecting...', 'success');

      setTimeout(() => {
        if (data.user.role === 'admin' || data.user.role === 'instructor') {
          window.location.href = '/admin.html';
        } else {
          window.location.href = '/dashboard.html';
        }
      }, 700);
    } else {
      const name = document.getElementById('auth-name').value.trim();
      const role = document.getElementById('auth-role').value;

      const data = await API.post('/auth/register', { name, email, password, role });
      API.setToken(data.token);
      API.setUser(data.user);
      API.showToast('Registration successful! Welcome.', 'success');

      setTimeout(() => {
        if (data.user.role === 'admin' || data.user.role === 'instructor') {
          window.location.href = '/admin.html';
        } else {
          window.location.href = '/dashboard.html';
        }
      }, 700);
    }
  } catch (error) {
    API.showToast(error.message, 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = currentAuthMode === 'login' ? 'Sign In to Portal' : 'Create Account';
  }
}

// Check if user is already signed in on index page
document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('auth-form');
  if (form) {
    form.addEventListener('submit', handleAuthSubmit);
  }

  const user = API.getUser();
  const token = API.getToken();
  if (user && token && window.location.pathname.endsWith('index.html') || window.location.pathname === '/') {
    // If logged in, update hero button to go to their portal
    const heroAction = document.getElementById('hero-cta-btn');
    if (heroAction) {
      const isInstructor = user.role === 'admin' || user.role === 'instructor';
      heroAction.href = isInstructor ? '/admin.html' : '/dashboard.html';
      heroAction.textContent = isInstructor ? 'Go to Instructor Portal →' : 'Go to Student Dashboard →';
    }
  }
});
