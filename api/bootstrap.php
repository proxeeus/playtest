<?php
/**
 * Shared by every endpoint: config, DB, JSON responses, the login cookie.
 */

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

set_exception_handler(function (Throwable $e) {
    error_log('[playtest] ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    fail(500, 'server_error', $e->getMessage());
});

function cfg(?string $key = null) {
    static $cfg = null;
    if ($cfg === null) {
        $path = __DIR__ . '/config.php';
        if (!is_file($path)) {
            fail(500, 'server_misconfigured', 'api/config.php is missing. Copy config.example.php to config.php and edit it.');
        }
        $cfg = require $path;
    }
    return $key === null ? $cfg : ($cfg[$key] ?? null);
}

/** server.* from eqemu_config.json */
function eqemu_cfg(): array {
    static $server = null;
    if ($server === null) {
        $raw = @file_get_contents((string)cfg('eqemu_config'));
        $json = $raw === false ? null : json_decode($raw, true);
        if (!is_array($json) || !isset($json['server'])) {
            fail(500, 'server_misconfigured', 'Cannot read eqemu_config.json (see eqemu_config in api/config.php).');
        }
        $server = $json['server'];
    }
    return $server;
}

function db(): PDO {
    static $pdo = null;
    if ($pdo === null) {
        $d = eqemu_cfg()['database'];
        $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $d['host'], (int)$d['port'], $d['db']);
        try {
            $pdo = new PDO($dsn, $d['username'], $d['password'] ?? '', [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES   => false,
            ]);
        } catch (PDOException $e) {
            error_log('[playtest] DB connect failed: ' . $e->getMessage());
            fail(500, 'db_unavailable', 'Database connection failed.');
        }
    }
    return $pdo;
}

function max_expansion(): int {
    $v = cfg('max_expansion');
    return $v === null ? 2 : (int)$v;
}

function json_out($data, int $code = 200): void {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PARTIAL_OUTPUT_ON_ERROR);
    exit;
}

function fail(int $code, string $key, string $message = ''): void {
    http_response_code($code);
    echo json_encode(['error' => $key, 'message' => $message], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function read_json(): array {
    $raw = file_get_contents('php://input');
    $decoded = ($raw === false || $raw === '') ? null : json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

/** Printable ASCII only: console input is line based, so no CR/LF/NUL/telnet IAC. */
function console_text($s, int $max = 400): string {
    $s = preg_replace('/[^\x20-\x7E]/', '', (string)$s);
    return trim(substr($s, 0, $max));
}

function valid_char_name($s): string {
    $s = (string)$s;
    if (!preg_match('/^[A-Za-z]{1,64}$/', $s)) {
        fail(400, 'bad_request', 'Invalid character name.');
    }
    return $s;
}

function valid_zone_short($s): string {
    $s = strtolower((string)$s);
    if (!preg_match('/^[a-z0-9_]{1,32}$/', $s)) {
        fail(400, 'bad_request', 'Invalid zone.');
    }
    return $s;
}

// ---------------------------------------------------------------------------
// Login cookie: "<expiry>.<hmac>", no server-side session.
// ---------------------------------------------------------------------------

const SESSION_COOKIE = 'playtest_session';

function session_sign(int $exp): string {
    return $exp . '.' . hash_hmac('sha256', 'playtest|' . $exp, (string)cfg('session_secret'));
}

function session_valid(): bool {
    $c = $_COOKIE[SESSION_COOKIE] ?? '';
    if (!preg_match('/^(\d+)\.([0-9a-f]{64})$/', $c, $m)) {
        return false;
    }
    $exp = (int)$m[1];
    return $exp > time() && hash_equals(session_sign($exp), $c);
}

function session_start_cookie(): void {
    $exp = time() + 86400 * max(1, (int)(cfg('session_days') ?? 30));
    setcookie(SESSION_COOKIE, session_sign($exp), [
        'expires'  => $exp,
        'path'     => '/',
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
}

function session_clear_cookie(): void {
    setcookie(SESSION_COOKIE, '', ['expires' => time() - 3600, 'path' => '/', 'httponly' => true, 'samesite' => 'Strict']);
}

/**
 * Every endpoint but session.php. Writes also need the X-Playtest header: a form
 * on another site cannot set it, so it doubles as CSRF protection.
 */
function require_auth(): void {
    if (!session_valid()) {
        fail(401, 'unauthorized', 'Log in first.');
    }
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if ($method !== 'GET' && ($_SERVER['HTTP_X_PLAYTEST'] ?? '') !== '1') {
        fail(403, 'forbidden', 'Missing X-Playtest header.');
    }
}

require_once __DIR__ . '/lib/world_console.php';
require_once __DIR__ . '/lib/zone_socket.php';
