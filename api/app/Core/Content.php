<?php
declare(strict_types=1);

namespace NQ\Core;

/**
 * Editable content kept next to the content bundled in the app (table `content_items`).
 *
 * The app ships its own copy of each list (the prophets' stories, their audio links, the quiz
 * questions…). The rows here are only what the admins changed: an edited item (its full data,
 * merged over the bundled one by the app), an added item, or a deletion marker (`deleted = 1`)
 * that hides a bundled item. Deleting the row («استرجاع الأصل») brings the bundled version back.
 *
 * A new kind = one line in KINDS (its required top-level fields) plus the client that reads it.
 */
final class Content
{
    /** kind => required top-level fields of `data` (a non-empty string, or an object with a non-empty `ar`) */
    public const KINDS = [
        'stories' => ['name'],
        'story_media' => [],
        'quiz_kids' => [],
        'quiz_adults' => [],
        'hisn' => ['title'],
        'occasions' => [],
        'wisdom' => [],
    ];

    /** Largest `data` (JSON, bytes). The request body itself is capped at Request::MAX_BODY. */
    public const MAX_DATA = 65000;

    public static function requireKind(string $kind): string
    {
        if (!array_key_exists($kind, self::KINDS)) {
            throw ApiError::notFound('نوع المحتوى غير معروف.');
        }
        return $kind;
    }

    public static function requireId(string $id): string
    {
        if (!preg_match('/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/', $id)) {
            throw ApiError::validation(['id' => 'معرّف غير صالح (حروف لاتينية وأرقام و - و _ فقط، حتى ٦٤ حرفاً).']);
        }
        return $id;
    }

