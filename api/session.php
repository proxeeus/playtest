<?php
/**
 * GET    -> {authed}
 * POST   {password} -> log in (30-day cookie)
 * DELETE -> log out
 */
require __DIR__ . '/bootstrap.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    json_out(['authed' => session_valid()]);
}

if (($_SERVER['HTTP_X_PLAYTEST'] ?? '') !== '1') {
    fail(403, 'forbidden', 'Missing X-Playtest header.');
}

if ($method === 'POST') {
    $password = (string)(read_json()['password'] ?? '');
    $expected = (string)cfg('password');
    if ($expected === '' || $expected === 'change-me') {
        fail(500, 'server_misconfigured', 'Set a password in api/config.php first.');
    }
    if (!hash_equals($expected, $password)) {
        sleep(1);
        fail(401, 'bad_password', 'Wrong password.');
    }
    session_start_cookie();
    json_out(['authed' => true]);
}

if ($method === 'DELETE') {
    session_clear_cookie();
    json_out(['authed' => false]);
}

fail(405, 'method_not_allowed');
