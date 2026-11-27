<?php
declare(strict_types=1);

/**
 * PDO Database Connection Factory for Local MySQL (CAMPP Port 3307) & TiDB Cloud (Port 4000 + TLS)
 */
function getDbConnection(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $config = require __DIR__ . '/config.php';
    $db = $config['db'];

    $dsn = sprintf(
        'mysql:host=%s;port=%d;dbname=%s;charset=%s',
        $db['host'],
        $db['port'],
        $db['name'],
        $db['charset']
    );

    $options = [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ];

    $host   = strtolower((string) $db['host']);
    $useSsl = $db['ssl'] ?? str_ends_with($host, '.tidbcloud.com');

    if ($useSsl) {
        $sslCaAttr     = defined('Pdo\\Mysql::ATTR_SSL_CA') ? constant('Pdo\\Mysql::ATTR_SSL_CA') : PDO::MYSQL_ATTR_SSL_CA;
        $sslVerifyAttr = defined('Pdo\\Mysql::ATTR_SSL_VERIFY_SERVER_CERT') ? constant('Pdo\\Mysql::ATTR_SSL_VERIFY_SERVER_CERT') : PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT;

        if (!empty($db['ssl_ca'])) {
            $options[$sslCaAttr] = (string) $db['ssl_ca'];
        }
        $options[$sslVerifyAttr] = true;
    }

    $pdo = new PDO($dsn, $db['user'], $db['pass'], $options);

    return $pdo;
}
