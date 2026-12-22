<?php
declare(strict_types=1);

/**
 * A stand-in for the riwayat upstreams, for the local smoke test only (php -S 127.0.0.1:<port> tests/fake-upstream.php):
 *   /broken/…                         → 500 (the first text upstream, to prove the fallback works)
 *   /text/<edition>/<surah>.json      → tests/fixtures/<edition>-<surah>.json (real King Fahd Complex samples), else 404
 *   /bad/<edition>/<surah>.json       → 200 with a wrong shape
 *   /mp3quran/api/v3/reciters         → tests/fixtures/mp3quran-reciters.json (503 while the flag file <state>/down exists)
 *   /mp3quran/api/v3/radios?language= → tests/fixtures/mp3quran-radios-<ar|eng>.json, «{BASE}» = this server
 *   /radio/…                          → fake radio streams for the radio checker (see radioRoute() below);
 *                                       /radio/* and /mp3quran/api/v3/radios answer 503 while <state>/radio-down exists
 *   /livekit/twirp/livekit.RoomService/<M> → a LiveKit server API stand-in (503 while <state>/livekit-down exists)
 *   /fcm/token                        → Google OAuth token endpoint stand-in (service-account JWT grant)
 *   /fcm/v1/projects/<p>/messages:send → FCM HTTP v1 stand-in (a token starting with "dead" → 404 UNREGISTERED)
 *   /apns/3/device/<token>            → APNs stand-in (a token starting with "dead" → 410 Unregistered)
 *   /apple/auth/keys                  → Sign in with Apple JWKS: <state>/apple-jwks.json (written by the smoke test)
 *   /apple/auth/token                 → Apple token endpoint stand-in: code «nq-connectivity-test» → 400 invalid_grant
 *                                       (invalid_client while <state>/apple-bad-client exists), other codes → a refresh token
 *   /apple/auth/revoke                → Apple revoke stand-in (503 while <state>/apple-down exists)
 *   /geo/latest, /geo/package.tgz     → the country/city database package (npm registry stand-in, tests/fixtures/geo/);
 *                                       the announced checksum is wrong while <state>/geo-bad-sum exists
 *   LiveKit / FCM / APNs requests are appended as JSON lines (headers + body) to <state>/livekit.log and <state>/push.log,
 *   Apple token / revoke requests (form fields) to <state>/apple.log.
 * <state> is sys_get_temp_dir()/nq-fake-upstream-<port>; every request path is appended to <state>/requests.log
 * so the smoke test can tell whether the API answered from its cache.
 */
