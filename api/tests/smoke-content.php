<?php
declare(strict_types=1);

/**
 * Editable content (stories of the prophets, their audio links, quiz questions) — included by smoke.php
 * (uses its req()/check()/data()/errc()/desc()/hdr()/pdo() helpers, $tadm (admin), $tb (member), $run, $LOCAL).
 * Covers: public list + ETag/304 + cache header, admin-only writes, per-kind validation, review stamp,
 * deletion marker, restore, the audit log, and the v6 runtime migration (content_items) when --local.
 */

/** @var array<string,mixed> $tadm */
/** @var array<string,mixed> $tb */
/** @var string $run */
/** @var string|null $LOCAL */

section('Editable content (stories / story_media / quiz / hisn / occasions / wisdom)');

if ($LOCAL !== null && ($db0 = pdo()) !== null) {
    // an install from an older schema.sql gets the table on the next request
    $db0->exec('DROP TABLE IF EXISTS content_items');
    array_map('unlink', glob($LOCAL . '/storage/schema-*.version') ?: []);
    req('GET', '/health');
    $has = (int) $db0->query("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'content_items'")->fetchColumn();
    check('Migrations v6 creates content_items', $has === 1
        && (int) @file_get_contents((string) (glob($LOCAL . '/storage/schema-*.version')[0] ?? '')) >= 6);
}

$pub = req('GET', '/content/stories');
check('GET /content/stories (public, empty) → items [] + rev + cache 5 min', $pub['status'] === 200
    && (data($pub)['kind'] ?? '') === 'stories' && (data($pub)['items'] ?? null) === [] && isset(data($pub)['rev'])
    && str_contains(hdr($pub, 'cache-control'), 'max-age=300') && hdr($pub, 'etag') !== '', desc($pub));
$etag0 = hdr($pub, 'etag');
$nm = req('GET', '/content/stories', null, ['headers' => ['If-None-Match' => $etag0]]);
check('same ETag → 304 without a body', $nm['status'] === 304 && $nm['raw'] === '', desc($nm));
check('unknown kind → 404', req('GET', '/content/recipes')['status'] === 404);

$story = ['name' => ['ar' => 'نوح', 'en' => 'Nuh'], 'summary' => ['ar' => 'ملخص للاختبار ' . $run], 'sections' => [['h' => ['ar' => 'الدعوة'], 'b' => ['ar' => 'نص']]]];
$guest = req('PUT', '/admin/content/stories/nuh', ['data' => $story]);
$member = req('PUT', '/admin/content/stories/nuh', ['data' => $story], $tb);
check('writes need an admin (guest 401, member 403)', $guest['status'] === 401 && $member['status'] === 403, desc($member));
check('member cannot list admin rows', req('GET', '/admin/content/stories', null, $tb)['status'] === 403);

$bad = req('PUT', '/admin/content/stories/nuh', ['data' => ['summary' => ['ar' => 'بلا اسم']]], $tadm);
check('stories: name is required → 422', $bad['status'] === 422 && isset($bad['json']['error']['fields']['data.name']), desc($bad));
$badList = req('PUT', '/admin/content/stories/nuh', ['data' => ['name' => 'نوح', 'sections' => ['x' => 1]]], $tadm);
check('stories: sections must be a list → 422', $badList['status'] === 422, desc($badList));
$badId = req('PUT', '/admin/content/stories/' . rawurlencode('نوح'), ['data' => $story], $tadm);
check('item id must be latin letters/digits → 422', $badId['status'] === 422, desc($badId));
$big = req('PUT', '/admin/content/stories/nuh', ['data' => ['name' => 'نوح', 'x' => str_repeat('a', 65200)]], $tadm);
check('data over 64 KB → refused', in_array($big['status'], [413, 422], true), desc($big));

$s1 = req('PUT', '/admin/content/stories/nuh', ['data' => $story], $tadm);
check('admin edits a story → row, needs review', $s1['status'] === 200 && (data($s1)['id'] ?? '') === 'nuh'
    && (data($s1)['reviewed'] ?? null) === false && (data($s1)['updated_by']['id'] ?? 0) > 0 && (data($s1)['data']['name']['en'] ?? '') === 'Nuh', desc($s1));
