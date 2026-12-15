<?php
declare(strict_types=1);

namespace NQ\Core;

/**
 * iOS Live Activity (adhan countdown) started and ended by the server with ActivityKit push-to-start (iOS 17.2+).
 *
 * The app registers its install (a random UUID, no account needed), its push-to-start token and the next days of
 * adhans (POST /v1/live-activity/register — upserts by item id, keeping the progress of each item). The cron worker
 * (tools/push-worker.php → process()) then, every pass:
 *   start — items with start <= now < at − 60 that were not started: push-to-start to the install's token
 *           (apns-expiration = at, so APNs never delivers it late); a dead token clears the install's token.
 *   end   — started items with an update token (POST /v1/live-activity/activity) and end <= now: an "end" event
 *           (dismissal-date = now); a dead update token just closes the item.
 *   purge — items whose end passed more than a day ago, and installs not registered again for 30 days.
 * The app may also start the countdown itself while open (up to 90 min before the adhan) and report its update
 * token through /activity, possibly before `start`: such an item is marked started, is never pushed-to-start, and is
 * ended by the worker like the others.
 * Everything that does not touch the network or the database (validation, payloads, headers) is a pure static
 * function so tests/live-activity.php can check it directly.
 */
final class LiveActivity
{
    public const LANGS = ['ar', 'en', 'tr', 'fr', 'ur', 'id'];
    /** ContentState of NQPrayerAttributes (ios/App/NQWidgets/NQShared.swift): every key is non-optional there. */
    public const STATE_STRINGS = ['key', 'name', 'label', 'title', 'nowText', 'city'];
    public const MAX_ITEMS = 60;
    public const MAX_STR = 120;
    public const ATTRIBUTES_TYPE = 'NQPrayerAttributes';
    /** A start is pointless this close to the adhan (seconds). */
    public const START_CUTOFF = 60;
    /** How far before / after the adhan an item may start / end (seconds). */
    public const MAX_LEAD = 3 * 3600;
    public const MAX_TAIL = 2 * 3600;
    /** Accepted adhan window around now (seconds). */
    public const PAST_WINDOW = 86400;
    public const FUTURE_WINDOW = 16 * 86400;
    /** Items are deleted this long after their end; installs this long after their last register. */
    public const ITEM_TTL = 86400;
    public const INSTALL_TTL = 30 * 86400;
    private const MAX_ATTEMPTS = 5;
    private const JSON = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES;

    // ── Validation (pure) ─────────────────────────────────────────────────────────

    private static function fail(string $field, string $msg = 'قيمة غير صالحة.'): never
    {
        throw ApiError::validation([$field => $msg]);
    }

    /** The install id: a UUID v4, returned lower-cased. */
    public static function install(mixed $v): string
    {
        if (!is_string($v) || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i', $v)) {
            self::fail('install', 'معرّف غير صالح.');
        }
        return strtolower($v);
    }

    /** An APNs token (push-to-start or update token): hex, 32–400 characters, returned lower-cased. */
    public static function token(mixed $v, string $field = 'token'): string
    {
        if (!is_string($v) || !preg_match('/^[0-9a-fA-F]{32,400}$/', $v)) {
            self::fail($field);
        }
        return strtolower($v);
    }

    public static function itemId(mixed $v, string $field = 'item'): string
    {
        if (!is_string($v) || !preg_match('/^[A-Za-z0-9_-]{1,40}$/', $v)) {
            self::fail($field);
        }
        return $v;
    }

    /** A display string: control characters removed, trimmed, at most MAX_STR characters. */
    private static function text(mixed $v, string $field, bool $required): string
    {
        if ($v === null) {
            if ($required) {
                self::fail($field, 'هذا الحقل مطلوب.');
            }
            return '';
        }
        if (!is_string($v) || !mb_check_encoding($v, 'UTF-8')) {
            self::fail($field);
        }
        $v = V::clean($v);
        if ($required && $v === '') {
            self::fail($field, 'هذا الحقل مطلوب.');
        }
        if (mb_strlen($v) > self::MAX_STR) {
            self::fail($field, 'يجب ألا يزيد عن ' . self::MAX_STR . ' حرفاً.');
        }
        return $v;
    }

