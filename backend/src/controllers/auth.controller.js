const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { hashPassword, verifyPassword } = require('../utils/password');
const { signToken } = require('../middleware/auth.middleware');

// Short-lived in-memory store for single-use OAuth login tickets (60s TTL)
const oauthTickets = new Map();

function pruneExpiredMap(map) {
  const now = Date.now();
  for (const [k, v] of map.entries()) {
    if (v.expiresAt <= now) map.delete(k);
  }
}

function createSignedOAuthState() {
  return jwt.sign(
    { purpose: 'google_oauth_state', nonce: crypto.randomBytes(12).toString('hex') },
    process.env.JWT_SECRET,
    { expiresIn: '10m' }
  );
}

function verifySignedOAuthState(stateToken) {
  try {
    const decoded = jwt.verify(String(stateToken), process.env.JWT_SECRET);
    return decoded && decoded.purpose === 'google_oauth_state';
  } catch {
    return false;
  }
}

function getGoogleRedirectUri(req) {
  if (process.env.GOOGLE_REDIRECT_URI && process.env.GOOGLE_REDIRECT_URI.trim()) {
    return process.env.GOOGLE_REDIRECT_URI.trim();
  }
  const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
  const host = req.get('host') || `localhost:${process.env.PORT || 4000}`;
  return `${proto}://${host}/api/auth/google/callback`;
}

async function generateUniqueUsername(conn, email, sub) {
  const rawBase = String(email || '').split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '');
  const base = (rawBase || 'google_user').slice(0, 48);
  let candidate = base;

  for (let i = 0; i < 10; i += 1) {
    const [rows] = await conn.execute('SELECT 1 FROM users WHERE username = ? LIMIT 1', [candidate]);
    if (rows.length === 0) return candidate;
    candidate = `${base}_${crypto.randomBytes(3).toString('hex').slice(0, 5)}`;
  }

  return `g_${crypto.createHash('sha256').update(sub).digest('hex').slice(0, 16)}`;
}

/**
 * POST /api/auth/register
 * Public registration always assigns the least-privileged role ('sales')
 * to prevent unauthenticated privilege escalation to 'admin'.
 * Admin accounts must be created via POST /api/users (admin-only) or seed.
 */
