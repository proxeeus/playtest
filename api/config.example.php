<?php
/**
 * Copy to config.php and edit. config.php is gitignored.
 *
 * Database credentials and the world console port come from the EQEmu server's
 * own eqemu_config.json, so there is nothing to keep in sync.
 */
return [
    // Anyone on the LAN who knows this controls the server. Change it.
    'password'       => 'change-me',

    // Random string used to sign the login cookie. Changing it logs every device out.
    'session_secret' => 'replace-with-a-long-random-string',
    'session_days'   => 30,

    'eqemu_config'   => 'C:/eqemu/eqemu_config.json',

    // The world telnet console. It trusts 127.0.0.1 as admin and asks anyone else
    // for a login, so keep the host as 127.0.0.1 (Apache and world on one machine).
    // eqemu_config.json must enable it: server.world.telnet {"enabled": "true", "ip": "127.0.0.1", "port": "9001"}
    'console_host'   => '127.0.0.1',
    'console_port'   => null,   // null = server.world.telnet.port (9001 when unset)

    // Highest expansion offered for teleports and test characters
    // (0 classic, 1 Kunark, 2 Velious: what the Trilogy client has).
    'max_expansion'  => 2,
];
