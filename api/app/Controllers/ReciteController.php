<?php
declare(strict_types=1);

namespace NQ\Controllers;

use NQ\Core\ApiError;
use NQ\Core\Auth;
use NQ\Core\RateLimit;
use NQ\Core\Recite;
use NQ\Core\Request;
use NQ\Core\Settings;

/**
 * Recitation check («سمّع لنفسك»):
 *   POST /recite/transcribe   body: 16 kHz mono 16-bit WAV (≤ 25 s) → {text}
 *   GET  /admin/recite/status the listening service's state (admins)
 * Open to visitors without an account (the website and the app), limited per IP and per user.
 * The audio is passed to the service on this server and forgotten.
 */
final class ReciteController
{
    public static function transcribe(Request $r): array
    {
        Settings::requireFeature('recite');
        $ctype = strtolower((string) $r->header('content-type'));
        if (!str_starts_with($ctype, 'audio/wav') && !str_starts_with($ctype, 'audio/x-wav')) {
            throw ApiError::validation(['audio' => 'audio/wav'], 'صيغة الصوت غير صحيحة.');
        }
        RateLimit::hit('recite', RateLimit::subjects($r));
        $wav = $r->raw(Request::MAX_RECITE);
        Recite::checkWav($wav);
        return ['text' => Recite::transcribe($wav)];
    }

    public static function status(Request $r): array
    {
        Auth::requireAdmin($r);
        return Recite::status();
    }
}
