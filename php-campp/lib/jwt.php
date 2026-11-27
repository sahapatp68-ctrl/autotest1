<?php
declare(strict_types=1);

/**
 * Pure PHP 8.5 HS256 JWT Helper (Zero Composer dependencies required for CAMPP)
 */
function base64UrlEncode(string $data): string
{
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function base64UrlDecode(string $data): string
{
    $remainder = strlen($data) % 4;
    if ($remainder > 0) {
        $data .= str_repeat('=', 4 - $remainder);
    }
    $decoded = base64_decode(strtr($data, '-_', '+/'), true);
    if ($decoded === false) {
        throw new RuntimeException('Invalid Base64URL encoding');
    }
    return $decoded;
}

/**
 * Issue a signed HS256 JWT containing { userId, role, username, full_name }.
 *
 * @param array<string, mixed> $payload
 */
function jwtEncode(array $payload, string $secret, int $ttlSeconds = 28800): string
{
    $now = time();
    $header = ['alg' => 'HS256', 'typ' => 'JWT'];
    $claims = array_merge($payload, [
        'iat' => $now,
        'exp' => $now + $ttlSeconds,
    ]);

    $headerEncoded  = base64UrlEncode(json_encode($header, JSON_THROW_ON_ERROR));
    $payloadEncoded = base64UrlEncode(json_encode($claims, JSON_THROW_ON_ERROR));
    $signature      = hash_hmac('sha256', "{$headerEncoded}.{$payloadEncoded}", $secret, true);
    $sigEncoded     = base64UrlEncode($signature);

    return "{$headerEncoded}.{$payloadEncoded}.{$sigEncoded}";
}

/**
 * Verify and decode an HS256 JWT token.
 *
 * @return array<string, mixed>
 */
function jwtDecode(string $token, string $secret): array
{
    $parts = explode('.', $token);
    if (count($parts) !== 3) {
        throw new RuntimeException('Malformed JWT token');
    }

    [$headerEncoded, $payloadEncoded, $sigEncoded] = $parts;
    $expectedSig = base64UrlEncode(
        hash_hmac('sha256', "{$headerEncoded}.{$payloadEncoded}", $secret, true)
    );

    if (!hash_equals($expectedSig, $sigEncoded)) {
        throw new RuntimeException('Invalid JWT signature');
    }

    /** @var array<string, mixed> $claims */
    $claims = json_decode(base64UrlDecode($payloadEncoded), true, 512, JSON_THROW_ON_ERROR);

    if (isset($claims['exp']) && time() >= (int) $claims['exp']) {
        throw new RuntimeException('JWT token expired');
    }

    return $claims;
}
