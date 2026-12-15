<?php
declare(strict_types=1);

namespace NQ\Controllers;

use NQ\Core\ApiError;
use NQ\Core\LiveActivity;
use NQ\Core\RateLimit;
use NQ\Core\Request;

/**
 * iOS Live Activity (adhan countdown) started by the server — see app/Core/LiveActivity.php.
 * No account needed: the app identifies itself with a random install id. Rate-limited per IP.
 */
final class LiveActivityController
{
    /** POST /live-activity/register {install, token, items[]} — the install's schedule (upsert by item id; items left out are dropped). */
    public static function register(Request $r): array
    {
        RateLimit::hit('live_register', ['ip:' . $r->ip]);
        $b = $r->body();
        $install = LiveActivity::install($b['install'] ?? null);
        $token = LiveActivity::token($b['token'] ?? null);
        $items = LiveActivity::items($b['items'] ?? null, time());
        return ['ok' => true, 'items' => LiveActivity::register($install, $token, $items)];
    }

    /** POST /live-activity/activity {install, item, token} — the update token of a running countdown. */
    public static function activity(Request $r): array
    {
        RateLimit::hit('live_activity', ['ip:' . $r->ip]);
        $b = $r->body();
        $install = LiveActivity::install($b['install'] ?? null);
        $item = LiveActivity::itemId($b['item'] ?? null);
        $token = LiveActivity::token($b['token'] ?? null);
        if (!LiveActivity::setActivityToken($install, $item, $token)) {
            throw ApiError::notFound();
        }
        return ['ok' => true];
    }

    /** POST /live-activity/unregister {install} — the member turned the countdown off: forget the install. */
    public static function unregister(Request $r): array
    {
        RateLimit::hit('live_register', ['ip:' . $r->ip]);
        LiveActivity::unregister(LiveActivity::install($r->body()['install'] ?? null));
        return ['ok' => true];
    }
}
