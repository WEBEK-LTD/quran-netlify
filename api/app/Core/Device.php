<?php
declare(strict_types=1);

namespace NQ\Core;

/** Where a request comes from, in words the dashboard shows: web / iOS app / Android app, and a short device label. */
final class Device
{
    public const PLATFORMS = ['web', 'ios', 'android'];

    /** The client says it (Capacitor.getPlatform()); otherwise the app's origin tells (capacitor://localhost, https://localhost). */
    public static function platform(Request $r, ?string $claimed = null): string
    {
        if ($claimed !== null && in_array($claimed, self::PLATFORMS, true)) {
            return $claimed;
        }
        $origin = strtolower((string) $r->header('origin'));
        if ($origin === 'capacitor://localhost') {
            return 'ios';
        }
        if ($origin === 'https://localhost' || $origin === 'http://localhost') {
            return str_contains($r->userAgent(), 'Android') ? 'android' : 'web';
        }
        return 'web';
    }

    /** «iPhone · iOS 18.2», «Android 14 · SM-S918B», «Windows · Chrome», «Mac · Safari» … ('' when unknown). */
    public static function label(string $ua): string
    {
        if ($ua === '') {
            return '';
        }
        $os = '';
        $model = '';
        if (preg_match('/\b(iPhone|iPad|iPod)\b.*?OS (\d+)[_.](\d+)/', $ua, $m)) {
            $model = $m[1];
            $os = ($m[1] === 'iPad' ? 'iPadOS ' : 'iOS ') . $m[2] . ($m[3] !== '0' ? '.' . $m[3] : '');
        } elseif (preg_match('/Android (\d+(?:\.\d+)?)(?:;\s*([^;)]+))?/', $ua, $m)) {
            $os = 'Android ' . $m[1];
            $mm = trim((string) ($m[2] ?? ''));
            $mm = preg_replace('/\s*Build\/.*$/', '', $mm) ?? '';
            if ($mm !== '' && !in_array(strtolower($mm), ['k', 'wv', 'mobile', 'linux', 'u'], true) && !preg_match('/^[a-z]{2}[-_][a-z]{2}$/i', $mm)) {
                $model = $mm;
            }
        } elseif (preg_match('/Windows NT/', $ua)) {
            $os = 'Windows';
        } elseif (preg_match('/Macintosh|Mac OS X/', $ua)) {
            $os = 'Mac';
        } elseif (preg_match('/CrOS/', $ua)) {
            $os = 'ChromeOS';
        } elseif (preg_match('/Linux/', $ua)) {
            $os = 'Linux';
        }
        $browser = '';
        foreach ([
            'Edg/' => 'Edge', 'OPR/' => 'Opera', 'SamsungBrowser/' => 'Samsung Internet', 'YaBrowser/' => 'Yandex',
            'Firefox/' => 'Firefox', 'FxiOS/' => 'Firefox', 'CriOS/' => 'Chrome', 'EdgiOS/' => 'Edge',
            'Chrome/' => 'Chrome', 'Safari/' => 'Safari',
        ] as $needle => $name) {
            if (str_contains($ua, $needle)) {
                $browser = $name;
                break;
            }
        }
        if (preg_match('/bot|crawl|spider|slurp|facebookexternalhit|preview/i', $ua)) {
            $browser = 'bot';
        }
        $parts = array_values(array_filter([$model !== '' && !str_starts_with($os, $model) ? $model : '', $os, $model === '' || $os === '' ? $browser : '']));
        if ($model !== '' && $os !== '') {
            $parts = str_starts_with($os, 'Android') ? [$os, $model] : [$model, $os];
        }
        return mb_substr(implode(' · ', array_unique($parts)), 0, 80);
    }

    /**
     * Where a visit came from: the other site's host, a campaign name (utm_source), or null (typed / bookmark / the app).
     */
    public static function source(?string $ref): ?string
    {
        $ref = trim((string) $ref);
        if ($ref === '') {
            return null;
        }
        $ref = strtolower(mb_substr($ref, 0, 100));
        $ref = preg_replace('~^(?:https?://|android-app://)~', '', $ref) ?? '';
        $ref = preg_replace('~^www\.~', '', $ref) ?? '';
        $ref = explode('/', $ref)[0];
        if (!preg_match('/^[\p{L}\p{N}._-]{1,60}$/u', $ref)) {
            return null;
        }
        // the search engines and big apps under one name each
        if (preg_match('/(^|\.)google\.[a-z.]+$|^com\.google\.android/', $ref)) {
            return 'google';
        }
        foreach (['t.co' => 'x', 'x.com' => 'x', 'fb.com' => 'facebook', 't.me' => 't.me'] as $k => $v) {
            if ($ref === $k || str_ends_with($ref, '.' . $k)) {
                return $v;
            }
        }
        foreach (['bing.' => 'bing', 'duckduckgo.' => 'duckduckgo', 'yandex.' => 'yandex', 'facebook.' => 'facebook',
            'instagram.' => 'instagram', 'twitter.' => 'x', 'youtube.' => 'youtube', 'whatsapp' => 'whatsapp',
            'telegram' => 't.me', 'tiktok' => 'tiktok', 'linkedin' => 'linkedin', 'reddit.' => 'reddit',
            'snapchat' => 'snapchat', 'pinterest' => 'pinterest'] as $k => $v) {
            if (str_contains($ref, $k)) {
                return $v;
            }
        }
        return $ref;
    }
}