    /** Unix seconds (an integer, or a float without a fraction). */
    private static function seconds(mixed $v, string $field): int
    {
        if (is_float($v) && floor($v) === $v && abs($v) < 1e12) {
            $v = (int) $v;
        }
        if (!is_int($v) || $v < 0 || $v > 4294967295) {
            self::fail($field);
        }
        return $v;
    }

    /**
     * Validate and normalize the `items` of a register call. Unknown keys are dropped; `time` stays a number and
     * `rtl` a bool. Throws ApiError 422 with the field path (e.g. "items.3.start").
     * @return list<array{id:string, start:int, at:int, end:int, attrs:array{lang:string, rtl:bool}, state:array<string,string|int>, alert:array{title:string, body:string}}>
     */
    public static function items(mixed $items, int $now): array
    {
        if (!is_array($items) || !array_is_list($items)) {
            self::fail('items');
        }
        if (count($items) > self::MAX_ITEMS) {
            self::fail('items', 'الحد الأقصى ' . self::MAX_ITEMS . ' عنصراً.');
        }
        $out = [];
        $seen = [];
        foreach ($items as $i => $it) {
            $p = 'items.' . $i;
            if (!is_array($it) || ($it !== [] && array_is_list($it))) {
                self::fail($p);
            }
            $id = self::itemId($it['id'] ?? null, $p . '.id');
            if (isset($seen[$id])) {
                self::fail($p . '.id', 'معرّف مكرر.');
            }
            $seen[$id] = true;
            $start = self::seconds($it['start'] ?? null, $p . '.start');
            $at = self::seconds($it['at'] ?? null, $p . '.at');
            $end = self::seconds($it['end'] ?? null, $p . '.end');
            if ($at < $now - self::PAST_WINDOW || $at > $now + self::FUTURE_WINDOW) {
                self::fail($p . '.at', 'الوقت خارج المدى المسموح.');
            }
            if (!($start < $at) || $at - $start > self::MAX_LEAD) {
                self::fail($p . '.start', 'الوقت خارج المدى المسموح.');
            }
            if (!($at < $end) || $end - $at > self::MAX_TAIL) {
                self::fail($p . '.end', 'الوقت خارج المدى المسموح.');
            }

            $a = $it['attrs'] ?? null;
            if (!is_array($a)) {
                self::fail($p . '.attrs');
            }
            $lang = $a['lang'] ?? null;
            if (!is_string($lang) || !in_array($lang, self::LANGS, true)) {
                self::fail($p . '.attrs.lang', 'قيمة غير مسموحة.');
            }
            $rtl = $a['rtl'] ?? ($lang === 'ar' || $lang === 'ur');
            if (!is_bool($rtl)) {
                self::fail($p . '.attrs.rtl');
            }

            $s = $it['state'] ?? null;
            if (!is_array($s)) {
                self::fail($p . '.state');
            }
            $state = [];
            foreach (self::STATE_STRINGS as $k) {
                $state[$k] = self::text($s[$k] ?? null, $p . '.state.' . $k, $k === 'key' || $k === 'name');
            }
            $time = $s['time'] ?? null;
            if (is_float($time) && is_finite($time)) {
                $time = (int) round($time);
            }
            if (!is_int($time) || $time <= 0 || $time > 9999999999999) {
                self::fail($p . '.state.time');
            }
            $state['time'] = $time;
            // the order of ContentState, for readable payloads
            $state = ['key' => $state['key'], 'name' => $state['name'], 'label' => $state['label'], 'time' => $state['time'],
                'title' => $state['title'], 'nowText' => $state['nowText'], 'city' => $state['city']];

            $al = $it['alert'] ?? null;
            if (!is_array($al)) {
                self::fail($p . '.alert');
            }
            $alert = [
                'title' => self::text($al['title'] ?? null, $p . '.alert.title', true),
                'body' => self::text($al['body'] ?? null, $p . '.alert.body', false),
            ];

            $out[] = ['id' => $id, 'start' => $start, 'at' => $at, 'end' => $end,
                'attrs' => ['lang' => $lang, 'rtl' => $rtl], 'state' => $state, 'alert' => $alert];
        }
        return $out;
    }

