<?php
declare(strict_types=1);

/**
 * «Where from, on what» — included by smoke.php (its req()/check()/data()/errc()/desc()/pdo() helpers, $tadm, $tb,
 * $run, $LOCAL, $FAKE). Covers: fetching the country/city database (tools/geo-update.php from tests/fake-upstream.php,
 * checksum, the two files), presence recording country/city/platform/device/source without the IP, visits
 * (a new one after 30 minutes away, page count), members' last and signup place/platform, the admin visitors
 * and sessions endpoints (admin only), and the v9 runtime migration.
 */

/** @var array<string,mixed> $tadm */
/** @var array<string,mixed> $tb */
/** @var string $run */
/** @var string|null $LOCAL */
/** @var string|null $FAKE */

section('Visitors and members: country/city, platform, device, source');

if ($LOCAL === null || $FAKE === null || ($db = pdo()) === null) {
    echo "  (skipped — pass --local and --fake-upstream)\n";
    return;
}

// an install from an older schema gets the new columns on the next request
foreach (['started_at', 'pages', 'source', 'country', 'city', 'platform', 'device'] as $col) {
    $db->exec("ALTER TABLE presence DROP COLUMN IF EXISTS `{$col}`");
}
foreach (['country', 'city', 'platform', 'device', 'signup_country', 'signup_platform'] as $col) {
    $db->exec("ALTER TABLE users DROP COLUMN IF EXISTS `{$col}`");
}
array_map('unlink', glob($LOCAL . '/storage/schema-*.version') ?: []);
req('GET', '/health');
$cols = static fn (string $t): array => $db->query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '{$t}'")->fetchAll(PDO::FETCH_COLUMN);
check('Migrations v9 adds the visit and member columns', count(array_intersect(['started_at', 'pages', 'source', 'country', 'city', 'platform', 'device'], $cols('presence'))) === 7
    && count(array_intersect(['country', 'city', 'platform', 'device', 'signup_country', 'signup_platform'], $cols('users'))) === 6
    && (int) @file_get_contents((string) (glob($LOCAL . '/storage/schema-*.version')[0] ?? '')) >= 9);

// the database: before it is there, lookups are simply empty
$geoDir = $LOCAL . '/storage/geo';
array_map('unlink', glob($geoDir . '/*') ?: []);
$v0 = req('GET', '/admin/visitors', null, $tadm);
check('visitors: no database yet → geo.ready false, still answers', $v0['status'] === 200 && (data($v0)['geo']['ready'] ?? null) === false, desc($v0));
$tamper = $LOCAL . '/tests/fixtures/geo/package.tgz';
$runUpdate = static function () use ($LOCAL): array {
    exec('php ' . escapeshellarg($LOCAL . '/tools/geo-update.php') . ' 2>&1', $out, $code);
    return [$code, implode("\n", $out)];
};
touch(sys_get_temp_dir() . '/nq-fake-upstream-' . (string) parse_url($FAKE, PHP_URL_PORT) . '/geo-bad-sum');
[$cBad, $oBad] = $runUpdate();
check('geo update: a package whose checksum does not match is refused', $cBad !== 0 && str_contains($oBad, 'checksum') && !is_file($geoDir . '/dbip-city-ipv4.mmdb'), $oBad);
@unlink(sys_get_temp_dir() . '/nq-fake-upstream-' . (string) parse_url($FAKE, PHP_URL_PORT) . '/geo-bad-sum');
[$cOk, $oOk] = $runUpdate();
check('geo update: fetched and unpacked (tools/geo-update.php)', $cOk === 0 && is_file($geoDir . '/dbip-city-ipv4.mmdb') && is_file($geoDir . '/dbip-city-ipv6.mmdb')
    && !is_file($geoDir . '/package.tgz') && trim((string) @file_get_contents($geoDir . '/version.txt')) === '9.9.9', $oOk);

$iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
$android = 'Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0 Mobile Safari/537.36';
$win = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// a guest on the website, from Google, in Cairo
$g1 = 'geo-guest-' . $run;
req('POST', '/presence', ['visitor_id' => $g1, 'path' => '/surah/18', 'platform' => 'web', 'ref' => 'https://www.google.com.eg/'], ['ip' => '41.33.7.9', 'headers' => ['User-Agent' => $win]]);
// a guest on the iPhone app (origin capacitor://localhost, no platform sent), in Dubai
$g2 = 'geo-app-' . $run;
req('POST', '/presence', ['visitor_id' => $g2, 'path' => '/'], ['ip' => '94.200.3.4', 'headers' => ['User-Agent' => $iphone, 'Origin' => 'capacitor://localhost']]);
// a guest whose address is in no network → country unknown; and a made-up platform is ignored
$g3 = 'geo-none-' . $run;
req('POST', '/presence', ['visitor_id' => $g3, 'path' => '/', 'platform' => 'playstation', 'ref' => '<b>x</b>'], ['ip' => '203.0.113.9', 'headers' => ['User-Agent' => $android]]);