    /**
     * Check `data` for a kind and return it re-encoded (compact JSON).
     * @param mixed $data
     */
    public static function validate(string $kind, mixed $data): string
    {
        if (!is_array($data) || ($data !== [] && array_is_list($data))) {
            throw ApiError::validation(['data' => 'يجب أن تكون البيانات كائن JSON.']);
        }
        foreach (self::KINDS[$kind] as $field) {
            $v = $data[$field] ?? null;
            $ok = (is_string($v) && trim($v) !== '')
                || (is_array($v) && is_string($v['ar'] ?? null) && trim((string) $v['ar']) !== '');
            if (!$ok) {
                throw ApiError::validation(["data.$field" => 'هذا الحقل مطلوب.']);
            }
        }
        if ($kind === 'story_media') {
            self::validateMedia($data);
        }
        if ($kind === 'hisn') {
            self::validateHisn($data);
        }
        if ($kind === 'occasions') {
            self::validateOccasion($data);
        }
        if ($kind === 'wisdom') {
            self::validateWisdom($data);
        }
        if ($kind === 'stories') {
            foreach (['sections', 'refs'] as $list) {
                if (isset($data[$list]) && (!is_array($data[$list]) || ($data[$list] !== [] && !array_is_list($data[$list])))) {
                    throw ApiError::validation(["data.$list" => 'يجب أن تكون قائمة.']);
                }
            }
        }
        $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false) {
            throw ApiError::validation(['data' => 'تعذّر قراءة البيانات.']);
        }
        if (strlen($json) > self::MAX_DATA) {
            throw ApiError::validation(['data' => 'البيانات أكبر من الحد المسموح (٦٤ ك.ب).']);
        }
        return $json;
    }

    /** hisn (a chapter of «حصن المسلم»): items [{ar, count 1–1000, source?}], at least one. */
    private static function validateHisn(array $d): void
    {
        $items = $d['items'] ?? null;
        if (!is_array($items) || $items === [] || !array_is_list($items)) {
            throw ApiError::validation(['data.items' => 'أضف ذكراً واحداً على الأقل.']);
        }
        foreach ($items as $i => $x) {
            $n = $i + 1;
            if (!is_array($x) || !is_string($x['ar'] ?? null) || trim($x['ar']) === '') {
                throw ApiError::validation(["data.items.$i" => "نص الذكر رقم $n مطلوب."]);
            }
            $c = $x['count'] ?? 1;
            if (!is_int($c) || $c < 1 || $c > 1000) {
                throw ApiError::validation(["data.items.$i.count" => "عدد مرات الذكر رقم $n يجب أن يكون من ١ إلى ١٠٠٠."]);
            }
            if (isset($x['source']) && (!is_string($x['source']) || mb_strlen($x['source']) > 500)) {
                throw ApiError::validation(["data.items.$i.source" => "مصدر الذكر رقم $n غير صالح."]);
            }
        }
    }

    /**
     * occasions (التقويم والتهاني وتذكير الصيام): m 1–12, d 1–30, len 1–30 or 'month', greetDays 1–10,
     * kind, fast, greet; texts name/title/body/note/eveTitle/eveBody = [ar, en, tr, fr, ur, id].
     */
    private static function validateOccasion(array $d): void
    {
        foreach (['m' => '١٢', 'd' => '٣٠', 'greetDays' => '١٠'] as $f => $label) {
            $max = (int) strtr($label, ['٠' => '0', '١' => '1', '٢' => '2', '٣' => '3']);
            if (isset($d[$f]) && (!is_int($d[$f]) || $d[$f] < 1 || $d[$f] > $max)) {
                throw ApiError::validation(["data.$f" => "قيمة غير صالحة (من ١ إلى $label)."]);
            }
        }
        if (isset($d['len']) && $d['len'] !== 'month' && (!is_int($d['len']) || $d['len'] < 1 || $d['len'] > 30)) {
            throw ApiError::validation(['data.len' => 'المدة من ١ إلى ٣٠ يوماً.']);
        }
        if (isset($d['kind']) && !in_array($d['kind'], ['eid', 'season', 'fast', 'memory', 'reminder', 'recurring'], true)) {
            throw ApiError::validation(['data.kind' => 'نوع غير معروف.']);
        }
        if (isset($d['fast']) && $d['fast'] !== null && !in_array($d['fast'], ['sunnah', 'forbidden'], true)) {
            throw ApiError::validation(['data.fast' => 'قيمة الصيام غير صالحة.']);
        }
        if (isset($d['greet']) && !is_bool($d['greet'])) {
            throw ApiError::validation(['data.greet' => 'قيمة غير صالحة.']);
        }
        foreach (['name', 'title', 'body', 'note', 'eveTitle', 'eveBody'] as $f) {
            if (!isset($d[$f])) {
                continue;
            }
            $v = $d[$f];
            if (!is_array($v) || !array_is_list($v) || count($v) > 6) {
                throw ApiError::validation(["data.$f" => 'يجب أن يكون قائمة نصوص باللغات الست.']);
            }
            foreach ($v as $t) {
                if (!is_string($t) || mb_strlen($t) > 800) {
                    throw ApiError::validation(["data.$f" => 'نص غير صالح أو أطول من ٨٠٠ حرف.']);
                }
            }
        }
    }

    /**
     * wisdom (حِكم ومعلومات): kind ayah|hadith|lesson|fact, texts [ar, en, tr, fr, ur, id] with the Arabic first
     * (a shorter list = Arabic only), ref 's:a' or 's:a-b', ayah = the Quran text of ref, big = a number shown large.
     */
    private static function validateWisdom(array $d): void
    {
        if (!in_array($d['kind'] ?? null, ['ayah', 'hadith', 'lesson', 'fact'], true)) {
            throw ApiError::validation(['data.kind' => 'نوع البطاقة غير معروف.']);
        }
        foreach (['text' => 800, 'gloss' => 800, 'src' => 200, 'more' => 1200] as $f => $max) {
            if (!isset($d[$f])) {
                continue;
            }
            $v = $d[$f];
            if (!is_array($v) || !array_is_list($v) || count($v) > 6) {
                throw ApiError::validation(["data.$f" => 'يجب أن يكون قائمة نصوص باللغات الست.']);
            }
            foreach ($v as $t) {
                if (!is_string($t) || mb_strlen($t) > $max) {
                    throw ApiError::validation(["data.$f" => "نص غير صالح أو أطول من $max حرف."]);
                }
            }
        }
        if (!isset($d['text'][0]) || trim($d['text'][0]) === '') {
            throw ApiError::validation(['data.text' => 'النص العربي مطلوب.']);
        }
        if (isset($d['ref']) && (!is_string($d['ref']) || ($d['ref'] !== '' && !preg_match('/^([1-9]\d?|10\d|11[0-4]):[1-9]\d{0,2}(-[1-9]\d{0,2})?$/', $d['ref'])))) {
            throw ApiError::validation(['data.ref' => 'اكتب موضع الآية هكذا: 94:5 أو 94:5-6']);
        }
        if ($d['kind'] === 'ayah' && empty($d['ref'])) {
            throw ApiError::validation(['data.ref' => 'موضع الآية مطلوب.']);
        }
        if (isset($d['ayah']) && (!is_string($d['ayah']) || mb_strlen($d['ayah']) > 1500)) {
            throw ApiError::validation(['data.ayah' => 'نص الآية غير صالح.']);
        }
        if (isset($d['big']) && $d['big'] !== null && (!is_int($d['big']) || $d['big'] < 1 || $d['big'] > 9999999)) {
            throw ApiError::validation(['data.big' => 'الرقم الكبير يجب أن يكون عدداً صحيحاً.']);
        }
        if (isset($d['story']) && (!is_string($d['story']) || !preg_match('/^[a-z0-9-]{1,40}$/', $d['story']))) {
            throw ApiError::validation(['data.story' => 'معرّف القصة غير صالح.']);
        }
    }

    /** story_media: audio {narrator: [{title, url}]}, videos [{id}], image {thumb} — https links only. */
    private static function validateMedia(array $d): void
    {
        $audio = $d['audio'] ?? [];
        if (!is_array($audio) || ($audio !== [] && array_is_list($audio))) {
            throw ApiError::validation(['data.audio' => 'يجب أن يكون كائناً: {الراوي: [الحلقات]}.']);
        }
        foreach ($audio as $narrator => $eps) {
            if (!preg_match('/^[a-z0-9_-]{1,32}$/', (string) $narrator) || !is_array($eps) || ($eps !== [] && !array_is_list($eps))) {
                throw ApiError::validation(['data.audio' => 'قائمة حلقات غير صالحة.']);
            }
            foreach ($eps as $i => $ep) {
                if (!is_array($ep) || !is_string($ep['title'] ?? null) || trim($ep['title']) === '') {
                    throw ApiError::validation(["data.audio.$narrator.$i.title" => 'عنوان الحلقة مطلوب.']);
                }
                if (!self::httpsUrl($ep['url'] ?? null)) {
                    throw ApiError::validation(["data.audio.$narrator.$i.url" => 'رابط الحلقة يجب أن يبدأ بـ https://']);
                }
            }
        }
        $videos = $d['videos'] ?? [];
        if (!is_array($videos) || ($videos !== [] && !array_is_list($videos))) {
            throw ApiError::validation(['data.videos' => 'يجب أن تكون قائمة.']);
        }
        foreach ($videos as $i => $v) {
            if (!is_array($v) || !is_string($v['id'] ?? null) || !preg_match('/^[A-Za-z0-9_-]{11}$/', $v['id'])) {
                throw ApiError::validation(["data.videos.$i.id" => 'معرّف فيديو يوتيوب غير صالح (١١ حرفاً).']);
            }
        }
        $img = $d['image'] ?? null;
        if ($img !== null && (!is_array($img) || !self::httpsUrl($img['thumb'] ?? null))) {
            throw ApiError::validation(['data.image.thumb' => 'رابط الصورة يجب أن يبدأ بـ https://']);
        }
    }

    public static function httpsUrl(mixed $u): bool
    {
        return is_string($u) && strlen($u) <= 2000 && preg_match('~^https://[^\s/?#]+\.[^\s/?#]+(/[^\s]*)?$~', $u) === 1;
    }

    /** Public rows of a kind: {rev, items:[{id, data, deleted, reviewed}]}. */
    public static function publicList(string $kind): array
    {
        $rows = Db::all(
            'SELECT item_id, data, deleted, reviewed, updated_at FROM content_items WHERE kind = ? ORDER BY item_id',
            [$kind]
        );
        $items = [];
        $max = '';
        foreach ($rows as $row) {
            $max = max($max, (string) $row['updated_at']);
            $deleted = (int) $row['deleted'] === 1;
            $items[] = [
                'id' => (string) $row['item_id'],
                'data' => $deleted ? new \stdClass() : self::decode((string) $row['data']),
                'deleted' => $deleted,
                'reviewed' => (int) $row['reviewed'] === 1,
            ];
        }
        return ['kind' => $kind, 'rev' => $max === '' ? '0' : (Db::iso($max) ?? '0') . '#' . count($items), 'items' => $items];
    }

    /** All rows of a kind with who changed / reviewed them (admin). */
    public static function adminList(string $kind): array
    {
        $rows = Db::all(
            'SELECT c.*, ub.name AS ub_name, ub.email AS ub_email, rb.name AS rb_name, rb.email AS rb_email
             FROM content_items c
             LEFT JOIN users ub ON ub.id = c.updated_by
             LEFT JOIN users rb ON rb.id = c.reviewed_by
             WHERE c.kind = ? ORDER BY c.item_id',
            [$kind]
        );
        return array_map(static fn (array $r): array => self::adminShape($r), $rows);
    }

    public static function adminRow(string $kind, string $id): ?array
    {
        $r = Db::one(
            'SELECT c.*, ub.name AS ub_name, ub.email AS ub_email, rb.name AS rb_name, rb.email AS rb_email
             FROM content_items c
             LEFT JOIN users ub ON ub.id = c.updated_by
             LEFT JOIN users rb ON rb.id = c.reviewed_by
             WHERE c.kind = ? AND c.item_id = ?',
            [$kind, $id]
        );
        return $r === null ? null : self::adminShape($r);
    }

    private static function adminShape(array $r): array
    {
        $person = static fn ($id, $name, $email): ?array => $id === null ? null
            : ['id' => (int) $id, 'name' => (string) ($name ?? ''), 'email' => (string) ($email ?? '')];
        return [
            'id' => (string) $r['item_id'],
            'data' => self::decode((string) $r['data']),
            'deleted' => (int) $r['deleted'] === 1,
            'reviewed' => (int) $r['reviewed'] === 1,
            'reviewed_by' => $person($r['reviewed_by'], $r['rb_name'] ?? null, $r['rb_email'] ?? null),
            'reviewed_at' => Db::iso($r['reviewed_at']),
            'updated_by' => $person($r['updated_by'], $r['ub_name'] ?? null, $r['ub_email'] ?? null),
            'updated_at' => Db::iso($r['updated_at']),
        ];
    }

    /** Insert or replace a row (un-deletes it). $reviewed: true = mark reviewed by $userId, false/null = needs review. */
    public static function upsert(string $kind, string $id, string $json, ?bool $reviewed, int $userId): void
    {
        $now = Db::now();
        Db::exec(
            'INSERT INTO content_items (kind, item_id, data, deleted, reviewed, reviewed_by, reviewed_at, updated_by, updated_at)
             VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE data = VALUES(data), deleted = 0, reviewed = VALUES(reviewed),
               reviewed_by = VALUES(reviewed_by), reviewed_at = VALUES(reviewed_at),
               updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)',
            [$kind, $id, $json, $reviewed === true ? 1 : 0, $reviewed === true ? $userId : null, $reviewed === true ? $now : null, $userId, $now]
        );
    }

    /** Hide an item: a bundled one stays hidden, an added one disappears. */
    public static function markDeleted(string $kind, string $id, int $userId): void
    {
        Db::exec(
            "INSERT INTO content_items (kind, item_id, data, deleted, reviewed, updated_by, updated_at)
             VALUES (?, ?, '{}', 1, 0, ?, ?)
             ON DUPLICATE KEY UPDATE deleted = 1, updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)",
            [$kind, $id, $userId, Db::now()]
        );
    }

    /** Drop the row: the bundled version (if any) comes back. Returns whether a row existed. */
    public static function restore(string $kind, string $id): bool
    {
        return Db::exec('DELETE FROM content_items WHERE kind = ? AND item_id = ?', [$kind, $id]) > 0;
    }

    /** @return array<string,mixed>|\stdClass */
    private static function decode(string $json): array|\stdClass
    {
        $d = json_decode($json, true);
        return is_array($d) && $d !== [] ? $d : new \stdClass();
    }
}
