<?php
declare(strict_types=1);

namespace NQ\Core;

/**
 * Automatic greeting on the morning of Ramadan, the two Eids, Arafah and the Hijri new year: one phone notification
 * per occasion, sent by the cron worker (tools/push-worker.php) once Makkah time passes the chosen hour.
 *
 * Dates: app/data/occasions.json (scripts/occasion-push-data.mjs, Umm al-Qura). The moon sighting can move a day:
 * the admins shift an occasion a day earlier / later, skip it, or turn the whole thing off (dashboard → المناسبات).
 * Texts: the bundled ones, with the sheikh's edits (content kind 'occasions') merged over them, in the device language.
 * Who: phones registered for notifications (not muted «news»), on app versions before 1.0.6 only — from 1.0.6 the app
 * schedules this greeting itself at the member's own time, and a member who turned it off there must not get it here.
 */
final class OccasionPush
{
    public const SETTING = 'occasion_push';
    private const SENT = 'occasion_push_sent';
    private const TZ = 'Asia/Riyadh';
    public const LOCAL_SINCE = '1.0.6';
    private const LANGS = ['ar', 'en', 'tr', 'fr', 'ur', 'id'];
    private const STALE_DAYS = 180;

    /** @return array{on:bool, hour:int, shift:array<string,int>, skip:array<string,bool>} */
    public static function config(): array
    {
        $row = Db::one('SELECT value FROM app_settings WHERE name = ?', [self::SETTING]);
        $v = $row ? json_decode((string) $row['value'], true) : null;
        $v = is_array($v) ? $v : [];
        $shift = [];
        foreach ((array) ($v['shift'] ?? []) as $k => $n) {
            if (is_string($k) && preg_match('/^[a-z-]+-\d{4}$/', $k) && in_array((int) $n, [-1, 1], true)) {
                $shift[$k] = (int) $n;
            }
        }
        $skip = [];
        foreach ((array) ($v['skip'] ?? []) as $k => $b) {
            if (is_string($k) && preg_match('/^[a-z-]+-\d{4}$/', $k) && $b) {
                $skip[$k] = true;
            }
        }
        return [
            'on' => array_key_exists('on', $v) ? (bool) $v['on'] : true,
            'hour' => max(5, min(22, (int) ($v['hour'] ?? 9))),
            'shift' => $shift,
            'skip' => $skip,
        ];
    }

    /** PUT /admin/occasion-push body → saved config. */
    public static function saveConfig(array $b): array
    {
        $cur = self::config();
        $next = [
            'on' => array_key_exists('on', $b) ? (bool) $b['on'] : $cur['on'],
            'hour' => array_key_exists('hour', $b) ? (int) $b['hour'] : $cur['hour'],
            'shift' => is_array($b['shift'] ?? null) ? $b['shift'] : $cur['shift'],
            'skip' => is_array($b['skip'] ?? null) ? $b['skip'] : $cur['skip'],
        ];
        if ($next['hour'] < 5 || $next['hour'] > 22) {
            throw ApiError::validation(['hour' => 'الساعة بين ٥ صباحًا و١٠ مساءً.']);
        }
        Db::exec(
            'INSERT INTO app_settings (name, value, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = VALUES(updated_at)',
            [self::SETTING, json_encode($next, JSON_UNESCAPED_UNICODE), Db::now()]
        );
        return self::config();
    }

    /** @return array{ids:list<string>, texts:array<string,array>, dates:list<array{key:string,id:string,hy:int,date:string}>} */
    private static function data(): array
    {
        static $d = null;
        if ($d === null) {
            $raw = @file_get_contents(dirname(__DIR__) . '/data/occasions.json');
            $d = is_string($raw) ? json_decode($raw, true) : null;
            if (!is_array($d) || !is_array($d['dates'] ?? null)) {
                $d = ['ids' => [], 'texts' => [], 'dates' => []];
            }
        }
        return $d;
    }

    /** The texts of an occasion with the sheikh's edits merged over the bundled ones. */
    private static function texts(string $id): array
    {
        $t = self::data()['texts'][$id] ?? [];
        try {
            $row = Db::one("SELECT data, deleted FROM content_items WHERE kind = 'occasions' AND item_id = ?", [$id]);
        } catch (\Throwable) {
            $row = null;
        }
        if ($row && (int) $row['deleted'] !== 1) {
            $o = json_decode((string) $row['data'], true);
            foreach (['name', 'title', 'body'] as $k) {
                if (is_array($o[$k] ?? null) && is_string($o[$k][0] ?? null) && trim($o[$k][0]) !== '') {
                    $t[$k] = $o[$k];
                }
            }
        }
        return $t;
    }

    private static function digits(int $n, string $lang): string
    {
        $s = (string) $n;
        return $lang === 'ar' ? strtr($s, ['0' => '٠', '1' => '١', '2' => '٢', '3' => '٣', '4' => '٤', '5' => '٥', '6' => '٦', '7' => '٧', '8' => '٨', '9' => '٩']) : $s;
    }