$row = static function (string $vid) use ($db): array {
    $st = $db->prepare('SELECT * FROM presence WHERE visitor_id = ?');
    $st->execute([$vid]);
    return $st->fetch(PDO::FETCH_ASSOC) ?: [];
};
$r1 = $row($g1);
check('presence: country/city from the address, platform, device, source', ($r1['country'] ?? '') === 'EG' && ($r1['city'] ?? '') === 'Cairo'
    && ($r1['platform'] ?? '') === 'web' && ($r1['device'] ?? '') === 'Windows · Chrome' && ($r1['source'] ?? '') === 'google' && (int) ($r1['pages'] ?? 0) === 1, json_encode($r1));
check('presence: the address itself is stored nowhere', !str_contains(json_encode($r1), '41.33.7.9'));
$r2 = $row($g2);
check('presence: the iPhone app is told by its origin', ($r2['platform'] ?? '') === 'ios' && ($r2['country'] ?? '') === 'AE' && ($r2['device'] ?? '') === 'iPhone · iOS 18.2'
    && $r2['source'] === null, json_encode($r2));
$r3 = $row($g3);
check('presence: unknown address → no country; bad platform / source ignored', $r3['country'] === null && $r3['city'] === null && ($r3['platform'] ?? '') === 'web'
    && $r3['source'] === null && ($r3['device'] ?? '') === 'Android 14 · SM-S918B', json_encode($r3));

// the same visit: another page counts, the source stays; after 30 minutes away a new visit starts
req('POST', '/presence', ['visitor_id' => $g1, 'path' => '/adhkar', 'ref' => 'facebook.com'], ['ip' => '41.33.7.9', 'headers' => ['User-Agent' => $win]]);
$r1b = $row($g1);
check('visit: a second page → pages 2, same source and start', (int) $r1b['pages'] === 2 && $r1b['source'] === 'google' && $r1b['started_at'] === $r1['started_at'] && $r1b['path'] === '/adhkar', json_encode($r1b));
$db->prepare('UPDATE presence SET last_seen = ?, started_at = ? WHERE visitor_id = ?')->execute([gmdate('Y-m-d H:i:s', time() - 3600), gmdate('Y-m-d H:i:s', time() - 4000), $g1]);
req('POST', '/presence', ['visitor_id' => $g1, 'path' => '/', 'ref' => 'https://l.facebook.com/x'], ['ip' => '41.33.7.9', 'headers' => ['User-Agent' => $win]]);
$r1c = $row($g1);
check('visit: back after an hour → a new visit (pages 1, new source, new start)', (int) $r1c['pages'] === 1 && $r1c['source'] === 'facebook'
    && strtotime($r1c['started_at'] . ' UTC') > time() - 60, json_encode($r1c));

// a member: signs up on the Android app in Saudi Arabia, later uses the website from Cairo
$M = ['email' => "geo+{$run}@example.com", 'pw' => 'geo-pass-123', 'ip' => '185.60.2.2'];
$ms = req('POST', '/auth/signup', ['name' => 'سالم', 'email' => $M['email'], 'password' => $M['pw']], ['ip' => $M['ip'], 'headers' => ['User-Agent' => $android, 'Origin' => 'https://localhost']]);
$mt = ['token' => (string) (data($ms)['token'] ?? ''), 'ip' => $M['ip'], 'headers' => ['User-Agent' => $android, 'Origin' => 'https://localhost']];
$mid = (int) (data($ms)['user']['id'] ?? 0);
req('POST', '/presence', ['visitor_id' => 'geo-member-' . $run, 'path' => '/'], $mt);
$mt2 = ['token' => $mt['token'], 'ip' => '41.33.9.9', 'headers' => ['User-Agent' => $win]];
sleep(1);
req('POST', '/presence', ['visitor_id' => 'geo-member-' . $run, 'path' => '/reader', 'platform' => 'web'], $mt2);
$au = req('GET', '/admin/users?q=' . urlencode('geo+' . $run), null, $tadm);
$mu = data($au)['items'][0] ?? [];
check('admin users: last place/platform/device and where they signed up', ($mu['country'] ?? '') === 'EG' && ($mu['city'] ?? '') === 'Cairo'
    && ($mu['platform'] ?? '') === 'web' && ($mu['device'] ?? '') === 'Windows · Chrome'
    && ($mu['signup_country'] ?? '') === 'SA' && ($mu['signup_platform'] ?? '') === 'android' && !empty($mu['last_seen']) && !empty($mu['created_at']), desc($au));
