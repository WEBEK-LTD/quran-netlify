<?php
declare(strict_types=1);

namespace NQ\Core;

/**
 * Country and city of an IP address, from a database kept on this server — the address itself is
 * never sent anywhere and never stored (only the country code and city name are kept).
 *
 * Database: DB-IP «IP to City Lite» (CC BY 4.0, https://db-ip.com — the dashboard shows the credit),
 * as packaged on the npm registry by ip-location-db (@ip-location-db/dbip-city-mmdb). The server
 * fetches it by itself in the background (about 64 MB, once, then monthly) into storage/geo/;
 * until it is there lookups simply return null.
 *
 * The files are MaxMind DB (.mmdb); this is a small reader of that format (search tree + data section).
 */
final class Geo
{
    private const PACKAGE = 'https://registry.npmjs.org/@ip-location-db/dbip-city-mmdb/latest';
    private const REFRESH_DAYS = 32;
    private const RETRY_HOURS = 6;
    private const FILES = ['dbip-city-ipv4.mmdb' => 4, 'dbip-city-ipv6.mmdb' => 6];

    /** @var array<int,Geo|false> */
    private static array $open = [];

    /** @var resource */
    private $fh;
    private int $nodeCount;
    private int $recordSize;
    private int $ipVersion;
    private int $treeSize;
    private int $dataStart;

    public static function dir(): string
    {
        if (Config::baseDir() === '') {
            throw new \RuntimeException('geo: config not loaded');
        }
        return Config::storageDir('geo');
    }

    /**
     * → ['country' => 'EG', 'city' => 'Cairo'] or null (unknown address, private network, no database yet).
     */
    public static function lookup(string $ip): ?array
    {
        $bin = @inet_pton($ip);
        if ($bin === false || !filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
            return null;
        }
        // IPv4-mapped IPv6 (::ffff:a.b.c.d) → IPv4
        if (strlen($bin) === 16 && substr($bin, 0, 12) === str_repeat("\0", 10) . "\xff\xff") {
            $bin = substr($bin, 12);
        }
        $v = strlen($bin) === 4 ? 4 : 6;
        try {
            $db = self::db($v);
            if ($db === null) {
                return null;
            }
            $rec = $db->find($bin);
        } catch (\Throwable $e) {
            return null;
        }
        if (!is_array($rec)) {
            return null;
        }
        $cc = strtoupper((string) ($rec['country_code'] ?? ''));
        if (!preg_match('/^[A-Z]{2}$/', $cc)) {
            return null;
        }
        $city = trim((string) ($rec['city'] ?? ''));
        return ['country' => $cc, 'city' => $city !== '' ? mb_substr($city, 0, 80) : null];
    }

    /** Whether the database is on this server (and when it was fetched). */
    public static function status(): array
    {
        $f = self::dir() . '/dbip-city-ipv4.mmdb';
        $have = is_file($f) && is_file(self::dir() . '/dbip-city-ipv6.mmdb');
        return [
            'ready' => $have,
            'updated_at' => $have ? gmdate('c', (int) filemtime($f)) : null,
            'version' => is_file(self::dir() . '/version.txt') ? trim((string) file_get_contents(self::dir() . '/version.txt')) : null,
        ];
    }

    private static function db(int $v): ?Geo
    {
        if (!array_key_exists($v, self::$open)) {
            $file = self::dir() . '/' . array_search($v, self::FILES, true);
            self::$open[$v] = is_file($file) ? (self::openFile($file) ?? false) : false;
        }
        return self::$open[$v] === false ? null : self::$open[$v];
    }

