<?php
declare(strict_types=1);

namespace NQ\Controllers;

use NQ\Core\ApiError;
use NQ\Core\Auth;
use NQ\Core\Content;
use NQ\Core\Db;
use NQ\Core\Reply;
use NQ\Core\Request;
use NQ\Core\V;

/**
 * Editable content (stories of the prophets, their audio links, quiz questions…) — see Core/Content.php.
 *   GET    /content/{kind}                         public: the admins' rows only (the app merges them over its own copy)
 *   GET    /admin/content/{kind}                   every row, with who changed / reviewed it
 *   PUT    /admin/content/{kind}/{id}              {data, reviewed?}: add or edit
 *   DELETE /admin/content/{kind}/{id}              hide (deletion marker)
 *   POST   /admin/content/{kind}/{id}/restore      drop the row: the bundled version comes back
 */
final class ContentController
{
    /** GET /content/{kind} — small and cacheable (5 min), ETag / 304. */
    public static function show(Request $r): Reply
    {
        $kind = Content::requireKind($r->param('kind'));
        $data = Content::publicList($kind);
        $etag = '"c-' . substr(hash('sha256', $kind . '|' . $data['rev']), 0, 20) . '"';
        $headers = ['ETag' => $etag, 'Cache-Control' => 'public, max-age=300'];
        if ($r->header('if-none-match') === $etag) {
            return new Reply(null, 304, $headers);
        }
        return new Reply($data, 200, $headers);
    }

    public static function adminIndex(Request $r): array
    {
        Auth::requireAdmin($r);
        $kind = Content::requireKind($r->param('kind'));
        return ['kind' => $kind, 'items' => Content::adminList($kind)];
    }

    public static function save(Request $r): array
    {
        $me = Auth::requireAdmin($r);
        $kind = Content::requireKind($r->param('kind'));
        $id = Content::requireId($r->param('id'));
        $b = $r->body();
        if (!array_key_exists('data', $b)) {
            throw ApiError::validation(['data' => 'هذا الحقل مطلوب.']);
        }
        $json = Content::validate($kind, $b['data']);
        $reviewed = V::bool($b, 'reviewed', false);
        Content::upsert($kind, $id, $json, $reviewed, $me);
        self::audit($r, $reviewed ? 'content.review' : 'content.save', "$kind/$id", ['bytes' => strlen($json)]);
        return Content::adminRow($kind, $id) ?? [];
    }

    public static function destroy(Request $r): array
    {
        $me = Auth::requireAdmin($r);
        $kind = Content::requireKind($r->param('kind'));
        $id = Content::requireId($r->param('id'));
        Content::markDeleted($kind, $id, $me);
        self::audit($r, 'content.delete', "$kind/$id");
        return Content::adminRow($kind, $id) ?? [];
    }

    public static function restore(Request $r): array
    {
        Auth::requireAdmin($r);
        $kind = Content::requireKind($r->param('kind'));
        $id = Content::requireId($r->param('id'));
        $had = Content::restore($kind, $id);
        if ($had) {
            self::audit($r, 'content.restore', "$kind/$id");
        }
        return ['id' => $id, 'restored' => $had];
    }

    /** Same record as AdminController::audit (the «السجل» tab). */
    private static function audit(Request $r, string $action, string $target, array $details = []): void
    {
        Db::exec(
            'INSERT INTO admin_log (admin_id, admin_email, action, target, details, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [
                (int) $r->user['id'], (string) $r->user['email'], $action, mb_substr($target, 0, 255),
                $details === [] ? null : json_encode($details, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                $r->ip, Db::now(),
            ]
        );
    }
}
