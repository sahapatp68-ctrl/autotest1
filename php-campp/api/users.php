<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../lib/auth_middleware.php';

initApiHeaders();

$authUser = requireAuth();
authorizeRoles($authUser, ['admin']);

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$targetId = isset($_GET['id']) ? (int) $_GET['id'] : 0;
$allowedRoles = ['admin', 'inventory', 'sales'];

try {
    $pdo = getDbConnection();

    if ($method === 'GET') {
        $rows = $pdo->query('SELECT id, username, role, full_name, created_at FROM users ORDER BY id ASC')->fetchAll();
        sendJson(['success' => true, 'count' => count($rows), 'data' => $rows]);
    }

    if ($method === 'POST') {
        $body     = getJsonBody();
        $username = trim((string) ($body['username'] ?? ''));
        $password = (string) ($body['password'] ?? '');
        $fullName = trim((string) ($body['full_name'] ?? ''));
        $role     = (string) ($body['role'] ?? 'sales');

        if ($username === '' || $password === '' || $fullName === '') {
            sendJson(['success' => false, 'message' => 'กรุณากรอก username, password และ full_name'], 400);
        }
        if (!in_array($role, $allowedRoles, true)) {
            sendJson(['success' => false, 'message' => 'role ไม่ถูกต้อง'], 400);
        }
        if (strlen($password) < 6) {
            sendJson(['success' => false, 'message' => 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร'], 400);
        }

        $hash = hashPasswordArgon2id($password);
        $stmt = $pdo->prepare(
            'INSERT INTO users (username, password_hash, role, full_name) VALUES (:username, :hash, :role, :full_name)'
        );
        $stmt->execute([
            'username'  => $username,
            'hash'      => $hash,
            'role'      => $role,
            'full_name' => $fullName,
        ]);

        $newId = (int) $pdo->lastInsertId();
        $row   = $pdo->query("SELECT id, username, role, full_name, created_at FROM users WHERE id = {$newId}")->fetch();

        sendJson(['success' => true, 'message' => 'สร้างบัญชีผู้ใช้งานสำเร็จ', 'data' => $row], 201);
    }

    if ($method === 'PATCH') {
        if ($targetId <= 0) {
            sendJson(['success' => false, 'message' => 'กรุณาระบุ id ผู้ใช้งาน'], 400);
        }

        $stmt = $pdo->prepare('SELECT id, username, role, full_name FROM users WHERE id = :id LIMIT 1');
        $stmt->execute(['id' => $targetId]);
        $current = $stmt->fetch();
        if (!$current) {
            sendJson(['success' => false, 'message' => 'ไม่พบผู้ใช้งาน'], 404);
        }

        $body     = getJsonBody();
        $fullName = isset($body['full_name']) ? trim((string) $body['full_name']) : (string) $current['full_name'];
        $role     = isset($body['role']) ? (string) $body['role'] : (string) $current['role'];
        $password = isset($body['password']) ? (string) $body['password'] : '';

        if ($fullName === '' || !in_array($role, $allowedRoles, true)) {
            sendJson(['success' => false, 'message' => 'ข้อมูลชื่อหรือบทบาทไม่ถูกต้อง'], 400);
        }
        if ($targetId === $authUser['userId'] && $role !== 'admin') {
            sendJson(['success' => false, 'message' => 'ไม่สามารถลดสิทธิ์บัญชี Admin ที่กำลังใช้งานอยู่ได้'], 400);
        }

        if ($password !== '') {
            if (strlen($password) < 6) {
                sendJson(['success' => false, 'message' => 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร'], 400);
            }
            $upd = $pdo->prepare('UPDATE users SET full_name = :fn, role = :role, password_hash = :hash WHERE id = :id');
            $upd->execute([
                'fn'   => $fullName,
                'role' => $role,
                'hash' => hashPasswordArgon2id($password),
                'id'   => $targetId,
            ]);
        } else {
            $upd = $pdo->prepare('UPDATE users SET full_name = :fn, role = :role WHERE id = :id');
            $upd->execute(['fn' => $fullName, 'role' => $role, 'id' => $targetId]);
        }

        $row = $pdo->query("SELECT id, username, role, full_name, created_at FROM users WHERE id = {$targetId}")->fetch();
        sendJson(['success' => true, 'message' => 'อัปเดตข้อมูลผู้ใช้งานสำเร็จ', 'data' => $row]);
    }

    if ($method === 'DELETE') {
        if ($targetId <= 0) {
            sendJson(['success' => false, 'message' => 'กรุณาระบุ id ผู้ใช้งาน'], 400);
        }
        if ($targetId === $authUser['userId']) {
            sendJson(['success' => false, 'message' => 'ไม่สามารถลบบัญชีที่กำลังเข้าสู่ระบบอยู่ได้'], 400);
        }

        $stmt = $pdo->prepare('DELETE FROM users WHERE id = :id');
        $stmt->execute(['id' => $targetId]);
        if ($stmt->rowCount() === 0) {
            sendJson(['success' => false, 'message' => 'ไม่พบผู้ใช้งาน'], 404);
        }
        sendJson(['success' => true, 'message' => 'ลบผู้ใช้งานสำเร็จ']);
    }

    sendJson(['success' => false, 'message' => 'Method not allowed'], 405);
} catch (PDOException $e) {
    if ($e->getCode() === '23000') {
        sendJson(['success' => false, 'message' => 'ชื่อผู้ใช้ซ้ำ หรือไม่สามารถลบผู้ใช้ที่มีประวัติทำรายการสต็อกแล้วได้'], 409);
    }
    sendJson(['success' => false, 'message' => 'Database error: ' . $e->getMessage()], 500);
} catch (Throwable $e) {
    sendJson(['success' => false, 'message' => $e->getMessage()], 500);
}
