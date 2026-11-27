<?php
declare(strict_types=1);

require_once __DIR__ . '/jwt.php';

/**
 * Hash password using Argon2id (PHP 8.5 PASSWORD_ARGON2ID with safe fallback).
 */
function hashPasswordArgon2id(string $plainPassword): string
{
    if (defined('PASSWORD_ARGON2ID')) {
        return password_hash($plainPassword, PASSWORD_ARGON2ID, [
            'memory_cost' => 65536,
            'time_cost'   => 4,
            'threads'     => 1,
        ]);
    }
    return password_hash($plainPassword, PASSWORD_DEFAULT);
}

/**
 * Recursively remove `cost_price` from any response array when caller is not `admin`.
 */
function stripCostPriceDeep(mixed $data): mixed
{
    if (!is_array($data)) {
        return $data;
    }

    $cleaned = [];
    foreach ($data as $key => $value) {
        if ($key === 'cost_price') {
            continue;
        }
        $cleaned[$key] = stripCostPriceDeep($value);
    }
    return $cleaned;
}

/**
 * Configure CORS + JSON headers and handle OPTIONS preflight cleanly under Caddy/PHP-FPM.
 */
function initApiHeaders(): void
{
    $config = require __DIR__ . '/../config/config.php';
    $origin = $config['cors']['origin'] ?? '*';

    header('Content-Type: application/json; charset=utf-8');
    header("Access-Control-Allow-Origin: {$origin}");
    header('Access-Control-Allow-Headers: Content-Type, Authorization');
    header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');

    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

/**
 * Read JSON body from php://input.
 *
 * @return array<string, mixed>
 */
function getJsonBody(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

/**
 * Send JSON response (automatically stripping `cost_price` if $role !== 'admin').
 *
 * @param array<string, mixed> $payload
 */
function sendJson(array $payload, int $statusCode = 200, ?string $role = null): never
{
    if ($role !== null && $role !== 'admin') {
        /** @var array<string, mixed> $payload */
        $payload = stripCostPriceDeep($payload);
    }
    http_response_code($statusCode);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/**
 * Extract Authorization Bearer token safely under Caddy + PHP-FPM.
 */
function extractBearerToken(): ?string
{
    $header = $_SERVER['HTTP_AUTHORIZATION']
        ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION']
        ?? null;

    if ($header === null && function_exists('getallheaders')) {
        foreach (getallheaders() as $name => $value) {
            if (strtolower((string) $name) === 'authorization') {
                $header = (string) $value;
                break;
            }
        }
    }

    if ($header === null || !str_starts_with($header, 'Bearer ')) {
        return null;
    }

    $token = trim(substr($header, 7));
    return $token !== '' ? $token : null;
}

/**
 * Authenticate JWT Bearer token and return user claims: { userId, id, role, username, full_name }.
 *
 * @return array{userId: int, id: int, role: string, username: string, full_name: string}
 */
function requireAuth(): array
{
    $token = extractBearerToken();
    if ($token === null) {
        sendJson([
            'success' => false,
            'message' => 'กรุณาเข้าสู่ระบบก่อนใช้งาน (Missing Bearer token)',
        ], 401);
    }

    $config = require __DIR__ . '/../config/config.php';
    try {
        $claims = jwtDecode($token, $config['jwt']['secret']);
        $userId = (int) ($claims['userId'] ?? $claims['id'] ?? 0);
        if ($userId <= 0 || empty($claims['role'])) {
            throw new RuntimeException('Invalid token payload');
        }
        return [
            'userId'    => $userId,
            'id'        => $userId,
            'role'      => (string) $claims['role'],
            'username'  => (string) ($claims['username'] ?? ''),
            'full_name' => (string) ($claims['full_name'] ?? ''),
        ];
    } catch (Throwable $e) {
        sendJson([
            'success' => false,
            'message' => 'Token ไม่ถูกต้องหรือหมดอายุ กรุณาเข้าสู่ระบบใหม่',
        ], 401);
    }
}

/**
 * RBAC Guard: Ensure current user's role is in $allowedRoles.
 *
 * @param array{userId: int, id: int, role: string, username: string, full_name: string} $user
 * @param list<string> $allowedRoles
 */
function authorizeRoles(array $user, array $allowedRoles): void
{
    if (!in_array($user['role'], $allowedRoles, true)) {
        sendJson([
            'success' => false,
            'message' => "สิทธิ์การใช้งานไม่เพียงพอ (บทบาท '{$user['role']}' ไม่มีสิทธิ์เข้าถึง)",
        ], 403);
    }
}