$s2 = req('PUT', '/admin/content/stories/nuh', ['data' => $story, 'reviewed' => true], $tadm);
check('«تمت المراجعة» records the reviewer and the time', (data($s2)['reviewed'] ?? null) === true
    && (data($s2)['reviewed_by']['email'] ?? '') !== '' && (data($s2)['reviewed_at'] ?? null) !== null, desc($s2));
$add = req('PUT', '/admin/content/stories/new-story-' . $run, ['data' => ['name' => ['ar' => 'قصة مضافة']]], $tadm);
check('admin adds a new item', $add['status'] === 200, desc($add));

$p2 = req('GET', '/content/stories');
$byId = [];
foreach (data($p2)['items'] ?? [] as $it) {
    $byId[$it['id']] = $it;
}
check('public list: the edited + added rows, review flag, new ETag', count($byId) === 2 && ($byId['nuh']['reviewed'] ?? null) === true
    && ($byId['nuh']['data']['summary']['ar'] ?? '') === $story['summary']['ar'] && hdr($p2, 'etag') !== $etag0, desc($p2));
check('old ETag no longer matches → 200', req('GET', '/content/stories', null, ['headers' => ['If-None-Match' => $etag0]])['status'] === 200);

$s3 = req('PUT', '/admin/content/stories/nuh', ['data' => $story + ['note' => 'edit']], $tadm);
check('editing again resets the review (needs a new review)', (data($s3)['reviewed'] ?? null) === false && array_key_exists('reviewed_by', data($s3)) && data($s3)['reviewed_by'] === null, desc($s3));

$del = req('DELETE', '/admin/content/stories/hud', null, $tadm);
check('delete a bundled item → deletion marker', $del['status'] === 200 && (data($del)['deleted'] ?? null) === true, desc($del));
$p3 = data(req('GET', '/content/stories'));
$hud = array_values(array_filter($p3['items'] ?? [], static fn ($i) => $i['id'] === 'hud'))[0] ?? null;
check('public: the marker is listed (deleted, no data)', $hud !== null && $hud['deleted'] === true && $hud['data'] === [], json_encode($hud));

$res = req('POST', '/admin/content/stories/hud/restore', null, $tadm);
$res2 = req('POST', '/admin/content/stories/hud/restore', null, $tadm);
check('restore drops the row (bundled version back); twice is harmless', (data($res)['restored'] ?? null) === true && (data($res2)['restored'] ?? null) === false, desc($res));
$al = data(req('GET', '/admin/content/stories', null, $tadm));
check('admin list: rows with updater/reviewer', count($al['items'] ?? []) === 2 && isset($al['items'][0]['updated_at']), json_encode($al));

// story_media: https links, YouTube ids
$media = ['audio' => ['awadi' => [['title' => 'قصة نوح', 'url' => 'https://archive.org/download/x/1.mp3']]], 'videos' => [['id' => 'JifgWr2Xo0M', 'narrator' => 'awadi']], 'image' => null];
$m1 = req('PUT', '/admin/content/story_media/nuh', ['data' => $media], $tadm);
check('story_media: valid links saved', $m1['status'] === 200, desc($m1));
$m2 = req('PUT', '/admin/content/story_media/nuh', ['data' => ['audio' => ['awadi' => [['title' => 'x', 'url' => 'http://example.com/a.mp3']]]]], $tadm);
check('story_media: http (not https) → 422', $m2['status'] === 422, desc($m2));
$m3 = req('PUT', '/admin/content/story_media/nuh', ['data' => ['videos' => [['id' => 'not a video id']]]], $tadm);
check('story_media: bad YouTube id → 422', $m3['status'] === 422, desc($m3));
$q = req('PUT', '/admin/content/quiz_kids/q1-' . $run, ['data' => ['q' => 'سؤال؟', 'choices' => ['أ', 'ب'], 'answer' => 0]], $tadm);
check('quiz kinds accept items', $q['status'] === 200 && count(data(req('GET', '/content/quiz_kids'))['items'] ?? []) >= 1, desc($q));

