<?php
declare(strict_types=1);

/**
 * Base configuration (safe to commit to GitHub — no real secrets here).
 * Put real passwords/secrets in `config.local.php` (gitignored) or Environment Variables.
 */
$base = [
    'db' => [
        'host'    => getenv('DB_HOST') ?: '127.0.0.1',
        'port'    => (int) (getenv('DB_PORT') ?: 3307),
        'name'    => getenv('DB_NAME') ?: 'smart_autoparts_db',
        'user'    => getenv('DB_USER') ?: 'root',
        'pass'    => getenv('DB_PASSWORD') !== false ? (string) getenv('DB_PASSWORD') : '',
        'charset' => 'utf8mb4',
        'ssl'     => getenv('DB_SSL') !== false ? filter_var(getenv('DB_SSL'), FILTER_VALIDATE_BOOLEAN) : null,
        'ssl_ca'  => getenv('DB_SSL_CA') ?: '',
    ],
    'jwt' => [
        'secret'     => getenv('JWT_SECRET') ?: 'change_this_secret_in_config_local_or_env',
        'expires_in' => (int) (getenv('JWT_EXPIRES_IN') ?: 28800),
    ],
    'cors' => [
        'origin' => getenv('CORS_ORIGIN') ?: '*',
    ],
    'google_oauth' => [
        'client_id'     => getenv('GOOGLE_CLIENT_ID') ?: '',
        'client_secret' => getenv('GOOGLE_CLIENT_SECRET') ?: '',
        'redirect_uri'  => getenv('GOOGLE_REDIRECT_URI') ?: '',
    ],
];

$localPath = __DIR__ . '/config.local.php';
if (is_file($localPath)) {
    /** @var array<string, mixed> $local */
    $local = require $localPath;
    return array_replace_recursive($base, $local);
}

return $base;
