<?php
/**
 * GET ?zones=1        -> every zone the Trilogy client has, with safe spots
 * GET ?zoneins=<zone> -> arrival spots in that zone, one per zone line leading in (trilogy_zone_points)
 * GET ?npc=<text>     -> spawn points of matching NPCs in any zone (from the DB)
 */
require __DIR__ . '/bootstrap.php';
require_auth();

if (isset($_GET['zones'])) {
    $st = db()->prepare(
        'SELECT z.`zoneidnumber` AS id, z.`short_name` AS short, z.`long_name` AS name, z.`expansion`,
                z.`safe_x` AS x, z.`safe_y` AS y, z.`safe_z` AS z,
                (SELECT COUNT(DISTINCT t.`zone`) FROM `trilogy_zone_points` t
                   JOIN `zone` f ON f.`short_name` = t.`zone` AND f.`version` = 0
                  WHERE t.`target_zone` = z.`short_name`) AS zoneins
           FROM `zone` z
          WHERE z.`version` = 0 AND z.`expansion` <= ? AND z.`min_status` = 0
          ORDER BY z.`long_name`'
    );
    $st->execute([max_expansion()]);
    $zones = array_map(function ($r) {
        return [
            'id' => (int)$r['id'], 'short' => $r['short'], 'name' => $r['name'], 'expansion' => (int)$r['expansion'],
            'x' => round((float)$r['x'], 1), 'y' => round((float)$r['y'], 1), 'z' => round((float)$r['z'], 1),
            'zoneins' => (int)$r['zoneins'],
        ];
    }, $st->fetchAll());
    json_out(['zones' => $zones]);
}

/**
 * GET ?zoneins=<short> -> where a character arrives in that zone from each zone line
 * leading into it, from trilogy_zone_points (the v29c client's zone lines; the Trilogy
 * zoning path, zone/trilogy_client.cpp CheckTrilogyZoneLines, reads the same rows).
 */
if (isset($_GET['zoneins'])) {
    $zone = valid_zone_short($_GET['zoneins']);
    $st = db()->prepare(
        'SELECT t.`zone` AS from_short, f.`long_name` AS from_name,
                t.`x`, t.`y`, t.`z`, t.`target_x`, t.`target_y`, t.`target_z`
           FROM `trilogy_zone_points` t
           JOIN `zone` f ON f.`short_name` = t.`zone` AND f.`version` = 0 -- drops rows from unknown zones (a "warslikswoods" typo row)
          WHERE t.`target_zone` = ?
          ORDER BY (t.`zone` = t.`target_zone`), f.`long_name`, t.`id`'
    );
    $st->execute([$zone]);

    // 999999 = keep the coordinate the player has when crossing the line: in the
    // source zone that is the line's own coordinate (cabeast/cabwest share coordinates).
    $axis = function ($target, $line) {
        return abs((float)$target) >= 999998 ? round((float)$line, 1) : round((float)$target, 1);
    };

    $out  = [];
    $seen = [];
    foreach ($st->fetchAll() as $r) {
        $p = [
            'from'      => $r['from_short'],
            'from_name' => $r['from_name'] ?: $r['from_short'],
            'same_zone' => $r['from_short'] === $zone,
            'x' => $axis($r['target_x'], $r['x']),
            'y' => $axis($r['target_y'], $r['y']),
            'z' => $axis($r['target_z'], $r['z']),
        ];
        // Several trigger boxes often land on the same spot: list each arrival once.
        $key = $p['from'] . '|' . round($p['x']) . '|' . round($p['y']) . '|' . round($p['z']);
        if (isset($seen[$key])) {
            continue;
        }
        $seen[$key] = true;
        $out[] = $p;
    }
    json_out(['zone' => $zone, 'zoneins' => $out]);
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