$byPlat = req('GET', '/admin/users?platform=android&q=' . urlencode('geo+' . $run), null, $tadm);
$byCountry = req('GET', '/admin/users?country=eg&q=' . urlencode('geo+' . $run), null, $tadm);
check('admin users: filter by platform / country', (data($byPlat)['total'] ?? -1) === 0 && (data($byCountry)['total'] ?? 0) === 1, desc($byPlat));
$byLast = req('GET', '/admin/users?sort=last_seen&per_page=1', null, $tadm);
check('admin users: sort by last activity', (data($byLast)['items'][0]['id'] ?? 0) === $mid, desc($byLast));

$ss = req('GET', "/admin/users/{$mid}/sessions", null, $tadm);
$s0 = data($ss)[0] ?? [];
check('admin member sessions: device, country from the stored address (address not returned), dates', $ss['status'] === 200 && count((array) data($ss)) === 1
    && ($s0['device'] ?? '') === 'Android 14 · SM-S918B' && ($s0['country'] ?? '') === 'SA' && !array_key_exists('ip', $s0)
    && !str_contains($ss['raw'], '185.60.2.2') && !empty($s0['created_at']) && !empty($s0['last_used_at']), desc($ss));
check('admin member sessions: unknown member → 404', req('GET', '/admin/users/99999999/sessions', null, $tadm)['status'] === 404);

$vl = req('GET', '/admin/visitors', null, $tadm);
$vd = data($vl);
$find = static fn (array $items, string $path, ?string $country) => array_values(array_filter($items, static fn (array $i): bool => $i['path'] === $path && $i['country'] === $country));
$eg = $find((array) ($vd['items'] ?? []), '/', 'EG');
$keys = static fn (array $list): array => array_column($list, 'count', 'key');
check('admin visitors (live): totals, the list and the groupings', $vl['status'] === 200 && ($vd['range'] ?? '') === 'live' && ($vd['total'] ?? 0) >= 4
    && ($vd['signed_in'] ?? 0) >= 1 && ($vd['geo']['ready'] ?? null) === true
    && ($keys($vd['by_country'] ?? [])['EG'] ?? 0) >= 2 && ($keys($vd['by_country'] ?? [])['AE'] ?? 0) >= 1
    && ($keys($vd['by_platform'] ?? [])['ios'] ?? 0) >= 1 && ($keys($vd['by_source'] ?? [])['facebook'] ?? 0) >= 1
    && count(array_filter($vd['by_city'] ?? [], static fn (array $c): bool => $c['city'] === 'Cairo' && $c['country'] === 'EG')) === 1
    && count($eg) >= 1, desc($vl));
$mem = array_values(array_filter((array) ($vd['items'] ?? []), static fn (array $i): bool => ($i['user']['id'] ?? 0) === $mid));
check('admin visitors: a member is named, guests are not; no visitor id or address', count($mem) === 1 && ($mem[0]['user']['name'] ?? '') === 'سالم'
    && ($mem[0]['online'] ?? null) === true && strlen((string) ($mem[0]['id'] ?? '')) === 10 && !str_contains($vl['raw'], $g1) && !str_contains($vl['raw'], '41.33.'), desc($vl));
$db->prepare('UPDATE presence SET last_seen = ? WHERE visitor_id = ?')->execute([gmdate('Y-m-d H:i:s', time() - 7200), $g2]);
$vLive = data(req('GET', '/admin/visitors?range=live', null, $tadm));
$vDay = data(req('GET', '/admin/visitors?range=day', null, $tadm));
check('admin visitors: an hour-old visit is in «day» but not «live»', ($keys($vDay['by_platform'] ?? [])['ios'] ?? 0) >= 1 && ($keys($vLive['by_platform'] ?? [])['ios'] ?? 0) === 0);
check('admin visitors / sessions: members → 403', req('GET', '/admin/visitors', null, $tb)['status'] === 403
    && req('GET', "/admin/users/{$mid}/sessions", null, $tb)['status'] === 403);
