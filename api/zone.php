<?php
/**
 * GET ?server_id=N -> live NPCs and players of one running zone, from its websocket API.
 */
require __DIR__ . '/bootstrap.php';
require_auth();

$server_id = (int)($_GET['server_id'] ?? 0);
$zones = running_zones();
if (!isset($zones[$server_id]) || (int)$zones[$server_id]['zone_id'] === 0) {
    fail(404, 'not_found', 'That zone is not running any more.');
}
$z = $zones[$server_id];

try {
    $ws = new ZoneSocket((int)$z['client_port']);
    $npcs_raw    = $ws->call('get_npc_list_detail') ?? [];
    $clients_raw = $ws->call('get_client_positions') ?? [];
} catch (RuntimeException $e) {
    fail(502, 'zone_api', $e->getMessage());
}

$round = function ($v) { return round((float)$v, 1); };

$npcs = [];
foreach ($npcs_raw as $n) {
    $npcs[] = [
        'id'       => (int)$n['id'],
        'name'     => (string)$n['clean_name'],
        // level/race/class/hp come from the admin-panel build of zone/api_service.cpp
        'level'    => isset($n['level']) ? (int)$n['level'] : null,
        'race'     => isset($n['race']) ? (int)$n['race'] : null,
        'class'    => isset($n['class']) ? (int)$n['class'] : null,
        'hp'       => isset($n['hp_ratio']) ? (int)round((float)$n['hp_ratio']) : null,
        'engaged'  => (bool)($n['engaged'] ?? false),
        'pet'      => (int)($n['owner_id'] ?? 0) !== 0 || (int)($n['swarm_owner'] ?? 0) !== 0,
        'merchant' => (bool)($n['is_merchant_open'] ?? false),
        'grid'     => (int)($n['grid'] ?? 0),
        'type_id'  => isset($n['npc_type_id']) ? (int)$n['npc_type_id'] : null,
        'x' => $round($n['x']), 'y' => $round($n['y']), 'z' => $round($n['z']),
    ];
}

$clients = [];
foreach ($clients_raw as $c) {
    $clients[] = [
        'id'   => (int)$c['id'],
        'name' => (string)$c['clean_name'],
        'x' => $round($c['x']), 'y' => $round($c['y']), 'z' => $round($c['z']),
    ];
}

json_out([
    'zone' => [
        'server_id'  => $server_id,
        'zone_id'    => (int)$z['zone_id'],
        'short_name' => (string)$z['zone_name'],
        'long_name'  => (string)$z['zone_long_name'],
    ],
    'npcs'    => $npcs,
    'clients' => $clients,
]);