async function register(req, res, next) {
  try {
    const { username, password, full_name } = req.body || {};
    const role = 'sales';

    if (!username || !password || !full_name) {
      return res.status(400).json({
        success: false,
        message: 'กรุณากรอก username, password และ full_name',
      });
    }

    if (String(password).length < 6) {
      return res.status(400).json({
        success: false,
        message: 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร',
      });
    }

    const passwordHash = await hashPassword(String(password));

    const [result] = await pool.execute(
      'INSERT INTO users (username, password_hash, role, full_name) VALUES (?, ?, ?, ?)',
      [String(username).trim(), passwordHash, role, String(full_name).trim()]
    );

    const user = {
      id: result.insertId,
      userId: result.insertId,
      username: String(username).trim(),
      role,
      full_name: String(full_name).trim(),
    };

    const token = signToken(user);

    return res.status(201).json({
      success: true,
      message: 'สมัครสมาชิกสำเร็จ',
      token,
      user,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/auth/login
 * Verify username + Argon2id password hash and issue JWT { userId, role }.
 */
async function login(req, res, next) {
  try {
    const { username, password } = req.body || {};

    if (!username || !password) {
      return res.status(400).json({
        success: false,
        message: 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน',
      });
    }

    const [rows] = await pool.execute(
      'SELECT id, username, password_hash, role, full_name, created_at FROM users WHERE username = ? LIMIT 1',
      [String(username).trim()]
    );

    if (rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง',
      });
    }

    const user = rows[0];
    if (!user.password_hash) {
      return res.status(401).json({
        success: false,
        message: 'บัญชีนี้ลงทะเบียนผ่าน Google กรุณาเข้าสู่ระบบด้วยปุ่ม Google',
      });
    }
    const isValid = await verifyPassword(user.password_hash, String(password));

    if (!isValid) {
      return res.status(401).json({
        success: false,
        message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง',
      });
    }

    const token = signToken(user);

    return res.json({
      success: true,
      message: 'เข้าสู่ระบบสำเร็จ',
      token,
      user: {
        id: user.id,
        userId: user.id,
        username: user.username,
        role: user.role,
        full_name: user.full_name,
        created_at: user.created_at,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/auth/me
 * Return profile of currently authenticated user.
 */
async function me(req, res, next) {
  try {
    const [rows] = await pool.execute(
      'SELECT id, username, role, full_name, created_at FROM users WHERE id = ? LIMIT 1',
      [req.user.userId]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'ไม่พบข้อมูลผู้ใช้งาน',
      });
    }

    return res.json({
      success: true,
      user: {
        ...rows[0],
        userId: rows[0].id,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/auth/google
 * Redirect user to Google OAuth 2.0 consent screen.
 */
function googleRedirect(req, res) {
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();

  if (!clientId || !clientSecret) {
    return res.redirect(
      `/login.html?oauth_error=${encodeURIComponent('ยังไม่ได้ตั้งค่า GOOGLE_CLIENT_ID และ GOOGLE_CLIENT_SECRET ใน backend/.env')}`
    );
  }

  const state = createSignedOAuthState();

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getGoogleRedirectUri(req),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });

  return res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
}

/**
 * GET /api/auth/google/callback
 * Exchange authorization code with Google, upsert user + OAuth link, issue one-time ticket.
 */
async function googleCallback(req, res) {
  const { code, state, error } = req.query || {};

  if (error) {
    return res.redirect(`/login.html?oauth_error=${encodeURIComponent(`ยกเลิกการเข้าสู่ระบบด้วย Google (${error})`)}`);
  }

  if (!code || !state || !verifySignedOAuthState(state)) {
    return res.redirect(`/login.html?oauth_error=${encodeURIComponent('รหัสตรวจสอบความปลอดภัย (OAuth State) ไม่ถูกต้องหรือหมดอายุ กรุณาลองใหม่')}`);
  }

  try {
    const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
    const redirectUri = getGoogleRedirectUri(req);

    // 1) Exchange code for access_token
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: String(code),
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    const tokenJson = await tokenRes.json();
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(tokenJson.error_description || tokenJson.error || 'แลก Access Token กับ Google ไม่สำเร็จ');
    }

    // 2) Fetch user profile
    const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const profile = await profileRes.json();
    if (!profileRes.ok || !profile.sub) {
      throw new Error('ไม่สามารถดึงข้อมูลโปรไฟล์จาก Google ได้');
    }

    const googleSub = String(profile.sub).trim();
    const email = String(profile.email || '').trim().toLowerCase();
    const emailVerified = Boolean(profile.email_verified);
    const fullName = String(profile.name || email || 'Google User').trim().slice(0, 120);
    const avatarUrl = String(profile.picture || '').trim() || null;

    // 3) Upsert user & user_oauth_accounts inside a MySQL transaction
    const conn = await pool.getConnection();
    let user;
    try {
      await conn.beginTransaction();

      const [linkedRows] = await conn.execute(
        `SELECT u.id, u.username, u.role, u.full_name, u.email, u.created_at
         FROM user_oauth_accounts oa
         INNER JOIN users u ON u.id = oa.user_id
         WHERE oa.provider = 'google' AND oa.provider_user_id = ?
         LIMIT 1`,
        [googleSub]
      );

      if (linkedRows.length > 0) {
        user = linkedRows[0];
        await conn.execute(
          `UPDATE user_oauth_accounts
           SET provider_email = ?, avatar_url = ?
           WHERE provider = 'google' AND provider_user_id = ?`,
          [email || null, avatarUrl, googleSub]
        );
      } else {
        if (email && emailVerified) {
          const [emailRows] = await conn.execute(
            'SELECT id, username, role, full_name, email, created_at FROM users WHERE email = ? LIMIT 1',
            [email]
          );
          if (emailRows.length > 0) {
            user = emailRows[0];
          }
        }

        if (!user) {
          const username = await generateUniqueUsername(conn, email, googleSub);
          const [insRes] = await conn.execute(
            "INSERT INTO users (username, password_hash, role, full_name, email) VALUES (?, NULL, 'sales', ?, ?)",
            [username, fullName, email || null]
          );
          user = {
            id: insRes.insertId,
            username,
            role: 'sales',
            full_name: fullName,
            email: email || null,
            created_at: new Date().toISOString(),
          };
        }

        await conn.execute(
          `INSERT INTO user_oauth_accounts (user_id, provider, provider_user_id, provider_email, avatar_url)
           VALUES (?, 'google', ?, ?, ?)`,
          [user.id, googleSub, email || null, avatarUrl]
        );
      }

      await conn.commit();
    } catch (dbErr) {
      await conn.rollback();
      throw dbErr;
    } finally {
      conn.release();
    }

    const token = signToken(user);
    pruneExpiredMap(oauthTickets);
    const ticket = crypto.randomBytes(24).toString('hex');
    oauthTickets.set(ticket, {
      expiresAt: Date.now() + 60 * 1000,
      token,
      user: {
        id: user.id,
        userId: user.id,
        username: user.username,
        role: user.role,
        full_name: user.full_name,
        email: user.email || null,
        avatar_url: avatarUrl,
        created_at: user.created_at,
      },
    });

    return res.redirect(`/login.html?oauth_ticket=${encodeURIComponent(ticket)}`);
  } catch (err) {
    return res.redirect(`/login.html?oauth_error=${encodeURIComponent(err.message || 'เข้าสู่ระบบด้วย Google ไม่สำเร็จ')}`);
  }
}

/**
 * GET /api/auth/google/exchange?ticket=...
 * Exchange one-time ticket for JWT + user payload.
 */
function googleExchange(req, res) {
  pruneExpiredMap(oauthTickets);
  const ticket = String(req.query.ticket || '').trim();
  const payload = oauthTickets.get(ticket);

  if (!ticket || !payload) {
    return res.status(401).json({
      success: false,
      message: 'รหัสเข้าสู่ระบบ Google หมดอายุหรือไม่ถูกต้อง กรุณาลองใหม่',
    });
  }

  oauthTickets.delete(ticket);
  return res.json({
    success: true,
    message: 'เข้าสู่ระบบด้วย Google สำเร็จ',
    token: payload.token,
    user: payload.user,
  });
}

module.exports = {
  register,
  login,
  me,
  googleRedirect,
  googleCallback,
  googleExchange,
};
