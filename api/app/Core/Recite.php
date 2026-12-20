<?php
declare(strict_types=1);

namespace NQ\Core;

/**
 * Recitation check («سمّع لنفسك»): hands a piece of the reciter's voice to the listening service
 * that runs on this same server (tools/recite-service, Node, 127.0.0.1 only) and returns the text.
 * The audio is only passed through: it is never written to disk or kept.
 *
 * config.php (optional): 'recite' => ['host' => '127.0.0.1', 'port' => 8765]
 */
final class Recite
{
    public const RATE = 16000;
    public const MIN_SECONDS = 0.25;
    public const MAX_SECONDS = 25;

    /** @return array{host:string, port:int} */
    private static function service(): array
    {
        $c = Config::get('recite', []);
        $c = is_array($c) ? $c : [];
        return ['host' => (string) ($c['host'] ?? '127.0.0.1'), 'port' => (int) ($c['port'] ?? 8765)];
    }

    /**
     * Checks the piece is a 16 kHz mono 16-bit PCM WAV of a sensible length.
     * Throws a 422 with a short reason otherwise.
     */
    public static function checkWav(string $wav): void
    {
        $bad = static fn (string $why) => ApiError::validation(['audio' => $why], 'صيغة الصوت غير صحيحة.');
        if (strlen($wav) < 44 || substr($wav, 0, 4) !== 'RIFF' || substr($wav, 8, 4) !== 'WAVE') {
            throw $bad('not a WAV file');
        }
        // walk the chunks: fmt must say PCM, 1 channel, 16 kHz, 16 bits
        $pos = 12;
        $fmtOk = false;
        $dataBytes = -1;
        while ($pos + 8 <= strlen($wav)) {
            $id = substr($wav, $pos, 4);
            $size = unpack('V', substr($wav, $pos + 4, 4))[1];
            if ($id === 'fmt ') {
                $f = unpack('vformat/vchannels/Vrate/Vbyterate/valign/vbits', substr($wav, $pos + 8, 16));
                $fmtOk = $f['format'] === 1 && $f['channels'] === 1 && $f['rate'] === self::RATE && $f['bits'] === 16;
            } elseif ($id === 'data') {
                $dataBytes = min($size, strlen($wav) - $pos - 8);
                break;
            }
            $pos += 8 + $size + ($size % 2);
        }
        if (!$fmtOk) {
            throw $bad('expected 16 kHz mono 16-bit PCM');
        }
        $seconds = $dataBytes / (self::RATE * 2);
        if ($dataBytes < 0 || $seconds < self::MIN_SECONDS || $seconds > self::MAX_SECONDS) {
            throw $bad('length out of range');
        }
    }

    /** The text heard in the piece. 503 when the service is not running or is full. */
    public static function transcribe(string $wav): string
    {
        ['host' => $host, 'port' => $port] = self::service();
        $res = Http::request('POST', "http://$host:$port/transcribe", ['Content-Type' => 'audio/wav'], $wav, 40, true, 65536);
        if ($res['status'] === 503) {
            throw new ApiError(503, 'recite_busy');
        }
        if ($res['status'] !== 200 || !is_array($res['json']) || !is_string($res['json']['text'] ?? null)) {
            throw new ApiError(503, 'recite_unavailable');
        }
        // the text is only Arabic letters, marks and spaces; keep it short
        return mb_substr(trim((string) $res['json']['text']), 0, 2000);
    }

    /** Is the listening service answering? (for the admin dashboard / health) */
    public static function status(): array
    {
        ['host' => $host, 'port' => $port] = self::service();
        $res = Http::request('GET', "http://$host:$port/health", [], null, 3, true, 65536);
        $j = is_array($res['json']) ? $res['json'] : [];
        return [
            'running' => $res['status'] === 200 && ($j['ok'] ?? false) === true,
            'model' => is_string($j['model'] ?? null) ? $j['model'] : null,
            'workers' => (int) ($j['workers'] ?? 0),
            'busy' => (int) ($j['busy'] ?? 0),
            'queued' => (int) ($j['queued'] ?? 0),
        ];
    }
}
