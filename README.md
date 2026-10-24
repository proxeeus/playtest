# Playtest Control

A phone-friendly admin panel for an EQEmu (Trilogy) playtest server: teleport a logged-in
character to NPCs, players, zones or coordinates; repop zones; run GM commands as any
character; build finished test characters with `#testchar`.

PHP 7.4 + vanilla JS + hand CSS. No build step. Served by XAMPP at `http://<server-ip>/playtest/`.

## Setup

1. **Server build**: the panel needs the world/zone changes from the EQEmu branch
   `pr/playtest-admin` (console commands `repop`, `movepc`, `gmcmd`, `testchar`, and
   `get_client_positions` in the zone API).
2. **Enable the world telnet console** in `C:\eqemu\eqemu_config.json`, under `server.world`,
   then restart world:

   ```json
   "telnet": { "enabled": "true", "ip": "127.0.0.1", "port": "9001" }
   ```

   Keep `ip` at `127.0.0.1`: the console trusts localhost as admin with no password.
3. `api/config.php` (gitignored) holds the panel password and the cookie secret. Copy
   `api/config.example.php` to start a new one. DB credentials come from `eqemu_config.json`.
4. From the phone, open `http://<server LAN ip>/playtest/`, log in, then "Add to Home Screen".

## How it talks to the server

| What | How |
|------|-----|
| Zones, players, lock state | world console `api get_zone_list`, `api get_client_list`, `api lock_status` |
| Live NPC list and player positions | each zone's websocket API (`127.0.0.1:<zone port>`, login `admin` from localhost) |
| Teleport | console `movepc`, which sends `ServerOP_ZonePlayer`: the same `MovePC(GMSummon)` as `#summon` |
| Commands | console `gmcmd`: the zone runs the `#command` as that character, ignoring its status |
| Repop | console `repop`, then the zone runs `zone->Repop(force)` |
| Test characters | console `testchar` → a running zone parses it and picks the name → world builds it and writes the result to `data_buckets` `admin_testchar:<ticket>`, which the panel polls |
| Zone-ins | DB: `trilogy_zone_points` rows whose `target_zone` is that zone (the same rows v29c zoning uses); 999999 axes take the zone line's own coordinate |
| "Find NPC anywhere" | DB: `npc_types` → `spawnentry` → `spawn2` (expansion ≤ `max_expansion`) |

Bookmarks, the pre-teleport "Back" history, command history and the activity log live in the
browser's localStorage.

## Security

Anyone who has the panel password controls the server. Write requests need the
`X-Playtest: 1` header, so another site can't forge them (CSRF). Console input is restricted
to printable ASCII, which strips CR/LF injection.
