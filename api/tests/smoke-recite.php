<?php
declare(strict_types=1);

/**
 * Recitation check (POST /recite/transcribe, GET /admin/recite/status) — included by smoke.php
 * (uses its req()/check()/data()/errc()/desc() helpers, $tadm (admin), $tb (member)).
 * The listening service (tools/recite-service) may or may not run on 127.0.0.1:8765 during the
 * test: with it the piece comes back as text, without it the API answers 503 recite_unavailable.
 */

/** @var array<string,mixed> $tadm */
/** @var array<string,mixed> $tb */

section('Recitation check (recite)');

/** A 16 kHz mono 16-bit WAV of $seconds of a quiet tone. */
function nq_test_wav(float $seconds, int $rate = 16000, int $channels = 1): string
{
    $n = (int) round($seconds * $rate);
    $pcm = '';
    for ($i = 0; $i < $n; $i++) {
        $v = (int) (800 * sin(2 * M_PI * 220 * $i / $rate));
        $pcm .= str_repeat(pack('v', $v & 0xFFFF), $channels);
    }
    $fmt = pack('vvVVvv', 1, $channels, $rate, $rate * 2 * $channels, 2 * $channels, 16);
    return 'RIFF' . pack('V', 36 + strlen($pcm)) . 'WAVE' . 'fmt ' . pack('V', 16) . $fmt . 'data' . pack('V', strlen($pcm)) . $pcm;
}

$wrongType = req('POST', '/recite/transcribe', null, ['raw' => nq_test_wav(1), 'ctype' => 'application/octet-stream']);
check('recite: not audio/wav → 422', $wrongType['status'] === 422, desc($wrongType));
$garbage = req('POST', '/recite/transcribe', null, ['raw' => str_repeat('x', 2000), 'ctype' => 'audio/wav']);
check('recite: not a WAV → 422', $garbage['status'] === 422, desc($garbage));
$stereo = req('POST', '/recite/transcribe', null, ['raw' => nq_test_wav(1, 16000, 2), 'ctype' => 'audio/wav']);
check('recite: stereo / other rates → 422', $stereo['status'] === 422, desc($stereo));
$rate = req('POST', '/recite/transcribe', null, ['raw' => nq_test_wav(1, 44100), 'ctype' => 'audio/wav']);
check('recite: 44.1 kHz → 422', $rate['status'] === 422, desc($rate));
$tiny = req('POST', '/recite/transcribe', null, ['raw' => nq_test_wav(0.1), 'ctype' => 'audio/wav']);
check('recite: under a quarter second → 422', $tiny['status'] === 422, desc($tiny));
$huge = req('POST', '/recite/transcribe', null, ['raw' => nq_test_wav(30), 'ctype' => 'audio/wav']);
check('recite: over 25 s / 900 KB → refused', in_array($huge['status'], [413, 422], true), desc($huge));

$ok = req('POST', '/recite/transcribe', null, ['raw' => nq_test_wav(1.5), 'ctype' => 'audio/wav']);
$served = $ok['status'] === 200 && is_string(data($ok)['text'] ?? null);
$down = $ok['status'] === 503 && errc($ok) === 'recite_unavailable';
check('recite: a valid piece → {text} (service running) or 503 recite_unavailable (not running)', $served || $down, desc($ok));
$asMember = req('POST', '/recite/transcribe', null, ['raw' => nq_test_wav(1), 'ctype' => 'audio/wav', 'token' => $tb['token'] ?? null]);
check('recite: open to signed-in members too', in_array($asMember['status'], [200, 503], true), desc($asMember));

$stGuest = req('GET', '/admin/recite/status');
$stMember = req('GET', '/admin/recite/status', null, $tb);
$st = req('GET', '/admin/recite/status', null, $tadm);
check('recite status: admins only (guest 401, member 403)', $stGuest['status'] === 401 && $stMember['status'] === 403, desc($stMember));
check('recite status: admin sees whether the service runs', $st['status'] === 200 && is_bool(data($st)['running'] ?? null)
    && data($st)['running'] === $served, desc($st));
