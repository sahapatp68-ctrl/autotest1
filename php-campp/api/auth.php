<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../lib/auth_middleware.php';

initApiHeaders();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = strtolower((string) ($_GET['action'] ?? ($method === 'GET' ? 'me' : 'login')));
$config = require __DIR__ . '/../config/config.php';

try {
    $pdo = getDbConnection();

    // ------------------------------------------------------------------------
    // POST api/auth.php?action=login
    // ------------------------------------------------------------------------
    if ($method === 'POST' && $action === 'login') {
        $body     = getJsonBody();
        $username = trim((string) ($body['username'] ?? ''));
        $password = (string) ($body['password'] ?? '');

        if ($username === '' || $password === '') {
            sendJson(['success' => false, 'message' => 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน'], 400);
        }

        $stmt = $pdo->prepare(
            'SELECT id, username, password_hash, role, full_name, created_at FROM users WHERE username = :username LIMIT 1'
        );
        $stmt->execute(['username' => $username]);
        $user = $stmt->fetch();

        if (!$user || empty($user['password_hash']) || !password_verify($password, (string) $user['password_hash'])) {
            sendJson(['success' => false, 'message' => 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'], 401);
        }

        $token = jwtEncode([
            'userId'    => (int) $user['id'],
            'role'      => (string) $user['role'],
            'username'  => (string) $user['username'],
            'full_name' => (string) $user['full_name'],
        ], $config['jwt']['secret'], $config['jwt']['expires_in']);

        sendJson([
            'success' => true,
            'message' => 'เข้าสู่ระบบสำเร็จ',
            'token'   => $token,
            'user'    => [
                'id'         => (int) $user['id'],
                'userId'     => (int) $user['id'],
                'username'   => (string) $user['username'],
                'role'       => (string) $user['role'],
                'full_name'  => (string) $user['full_name'],
                'created_at' => $user['created_at'],
            ],
        ]);
    }

    // ------------------------------------------------------------------------
    // POST api/auth.php?action=register
    // Public registration always assigns 'sales' to prevent privilege escalation.
    // ------------------------------------------------------------------------
    if ($method === 'POST' && $action === 'register') {
        $body     = getJsonBody();
        $username = trim((string) ($body['username'] ?? ''));
        $password = (string) ($body['password'] ?? '');
        $fullName = trim((string) ($body['full_name'] ?? ''));
        $role     = 'sales';

        if ($username === '' || $password === '' || $fullName === '') {
            sendJson(['success' => false, 'message' => 'กรุณากรอก username, password และ full_name'], 400);
        }
        if (strlen($password) < 6) {
            sendJson(['success' => false, 'message' => 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร'], 400);
        }

        $hash = hashPasswordArgon2id($password);

        $stmt = $pdo->prepare(
            'INSERT INTO users (username, password_hash, role, full_name) VALUES (:username, :password_hash, :role, :full_name)'
        );
        $stmt->execute([
            'username'      => $username,
            'password_hash' => $hash,
            'role'          => $role,
            'full_name'     => $fullName,
        ]);

        $newId = (int) $pdo->lastInsertId();
        $token = jwtEncode([
            'userId'    => $newId,
            'role'      => $role,
            'username'  => $username,
            'full_name' => $fullName,
        ], $config['jwt']['secret'], $config['jwt']['expires_in']);

        sendJson([
            'success' => true,
            'message' => 'สมัครสมาชิกสำเร็จ',
            'token'   => $token,
            'user'    => [
                'id'        => $newId,
                'userId'    => $newId,
                'username'  => $username,
                'role'      => $role,
                'full_name' => $fullName,
            ],
        ], 201);
    }

    // ------------------------------------------------------------------------
    // GET api/auth.php?action=me
    // ------------------------------------------------------------------------
    if ($method === 'GET' && $action === 'me') {
        $authUser = requireAuth();

        $stmt = $pdo->prepare('SELECT id, username, role, full_name, created_at FROM users WHERE id = :id LIMIT 1');
        $stmt->execute(['id' => $authUser['userId']]);
        $row = $stmt->fetch();

        if (!$row) {
            sendJson(['success' => false, 'message' => 'ไม่พบข้อมูลผู้ใช้งาน'], 404);
        }

        sendJson([
            'success' => true,
            'user'    => [
                'id'         => (int) $row['id'],
                'userId'     => (int) $row['id'],
                'username'   => (string) $row['username'],
                'role'       => (string) $row['role'],
                'full_name'  => (string) $row['full_name'],
                'created_at' => $row['created_at'],
            ],
        ]);
    }

    sendJson(['success' => false, 'message' => 'Unsupported method or action'], 405);
} catch (PDOException $e) {
    if ($e->getCode() === '23000') {
        sendJson(['success' => false, 'message' => 'ชื่อผู้ใช้งานนี้มีอยู่ในระบบแล้ว'], 409);
    }
    sendJson(['success' => false, 'message' => 'Database error: ' . $e->getMessage()], 500);
} catch (Throwable $e) {
    sendJson(['success' => false, 'message' => $e->getMessage()], 500);
}