    private static function openFile(string $file): ?Geo
    {
        $fh = @fopen($file, 'rb');
        if ($fh === false) {
            return null;
        }
        $size = (int) filesize($file);
        $tail = min($size, 128 * 1024);
        fseek($fh, $size - $tail);
        $buf = (string) fread($fh, $tail);
        $at = strrpos($buf, "\xAB\xCD\xEFMaxMind.com");
        if ($at === false) {
            fclose($fh);
            return null;
        }
        $g = new self();
        $g->fh = $fh;
        $metaStart = $size - $tail + $at + 14;
        [$meta] = $g->decode($metaStart, $metaStart);
        if (!is_array($meta)) {
            fclose($fh);
            return null;
        }
        $g->nodeCount = (int) $meta['node_count'];
        $g->recordSize = (int) $meta['record_size'];
        $g->ipVersion = (int) $meta['ip_version'];
        if (!in_array($g->recordSize, [24, 28, 32], true) || $g->nodeCount <= 0) {
            fclose($fh);
            return null;
        }
        $g->treeSize = intdiv($g->recordSize * 2, 8) * $g->nodeCount;
        $g->dataStart = $g->treeSize + 16;
        return $g;
    }

    private function __construct()
    {
    }

    /** @return mixed the record for this address, or null */
    private function find(string $bin)
    {
        $bits = strlen($bin) * 8;
        $node = 0;
        // an IPv4 address in an IPv6 tree sits under ::/96
        if ($this->ipVersion === 6 && $bits === 32) {
            for ($i = 0; $i < 96 && $node < $this->nodeCount; $i++) {
                $node = $this->record($node, 0);
            }
        }
        for ($i = 0; $i < $bits && $node < $this->nodeCount; $i++) {
            $bit = (ord($bin[$i >> 3]) >> (7 - ($i & 7))) & 1;
            $node = $this->record($node, $bit);
        }
        if ($node <= $this->nodeCount) {
            return null;   // == node_count: not in the database
        }
        $off = $node - $this->nodeCount - 16;
        [$val] = $this->decode($this->dataStart + $off, $this->dataStart);
        return $val;
    }

    private function read(int $pos, int $len): string
    {
        if ($len === 0) {
            return '';
        }
        fseek($this->fh, $pos);
        $s = (string) fread($this->fh, $len);
        if (strlen($s) !== $len) {
            throw new \RuntimeException('geo: short read');
        }
        return $s;
    }

    private function record(int $node, int $side): int
    {
        $rs = $this->recordSize;
        if ($rs === 24) {
            $b = $this->read($node * 6 + $side * 3, 3);
            return (ord($b[0]) << 16) | (ord($b[1]) << 8) | ord($b[2]);
        }
        if ($rs === 32) {
            $b = $this->read($node * 8 + $side * 4, 4);
            return (int) unpack('N', $b)[1];
        }
        $b = $this->read($node * 7, 7);   // 28: two 28-bit records, the middle byte shares their top nibbles
        if ($side === 0) {
            return ((ord($b[3]) & 0xF0) << 20) | (ord($b[0]) << 16) | (ord($b[1]) << 8) | ord($b[2]);
        }
        return ((ord($b[3]) & 0x0F) << 24) | (ord($b[4]) << 16) | (ord($b[5]) << 8) | ord($b[6]);
    }

