// ============================================================================
// API Client Wrapper with JWT Bearer Token & Auto Base URL Detection
// ============================================================================

const API_BASE = (() => {
  // If served directly from Express backend (default port 4000 or custom), use same origin
  if (window.location.port === '4000' || window.location.protocol === 'https:') {
    return `${window.location.origin}/api`;
  }
  // Fallback when opened via VS Code Live Server (e.g. :5500) or file://
  return 'http://localhost:4000/api';
})();

const TOKEN_KEY = 'smart_autoparts_jwt';
const USER_KEY = 'smart_autoparts_user';

function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

function getCurrentUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveSession(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

async function apiRequest(endpoint, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
    });
  } catch {
    throw new Error('ไม่สามารถเชื่อมต่อกับเซิร์ฟเวอร์ Backend ได้ (ตรวจสอบว่ารัน Express ที่พอร์ต 4000 แล้ว)');
  }

  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }

  if (
    response.status === 401 &&
    !endpoint.startsWith('/auth/login') &&
    !endpoint.startsWith('/auth/google/exchange')
  ) {
    clearSession();
    window.location.href = 'login.html';
    throw new Error(data.message || 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
  }

  if (!response.ok) {
    throw new Error(data.message || `เกิดข้อผิดพลาด (HTTP ${response.status})`);
  }

  return data;
}

window.ApiClient = {
  API_BASE,
  getToken,
  getCurrentUser,
  saveSession,
  clearSession,
  request: apiRequest,
};
