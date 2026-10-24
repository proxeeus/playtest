<?php
/**
 * GET -> the live picture the panel polls:
 *   world   {online, locked}
 *   zones   running zone servers (zone loaded), with player counts
 *   idle    zone servers waiting for a zone (bootable)
 *   players characters in a zone or zoning, from world's client list
 */
require __DIR__ . '/bootstrap.php';
require_auth();

try {
    $wc = new WorldConsole();
} catch (WorldOffline $e) {
    json_out(['world' => ['online' => false, 'message' => $e->getMessage()], 'zones' => [], 'idle' => 0, 'players' => []]);
}

$zones = [];
$idle  = 0;
foreach ($wc->json('api get_zone_list')['data'] ?? [] as $z) {
    if ((int)$z['zone_id'] === 0) {
        $idle++;
        continue;
    }
    $zones[] = [
        'server_id'   => (int)$z['id'],
        'zone_id'     => (int)$z['zone_id'],
        'instance_id' => (int)$z['instance_id'],
        'short_name'  => (string)$z['zone_name'],
        'long_name'   => (string)$z['zone_long_name'],
        'players'     => (int)$z['number_players'],
        'port'        => (int)$z['client_port'], // "port" is the zone's servertalk link to world
        'static'      => (bool)$z['is_static_zone'],
        'booting'     => (bool)$z['booting_up'],
    ];
}
usort($zones, function ($a, $b) {
    return [$b['players'], $a['long_name']] <=> [$a['players'], $b['long_name']];
});

// CLE_Status (world/cliententry.h): 3 CharSelect, 4 Zoning, 5 InZone
$state = [3 => 'charselect', 4 => 'zoning', 5 => 'inzone'];
$players = [];
foreach ($wc->json('api get_client_list')['data'] ?? [] as $c) {
    $online = (int)($c['online'] ?? 0);
    if ($online < 3 || ($c['name'] ?? '') === '') {
        continue;
    }
    $players[] = [
        'name'         => (string)$c['name'],
        'character_id' => (int)$c['character_id'],
        'account'      => (string)$c['account_name'],
        'admin'        => (int)$c['admin'],
        'level'        => (int)$c['level'],
        'class'        => (int)$c['class'],
        'race'         => (int)$c['race'],
        'zone_id'      => (int)$c['zone'],
        'server_id'    => isset($c['server']['id']) ? (int)$c['server']['id'] : 0,
        'zone_name'    => (string)($c['server']['zone_long_name'] ?? ''),
        'zone_short'   => (string)($c['server']['zone_name'] ?? ''),
        'state'        => $state[$online] ?? 'online',
        'anon'         => (int)$c['anon'],
    ];
}
usort($players, function ($a, $b) { return strcasecmp($a['name'], $b['name']); });

$locked = $wc->json('api lock_status')['data']['locked'] ?? false;

json_out([
    'world'   => ['online' => true, 'locked' => (bool)$locked],
    'zones'   => $zones,
    'idle'    => $idle,
    'players' => $players,
]);