    // ── APNs payloads and headers (pure) ──────────────────────────────────────────

    /**
     * @param array<string,mixed> $attrs @param array<string,mixed> $state @param array{title:string, body:string} $alert
     * @return array<string,mixed>
     */
    public static function startPayload(array $attrs, array $state, array $alert, int $at, int $now): array
    {
        return ['aps' => [
            'timestamp' => $now,
            'event' => 'start',
            'content-state' => $state,
            'attributes-type' => self::ATTRIBUTES_TYPE,
            'attributes' => $attrs,
            'alert' => ['title' => $alert['title'], 'body' => $alert['body']],
            'stale-date' => $at + 1,
        ]];
    }

    /** @param array<string,mixed> $state @return array<string,mixed> */
    public static function endPayload(array $state, int $now): array
    {
        return ['aps' => [
            'timestamp' => $now,
            'event' => 'end',
            'content-state' => $state,
            'dismissal-date' => $now,
        ]];
    }

    /** @return array<string,string> headers for Push::apnsPost (authorization and content-type are added there) */
    public static function headers(string $bundleId, int $expiration): array
    {
        return [
            'apns-push-type' => 'liveactivity',
            'apns-topic' => $bundleId . '.push-type.liveactivity',
            'apns-priority' => '10',
            'apns-expiration' => (string) $expiration,
        ];
    }

    /** @param array<string,mixed> $v */
    public static function json(array $v): string
    {
        return (string) json_encode($v, self::JSON);
    }

    // ── Storage ───────────────────────────────────────────────────────────────────

    /**
     * Upsert the install's items by id. An item that stays keeps its progress (started / ended / update token) and
     * only gets the new times and texts; a failed or skipped one starts over (e.g. after a new push-to-start token).
     * Items missing from the list are deleted, except a countdown that is on screen now (started, not yet ended),
     * which the worker still has to end. Another install holding the same push-to-start token (the app was
     * reinstalled, or its install id was reset) loses the token and its not-running items, so nothing starts twice.
     * @param list<array<string,mixed>> $items from items()
     */
    public static function register(string $install, string $token, array $items): int
    {
        $now = Db::now();
        return (int) Db::tx(static function () use ($install, $token, $items, $now): int {
            $others = array_column(Db::all('SELECT install FROM live_installs WHERE token = ? AND install <> ?', [$token, $install]), 'install');
            foreach ($others as $other) {
                Db::exec('UPDATE live_installs SET token = NULL WHERE install = ?', [$other]);
                Db::exec("DELETE FROM live_items WHERE install = ? AND NOT (status = 'started' AND ended_at IS NULL)", [$other]);
            }
            Db::exec(
                'INSERT INTO live_installs (install, token, created_at, updated_at) VALUES (?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE token = VALUES(token), updated_at = VALUES(updated_at)',
                [$install, $token, $now, $now]
            );
            $old = [];
            foreach (Db::all('SELECT item_id, status, activity_token FROM live_items WHERE install = ? FOR UPDATE', [$install]) as $row) {
                $old[(string) $row['item_id']] = $row;
            }
            $ids = [];
            foreach ($items as $it) {
                $ids[] = $it['id'];
                $prev = $old[$it['id']] ?? null;
                $fields = [$it['start'], $it['at'], $it['end'], self::json($it['attrs']), self::json($it['state']), self::json($it['alert'])];
                if ($prev === null) {
                    Db::exec(
                        "INSERT INTO live_items (install, item_id, start_at, adhan_at, end_at, attrs, state, alert, status, created_at)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)",
                        array_merge([$install, $it['id']], $fields, [$now])
                    );
                } elseif (in_array((string) $prev['status'], ['started', 'ended'], true) || $prev['activity_token'] !== null) {
                    Db::exec(
                        'UPDATE live_items SET start_at = ?, adhan_at = ?, end_at = ?, attrs = ?, state = ?, alert = ? WHERE install = ? AND item_id = ?',
                        array_merge($fields, [$install, $it['id']])
                    );
                } else {
                    Db::exec(
                        "UPDATE live_items SET start_at = ?, adhan_at = ?, end_at = ?, attrs = ?, state = ?, alert = ?,
                             status = 'pending', attempts = 0, next_try_at = 0, last_error = NULL WHERE install = ? AND item_id = ?",
                        array_merge($fields, [$install, $it['id']])
                    );
                }
            }
            $gone = array_values(array_diff(array_keys($old), $ids));
            foreach (array_chunk($gone, 200) as $chunk) {
                Db::exec(
                    "DELETE FROM live_items WHERE install = ? AND item_id IN (" . implode(',', array_fill(0, count($chunk), '?')) . ")
                     AND NOT (status = 'started' AND ended_at IS NULL)",
                    array_merge([$install], array_map('strval', $chunk))
                );
            }
            return count($items);
        });
    }

