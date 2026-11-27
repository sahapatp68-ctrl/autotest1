<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../lib/auth_middleware.php';

if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

$config = require __DIR__ . '/../config/config.php';
$google = $config['google_oauth'] ?? [];
$action = strtolower((string) ($_GET['action'] ?? 'redirect'));

/**
 * Derive current callback URL automatically if GOOGLE_REDIRECT_URI is not configured.
 */
function resolveGoogleRedirectUri(array $googleConfig): string
{
    $configured = trim((string) ($googleConfig['redirect_uri'] ?? ''));
    if ($configured !== '') {
        return $configured;
    }

    $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || ((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    $scheme = $isHttps ? 'https' : 'http';
    $host   = $_SERVER['HTTP_HOST'] ?? 'localhost';
    $script = $_SERVER['SCRIPT_NAME'] ?? '/api/google_oauth.php';

    return "{$scheme}://{$host}{$script}?action=callback";
}

function redirectToLoginWithError(string $message): never
{
    $url = '../login.html?oauth_error=' . rawurlencode($message);
    header("Location: {$url}");
    exit;
}

/**
 * Execute an HTTP request via cURL and return decoded JSON array.
 *
 * @param array<string, mixed> $postFields
 * @param list<string> $headers
 * @return array<string, mixed>
 */
function httpJsonRequest(string $url, array $postFields = [], array $headers = []): array
{
    if (!function_exists('curl_init')) {
        throw new RuntimeException('PHP cURL extension ยังไม่ถูกเปิดใช้งาน (ต้องเปิด extension=curl ใน php.ini)');
    }

    $ch = curl_init($url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_TIMEOUT, 15);
    curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);

    if ($postFields !== []) {
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_POSTFIELDS, http_build_query($postFields));
    }

    $raw = curl_exec($ch);
    $err = curl_error($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($raw === false) {
        throw new RuntimeException('ไม่สามารถติดต่อ Google OAuth server ได้: ' . $err);
    }

    $decoded = json_decode((string) $raw, true);
    if (!is_array($decoded) || $status >= 400) {
        $detail = is_array($decoded) ? (string) ($decoded['error_description'] ?? $decoded['error'] ?? '') : '';
        throw new RuntimeException('Google OAuth ล้มเหลว' . ($detail !== '' ? ": {$detail}" : " (HTTP {$status})"));
    }

    return $decoded;
}

/**
 * Generate a unique username from Google email/name.
 */
function generateUniqueUsername(PDO $pdo, string $email, string $sub): string
{
    $base = strtolower((string) strtok($email, '@'));
    $base = preg_replace('/[^a-z0-9._-]/', '', $base) ?: 'google_user';
    $base = substr($base, 0, 48);

    $candidate = $base;
    $stmt = $pdo->prepare('SELECT 1 FROM users WHERE username = :username LIMIT 1');

    for ($i = 0; $i < 10; $i++) {
        $stmt->execute(['username' => $candidate]);
        if (!$stmt->fetchColumn()) {
            return $candidate;
        }
        $candidate = $base . '_' . substr(bin2hex(random_bytes(3)), 0, 5);
    }

    return 'g_' . substr(hash('sha256', $sub), 0, 16);
}

// ----------------------------------------------------------------------------
// 1. GET api/google_oauth.php?action=redirect
// ----------------------------------------------------------------------------
if ($action === 'redirect') {
    $clientId     = trim((string) ($google['client_id'] ?? ''));
    $clientSecret = trim((string) ($google['client_secret'] ?? ''));

    if ($clientId === '' || $clientSecret === '') {
        redirectToLoginWithError('ยังไม่ได้ตั้งค่า GOOGLE_CLIENT_ID และ GOOGLE_CLIENT_SECRET ใน php-campp/config/config.php');
    }

    $state = bin2hex(random_bytes(16));
    $_SESSION['google_oauth_state'] = $state;

    $params = http_build_query([
        'client_id'     => $clientId,
        'redirect_uri'  => resolveGoogleRedirectUri($google),
        'response_type' => 'code',
        'scope'         => 'openid email profile',
        'state'         => $state,
        'prompt'        => 'select_account',
    ]);

    header('Location: https://accounts.google.com/o/oauth2/v2/auth?' . $params);
    exit;
}

// ----------------------------------------------------------------------------
// 2. GET api/google_oauth.php?action=callback
// ----------------------------------------------------------------------------
if ($action === 'callback') {
    $errorParam = trim((string) ($_GET['error'] ?? ''));
    if ($errorParam !== '') {
        redirectToLoginWithError('ยกเลิกการเข้าสู่ระบบด้วย Google (' . $errorParam . ')');
    }

    $code  = trim((string) ($_GET['code'] ?? ''));
    $state = trim((string) ($_GET['state'] ?? ''));
    $expectedState = (string) ($_SESSION['google_oauth_state'] ?? '');
    unset($_SESSION['google_oauth_state']);

    if ($code === '' || $state === '' || $expectedState === '' || !hash_equals($expectedState, $state)) {
        redirectToLoginWithError('รหัสตรวจสอบความปลอดภัย (OAuth State) ไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง');
    }

    try {
        $clientId     = trim((string) ($google['client_id'] ?? ''));
        $clientSecret = trim((string) ($google['client_secret'] ?? ''));
        $redirectUri  = resolveGoogleRedirectUri($google);

        // Exchange authorization code for access token
        $tokenResp = httpJsonRequest('https://oauth2.googleapis.com/token', [
            'code'          => $code,
            'client_id'     => $clientId,
            'client_secret' => $clientSecret,
            'redirect_uri'  => $redirectUri,
            'grant_type'    => 'authorization_code',
        ], ['Content-Type: application/x-www-form-urlencoded']);

        $accessToken = (string) ($tokenResp['access_token'] ?? '');
        if ($accessToken === '') {
            throw new RuntimeException('ไม่ได้รับ Access Token จาก Google');
        }

        // Fetch Google user profile
        $profile = httpJsonRequest(
            'https://openidconnect.googleapis.com/v1/userinfo',
            [],
            ['Authorization: Bearer ' . $accessToken]
        );

        $googleSub     = trim((string) ($profile['sub'] ?? ''));
        $email         = strtolower(trim((string) ($profile['email'] ?? '')));
        $emailVerified = (bool) ($profile['email_verified'] ?? false);
        $fullName      = trim((string) ($profile['name'] ?? ($email !== '' ? $email : 'Google User')));
        $avatarUrl     = trim((string) ($profile['picture'] ?? ''));

        if ($googleSub === '') {
            throw new RuntimeException('ไม่พบรหัสผู้ใช้ (sub) จากบัญชี Google');
        }

        $pdo = getDbConnection();
        $pdo->beginTransaction();

        try {
            // 1) Look up existing Google OAuth link
            $stmt = $pdo->prepare(
                "SELECT u.id, u.username, u.role, u.full_name, u.email, u.created_at
                 FROM user_oauth_accounts oa
                 INNER JOIN users u ON u.id = oa.user_id
                 WHERE oa.provider = 'google' AND oa.provider_user_id = :sub
                 LIMIT 1"
            );
            $stmt->execute(['sub' => $googleSub]);
            $user = $stmt->fetch();

            if ($user) {
                $upd = $pdo->prepare(
                    "UPDATE user_oauth_accounts
                     SET provider_email = :email, avatar_url = :avatar
                     WHERE provider = 'google' AND provider_user_id = :sub"
                );
                $upd->execute([
                    'email'  => $email !== '' ? $email : null,
                    'avatar' => $avatarUrl !== '' ? $avatarUrl : null,
                    'sub'    => $googleSub,
                ]);
            } else {
                // 2) If verified email matches an existing local user, link it
                if ($email !== '' && $emailVerified) {
                    $findEmail = $pdo->prepare(
                        'SELECT id, username, role, full_name, email, created_at FROM users WHERE email = :email LIMIT 1'
                    );
                    $findEmail->execute(['email' => $email]);
                    $user = $findEmail->fetch();
                }

                // 3) Otherwise create a new user with lowest privilege role ('sales')
                if (!$user) {
                    $username = generateUniqueUsername($pdo, $email, $googleSub);
                    $insUser = $pdo->prepare(
                        "INSERT INTO users (username, password_hash, role, full_name, email)
                         VALUES (:username, NULL, 'sales', :full_name, :email)"
                    );
                    $insUser->execute([
                        'username'  => $username,
                        'full_name' => mb_substr($fullName, 0, 120),
                        'email'     => $email !== '' ? $email : null,
                    ]);

                    $newUserId = (int) $pdo->lastInsertId();
                    $user = [
                        'id'         => $newUserId,
                        'username'   => $username,
                        'role'       => 'sales',
                        'full_name'  => mb_substr($fullName, 0, 120),
                        'email'      => $email !== '' ? $email : null,
                        'created_at' => date('Y-m-d H:i:s'),
                    ];
                }

                $insOAuth = $pdo->prepare(
                    "INSERT INTO user_oauth_accounts (user_id, provider, provider_user_id, provider_email, avatar_url)
                     VALUES (:user_id, 'google', :sub, :email, :avatar)"
                );
                $insOAuth->execute([
                    'user_id' => (int) $user['id'],
                    'sub'     => $googleSub,
                    'email'   => $email !== '' ? $email : null,
                    'avatar'  => $avatarUrl !== '' ? $avatarUrl : null,
                ]);
            }

            $pdo->commit();
        } catch (Throwable $dbErr) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $dbErr;
        }

        $jwt = jwtEncode([
            'userId'    => (int) $user['id'],
            'role'      => (string) $user['role'],
            'username'  => (string) $user['username'],
            'full_name' => (string) $user['full_name'],
        ], $config['jwt']['secret'], $config['jwt']['expires_in']);

        // Store one-time short-lived ticket in PHP session so JWT is never exposed in URL
        $ticket = bin2hex(random_bytes(24));
        $_SESSION['oauth_login_ticket'] = [
            'ticket'     => $ticket,
            'expires_at' => time() + 60,
            'token'      => $jwt,
            'user'       => [
                'id'         => (int) $user['id'],
                'userId'     => (int) $user['id'],
                'username'   => (string) $user['username'],
                'role'       => (string) $user['role'],
                'full_name'  => (string) $user['full_name'],
                'email'      => $user['email'] ?? null,
                'avatar_url' => $avatarUrl !== '' ? $avatarUrl : null,
                'created_at' => $user['created_at'] ?? null,
            ],
        ];

        header('Location: ../login.html?oauth_ticket=' . rawurlencode($ticket));
        exit;
    } catch (Throwable $e) {
        redirectToLoginWithError($e->getMessage());
    }
}

// ----------------------------------------------------------------------------
// 3. GET api/google_oauth.php?action=exchange&ticket=...
// ----------------------------------------------------------------------------
if ($action === 'exchange') {
    initApiHeaders();

    $ticket = trim((string) ($_GET['ticket'] ?? ''));
    $stored = $_SESSION['oauth_login_ticket'] ?? null;
    unset($_SESSION['oauth_login_ticket']);

    if (
        !is_array($stored)
        || $ticket === ''
        || !hash_equals((string) ($stored['ticket'] ?? ''), $ticket)
        || time() > (int) ($stored['expires_at'] ?? 0)
    ) {
        sendJson(['success' => false, 'message' => 'รหัสเข้าสู่ระบบ Google หมดอายุหรือไม่ถูกต้อง กรุณาลองใหม่'], 401);
    }

    sendJson([
        'success' => true,
        'message' => 'เข้าสู่ระบบด้วย Google สำเร็จ',
        'token'   => $stored['token'],
        'user'    => $stored['user'],
    ]);
}

initApiHeaders();
sendJson(['success' => false, 'message' => 'Unsupported action'], 400);
