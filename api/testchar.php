<?php
/**
 * The #testchar factory, driven through the world console "testchar" command.
 *
 * GET  ?meta=1           -> accounts, max level
 * GET  ?races=<class_id> -> races a test character of that class can be
 * GET  ?ticket=<t>       -> {done, ok, messages}: world writes data_buckets "admin_testchar:<t>"
 * GET  ?recent=1         -> newest characters
 * POST {class, level, tier, race, gender, name, account, password, bots} -> {ticket}
 */
require __DIR__ . '/bootstrap.php';
require_auth();

// zone/gm_commands/testchar.cpp spells them this way
const CLASS_ARG = [1 => 'war', 2 => 'clr', 3 => 'pal', 4 => 'rng', 5 => 'shd', 6 => 'dru', 7 => 'mnk',
                   8 => 'brd', 9 => 'rog', 10 => 'shm', 11 => 'nec', 12 => 'wiz', 13 => 'mag', 14 => 'enc'];
const RACE_ARG  = [1 => 'hum', 2 => 'bar', 3 => 'eru', 4 => 'elf', 5 => 'hie', 6 => 'def', 7 => 'hef',
                   8 => 'dwf', 9 => 'trl', 10 => 'ogr', 11 => 'hfl', 12 => 'gnm', 128 => 'iks'];
const LIVE_CHARACTER = "(c.`deleted_at` IS NULL OR c.`deleted_at` = '0000-00-00 00:00:00')";

function max_level(): int {
    $v = db()->query(
        "SELECT v.`rule_value` FROM `rule_values` v JOIN `rule_sets` s ON s.`ruleset_id` = v.`ruleset_id`
          WHERE v.`rule_name` = 'Character:MaxLevel' AND s.`name` = 'default' LIMIT 1"
    )->fetchColumn();
    return $v !== false && (int)$v > 0 ? (int)$v : 60;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET' && isset($_GET['meta'])) {
    // Login accounts the factory can use by name (it looks them up in login_accounts).
    $accounts = db()->query(
        'SELECT la.`account_name` AS name, a.`id` AS account_id, a.`status`, la.`last_login_date`,
                (SELECT COUNT(*) FROM `character_data` c WHERE c.`account_id` = a.`id` AND ' . LIVE_CHARACTER . ') AS chars
           FROM `login_accounts` la
           LEFT JOIN `account` a ON a.`lsaccount_id` = la.`id` AND a.`ls_id` = \'local\'
          WHERE la.`source_loginserver` = \'local\'
          ORDER BY la.`last_login_date` DESC'
    )->fetchAll();
    $accounts = array_values(array_filter(array_map(function ($a) {
        return [
            'name'   => $a['name'],
            'status' => $a['status'] === null ? null : (int)$a['status'],
            'chars'  => (int)$a['chars'],
        ];
    }, $accounts), function ($a) {
        return preg_match('/^[A-Za-z0-9]{1,20}$/', $a['name']);
    }));
    json_out(['accounts' => $accounts, 'max_level' => max_level(), 'slots' => 10]);
}

if ($method === 'GET' && isset($_GET['races'])) {
    // TestCharPickRace: a classic-to-Velious start city, Trilogy races only
    $st = db()->prepare(
        'SELECT DISTINCT c.`race` FROM `char_create_combinations` c
           JOIN `zone` z ON z.`zoneidnumber` = c.`start_zone` AND z.`version` = 0
          WHERE c.`class` = ? AND z.`expansion` <= 2 AND c.`race` IN (1,2,3,4,5,6,7,8,9,10,11,12,128)
          ORDER BY c.`race`'
    );
    $st->execute([(int)$_GET['races']]);
    json_out(['races' => array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN))]);
}

if ($method === 'GET' && isset($_GET['ticket'])) {
    $ticket = (string)$_GET['ticket'];
    if (!preg_match('/^[a-f0-9]{16}$/', $ticket)) {
        fail(400, 'bad_request', 'Bad ticket.');
    }
    $st = db()->prepare('SELECT `value` FROM `data_buckets` WHERE `key` = ? ORDER BY `id` DESC LIMIT 1');
    $st->execute(["admin_testchar:$ticket"]);
    $v = $st->fetchColumn();
    if ($v === false) {
        json_out(['done' => false]);
    }
    $r = json_decode((string)$v, true) ?: [];
    json_out(['done' => true, 'ok' => (bool)($r['ok'] ?? false), 'messages' => $r['messages'] ?? []]);
}