    /**
     * Decode one value at $pos. Pointers are relative to $base (the data section; the metadata uses its own start).
     * @return array{0:mixed,1:int} value and the position after it
     */
    private function decode(int $pos, int $base, int $depth = 0): array
    {
        if ($depth > 32) {
            throw new \RuntimeException('geo: too deep');
        }
        $ctrl = ord($this->read($pos, 1));
        $pos++;
        $type = $ctrl >> 5;
        if ($type === 1) {   // pointer
            $ss = ($ctrl >> 3) & 3;
            $v = $ctrl & 7;
            $b = $this->read($pos, $ss + 1);
            $pos += $ss + 1;
            if ($ss === 0) {
                $p = ($v << 8) | ord($b[0]);
            } elseif ($ss === 1) {
                $p = (($v << 16) | (ord($b[0]) << 8) | ord($b[1])) + 2048;
            } elseif ($ss === 2) {
                $p = (($v << 24) | (ord($b[0]) << 16) | (ord($b[1]) << 8) | ord($b[2])) + 526336;
            } else {
                $p = (int) unpack('N', $b)[1];
            }
            [$val] = $this->decode($base + $p, $base, $depth + 1);
            return [$val, $pos];
        }
        if ($type === 0) {
            $type = 7 + ord($this->read($pos, 1));
            $pos++;
        }
        $size = $ctrl & 0x1F;
        if ($size >= 29) {
            $n = $size - 28;
            $b = $this->read($pos, $n);
            $pos += $n;
            if ($n === 1) {
                $size = 29 + ord($b[0]);
            } elseif ($n === 2) {
                $size = 285 + ((ord($b[0]) << 8) | ord($b[1]));
            } else {
                $size = 65821 + ((ord($b[0]) << 16) | (ord($b[1]) << 8) | ord($b[2]));
            }
        }
        switch ($type) {
            case 2:   // utf-8 string
            case 4:   // bytes
                return [$this->read($pos, $size), $pos + $size];
            case 3:   // double
                return [(float) unpack('E', $this->read($pos, 8))[1], $pos + 8];
            case 15:  // float
                return [(float) unpack('G', $this->read($pos, 4))[1], $pos + 4];
            case 5: case 6: case 9: case 10:   // unsigned ints (big-endian, $size bytes)
                $n = 0;
                foreach (str_split($this->read($pos, $size)) as $c) {
                    $n = $size > 7 ? 0 : (($n << 8) | ord($c));
                }
                return [$size === 0 ? 0 : $n, $pos + $size];
            case 8:   // int32
                $b = str_pad($this->read($pos, $size), 4, "\0", STR_PAD_LEFT);
                $n = (int) unpack('N', $b)[1];
                return [$n >= 0x80000000 ? $n - 0x100000000 : $n, $pos + $size];
            case 7:   // map
                $out = [];
                for ($i = 0; $i < $size; $i++) {
                    [$k, $pos] = $this->decode($pos, $base, $depth + 1);
                    [$v, $pos] = $this->decode($pos, $base, $depth + 1);
                    $out[(string) $k] = $v;
                }
                return [$out, $pos];
            case 11:  // array
                $out = [];
                for ($i = 0; $i < $size; $i++) {
                    [$v, $pos] = $this->decode($pos, $base, $depth + 1);
                    $out[] = $v;
                }
                return [$out, $pos];
            case 14:  // boolean
                return [$size !== 0, $pos];
            default:
                return [null, $pos];
        }
    }

    // ── keeping the database on the server ────────────────────────────────────

    /** From the background tick: fetch the database when missing or a month old (one try every few hours). */
    public static function maintain(): void
    {
        $dir = self::dir();
        $v4 = $dir . '/dbip-city-ipv4.mmdb';
        if ((string) Config::get('geo_package', self::PACKAGE) === '') {
            return;
        }
        $fresh = is_file($v4) && filemtime($v4) > time() - self::REFRESH_DAYS * 86400 && is_file($dir . '/dbip-city-ipv6.mmdb');
        if ($fresh) {
            return;
        }
        $try = $dir . '/last-try';
        clearstatcache(true, $try);
        $m = @filemtime($try);
        if ($m !== false && $m > time() - self::RETRY_HOURS * 3600) {
            return;
        }
        @touch($try);
        try {
            self::update();
        } catch (\Throwable $e) {
            error_log('[nq] geo database update failed: ' . $e->getMessage());
        }
    }

    /** Download the latest package and put its two .mmdb files in place. */
    public static function update(): string
    {
        @set_time_limit(300);
        $dir = self::dir();
        $pkg = (string) Config::get('geo_package', self::PACKAGE);   // tests point this at tests/fake-upstream.php
        if ($pkg === '') {
            throw new \RuntimeException('geo_package is off in config.php');
        }
        $info = json_decode((string) self::fetch($pkg, $dir . '/latest.json', 1 << 20), true);
        $url = is_array($info) ? (string) ($info['dist']['tarball'] ?? '') : '';
        $version = is_array($info) ? (string) ($info['version'] ?? '') : '';
        $sri = is_array($info) ? (string) ($info['dist']['integrity'] ?? '') : '';
        $host = static fn (string $u): string => strtolower((string) parse_url($u, PHP_URL_SCHEME) . '://' . parse_url($u, PHP_URL_HOST) . ':' . parse_url($u, PHP_URL_PORT));
        if ($host($url) !== $host($pkg) || !preg_match('~^[a-z]+://[^?#]+/[A-Za-z0-9._-]+\.tgz$~', $url)) {
            throw new \RuntimeException('unexpected package address');
        }
        $tgz = $dir . '/package.tgz';
        self::fetch($url, $tgz, 300 << 20);
        if (preg_match('/^sha512-(.+)$/', $sri, $m) && !hash_equals(base64_decode($m[1]), hash_file('sha512', $tgz, true))) {
            @unlink($tgz);
            throw new \RuntimeException('package checksum mismatch');
        }
        $got = self::untar($tgz, $dir, array_keys(self::FILES));
        @unlink($tgz);
        @unlink($dir . '/latest.json');
        if (count($got) !== count(self::FILES)) {
            throw new \RuntimeException('package without the database files');
        }
        foreach ($got as $name) {
            rename($dir . '/' . $name . '.new', $dir . '/' . $name);
        }
        @file_put_contents($dir . '/version.txt', $version);
        self::$open = [];
        return $version;
    }

