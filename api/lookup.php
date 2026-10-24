<?php
/**
 * GET ?zones=1        -> every zone the Trilogy client has, with safe spots
 * GET ?npc=<text>     -> spawn points of matching NPCs in any zone (from the DB)
 */
require __DIR__ . '/bootstrap.php';
require_auth();

if (isset($_GET['zones'])) {
    $st = db()->prepare(
        'SELECT `zoneidnumber` AS id, `short_name` AS short, `long_name` AS name, `expansion`,
                `safe_x` AS x, `safe_y` AS y, `safe_z` AS z, `min_level`
           FROM `zone`
          WHERE `version` = 0 AND `expansion` <= ? AND `min_status` = 0
          ORDER BY `long_name`'
    );
    $st->execute([max_expansion()]);
    $zones = array_map(function ($r) {
        return [
            'id' => (int)$r['id'], 'short' => $r['short'], 'name' => $r['name'], 'expansion' => (int)$r['expansion'],
            'x' => round((float)$r['x'], 1), 'y' => round((float)$r['y'], 1), 'z' => round((float)$r['z'], 1),
        ];
    }, $st->fetchAll());
    json_out(['zones' => $zones]);
}

if (isset($_GET['npc'])) {
    $q = trim((string)$_GET['npc']);
    if (strlen($q) < 3) {
        json_out(['spawns' => []]);
    }
    $like = '%' . str_replace(['\\', '%', '_', ' '], ['\\\\', '\\%', '\\_', '\\_'], $q) . '%';

    // npc_types names use "_" for spaces and "#" for named mobs.
    $st = db()->prepare(
        "SELECT n.`id` AS npc_id, TRIM(LEADING '#' FROM REPLACE(n.`name`, '_', ' ')) AS name,
                n.`level`, s2.`id` AS spawn2_id, s2.`zone`, z.`long_name`,
                s2.`x`, s2.`y`, s2.`z`, se.`chance`
           FROM `npc_types` n
           JOIN `spawnentry` se ON se.`npcID` = n.`id`
           JOIN `spawn2` s2 ON s2.`spawngroupID` = se.`spawngroupID` AND s2.`version` = 0
           JOIN `zone` z ON z.`short_name` = s2.`zone` AND z.`version` = 0
          WHERE n.`name` LIKE ? AND z.`expansion` <= ?
          ORDER BY (TRIM(LEADING '#' FROM REPLACE(n.`name`, '_', ' ')) = ?) DESC, n.`name`, z.`long_name`
          LIMIT 80"
    );
    $st->execute([$like, max_expansion(), $q]);
    $spawns = array_map(function ($r) {
        return [
            'npc_id' => (int)$r['npc_id'], 'name' => $r['name'], 'level' => (int)$r['level'],
            'spawn2_id' => (int)$r['spawn2_id'], 'zone' => $r['zone'], 'zone_name' => $r['long_name'],
            'chance' => (int)$r['chance'],
            'x' => round((float)$r['x'], 1), 'y' => round((float)$r['y'], 1), 'z' => round((float)$r['z'], 1),
        ];
    }, $st->fetchAll());
    json_out(['spawns' => $spawns]);
}

fail(400, 'bad_request', 'Nothing to look up.');