    /** title / body per language, {year} filled. @return array<string,array{title:string,body:string}> */
    public static function message(string $id, int $hy): array
    {
        $t = self::texts($id);
        $era = ['ar' => 'هـ', 'en' => 'AH', 'tr' => 'H', 'fr' => 'AH', 'ur' => 'ھ', 'id' => 'H'];
        $out = [];
        foreach (self::LANGS as $i => $lang) {
            $year = trim(self::digits($hy, $lang) . ' ' . $era[$lang]);
            $pick = static function (string $k) use ($t, $i, $year): string {
                $arr = is_array($t[$k] ?? null) ? $t[$k] : [];
                $s = (string) (($arr[$i] ?? '') !== '' ? $arr[$i] : ($arr[0] ?? ''));
                return str_replace('{year}', $year, $s);
            };
            $title = $pick('title') !== '' ? $pick('title') : $pick('name');
            $out[$lang] = ['title' => mb_substr($title, 0, 150), 'body' => mb_substr($pick('body'), 0, 500)];
        }
        return $out;
    }

    /** The sending day of an occasion (Makkah date, with the admins' shift). */
    private static function sendDay(array $item, array $cfg): string
    {
        $shift = $cfg['shift'][$item['key']] ?? 0;
        return $shift === 0 ? $item['date'] : (new \DateTimeImmutable($item['date'] . ' 12:00:00', new \DateTimeZone('UTC')))->modify(($shift > 0 ? '+' : '') . $shift . ' day')->format('Y-m-d');
    }

    /** @return array<string,string> key → sent at (UTC) */
    private static function sent(): array
    {
        $row = Db::one('SELECT value FROM app_settings WHERE name = ?', [self::SENT]);
        $v = $row ? json_decode((string) $row['value'], true) : null;
        return is_array($v) ? $v : [];
    }

    /** The coming occasions for the dashboard: key, id, name, Hijri year, date, sending day, state. */
    public static function upcoming(int $count = 6): array
    {
        $cfg = self::config();
        $sent = self::sent();
        $today = (new \DateTimeImmutable('now', new \DateTimeZone(self::TZ)))->format('Y-m-d');
        $out = [];
        foreach (self::data()['dates'] as $it) {
            $day = self::sendDay($it, $cfg);
            if ($day < $today) {
                continue;
            }
            $msg = self::message($it['id'], (int) $it['hy']);
            $out[] = [
                'key' => $it['key'], 'id' => $it['id'], 'hy' => (int) $it['hy'], 'date' => $it['date'], 'send_day' => $day,
                'shift' => $cfg['shift'][$it['key']] ?? 0, 'skip' => isset($cfg['skip'][$it['key']]),
                'sent_at' => $sent[$it['key']] ?? null, 'title' => $msg['ar']['title'], 'body' => $msg['ar']['body'],
            ];
            if (count($out) >= $count) {
                break;
            }
        }
        return $out;
    }

    /** Phones that get it: registered, not muted, app before 1.0.6. @return list<int> */
    public static function deviceIds(): array
    {
        $rows = Db::all(
            "SELECT d.id, d.app_version FROM devices d LEFT JOIN community_profiles cp ON cp.user_id = d.user_id
             WHERE d.last_seen_at >= ? AND (cp.user_id IS NULL OR FIND_IN_SET('news', cp.muted_types) = 0)",
            [Db::now(-self::STALE_DAYS * 86400)]
        );
        $ids = [];
        foreach ($rows as $r) {
            $v = trim((string) $r['app_version']);
            if ($v === '' || !preg_match('/^\d+(\.\d+)*$/', $v) || version_compare($v, self::LOCAL_SINCE, '<')) {
                $ids[] = (int) $r['id'];
            }
        }
        return $ids;
    }

    /**
     * Called by the cron worker every minute: queue today's greeting once the hour has come (Makkah time).
     * Only the occasion of today (a missed day is not sent late). Returns how many phones were queued.
     */
    public static function tick(?\DateTimeImmutable $now = null): int
    {
        $cfg = self::config();
        if (!$cfg['on']) {
            return 0;
        }
        $now = ($now ?? new \DateTimeImmutable('now'))->setTimezone(new \DateTimeZone(self::TZ));
        if ((int) $now->format('G') < $cfg['hour']) {
            return 0;
        }
        $today = $now->format('Y-m-d');
        $sent = self::sent();
        $queued = 0;
        foreach (self::data()['dates'] as $it) {
            if (self::sendDay($it, $cfg) !== $today || isset($sent[$it['key']]) || isset($cfg['skip'][$it['key']])) {
                continue;
            }
            // mark first: a crash must not send twice
            $sent[$it['key']] = Db::now();
            Db::exec(
                'INSERT INTO app_settings (name, value, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = VALUES(updated_at)',
                [self::SENT, json_encode(array_slice($sent, -60, null, true)), Db::now()]
            );
            $msg = self::message($it['id'], (int) $it['hy']);
            $payload = (string) json_encode([
                'type' => 'news', 'title' => $msg['ar']['title'], 'body' => $msg['ar']['body'],
                'data' => ['path' => '/calendar'], 'collapse' => 'occasion-' . $it['key'], 'i18n' => $msg,
            ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $at = Db::now();
            foreach (array_chunk(self::deviceIds(), 500) as $chunk) {
                $vals = implode(',', array_fill(0, count($chunk), "(?, ?, 'pending', 0, ?, ?)"));
                $args = [];
                foreach ($chunk as $id) {
                    array_push($args, $id, $payload, $at, $at);
                }
                $queued += Db::exec("INSERT INTO push_queue (device_id, payload, status, attempts, next_attempt_at, created_at) VALUES $vals", $args);
            }
        }
        if ($queued > 0) {
            Background::$pushPending = true;
        }
        return $queued;
    }
}