    /** GET $url into $file (at most $max bytes) → the file's contents when small, else ''. */
    private static function fetch(string $url, string $file, int $max): string
    {
        $out = fopen($file, 'wb');
        if ($out === false) {
            throw new \RuntimeException('storage/geo is not writable');
        }
        $ch = curl_init($url);
        $total = 0;
        curl_setopt_array($ch, [
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_MAXREDIRS => 3,
            CURLOPT_CONNECTTIMEOUT => 15,
            CURLOPT_TIMEOUT => 240,
            CURLOPT_USERAGENT => 'nuralquran-api',
            CURLOPT_WRITEFUNCTION => static function ($ch, string $chunk) use ($out, &$total, $max): int {
                $total += strlen($chunk);
                if ($total > $max) {
                    return 0;
                }
                return (int) fwrite($out, $chunk);
            },
        ]);
        $ok = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
        fclose($out);
        if ($ok === false || $code !== 200) {
            @unlink($file);
            throw new \RuntimeException("download failed ($code)");
        }
        return $max <= (1 << 20) ? (string) file_get_contents($file) : '';
    }

    /**
     * Extract the named files of a .tgz (plain ustar, as npm packs) into $dir as <name>.new.
     * @param list<string> $want
     * @return list<string> the names extracted
     */
    private static function untar(string $tgz, string $dir, array $want): array
    {
        $gz = gzopen($tgz, 'rb');
        if ($gz === false) {
            throw new \RuntimeException('cannot open the package');
        }
        $got = [];
        try {
            while (true) {
                $h = self::gzread($gz, 512);
                if (strlen($h) < 512 || trim($h, "\0") === '') {
                    break;
                }
                $name = rtrim(substr($h, 0, 100), "\0");
                $prefix = rtrim(substr($h, 345, 155), "\0");
                if ($prefix !== '') {
                    $name = $prefix . '/' . $name;
                }
                $size = (int) octdec(trim(substr($h, 124, 12), "\0 "));
                $typ = $h[156];
                $base = basename($name);
                $pad = (512 - $size % 512) % 512;
                if (($typ === '0' || $typ === "\0") && in_array($base, $want, true)) {
                    $out = fopen($dir . '/' . $base . '.new', 'wb');
                    $left = $size;
                    while ($left > 0) {
                        $chunk = self::gzread($gz, min($left, 1 << 20));
                        if ($chunk === '') {
                            throw new \RuntimeException('package cut short');
                        }
                        fwrite($out, $chunk);
                        $left -= strlen($chunk);
                    }
                    fclose($out);
                    $got[] = $base;
                    self::gzread($gz, $pad);
                } else {
                    $skip = $size + $pad;
                    while ($skip > 0) {
                        $n = strlen(self::gzread($gz, min($skip, 1 << 20)));
                        if ($n === 0) {
                            break 2;
                        }
                        $skip -= $n;
                    }
                }
            }
        } finally {
            gzclose($gz);
        }
        return $got;
    }

    /** @param resource $gz */
    private static function gzread($gz, int $len): string
    {
        $s = '';
        while (strlen($s) < $len) {
            $c = gzread($gz, $len - strlen($s));
            if ($c === false || $c === '') {
                break;
            }
            $s .= $c;
        }
        return $s;
    }
}