if ($method === 'GET' && isset($_GET['recent'])) {
    $rows = db()->query(
        'SELECT c.`id`, c.`name`, c.`level`, c.`class`, c.`race`, c.`gender`, c.`birthday`, c.`zone_id`,
                z.`long_name` AS zone_name, la.`account_name` AS account
           FROM `character_data` c
           LEFT JOIN `account` a ON a.`id` = c.`account_id`
           LEFT JOIN `login_accounts` la ON la.`id` = a.`lsaccount_id`
           LEFT JOIN `zone` z ON z.`zoneidnumber` = c.`zone_id` AND z.`version` = 0
          WHERE ' . LIVE_CHARACTER . '
          ORDER BY c.`id` DESC LIMIT 12'
    )->fetchAll();
    json_out(['characters' => array_map(function ($r) {
        return [
            'id' => (int)$r['id'], 'name' => $r['name'], 'level' => (int)$r['level'], 'class' => (int)$r['class'],
            'race' => (int)$r['race'], 'gender' => (int)$r['gender'], 'created' => (int)$r['birthday'],
            'zone_name' => $r['zone_name'], 'account' => $r['account'],
        ];
    }, $rows)]);
}

if ($method === 'POST') {
    $in = read_json();

    $class = (int)($in['class'] ?? 0);
    if (!isset(CLASS_ARG[$class])) {
        fail(400, 'bad_request', 'Pick a class.');
    }
    $level = (int)($in['level'] ?? 0);
    if ($level < 1 || $level > max_level()) {
        fail(400, 'bad_request', 'The level must be 1 to ' . max_level() . '.');
    }

    // Seperator gives #testchar ten arguments: send only what differs from the defaults.
    $args = ['new', CLASS_ARG[$class], (string)$level];

    $tier = (string)($in['tier'] ?? 'group');
    if (!in_array($tier, ['group', 'none'], true)) {
        fail(400, 'bad_request', 'Unknown gear tier.');
    }
    if ($tier !== 'group') {
        $args[] = $tier;
    }

    $race = (int)($in['race'] ?? 0);
    if ($race) {
        if (!isset(RACE_ARG[$race])) {
            fail(400, 'bad_request', 'Unknown race.');
        }
        $args[] = 'race=' . RACE_ARG[$race];
    }

    $gender = (string)($in['gender'] ?? '');
    if ($gender === 'm' || $gender === 'f') {
        $args[] = "gender=$gender";
    }

    $name = trim((string)($in['name'] ?? ''));
    if ($name !== '') {
        if (!preg_match('/^[A-Za-z]{4,15}$/', $name)) {
            fail(400, 'bad_request', 'A name is 4 to 15 letters.');
        }
        $args[] = "name=$name";
    }

    $account = trim((string)($in['account'] ?? ''));
    if (!preg_match('/^[A-Za-z0-9]{1,20}$/', $account)) {
        fail(400, 'bad_request', 'An account is 1 to 20 letters and digits.');
    }
    $args[] = "account=$account";

    $password = (string)($in['password'] ?? '');
    if ($password !== '') {
        if (!preg_match('/^[\x21-\x7E]{1,20}$/', $password) || strpbrk($password, "\"'") !== false) {
            fail(400, 'bad_request', 'A password is 1 to 20 characters, no spaces or quotes.');
        }
        $args[] = "password=$password";
    }

    $bots = (string)($in['bots'] ?? '');
    if ($bots !== '') {
        if (!preg_match('/^(group|raid|raid:([2-9]|1[0-2]))$/', $bots)) {
            fail(400, 'bad_request', 'Bots are group, raid or raid:2..12.');
        }
        $args[] = "bots=$bots";
    }

    $ticket = bin2hex(random_bytes(8));
    $r = world()->admin("testchar $ticket " . implode(' ', $args));
    if (empty($r['ok'])) {
        json_out(['ok' => false, 'message' => $r['message'] ?? 'The world server refused the request.']);
    }
    json_out(['ok' => true, 'ticket' => $ticket, 'message' => $r['message'] ?? '']);
}

fail(400, 'bad_request', 'Nothing to do.');
