<?php
declare(strict_types=1);

/**
 * iOS Live Activity (adhan countdown by push-to-start) — included by smoke.php after smoke-community.php, which saved
 * the APNs key in Integrations and pointed push_apns_endpoint at the stand-in in tests/fake-upstream.php
 * (a token starting with "dead" → 410 Unregistered). Uses smoke.php's req()/check()/data()/errc()/desc()/pdo().
 * The pure parts (validation, payloads) are covered by tests/live-activity.php.
 */

/** @var array<string,mixed> $opt */
/** @var string|null $LOCAL */

section('Live Activity (push-to-start)');
if ($LOCAL === null || !isset($opt['fake-upstream'])) {
    echo "  (Live Activity checks skipped — pass --local and --fake-upstream)\n";
    return;
}
$laState = sys_get_temp_dir() . '/nq-fake-upstream-' . (string) parse_url(rtrim((string) $opt['fake-upstream'], '/'), PHP_URL_PORT);
$laDb = pdo();
$laQ = static function (string $sql, array $p = []) use ($laDb): mixed {
    $st = $laDb->prepare($sql);
    $st->execute($p);
    return $st->fetchColumn();
};
/** APNs requests the stand-in received for one device token. @return list<array<string,mixed>> */
$laSent = static function (string $token) use ($laState): array {
    $out = [];
    foreach (is_file($laState . '/push.log') ? (file($laState . '/push.log') ?: []) : [] as $l) {
        $j = json_decode($l, true);
        if (is_array($j) && ($j['kind'] ?? '') === 'apns_send' && ($j['device'] ?? '') === $token) {
            $j['json'] = json_decode((string) $j['body'], true);
            $out[] = $j;
        }
    }
    return $out;
};
$laWorker = static function () use ($LOCAL): string {
    $out = [];
    exec(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg($LOCAL . '/tools/push-worker.php') . ' --no-tick 2>&1', $out, $st);
    return $st . ' ' . implode("\n", $out);
};
$uuid = static function (): string {
    $b = random_bytes(16);
    $b[6] = chr((ord($b[6]) & 0x0f) | 0x40);
    $b[8] = chr((ord($b[8]) & 0x3f) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
};
$APP = ['client' => 'app', 'ip' => '10.88.0.1'];
$now = time();
$mk = static function (string $key, int $start, int $at, int $end): array {
    return ['id' => $at . '_' . $key, 'start' => $start, 'at' => $at, 'end' => $end, 'attrs' => ['lang' => 'ar', 'rtl' => true],
        'state' => ['key' => $key, 'name' => 'الفجر', 'label' => '5:12 ص', 'time' => $at * 1000, 'title' => 'الأذان القادم', 'nowText' => 'حان الآن', 'city' => 'القاهرة', 'junk' => 1],
        'alert' => ['title' => 'الفجر', 'body' => 'الأذان بعد ٣٠ دقيقة']];
};

// ── Runtime migration v6: an install from an older schema.sql gets the tables on the next request
$laDb->exec('DROP TABLE IF EXISTS live_items');
$laDb->exec('DROP TABLE IF EXISTS live_installs');
array_map('unlink', glob($LOCAL . '/storage/schema-*.version') ?: []);
req('GET', '/health');
check('Migrations v6 create live_installs + live_items from schema.sql', (int) $laQ("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('live_installs', 'live_items')") === 2
    && (int) @file_get_contents((string) (glob($LOCAL . '/storage/schema-*.version')[0] ?? '')) === nqSchemaVersion());

// ── Endpoints: validation
$A = $uuid();
$TOK_A = str_repeat('a1', 40);
$v1 = req('POST', '/live-activity/register', ['install' => 'not-a-uuid', 'token' => $TOK_A, 'items' => []], $APP);
$v2 = req('POST', '/live-activity/register', ['install' => $A, 'token' => 'xyz', 'items' => []], $APP);
$v3 = req('POST', '/live-activity/register', ['install' => $A, 'token' => $TOK_A, 'items' => [$mk('fajr', $now + 100, $now + 50, $now + 900)]], $APP);
check('register: bad install / token / start ≥ at → 422 with the field', $v1['status'] === 422 && isset($v1['json']['error']['fields']['install'])
    && $v2['status'] === 422 && isset($v2['json']['error']['fields']['token']) && $v3['status'] === 422 && isset($v3['json']['error']['fields']['items.0.start']), desc($v3));
$noClient = req('POST', '/live-activity/register', ['install' => $A, 'token' => $TOK_A, 'items' => []], ['client' => false, 'ip' => '10.88.0.1']);
check('register without X-NQ-Client → 403 (like every write)', $noClient['status'] === 403, desc($noClient));

// ── Register: A has 5 items, B (dead push-to-start token) has 1
$due = $mk('fajr', $now - 60, $now + 1200, $now + 2100);          // start now
$later = $mk('dhuhr', $now + 3600, $now + 5400, $now + 6300);      // not yet
$late = $mk('asr', $now - 1800, $now + 30, $now + 900);            // adhan too close → skipped
$byApp = $mk('maghrib', $now - 30, $now + 1700, $now + 2600);      // the app started it itself (update token sent first)
$toEnd = $mk('isha', $now - 3000, $now - 1000, $now - 100);        // started, end passed → end event
$gone = $mk('sunrise', $now - 3000, $now - 1100, $now - 200);      // started, its update token is dead
$reg = req('POST', '/live-activity/register', ['install' => strtoupper($A), 'token' => strtoupper($TOK_A), 'items' => [$due, $later, $late, $byApp, $toEnd, $gone]], $APP);
check('register → {ok, items: 6}; install stored lower-case, unknown state keys dropped', $reg['status'] === 200 && (data($reg)['ok'] ?? false) === true
    && (data($reg)['items'] ?? 0) === 6 && (int) $laQ('SELECT COUNT(*) FROM live_items WHERE install = ?', [$A]) === 6
    && !str_contains((string) $laQ('SELECT state FROM live_items WHERE install = ? AND item_id = ?', [$A, $due['id']]), 'junk'), desc($reg));
$B = $uuid();
$TOK_B = 'dead' . str_repeat('0', 60);
req('POST', '/live-activity/register', ['install' => $B, 'token' => $TOK_B, 'items' => [$mk('fajr', $now - 60, $now + 1200, $now + 2100)]], $APP);

$UPD_APP = str_repeat('c3', 40);
$UPD_END = str_repeat('b2', 40);
$UPD_DEAD = 'dead' . str_repeat('1', 60);
$a1 = req('POST', '/live-activity/activity', ['install' => $A, 'item' => $byApp['id'], 'token' => $UPD_APP], $APP);
$a2 = req('POST', '/live-activity/activity', ['install' => $A, 'item' => $toEnd['id'], 'token' => $UPD_END], $APP);
$a3 = req('POST', '/live-activity/activity', ['install' => $A, 'item' => $gone['id'], 'token' => $UPD_DEAD], $APP);
$a4 = req('POST', '/live-activity/activity', ['install' => $A, 'item' => '1_nothing', 'token' => $UPD_END], $APP);
$a5 = req('POST', '/live-activity/activity', ['install' => $uuid(), 'item' => $toEnd['id'], 'token' => $UPD_END], $APP);
check('activity → {ok}; unknown item / install → 404', $a1['status'] === 200 && (data($a1)['ok'] ?? false) === true && $a2['status'] === 200 && $a3['status'] === 200
    && $a4['status'] === 404 && $a5['status'] === 404 && (string) $laQ('SELECT status FROM live_items WHERE install = ? AND item_id = ?', [$A, $byApp['id']]) === 'started', desc($a4));

// ── Worker pass
@unlink($laState . '/push.log');
$w = $laWorker();
check('push-worker runs and reports the Live Activity counts', str_starts_with($w, '0 ') && str_contains($w, 'live activity: started 1, ended 1'), $w);
$starts = array_values(array_filter($laSent($TOK_A), static fn (array $s): bool => ($s['json']['aps']['event'] ?? '') === 'start'));
$s0 = $starts[0] ?? [];
$aps = $s0['json']['aps'] ?? [];
check('start: exactly one push-to-start, for the due item only', count($starts) === 1 && ($aps['content-state']['time'] ?? 0) === $due['at'] * 1000, json_encode(array_map(static fn ($s) => $s['json'], $starts), JSON_UNESCAPED_UNICODE));
check('start: headers (liveactivity push type, <bundle>.push-type.liveactivity, priority 10, expiration = adhan)', ($s0['headers']['apns-push-type'] ?? '') === 'liveactivity'
    && ($s0['headers']['apns-topic'] ?? '') === 'net.nuralquran.app.push-type.liveactivity' && ($s0['headers']['apns-priority'] ?? '') === '10'
    && ($s0['headers']['apns-expiration'] ?? '') === (string) $due['at'] && str_starts_with((string) ($s0['headers']['authorization'] ?? ''), 'bearer '), json_encode($s0['headers'] ?? null));
check('start: payload (attributes-type, attributes, content-state with every key, alert, stale-date, no sound)', ($aps['attributes-type'] ?? '') === 'NQPrayerAttributes'
    && ($aps['attributes'] ?? null) === ['lang' => 'ar', 'rtl' => true] && ($aps['alert'] ?? null) === $due['alert'] && ($aps['stale-date'] ?? 0) === $due['at'] + 1
    && array_keys($aps['content-state'] ?? []) === ['key', 'name', 'label', 'time', 'title', 'nowText', 'city'] && !isset($aps['sound'])
    && abs((int) ($aps['timestamp'] ?? 0) - time()) < 120 && str_contains((string) ($s0['body'] ?? ''), '"name":"الفجر"'), (string) ($s0['body'] ?? ''));
$ends = $laSent($UPD_END);
$e0 = $ends[0]['json']['aps'] ?? [];
check('end: event to the update token (dismissal-date = now, expiration = now + 1 h)', count($ends) === 1 && ($e0['event'] ?? '') === 'end'
    && ($e0['dismissal-date'] ?? 0) === ($e0['timestamp'] ?? -1) && ($e0['content-state']['key'] ?? '') === 'isha'
    && abs((int) ($ends[0]['headers']['apns-expiration'] ?? 0) - (time() + 3600)) < 120 && ($ends[0]['headers']['apns-push-type'] ?? '') === 'liveactivity', json_encode($ends));
$st = static fn (string $inst, array $it): string => (string) $laQ('SELECT status FROM live_items WHERE install = ? AND item_id = ?', [$inst, $it['id']]);
check('statuses: started / pending / skipped / started by the app (no push) / ended / ended (dead update token)',
    $st($A, $due) === 'started' && $st($A, $later) === 'pending' && $st($A, $late) === 'skipped' && $st($A, $byApp) === 'started'
    && $laSent($UPD_APP) === [] && $st($A, $toEnd) === 'ended' && $st($A, $gone) === 'ended'
    && $laQ('SELECT activity_token FROM live_items WHERE install = ? AND item_id = ?', [$A, $gone['id']]) === null,
    json_encode([$st($A, $due), $st($A, $later), $st($A, $late), $st($A, $byApp), $st($A, $toEnd), $st($A, $gone)]));
check('dead push-to-start token (410) → the install\'s token is cleared, its item failed', $laQ('SELECT token FROM live_installs WHERE install = ?', [$B]) === null
    && (string) $laQ('SELECT status FROM live_items WHERE install = ?', [$B]) === 'failed');

// ── Register again (the schedule changed): upsert by id, progress kept, nothing started twice
$due2 = $due;
$due2['state']['city'] = 'الجيزة';
$re = req('POST', '/live-activity/register', ['install' => $A, 'token' => $TOK_A, 'items' => [$due2, $later]], $APP);
$laWorker();
check('re-register: a started item keeps its state and gets the new texts; no second start', (data($re)['items'] ?? 0) === 2 && $st($A, $due) === 'started'
    && str_contains((string) $laQ('SELECT state FROM live_items WHERE install = ? AND item_id = ?', [$A, $due['id']]), 'الجيزة')
    && count(array_filter($laSent($TOK_A), static fn (array $s): bool => ($s['json']['aps']['event'] ?? '') === 'start')) === 1, desc($re));
check('re-register: items left out are deleted, except a countdown still on screen (started, not ended)', $st($A, $byApp) === 'started'
    && $laQ('SELECT activity_token FROM live_items WHERE install = ? AND item_id = ?', [$A, $byApp['id']]) === $UPD_APP
    && $st($A, $late) === '' && $st($A, $toEnd) === '' && $st($A, $gone) === '' && (int) $laQ('SELECT COUNT(*) FROM live_items WHERE install = ?', [$A]) === 3);
req('POST', '/live-activity/register', ['install' => $B, 'token' => str_repeat('e4', 40), 'items' => [$mk('fajr', $now - 60, $now + 1200, $now + 2100)]], $APP);
$laWorker();
check('a new push-to-start token gives the failed item another chance', (string) $laQ('SELECT status FROM live_items WHERE install = ?', [$B]) === 'started'
    && count($laSent(str_repeat('e4', 40))) === 1);

// ── The same token under a new install id (app reinstalled): the old install loses it and its not-running items
$C = $uuid();
$rc = req('POST', '/live-activity/register', ['install' => $C, 'token' => $TOK_A, 'items' => [$due]], $APP);
$laWorker();
check('same token, new install: old install\'s token cleared, pending items dropped, running ones kept; no duplicate start', $rc['status'] === 200
    && $laQ('SELECT token FROM live_installs WHERE install = ?', [$A]) === null && $st($A, $later) === '' && $st($A, $due) === 'started' && $st($A, $byApp) === 'started'
    && $st($C, $due) === 'started'
    && count(array_filter($laSent($TOK_A), static fn (array $s): bool => ($s['json']['aps']['event'] ?? '') === 'start')) === 2, desc($rc));

// ── Purge: items a day after their end, installs 30 days after their last register
$laDb->prepare('UPDATE live_items SET end_at = ? WHERE install = ? AND item_id = ?')->execute([time() - 90000, $A, $due['id']]);
$laDb->prepare('UPDATE live_installs SET updated_at = ? WHERE install = ?')->execute([gmdate('Y-m-d H:i:s', time() - 31 * 86400), $B]);
$laWorker();
check('purge: old items and stale installs (with their items) are deleted', (int) $laQ('SELECT COUNT(*) FROM live_items WHERE install = ?', [$A]) === 1
    && (int) $laQ('SELECT COUNT(*) FROM live_installs WHERE install = ?', [$B]) === 0 && (int) $laQ('SELECT COUNT(*) FROM live_items WHERE install = ?', [$B]) === 0);

// ── Unregister
$un = req('POST', '/live-activity/unregister', ['install' => $A], $APP);
check('unregister → {ok}; the install and its items are gone', $un['status'] === 200 && (data($un)['ok'] ?? false) === true
    && (int) $laQ('SELECT COUNT(*) FROM live_installs WHERE install = ?', [$A]) === 0 && (int) $laQ('SELECT COUNT(*) FROM live_items WHERE install = ?', [$A]) === 0, desc($un));

// ── Rate limit: 60 register / unregister calls per IP per hour
$codes = [];
for ($i = 0; $i < 61; $i++) {
    $codes[] = req('POST', '/live-activity/unregister', ['install' => $A], ['client' => 'app', 'ip' => '10.88.0.77'])['status'];
}
check('rate limit: the 61st register/unregister from one IP in an hour → 429', $codes[60] === 429 && !in_array(429, array_slice($codes, 0, 60), true), implode(',', array_unique($codes)));