// hisn: a chapter of «حصن المسلم» — title + items [{ar, count 1–1000, source?}]
$hisn = ['title' => ['ar' => 'دعاء لبس الثوب', 'en' => 'When getting dressed'], 'items' => [['ar' => 'الحمد لله الذي كساني هذا', 'count' => 1, 'source' => 'أبو داود']]];
$h1 = req('PUT', '/admin/content/hisn/2', ['data' => $hisn, 'reviewed' => true], $tadm);
check('hisn: a chapter is saved and reviewed', $h1['status'] === 200 && count(data(req('GET', '/content/hisn'))['items'] ?? []) >= 1, desc($h1));
$h2 = req('PUT', '/admin/content/hisn/2', ['data' => ['title' => ['ar' => 'بلا أذكار'], 'items' => []]], $tadm);
check('hisn: no items → 422', $h2['status'] === 422, desc($h2));
$h3 = req('PUT', '/admin/content/hisn/2', ['data' => ['title' => ['ar' => 'عدد خاطئ'], 'items' => [['ar' => 'ذكر', 'count' => 0]]]], $tadm);
check('hisn: count 0 → 422', $h3['status'] === 422, desc($h3));
$h4 = req('PUT', '/admin/content/hisn/2', ['data' => ['items' => [['ar' => 'ذكر', 'count' => 3]]]], $tadm);
check('hisn: no title → 422', $h4['status'] === 422, desc($h4));

// occasions: the calendar, greetings and fasting reminders — texts are [ar, en, tr, fr, ur, id]
$occ = ['m' => 10, 'd' => 1, 'kind' => 'eid', 'fast' => 'forbidden', 'greet' => true, 'greetDays' => 3,
    'name' => ['عيد الفطر', 'Eid al-Fitr'], 'title' => ['عيد فطر مبارك'], 'body' => ['تقبّل الله منا ومنكم.']];
$o1 = req('PUT', '/admin/content/occasions/eid-fitr', ['data' => $occ, 'reviewed' => true], $tadm);
check('occasions: an occasion is saved and reviewed', $o1['status'] === 200 && count(data(req('GET', '/content/occasions'))['items'] ?? []) >= 1, desc($o1));
$o2 = req('PUT', '/admin/content/occasions/eid-fitr', ['data' => ['m' => 13, 'd' => 1]], $tadm);
check('occasions: month 13 → 422', $o2['status'] === 422, desc($o2));
$o3 = req('PUT', '/admin/content/occasions/eid-fitr', ['data' => ['m' => 10, 'd' => 1, 'title' => 'نص وليس قائمة']], $tadm);
check('occasions: a text that is not a list → 422', $o3['status'] === 422, desc($o3));
$o4 = req('PUT', '/admin/content/occasions/eid-fitr', ['data' => ['m' => 10, 'd' => 1, 'fast' => 'maybe']], $tadm);
check('occasions: unknown fast value → 422', $o4['status'] === 422, desc($o4));

// wisdom: the cards of /wisdom
$wis = ['kind' => 'fact', 'big' => 114, 'text' => ['سورة في القرآن الكريم', 'surahs in the Quran'], 'ref' => '27:30'];
$w1 = req('PUT', '/admin/content/wisdom/f-surahs', ['data' => $wis, 'reviewed' => true], $tadm);
check('wisdom: a card is saved and reviewed', $w1['status'] === 200 && count(data(req('GET', '/content/wisdom'))['items'] ?? []) >= 1, desc($w1));
foreach (['unknown kind' => ['kind' => 'saying'], 'no Arabic text' => ['text' => ['', 'x']], 'a bad ayah reference' => ['ref' => '115:1'], 'seven languages' => ['text' => ['ا', 'b', 'c', 'd', 'e', 'f', 'g']], 'an ayah without its place' => ['kind' => 'ayah', 'ref' => '']] as $what => $bad) {
    $w = req('PUT', '/admin/content/wisdom/f-surahs', ['data' => array_merge($wis, $bad)], $tadm);
    check("wisdom: $what → 422", $w['status'] === 422, desc($w));
}

$log = data(req('GET', '/admin/log?per_page=50', null, $tadm));
$acts = array_column($log['items'] ?? [], 'action');
check('audit log: content.save / review / delete / restore', count(array_intersect(['content.save', 'content.review', 'content.delete', 'content.restore'], $acts)) === 4, implode(',', $acts));

// leave nothing behind for a second run against the same database
foreach ([['stories', 'nuh'], ['stories', 'new-story-' . $run], ['story_media', 'nuh'], ['quiz_kids', 'q1-' . $run], ['hisn', '2'], ['occasions', 'eid-fitr'], ['wisdom', 'f-surahs']] as [$k, $i]) {
    req('POST', "/admin/content/{$k}/{$i}/restore", null, $tadm);
}
