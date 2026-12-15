<?php
declare(strict_types=1);

/**
 * iOS Live Activity — the pure parts (no network, no database): register validation, APNs payloads and headers.
 *
 *   php api/tests/live-activity.php
 *
 * The end-to-end part (endpoints, worker, APNs stand-in) is in tests/smoke-live-activity.php, run by smoke.php.
 */

if (PHP_SAPI !== 'cli') {
    exit(1);
}
$api = dirname(__DIR__);
require $api . '/app/bootstrap.php';

use NQ\Core\ApiError;
use NQ\Core\LiveActivity;

$pass = 0;
$fail = 0;

function check(string $name, bool $cond, string $detail = ''): void
{
    global $pass, $fail;
    if ($cond) {
        $pass++;
        echo "  \033[32m✓\033[0m {$name}\n";
    } else {
        $fail++;
        echo "  \033[31m✗ {$name}\033[0m" . ($detail !== '' ? "  — {$detail}" : '') . "\n";
    }
}

/** The 422 field of a validation error, '' when $fn does not throw one. */
function rejects(callable $fn): string
{
    try {
        $fn();
    } catch (ApiError $e) {
        return $e->status === 422 ? (string) array_key_first((array) ($e->extra['fields'] ?? [])) : 'HTTP ' . $e->status;
    }
    return '';
}

$now = 1803000000;
$at = $now + 6720;
$item = static fn (array $over = []): array => array_replace_recursive([
    'id' => $at . '_fajr',
    'start' => $at - 1800,
    'at' => $at,
    'end' => $at + 900,
    'attrs' => ['lang' => 'ar', 'rtl' => true],
    'state' => ['key' => 'fajr', 'name' => 'الفجر', 'label' => '5:12 ص', 'time' => $at * 1000, 'title' => 'الأذان القادم', 'nowText' => 'حان الآن', 'city' => 'القاهرة'],
    'alert' => ['title' => 'الفجر', 'body' => 'الأذان بعد ٣٠ دقيقة'],
], $over);

echo "\n== install / token / item id\n";
check('install: UUID v4 accepted and lower-cased', LiveActivity::install('3F2504E0-4F89-41D3-9A0C-0305E82C3301') === '3f2504e0-4f89-41d3-9a0c-0305e82c3301');
check('install: not a v4 UUID → 422 install', rejects(static fn () => LiveActivity::install('3f2504e0-4f89-11d3-9a0c-0305e82c3301')) === 'install'
    && rejects(static fn () => LiveActivity::install('nope')) === 'install' && rejects(static fn () => LiveActivity::install(42)) === 'install');
check('token: hex 32–400 accepted and lower-cased', LiveActivity::token(str_repeat('AB', 80)) === str_repeat('ab', 80)
    && LiveActivity::token(str_repeat('a', 32)) === str_repeat('a', 32) && LiveActivity::token(str_repeat('a', 400)) === str_repeat('a', 400));
check('token: too short / too long / not hex → 422 token', rejects(static fn () => LiveActivity::token(str_repeat('a', 31))) === 'token'
    && rejects(static fn () => LiveActivity::token(str_repeat('a', 401))) === 'token' && rejects(static fn () => LiveActivity::token(str_repeat('g', 64))) === 'token');
check('item id: [A-Za-z0-9_-]{1,40}', LiveActivity::itemId('1803006720_fajr') === '1803006720_fajr'
    && rejects(static fn () => LiveActivity::itemId('a b')) === 'item' && rejects(static fn () => LiveActivity::itemId(str_repeat('a', 41))) === 'item');

echo "\n== items\n";
$ok = LiveActivity::items([$item()], $now);
$one = $ok[0] ?? [];
check('a valid item is normalized (all ContentState keys, time an int, rtl a bool)', count($ok) === 1 && $one['id'] === $at . '_fajr'
    && $one['start'] === $at - 1800 && $one['end'] === $at + 900 && $one['attrs'] === ['lang' => 'ar', 'rtl' => true]
    && array_keys($one['state']) === ['key', 'name', 'label', 'time', 'title', 'nowText', 'city'] && $one['state']['time'] === $at * 1000, json_encode($one, JSON_UNESCAPED_UNICODE));
$extra = LiveActivity::items([$item(['state' => ['evil' => 'x', 'city' => "  الجيزة\n "], 'attrs' => ['other' => 1], 'more' => 'y'])], $now)[0];
check('unknown keys in state / attrs are dropped; strings trimmed and control chars removed', !isset($extra['state']['evil'])
    && !isset($extra['attrs']['other']) && !isset($extra['more']) && $extra['state']['city'] === 'الجيزة');
$min = LiveActivity::items([['id' => 'x', 'start' => $at - 60, 'at' => $at, 'end' => $at + 1, 'attrs' => ['lang' => 'en'],
    'state' => ['key' => 'asr', 'name' => 'Asr', 'time' => (float) ($at * 1000)], 'alert' => ['title' => 'Asr']]], $now)[0];
check('optional strings default to "", rtl defaults from the language, a float time becomes an int', $min['state']['city'] === ''
    && $min['state']['label'] === '' && $min['alert']['body'] === '' && $min['attrs']['rtl'] === false && is_int($min['state']['time']));
check('rtl defaults to true for ur', LiveActivity::items([$item(['attrs' => ['lang' => 'ur', 'rtl' => null]])], $now)[0]['attrs']['rtl'] === true);
check('an empty list is fine (0 items)', LiveActivity::items([], $now) === []);

