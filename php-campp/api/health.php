<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../lib/auth_middleware.php';

initApiHeaders();

try {
    $pdo     = getDbConnection();
    $version = $pdo->query('SELECT VERSION()')->fetchColumn();
    $parts   = (int) $pdo->query('SELECT COUNT(*) FROM parts')->fetchColumn();
    $users   = (int) $pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();

    sendJson([
        'success'          => true,
        'service'          => 'Smart AutoParts Inventory & ROP API (CAMPP PHP 8.5 + PDO)',
        'php_version'      => PHP_VERSION,
        'argon2id_enabled' => defined('PASSWORD_ARGON2ID'),
        'mysql_version'    => $version,
        'counts'           => [
            'users' => $users,
            'parts' => $parts,
        ],
        'timestamp'        => date(DATE_ATOM),
    ]);
} catch (Throwable $e) {
    sendJson([
        'success'     => false,
        'php_version' => PHP_VERSION,
        'message'     => 'ไม่สามารถเชื่อมต่อ MySQL บน CAMPP (Port 3307): ' . $e->getMessage(),
    ], 500);
}
