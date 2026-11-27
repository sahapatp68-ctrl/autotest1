// ============================================================================
// CAMPP PHP 8.5 API Client (Relative URLs — works in any Caddy subfolder/vhost)
// ============================================================================

const TOKEN_KEY = 'campp_autoparts_jwt';
const USER_KEY  = 'campp_autoparts_user';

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

async function apiRequest(relativeEndpoint, options = {}) {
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
    response = await fetch(`api/${relativeEndpoint}`, {
      ...options,
      headers,
    });
  } catch {
    throw new Error('ไม่สามารถเชื่อมต่อกับ PHP API บน CAMPP ได้ (ตรวจสอบว่าเปิด Caddy และ PHP-FPM แล้ว)');
  }

  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }

  if (
    response.status === 401 &&
    !relativeEndpoint.startsWith('auth.php?action=login') &&
    !relativeEndpoint.startsWith('google_oauth.php?action=exchange')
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

window.CamppApi = {
  getToken,
  getCurrentUser,
  saveSession,
  clearSession,
  request: apiRequest,
};