$bad = [
    'items not a list' => [['a' => 1], 'items'],
    'items missing' => [null, 'items'],
    'too many items (61)' => [array_map(static fn (int $i) => $item(['id' => 'i' . $i]), range(1, 61)), 'items'],
    'item not an object' => [['x'], 'items.0'],
    'duplicate id' => [[$item(), $item()], 'items.1.id'],
    'bad id' => [[$item(['id' => 'a/b'])], 'items.0.id'],
    'start == at' => [[$item(['start' => $at])], 'items.0.start'],
    'start > at' => [[$item(['start' => $at + 5])], 'items.0.start'],
    'at − start > 3h' => [[$item(['start' => $at - 3 * 3600 - 1])], 'items.0.start'],
    'end == at' => [[$item(['end' => $at])], 'items.0.end'],
    'end − at > 2h' => [[$item(['end' => $at + 2 * 3600 + 1])], 'items.0.end'],
    'at older than a day' => [[$item(['start' => $now - 86400 - 1800, 'at' => $now - 86401, 'end' => $now - 86000])], 'items.0.at'],
    'at more than 16 days ahead' => [[$item(['start' => $now + 16 * 86400, 'at' => $now + 16 * 86400 + 60, 'end' => $now + 16 * 86400 + 120])], 'items.0.at'],
    'start a string' => [[$item(['start' => (string) ($at - 1800)])], 'items.0.start'],
    'start a fraction' => [[$item(['start' => $at - 1800.5])], 'items.0.start'],
    'lang not allowed' => [[$item(['attrs' => ['lang' => 'de']])], 'items.0.attrs.lang'],
    'rtl not a bool' => [[$item(['attrs' => ['rtl' => 'yes']])], 'items.0.attrs.rtl'],
    'state missing' => [[array_diff_key($item(), ['state' => 1])], 'items.0.state'],
    'state.key empty' => [[$item(['state' => ['key' => '  ']])], 'items.0.state.key'],
    'state.name missing' => [[$item(['state' => ['name' => null]])], 'items.0.state.name'],
    'state.city too long' => [[$item(['state' => ['city' => str_repeat('م', 121)]])], 'items.0.state.city'],
    'state.label not a string' => [[$item(['state' => ['label' => ['x']]])], 'items.0.state.label'],
    'state.time a string' => [[$item(['state' => ['time' => '1803006720000']])], 'items.0.state.time'],
    'state.time missing' => [[$item(['state' => ['time' => null]])], 'items.0.state.time'],
    'alert missing' => [[array_diff_key($item(), ['alert' => 1])], 'items.0.alert'],
    'alert.title empty' => [[$item(['alert' => ['title' => '']])], 'items.0.alert.title'],
];
foreach ($bad as $name => [$input, $field]) {
    $got = rejects(static fn () => LiveActivity::items($input, $now));
    check("422 {$field}: {$name}", $got === $field, 'got ' . ($got === '' ? 'accepted' : $got));
}
check('120 characters is still fine', LiveActivity::items([$item(['state' => ['city' => str_repeat('م', 120)]])], $now)[0]['state']['city'] === str_repeat('م', 120));

echo "\n== payloads and headers\n";
$send = $now + 1;
$sp = LiveActivity::startPayload($one['attrs'], $one['state'], $one['alert'], $at, $send);
$spJson = LiveActivity::json($sp);
$spBack = json_decode($spJson, true);
check('start payload: event, timestamp, attributes-type, attributes, content-state, alert, stale-date = at + 1, no sound',
    $spBack['aps']['event'] === 'start' && $spBack['aps']['timestamp'] === $send && $spBack['aps']['attributes-type'] === 'NQPrayerAttributes'
    && $spBack['aps']['attributes'] === ['lang' => 'ar', 'rtl' => true] && $spBack['aps']['content-state'] === $one['state']
    && $spBack['aps']['alert'] === ['title' => 'الفجر', 'body' => 'الأذان بعد ٣٠ دقيقة'] && $spBack['aps']['stale-date'] === $at + 1
    && !isset($spBack['aps']['sound']) && array_keys($spBack) === ['aps'], $spJson);
check('start payload JSON: unescaped Arabic, "time" a number, "rtl" a bool', str_contains($spJson, '"name":"الفجر"')
    && str_contains($spJson, '"time":' . ($at * 1000) . ',') && str_contains($spJson, '"rtl":true') && !str_contains($spJson, '\\u'), $spJson);
$ep = json_decode(LiveActivity::json(LiveActivity::endPayload($one['state'], $send)), true);
check('end payload: event end, timestamp, content-state, dismissal-date = now', $ep === ['aps' => ['timestamp' => $send, 'event' => 'end',
    'content-state' => $one['state'], 'dismissal-date' => $send]], json_encode($ep, JSON_UNESCAPED_UNICODE));
$h = LiveActivity::headers('net.nuralquran.app', $at);
check('headers: push type liveactivity, topic <bundle>.push-type.liveactivity, priority 10, expiration', $h === [
    'apns-push-type' => 'liveactivity', 'apns-topic' => 'net.nuralquran.app.push-type.liveactivity',
    'apns-priority' => '10', 'apns-expiration' => (string) $at], json_encode($h));

echo "\n==== {$pass} passed, {$fail} failed ====\n";
exit($fail > 0 ? 1 : 0);