    /**
     * Store the update token of a running activity, so the worker can end it. Also marks the item started (the app
     * may have started the countdown itself), unless its end event was already sent. False = unknown install/item.
     */
    public static function setActivityToken(string $install, string $itemId, string $token): bool
    {
        $row = Db::one('SELECT status, ended_at FROM live_items WHERE install = ? AND item_id = ?', [$install, $itemId]);
        if ($row === null) {
            return false;
        }
        if ($row['ended_at'] !== null) {
            return true; // already ended by the server: nothing left to do
        }
        Db::exec(
            "UPDATE live_items SET activity_token = ?, status = 'started', started_at = COALESCE(started_at, ?), attempts = 0, next_try_at = 0
             WHERE install = ? AND item_id = ?",
            [$token, Db::now(), $install, $itemId]
        );
        return true;
    }

    public static function unregister(string $install): void
    {
        Db::exec('DELETE FROM live_installs WHERE install = ?', [$install]); // items cascade
    }

    // ── Worker ────────────────────────────────────────────────────────────────────

    /**
     * One pass: due starts, due ends, and (at most every 10 minutes) the purge. Silently does nothing but the purge
     * when APNs is not configured.
     * @return array{started:int, ended:int, failed:int, dropped:int}
     */
    public static function process(int $limit = 100, float $budget = 20.0, ?int $now = null): array
    {
        static $lastPurge = 0;
        $stats = ['started' => 0, 'ended' => 0, 'failed' => 0, 'dropped' => 0];
        $now ??= time();
        if ($now - $lastPurge >= 600) {
            $lastPurge = $now;
            self::purge($now);
        }
        if (!Push::apnsConfigured()) {
            return $stats;
        }
        $t0 = microtime(true);
        $limit = max(1, min($limit, 500));
        $bundle = Integrations::get('apns_bundle_id');

        // too close to (or past) the adhan to start: never started
        Db::exec(
            "UPDATE live_items SET status = 'skipped' WHERE status = 'pending' AND start_at <= ? AND adhan_at < ?",
            [$now, $now + self::START_CUTOFF]
        );

        $due = Db::all(
            "SELECT i.install, i.item_id, i.adhan_at, i.attrs, i.state, i.alert, i.attempts, n.token
             FROM live_items i JOIN live_installs n ON n.install = i.install
             WHERE i.status = 'pending' AND i.start_at <= ? AND i.next_try_at <= ? AND i.activity_token IS NULL AND n.token IS NOT NULL
             ORDER BY i.start_at LIMIT " . $limit,
            [$now, $now]
        );
        $deadInstalls = [];
        foreach ($due as $row) {
            if (microtime(true) - $t0 > $budget) {
                break;
            }
            $install = (string) $row['install'];
            if (isset($deadInstalls[$install])) {
                continue;
            }
            $at = (int) $row['adhan_at'];
            $send = time();
            $payload = self::startPayload(self::decode($row['attrs']), self::decode($row['state']), self::decode($row['alert']), $at, $send);
            $res = self::send((string) $row['token'], $payload, self::headers($bundle, $at));
            $key = [$install, (string) $row['item_id']];
            switch ($res['result']) {
                case 'ok':
                    Db::exec("UPDATE live_items SET status = 'started', started_at = ?, last_error = NULL WHERE install = ? AND item_id = ?", array_merge([Db::now()], $key));
                    $stats['started']++;
                    break;
                case 'drop':
                    // the push-to-start token is dead: nothing of this install can start until the app registers again
                    Db::exec('UPDATE live_installs SET token = NULL WHERE install = ?', [$install]);
                    Db::exec("UPDATE live_items SET status = 'failed', last_error = ? WHERE install = ? AND item_id = ?", array_merge([self::err($res)], $key));
                    $deadInstalls[$install] = true;
                    $stats['dropped']++;
                    break;
                default:
                    self::retryOrFail($res, (int) $row['attempts'], $key, 'pending', $now);
                    $stats['failed']++;
            }
        }

        $ending = Db::all(
            "SELECT install, item_id, state, activity_token, attempts FROM live_items
             WHERE status = 'started' AND end_at <= ? AND activity_token IS NOT NULL AND next_try_at <= ?
             ORDER BY end_at LIMIT " . $limit,
            [$now, $now]
        );
        foreach ($ending as $row) {
            if (microtime(true) - $t0 > $budget) {
                break;
            }
            $send = time();
            $res = self::send((string) $row['activity_token'], self::endPayload(self::decode($row['state']), $send), self::headers($bundle, $send + 3600));
            $key = [(string) $row['install'], (string) $row['item_id']];
            switch ($res['result']) {
                case 'ok':
                    Db::exec("UPDATE live_items SET status = 'ended', ended_at = ?, last_error = NULL WHERE install = ? AND item_id = ?", array_merge([Db::now()], $key));
                    $stats['ended']++;
                    break;
                case 'drop':
                    // the activity is gone already (dismissed, or the app was removed)
                    Db::exec("UPDATE live_items SET status = 'ended', activity_token = NULL, last_error = ? WHERE install = ? AND item_id = ?", array_merge([self::err($res)], $key));
                    $stats['dropped']++;
                    break;
                default:
                    self::retryOrFail($res, (int) $row['attempts'], $key, 'started', $now);
                    $stats['failed']++;
            }
        }
        return $stats;
    }

