// ============================================================================
// Login Controller -> POST api/auth.php?action=login
// ============================================================================

document.addEventListener('DOMContentLoaded', () => {
  if (CamppApi.getToken() && CamppApi.getCurrentUser()) {
    window.location.href = 'index.html';
    return;
  }

  const form          = document.getElementById('loginForm');
  const usernameInput = document.getElementById('username');
  const passwordInput = document.getElementById('password');
  const submitBtn     = document.getElementById('loginBtn');
  const errorBox      = document.getElementById('loginError');
  const errorText     = document.getElementById('loginErrorText');

  function showError(msg) {
    errorText.textContent = msg;
    errorBox.classList.remove('d-none');
  }

  function hideError() {
    errorBox.classList.add('d-none');
  }

  // Handle Google OAuth callback (?oauth_ticket=... or ?oauth_error=...)
  const query = new URLSearchParams(window.location.search);
  const oauthError = query.get('oauth_error');
  const oauthTicket = query.get('oauth_ticket');

  if (oauthError) {
    showError(oauthError);
    window.history.replaceState({}, document.title, window.location.pathname);
  } else if (oauthTicket) {
    window.history.replaceState({}, document.title, window.location.pathname);
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i> กำลังเข้าสู่ระบบด้วย Google...';

    CamppApi.request(`google_oauth.php?action=exchange&ticket=${encodeURIComponent(oauthTicket)}`, {
      method: 'GET',
    })
      .then((res) => {
        CamppApi.saveSession(res.token, res.user);
        window.location.href = 'index.html';
      })
      .catch((err) => {
        showError(err.message || 'เข้าสู่ระบบด้วย Google ไม่สำเร็จ');
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="fa-solid fa-right-to-bracket me-1"></i> เข้าสู่ระบบ';
      });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError();

    const username = usernameInput.value.trim();
    const password = passwordInput.value;

    if (!username || !password) {
      showError('กรุณากรอกชื่อผู้ใช้และรหัสผ่าน');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i> กำลังตรวจสอบสิทธิ์...';

    try {
      const res = await CamppApi.request('auth.php?action=login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });

      CamppApi.saveSession(res.token, res.user);
      window.location.href = 'index.html';
    } catch (err) {
      showError(err.message || 'เข้าสู่ระบบไม่สำเร็จ');
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="fa-solid fa-right-to-bracket me-1"></i> เข้าสู่ระบบ';
    }
  });
});
