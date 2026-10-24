<?php
/**
 * POST {action, ...} -> {ok, message}
 *
 *   move          character, zone, x, y, z     teleport (movepc)
 *   command       character, command, self     run "#..." / "^..." as the character (gmcmd)
 *   repop         server_id, force             repop one zone
 *   reloadquests  zone                         reload one zone's quests
 *   bootup        zone                         boot a zone on an idle zone server
 *   shutdown      server_id                    shut a zone down
 *   kick          character
 *   broadcast     message                      server-wide broadcast
 *   reload        type, repop (world only)     api reload <type>
 *   lock / unlock                              world lock
 */
require __DIR__ . '/bootstrap.php';
require_auth();

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    fail(405, 'method_not_allowed', 'Use POST.');
}

$in = read_json();
$action = (string)($in['action'] ?? '');

function coord($v): string {
    if (!is_numeric($v) || abs((float)$v) > 100000) {
        fail(400, 'bad_request', 'Coordinates must be numbers.');
    }
    return number_format((float)$v, 2, '.', '');
}

/**
 * Where a character stands right now: world says which zone, the zone's API says
 * where. null when it is not in a zone (or the zone API is unreachable).
 */
function locate(string $name): ?array {
    foreach (world()->json('api get_client_list')['data'] ?? [] as $c) {
        if (strcasecmp((string)($c['name'] ?? ''), $name) !== 0 || (int)($c['online'] ?? 0) !== 5) {
            continue;
        }
        $zone = running_zones()[(int)($c['server']['id'] ?? 0)] ?? null;
        if (!$zone) {
            return null;
        }
        try {
            $ws = new ZoneSocket((int)$zone['client_port']);
            foreach ($ws->call('get_client_positions') ?? [] as $cl) {
                if (strcasecmp((string)$cl['clean_name'], $name) === 0) {
                    return [
                        'zone' => (string)$zone['zone_name'], 'zone_name' => (string)$zone['zone_long_name'],
                        'x' => round((float)$cl['x'], 1), 'y' => round((float)$cl['y'], 1), 'z' => round((float)$cl['z'], 1),
                    ];
                }
            }
        } catch (RuntimeException $e) {
            return null;
        }
    }
    return null;
}

function move(string $name, string $zone, $x, $y, $z): void {
    $from = locate($name);
    $r = world()->admin(sprintf('movepc %s %s %s %s %s', $name, $zone, coord($x), coord($y), coord($z)));
    $r['from'] = $from;
    json_out($r);
}

function text_reply(string $out, string $fallback): array {
    $out = trim($out);
    $ok = stripos($out, 'error') === false && stripos($out, 'usage') === false && stripos($out, 'not found') === false;
    return ['ok' => $ok, 'message' => $out !== '' ? $out : $fallback];
}

switch ($action) {
    case 'move': {
        $name = valid_char_name($in['character'] ?? '');
        $zone = valid_zone_short($in['zone'] ?? '');
        move($name, $zone, $in['x'] ?? null, $in['y'] ?? null, $in['z'] ?? null);
    }

    case 'move_to_player': {
        $name   = valid_char_name($in['character'] ?? '');
        $target = valid_char_name($in['target'] ?? '');
        $to = locate($target);
        if (!$to) {
            json_out(['ok' => false, 'message' => "Cannot find where $target stands."]);
        }
        move($name, $to['zone'], $to['x'], $to['y'], $to['z']);
    }

    case 'locate': {
        $name = valid_char_name($in['character'] ?? '');
        $at = locate($name);
        json_out($at ? ['ok' => true, 'at' => $at, 'message' => "$name is in {$at['zone_name']}."]
                     : ['ok' => false, 'message' => "Cannot find where $name stands."]);
    }

    case 'command': {
        $name = valid_char_name($in['character'] ?? '');
        $cmd  = console_text($in['command'] ?? '', 450);
        if ($cmd === '' || ($cmd[0] !== '#' && $cmd[0] !== '^')) {
            fail(400, 'bad_request', 'A command starts with # or ^.');
        }
        $mode = !empty($in['self']) ? 'self' : 'target';
        json_out(world()->admin("gmcmd $name $mode $cmd"));
    }

    case 'repop': {
        $id = (int)($in['server_id'] ?? 0);
        json_out(world()->admin('repop ' . $id . (!empty($in['force']) ? ' force' : '')));
    }

    case 'reloadquests': {
        $zone = valid_zone_short($in['zone'] ?? '');
        json_out(text_reply(world()->run("reloadzonequests $zone"), "Reloading quests in $zone."));
    }

    case 'bootup': {
        $zone = valid_zone_short($in['zone'] ?? '');
        $idle = null;
        foreach (running_zones() as $id => $z) {
            if ((int)$z['zone_id'] === 0 && !$z['booting_up']) {
                $idle = $id;
                break;
            }
            if ($z['zone_name'] === $zone) {
                json_out(['ok' => true, 'message' => "{$z['zone_long_name']} is already up."]);
            }
        }
        if ($idle === null) {
            json_out(['ok' => false, 'message' => 'No idle zone server is free to boot it.']);
        }
        // Static: an empty dynamic zone sleeps after Zone:AutoShutdownDelay (5 s on this server).
        json_out(text_reply(world()->run("zonebootup $idle $zone static"), "Booting $zone; it stays up until you shut it down."));
    }

    case 'shutdown': {
        $id = (int)($in['server_id'] ?? 0);
        json_out(text_reply(world()->run("zoneshutdown $id"), 'Shutting the zone down.'));
    }

    case 'kick': {
        $name = valid_char_name($in['character'] ?? '');
        json_out(text_reply(world()->run("kick $name"), "Kicked $name."));
    }

    case 'broadcast': {
        $msg = console_text($in['message'] ?? '', 400);
        if ($msg === '') {
            fail(400, 'bad_request', 'Nothing to broadcast.');
        }
        world()->run("broadcast $msg");
        json_out(['ok' => true, 'message' => 'Broadcast sent.']);
    }

    case 'reload': {
        $type = (string)($in['type'] ?? '');
        if (!preg_match('/^[a-z_]{2,32}$/', $type)) {
            fail(400, 'bad_request', 'Unknown reload type.');
        }
        // "api reload" reads args[1] and, for world, args[2] unconditionally: always send both.
        $repop = $type === 'world' ? max(0, min(2, (int)($in['repop'] ?? 0))) : 0;
        $r = world()->json("api reload $type $repop");
        json_out(['ok' => true, 'message' => (string)($r['data']['message'] ?? "Reloading $type.")]);
    }

    case 'lock':
    case 'unlock': {
        world()->run($action);
        json_out(['ok' => true, 'message' => $action === 'lock' ? 'Server locked.' : 'Server unlocked.']);
    }
}

fail(400, 'bad_request', 'Unknown action.');
