<?php
/**
 * A zone's websocket API (zone/api_service.cpp), a minimal RFC 6455 client.
 *
 * Every zone process listens on TCP <console ip>:<its zone port>. Logging in as
 * "admin" from 127.0.0.1 needs no password (common/net/websocket_server.cpp).
 * Requests are {"id", "method", "params"}; replies carry the id back, errors don't.
 *
 *   $ws = new ZoneSocket(7001);
 *   $npcs = $ws->call('get_npc_list_detail');
 */
final class ZoneSocket
{
    private $fp;
    private $buf = '';
    private $seq = 0;

    public function __construct(int $port)
    {
        $fp = @stream_socket_client("tcp://127.0.0.1:$port", $errno, $errstr, 3);
        $errstr = trim((string)$errstr);
        if (!$fp) {
            throw new RuntimeException("Cannot reach the zone's API on port $port ($errstr).");
        }
        stream_set_timeout($fp, 8);
        $this->fp = $fp;

        $key = base64_encode(random_bytes(16));
        fwrite($fp,
            "GET / HTTP/1.1\r\n" .
            "Host: 127.0.0.1:$port\r\n" .
            "Upgrade: websocket\r\n" .
            "Connection: Upgrade\r\n" .
            "Sec-WebSocket-Key: $key\r\n" .
            "Sec-WebSocket-Version: 13\r\n\r\n"
        );

        while (($pos = strpos($this->buf, "\r\n\r\n")) === false) {
            $this->fill();
        }
        $head = substr($this->buf, 0, $pos);
        $this->buf = (string)substr($this->buf, $pos + 4);
        if (!preg_match('#^HTTP/1\.1 101#', $head)) {
            throw new RuntimeException('The zone refused the websocket upgrade: ' . strtok($head, "\r\n"));
        }

        $login = $this->call('login', ['admin', 'admin']);
        if (($login['status'] ?? '') !== 'Ok') {
            throw new RuntimeException('The zone API refused the localhost login.');
        }
    }

    public function __destruct()
    {
        if ($this->fp) {
            @fwrite($this->fp, $this->frame(0x8, ''));
            @fclose($this->fp);
        }
    }

    /** The "data" of the reply. Throws on an API error ("Zone must be loaded ..."). */
    public function call(string $method, array $params = [])
    {
        $id = (string)(++$this->seq);
        fwrite($this->fp, $this->frame(0x1, json_encode(['id' => $id, 'method' => $method, 'params' => $params])));

        $deadline = microtime(true) + 10;
        while (microtime(true) < $deadline) {
            $msg = json_decode($this->readMessage(), true);
            if (!is_array($msg)) {
                continue;
            }
            if (isset($msg['error'])) {
                throw new RuntimeException((string)$msg['error']);
            }
            if (($msg['type'] ?? '') === 'method' && ($msg['id'] ?? '') === $id) {
                return $msg['data'] ?? null;
            }
            // anything else is a subscription event: skip it
        }
        throw new RuntimeException("The zone did not answer $method in time.");
    }

    private function fill(): void
    {
        $chunk = fread($this->fp, 262144);
        if ($chunk === false || $chunk === '') {
            $meta = stream_get_meta_data($this->fp);
            if (feof($this->fp) || $meta['timed_out']) {
                throw new RuntimeException('The zone closed the connection.');
            }
            usleep(5000);
            return;
        }
        $this->buf .= $chunk;
    }

    private function need(int $n): void
    {
        while (strlen($this->buf) < $n) {
            $this->fill();
        }
    }

    /** One complete text message, answering pings on the way. */
    private function readMessage(): string
    {
        $message = '';
        while (true) {
            $this->need(2);
            $b0 = ord($this->buf[0]);
            $b1 = ord($this->buf[1]);
            $fin    = ($b0 & 0x80) !== 0;
            $opcode = $b0 & 0x0f;
            $masked = ($b1 & 0x80) !== 0;
            $len    = $b1 & 0x7f;
            $off    = 2;

            if ($len === 126) {
                $this->need(4);
                $len = unpack('n', substr($this->buf, 2, 2))[1];
                $off = 4;
            } elseif ($len === 127) {
                $this->need(10);
                $parts = unpack('N2', substr($this->buf, 2, 8));
                $len = ($parts[1] << 32) | $parts[2];
                $off = 10;
            }

            $mask = '';
            if ($masked) {
                $this->need($off + 4);
                $mask = substr($this->buf, $off, 4);
                $off += 4;
            }

            $this->need($off + $len);
            $payload = (string)substr($this->buf, $off, $len);
            $this->buf = (string)substr($this->buf, $off + $len);
            if ($masked) {
                for ($i = 0; $i < $len; $i++) {
                    $payload[$i] = $payload[$i] ^ $mask[$i % 4];
                }
            }

            if ($opcode === 0x9) {           // ping
                fwrite($this->fp, $this->frame(0xA, $payload));
                continue;
            }
            if ($opcode === 0xA) {           // pong
                continue;
            }
            if ($opcode === 0x8) {           // close
                throw new RuntimeException('The zone closed the connection.');
            }

            $message .= $payload;            // text (0x1) or continuation (0x0)
            if ($fin) {
                return $message;
            }
        }
    }

    /** A client frame: always masked (RFC 6455 5.3). */
    private function frame(int $opcode, string $payload): string
    {
        $len  = strlen($payload);
        $head = chr(0x80 | $opcode);
        if ($len < 126) {
            $head .= chr(0x80 | $len);
        } elseif ($len < 65536) {
            $head .= chr(0x80 | 126) . pack('n', $len);
        } else {
            $head .= chr(0x80 | 127) . pack('NN', 0, $len);
        }
        $mask = random_bytes(4);
        $masked = '';
        for ($i = 0; $i < $len; $i++) {
            $masked .= $payload[$i] ^ $mask[$i % 4];
        }
        return $head . $mask . $masked;
    }
}