    /** Delete items that ended more than a day ago, and installs not registered again for 30 days. */
    public static function purge(?int $now = null): void
    {
        $now ??= time();
        Db::exec('DELETE FROM live_items WHERE end_at < ? LIMIT 1000', [$now - self::ITEM_TTL]);
        Db::exec('DELETE FROM live_installs WHERE updated_at < ? LIMIT 500', [gmdate('Y-m-d H:i:s', $now - self::INSTALL_TTL)]);
    }

    /**
     * @param array<string,mixed> $payload @param array<string,string> $headers
     * @return array{result:string, error?:string}
     */
    private static function send(string $token, array $payload, array $headers): array
    {
        try {
            return Push::apnsPost($token, self::json($payload), $headers);
        } catch (\Throwable $e) {
            App::logThrowable($e);
            return ['result' => 'retry', 'error' => 'exception: ' . $e->getMessage()];
        }
    }

    /** Temporary errors back off (30 s · 2^n, 5 attempts); anything else marks the item failed. @param list<string> $key */
    private static function retryOrFail(array $res, int $attempts, array $key, string $keepStatus, int $now): void
    {
        $attempts++;
        if ($res['result'] === 'retry' && $attempts < self::MAX_ATTEMPTS) {
            Db::exec(
                'UPDATE live_items SET status = ?, attempts = ?, next_try_at = ?, last_error = ? WHERE install = ? AND item_id = ?',
                array_merge([$keepStatus, $attempts, $now + 30 * (2 ** $attempts), self::err($res)], $key)
            );
            return;
        }
        Db::exec("UPDATE live_items SET status = 'failed', attempts = ?, last_error = ? WHERE install = ? AND item_id = ?", array_merge([$attempts, self::err($res)], $key));
    }

    /** @param array{result:string, error?:string} $res */
    private static function err(array $res): string
    {
        return mb_substr((string) ($res['error'] ?? $res['result']), 0, 255);
    }

    /** @return array<string,mixed> */
    private static function decode(mixed $json): array
    {
        $v = json_decode((string) $json, true);
        return is_array($v) ? $v : [];
    }
}
