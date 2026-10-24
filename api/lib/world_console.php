<?php
/**
 * The world server's telnet console (world/console.cpp).
 *
 * From 127.0.0.1 the console logs us in as admin without a password and shows a
 * "> " prompt after every command, so a command's output is everything up to the
 * next prompt. One connection runs any number of commands.
 *
 *   $wc = new WorldConsole();
 *   $zones = $wc->json('api get_zone_list');   // {"data": [...], ...}
 *   $r     = $wc->json('repop 12 force');      // {"ok": true, "message": "..."}
 */
final class WorldConsole
{
    private $fp;

    public function __construct()
    {
        // common/eqemu_config.cpp: server.world.telnet {enabled, ip, port = 9001}
        $telnet = eqemu_cfg()['world']['telnet'] ?? [];
        $host = (string)(cfg('console_host') ?? '127.0.0.1');
        $port = (int)(cfg('console_port') ?? ($telnet['port'] ?? 9001));

        $fp = @stream_socket_client("tcp://$host:$port", $errno, $errstr, 3);
        $errstr = trim((string)$errstr);
        if (!$fp) {
            if (($telnet['enabled'] ?? 'false') !== 'true') {
                throw new WorldOffline('The world telnet console is off. Add "telnet": {"enabled": "true", "ip": "127.0.0.1", "port": "9001"} under server.world in eqemu_config.json and restart world.');
            }
            throw new WorldOffline("The world server is not running (console $host:$port: $errstr).");
        }
        stream_set_timeout($fp, 8);
        $this->fp = $fp;

        $banner = $this->readUntilPrompt();
        if (strpos($banner, 'assuming admin') === false) {
            throw new RuntimeException('The world console did not trust this connection as localhost. Set console_host to 127.0.0.1.');
        }
    }

    public function __destruct()
    {
        if ($this->fp) {
            @fwrite($this->fp, "quit\n");
            @fclose($this->fp);
        }
    }

    /** Raw text output of one command, prompt stripped. */
    public function run(string $command): string
    {
        $command = console_text($command, 500);
        fwrite($this->fp, $command . "\n");
        $out = $this->readUntilPrompt();
        return trim(str_replace("\r", '', $out));
    }

    /** A command that answers with JSON (the "api" calls and the admin panel commands). */
    public function json(string $command): array
    {
        $out   = $this->run($command);
        $start = strpos($out, '{');
        $end   = strrpos($out, '}');
        if ($start === false || $end === false) {
            throw new RuntimeException('Unexpected console reply to "' . strtok($command, ' ') . '": ' . substr($out, 0, 200));
        }
        $data = json_decode(substr($out, $start, $end - $start + 1), true);
        if (!is_array($data)) {
            throw new RuntimeException('Unreadable console reply to "' . strtok($command, ' ') . '".');
        }
        return $data;
    }

    /** One of the admin panel commands: {"ok": bool, "message": "..."}. Old servers answer "Command not found". */
    public function admin(string $command): array
    {
        $out = $this->run($command);
        if (strpos($out, 'Command not found') !== false) {
            return ['ok' => false, 'message' => 'This world server predates the admin panel commands; rebuild it from the pr/playtest-admin branch.'];
        }
        $start = strpos($out, '{');
        $data  = $start === false ? null : json_decode(substr($out, $start), true);
        return is_array($data) ? $data : ['ok' => false, 'message' => $out];
    }

    private function readUntilPrompt(): string
    {
        $buf = '';
        $deadline = microtime(true) + 8;
        while (microtime(true) < $deadline) {
            $chunk = fread($this->fp, 65536);
            if ($chunk === false || $chunk === '') {
                if (feof($this->fp)) {
                    break;
                }
                $meta = stream_get_meta_data($this->fp);
                if ($meta['timed_out']) {
                    break;
                }
                usleep(10000);
                continue;
            }
            $buf .= $chunk;
            if (substr($buf, -2) === '> ') {
                return substr($buf, 0, -2);
            }
        }
        throw new RuntimeException('The world console did not answer in time.');
    }
}

final class WorldOffline extends RuntimeException
{
}

/** The console, or a 503 the UI shows as "server offline". */
function world(): WorldConsole {
    static $wc = null;
    if ($wc === null) {
        try {
            $wc = new WorldConsole();
        } catch (WorldOffline $e) {
            fail(503, 'world_offline', $e->getMessage());
        }
    }
    return $wc;
}

/** Running zone servers keyed by zone server id (api get_zone_list). */
function running_zones(): array {
    $r = world()->json('api get_zone_list');
    $out = [];
    foreach ($r['data'] ?? [] as $z) {
        $out[(int)$z['id']] = $z;
    }
    return $out;
}