$path = (string) parse_url((string) ($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH);
$fx = __DIR__ . '/fixtures';
$state = sys_get_temp_dir() . '/nq-fake-upstream-' . ($_SERVER['SERVER_PORT'] ?? '0');
@mkdir($state, 0700, true);
file_put_contents($state . '/requests.log', $path . "\n", FILE_APPEND);
$self = 'http://127.0.0.1:' . ($_SERVER['SERVER_PORT'] ?? '0');

if ($path === '/geo/latest') {
    $sum = hash_file('sha512', $fx . '/geo/package.tgz', true);
    if (is_file($state . '/geo-bad-sum')) {
        $sum = hash('sha512', 'not the package', true);
    }
    header('Content-Type: application/json');
    echo json_encode(['version' => '9.9.9', 'dist' => ['tarball' => $self . '/geo/package.tgz', 'integrity' => 'sha512-' . base64_encode($sum)]]);
    return;
}
if ($path === '/geo/package.tgz') {
    header('Content-Type: application/octet-stream');
    readfile($fx . '/geo/package.tgz');
    return;
}
if (str_starts_with($path, '/apple/')) {
    appleRoute($path, $state);
    return;
}
if (str_starts_with($path, '/livekit/') || str_starts_with($path, '/fcm/') || str_starts_with($path, '/apns/')) {
    pushRoute($path, $state);
    return;
}
if ($path === '/mp3quran/api/v3/radios' || str_starts_with($path, '/radio/')) {
    if (is_file($state . '/radio-down')) {
        http_response_code(503);
        header('Content-Type: text/plain');
        echo 'down';
        return;
    }
    if ($path === '/mp3quran/api/v3/radios') {
        header('Content-Type: application/json; charset=utf-8');
        $lang = ($_GET['language'] ?? 'ar') === 'eng' ? 'eng' : 'ar';
        echo str_replace('{BASE}', $self, (string) file_get_contents($fx . '/mp3quran-radios-' . $lang . '.json'));
        return;
    }
    radioRoute($path, $self);
    return;
}
header('Content-Type: application/json; charset=utf-8');

if (str_starts_with($path, '/broken/')) {
    http_response_code(500);
    echo '{"error":"boom"}';
    return;
}
if (preg_match('#^/(text|bad)/(ara-quran[a-z]+)/(\d{1,3})\.json$#', $path, $m)) {
    $file = $fx . '/' . $m[2] . '-' . $m[3] . '.json';
    if (!is_file($file)) {
        http_response_code(404);
        echo '{"error":"not found"}';
        return;
    }
    echo $m[1] === 'bad' ? '{"chapter":[{"chapter":1,"verse":1}]}' : file_get_contents($file);
    return;
}
if ($path === '/mp3quran/api/v3/reciters') {
    if (is_file($state . '/down')) {
        http_response_code(503);
        echo '{"error":"down"}';
        return;
    }
    echo file_get_contents($fx . '/mp3quran-reciters.json');
    return;
}
http_response_code(404);
echo '{"error":"no route"}';

/** Fake radio streams: every kind of answer the radio checker has to tell apart. */
function radioRoute(string $path, string $self): void
{
    $mp3 = "ID3\x03\x00\x00\x00\x00\x00\x00" . str_repeat("\xFF\xFB\x90\x64" . str_repeat("\x00", 413), 100); // ≈ 42 KB of MP3 frames
    $send = static function (string $type, string $body, array $headers = []): void {
        header('Content-Type: ' . $type);
        foreach ($headers as $k => $v) {
            header($k . ': ' . $v);
        }
        echo $body;
    };
    $redirect = static function (string $to): void {
        http_response_code(302);
        header('Location: ' . $to);
    };
    match (true) {
        $path === '/radio/mp3', str_starts_with($path, '/radio/q/') => $send('audio/mpeg', $mp3, ['icy-br' => '128', 'icy-name' => 'Fake Quran']),
        $path === '/radio/ogg' => $send('application/ogg', 'OggS' . str_repeat("\x00\x02", 12000)),
        $path === '/radio/aac-octet' => $send('application/octet-stream', str_repeat("\xFF\xF1\x50\x80\x02\x1F\xFC" . str_repeat("\x21", 249), 40)),
        $path === '/radio/tiny' => $send('audio/mpeg', substr($mp3, 0, 300)),
        $path === '/radio/html' => $send('text/html; charset=utf-8', '<!doctype html><title>Listen live</title>' . str_repeat(' ', 5000)),
        $path === '/radio/hls.m3u8' => $send('application/vnd.apple.mpegurl', "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=64000,CODECS=\"mp4a.40.2\"\nchunks.m3u8\n"),
        $path === '/radio/hls-http.m3u8' => $send('application/vnd.apple.mpegurl', "#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6,\nhttp://example.com/seg1.ts\n"),
        $path === '/radio/playlist.m3u' => $send('audio/x-mpegurl', "#EXTM3U\n#EXTINF:-1,Fake\n{$self}/radio/ogg\n"),
        $path === '/radio/playlist.pls' => $send('audio/x-scpls', "[playlist]\nNumberOfEntries=1\nFile1={$self}/radio/mp3\nTitle1=Fake\n"),
        $path === '/radio/redirect' => $redirect('/radio/mp3'),
        $path === '/radio/up' => $redirect($self . '/radio/mp3'),
        $path === '/radio/to-localhost' => $redirect('http://localhost:' . ($_SERVER['SERVER_PORT'] ?? '0') . '/radio/mp3'),
        default => (static function (): void {
            http_response_code(404);
            header('Content-Type: text/plain');
            echo 'no such stream';
        })(),
    };
}

/** LiveKit / FCM / APNs stand-ins: log what the API sent, answer like the real services. */
function pushRoute(string $path, string $state): void
{
    $body = (string) file_get_contents('php://input');
    $headers = array_change_key_case(function_exists('getallheaders') ? (array) getallheaders() : [], CASE_LOWER);
    header('Content-Type: application/json');
    if (str_starts_with($path, '/livekit/')) {
        $method = (string) preg_replace('#^.*/livekit\.RoomService/#', '', $path);
        file_put_contents($state . '/livekit.log', json_encode(['method' => $method, 'auth' => $headers['authorization'] ?? '', 'body' => json_decode($body, true)]) . "\n", FILE_APPEND);
        if (is_file($state . '/livekit-down')) {
            http_response_code(503);
            echo '{"code":"unavailable","msg":"down"}';
            return;
        }
        $req = json_decode($body, true) ?: [];
        echo json_encode(match ($method) {
            'ListRooms' => ['rooms' => []],
            'CreateRoom' => ['sid' => 'RM_fake', 'name' => $req['name'] ?? ''],
            'GetParticipant' => ['sid' => 'PA_fake', 'identity' => $req['identity'] ?? '', 'tracks' => [
                ['sid' => 'TR_audio_' . ($req['identity'] ?? ''), 'type' => 'AUDIO', 'source' => 'MICROPHONE', 'muted' => false],
            ]],
            default => new stdClass(),
        });
        return;
    }
    $log = static function (string $kind, array $extra = []) use ($state, $path, $headers, $body): void {
        file_put_contents($state . '/push.log', json_encode(['kind' => $kind, 'path' => $path, 'headers' => $headers, 'body' => $body] + $extra, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n", FILE_APPEND);
    };
    if ($path === '/fcm/token') {
        parse_str($body, $form);
        $log('fcm_token', ['assertion' => $form['assertion'] ?? '']);
        echo json_encode(['access_token' => 'fake-access-' . bin2hex(random_bytes(4)), 'expires_in' => 3599, 'token_type' => 'Bearer']);
        return;
    }
    if (preg_match('#^/fcm/v1/projects/([^/]+)/messages:send$#', $path)) {
        $log('fcm_send');
        $msg = json_decode($body, true);
        if (str_starts_with((string) ($msg['message']['token'] ?? ''), 'dead')) {
            http_response_code(404);
            echo '{"error":{"code":404,"status":"NOT_FOUND","details":[{"@type":"type.googleapis.com/google.firebase.fcm.v1.FcmError","errorCode":"UNREGISTERED"}]}}';
            return;
        }
        echo '{"name":"projects/fake/messages/1"}';
        return;
    }
    if (preg_match('#^/apns/3/device/([a-f0-9]+)$#', $path, $m)) {
        $log('apns_send', ['device' => $m[1]]);
        if (str_starts_with($m[1], 'dead')) {
            http_response_code(410);
            echo '{"reason":"Unregistered","timestamp":1700000000000}';
            return;
        }
        header('apns-id: 00000000-0000-0000-0000-000000000001');
        return;
    }
    http_response_code(404);
    echo '{"error":"no route"}';
}

/** Sign in with Apple stand-ins: JWKS, token exchange, revocation. */
function appleRoute(string $path, string $state): void
{
    header('Content-Type: application/json');
    if ($path === '/apple/auth/keys') {
        echo is_file($state . '/apple-jwks.json') ? file_get_contents($state . '/apple-jwks.json') : '{"keys":[]}';
        return;
    }
    parse_str((string) file_get_contents('php://input'), $form);
    file_put_contents($state . '/apple.log', json_encode(['path' => $path, 'form' => $form], JSON_UNESCAPED_SLASHES) . "\n", FILE_APPEND);
    if ($path === '/apple/auth/token') {
        if (is_file($state . '/apple-bad-client')) {
            http_response_code(400);
            echo '{"error":"invalid_client"}';
        } elseif (($form['code'] ?? '') === 'nq-connectivity-test' || ($form['grant_type'] ?? '') !== 'authorization_code') {
            http_response_code(400);
            echo '{"error":"invalid_grant"}';
        } else {
            echo json_encode(['access_token' => 'at-fake', 'token_type' => 'Bearer', 'expires_in' => 3600,
                'refresh_token' => 'rt-' . (string) ($form['code'] ?? ''), 'id_token' => 'x.y.z']);
        }
        return;
    }
    if ($path === '/apple/auth/revoke') {
        if (is_file($state . '/apple-down')) {
            http_response_code(503);
            echo '{"error":"down"}';
            return;
        }
        echo '';
        return;
    }
    http_response_code(404);
    echo '{"error":"no route"}';
}
