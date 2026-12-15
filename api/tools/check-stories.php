<?php
declare(strict_types=1);

/**
 * Check the audio links of «قصص الأنبياء» (the app's bundled links + the admins' overrides):
 *
 *   php ~/nuralquran-api/tools/check-stories.php                       # bundled + the story_media rows of the database
 *   php ~/nuralquran-api/tools/check-stories.php --bundled=/path/media.json
 *   php ~/nuralquran-api/tools/check-stories.php --api=https://api.nuralquran.net/v1   # overrides from the public API (no database)
 *   php ~/nuralquran-api/tools/check-stories.php --only=nuh,musa --all  # some prophets; --all prints the working links too
 *
 * Bundled links: src/data/prophets/media.json of the repository (found next to api/ when run from a checkout;
 * on the server pass --bundled, or only the database rows are checked).
 * Each link gets a small ranged GET (HEAD is refused by some hosts) that follows redirects:
 * it is fine when it answers 200/206 with an audio (or octet-stream) content type.
 * Exit code 1 when a link is broken.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

$base = dirname(__DIR__);
require $base . '/app/bootstrap.php';

use NQ\Core\Config;
use NQ\Core\Content;

$opt = getopt('', ['bundled:', 'api:', 'only:', 'all']);
$only = isset($opt['only']) ? array_filter(array_map('trim', explode(',', (string) $opt['only']))) : [];
$showAll = isset($opt['all']);

/** @var array<string, array{prophet:string, narrator:string, title:string, url:string, from:string}> $links url => first use */
$links = [];
$add = static function (string $prophet, string $narrator, array $ep, string $from) use (&$links, $only): void {
    if ($only !== [] && !in_array($prophet, $only, true)) {
        return;
    }
    $url = (string) ($ep['url'] ?? '');
    if ($url === '' || isset($links[$url])) {
        return;
    }
    $links[$url] = ['prophet' => $prophet, 'narrator' => $narrator, 'title' => (string) ($ep['title'] ?? ''), 'url' => $url, 'from' => $from];
};

// ── bundled links ────────────────────────────────────────────────────────────
$bundledFile = (string) ($opt['bundled'] ?? dirname($base) . '/src/data/prophets/media.json');
$hidden = [];
$overridden = [];
$rows = null;

// ── overrides: the database, or the public API ───────────────────────────────
if (isset($opt['api'])) {
    $url = rtrim((string) $opt['api'], '/') . '/content/story_media';
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20, CURLOPT_HTTPHEADER => ['Accept: application/json']]);
    $json = json_decode((string) curl_exec($ch), true);
    curl_close($ch);
    $rows = $json['data']['items'] ?? null;
    echo is_array($rows) ? '== Overrides from ' . $url . ': ' . count($rows) . " rows\n" : "!! could not read {$url}\n";
} else {
    $cfgFile = nq_config_path();
    if (is_file($cfgFile)) {
        Config::init(nq_base_dir(), (array) require $cfgFile);
        try {
            $rows = Content::publicList('story_media')['items'];
            echo '== Overrides from the database: ' . count($rows) . " rows\n";
        } catch (\Throwable $e) {
            echo '!! could not read the database: ' . $e->getMessage() . "\n";
        }
    } else {
        echo "== No config.php: overrides not checked (pass --api=https://api.nuralquran.net/v1)\n";
    }
}
foreach (is_array($rows) ? $rows : [] as $row) {
    $id = (string) ($row['id'] ?? '');
    if (!empty($row['deleted'])) {
        $hidden[$id] = true;
        continue;
    }
    $data = is_array($row['data'] ?? null) ? $row['data'] : [];
    if (isset($data['audio']) && is_array($data['audio'])) {
        $overridden[$id] = true;
        foreach ($data['audio'] as $narrator => $eps) {
            foreach (is_array($eps) ? $eps : [] as $ep) {
                if (is_array($ep)) {
                    $add($id, (string) $narrator, $ep, 'override');
                }
            }
        }
    }
}

if (is_file($bundledFile)) {
    $bundled = json_decode((string) file_get_contents($bundledFile), true);
    $n = 0;
    foreach (($bundled['items'] ?? []) as $item) {
        $id = (string) ($item['id'] ?? '');
        if (isset($hidden[$id]) || isset($overridden[$id])) {
            continue; // the app does not use these
        }
        foreach (($item['audio'] ?? []) as $narrator => $eps) {
            foreach ($eps as $ep) {
                $add($id, (string) $narrator, $ep, 'bundled');
                $n++;
            }
        }
    }
    echo "== Bundled links from {$bundledFile}: {$n}\n";
} else {
    echo "== Bundled links not found ({$bundledFile}): pass --bundled=path/to/media.json\n";
}

if ($links === []) {
    echo "\nNothing to check.\n";
    exit(0);
}

// ── probe (8 in parallel) ────────────────────────────────────────────────────
echo "\n== Checking " . count($links) . " links…\n";
$results = [];
$queue = array_values($links);
$mh = curl_multi_init();
$active = [];
$start = static function (array $l) use ($mh, &$active): void {
    $ch = curl_init($l['url']);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_MAXREDIRS => 5,
        CURLOPT_RANGE => '0-1023',
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 30,
        CURLOPT_USERAGENT => 'NurAlQuran-link-check/1.0',
        CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
        CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS,
    ]);
    curl_multi_add_handle($mh, $ch);
    $active[(int) $ch] = [$ch, $l];
};
while ($queue !== [] || $active !== []) {
    while (count($active) < 8 && $queue !== []) {
        $start(array_shift($queue));
    }
    curl_multi_exec($mh, $running);
    curl_multi_select($mh, 1.0);
    while ($info = curl_multi_info_read($mh)) {
        $ch = $info['handle'];
        [, $l] = $active[(int) $ch];
        unset($active[(int) $ch]);
        $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $type = strtolower((string) curl_getinfo($ch, CURLINFO_CONTENT_TYPE));
        $err = $info['result'] !== CURLE_OK ? curl_error($ch) : '';
        $ok = in_array($code, [200, 206], true) && (str_starts_with($type, 'audio/') || str_starts_with($type, 'application/octet-stream'));
        $results[] = $l + ['ok' => $ok, 'code' => $code, 'type' => $type, 'err' => $err];
        curl_multi_remove_handle($mh, $ch);
        curl_close($ch);
    }
}
curl_multi_close($mh);

usort($results, static fn (array $a, array $b): int => [$a['prophet'], $a['narrator'], $a['title']] <=> [$b['prophet'], $b['narrator'], $b['title']]);
$broken = array_values(array_filter($results, static fn (array $r): bool => !$r['ok']));
foreach ($results as $r) {
    if ($r['ok'] && !$showAll) {
        continue;
    }
    echo sprintf(
        "%s  %-9s %-9s %s\n      %s\n      → HTTP %d %s%s  (%s)\n",
        $r['ok'] ? 'ok  ' : 'DOWN', $r['prophet'], $r['narrator'], $r['title'], $r['url'],
        $r['code'], $r['type'] !== '' ? $r['type'] : '-', $r['err'] !== '' ? ' — ' . $r['err'] : '', $r['from']
    );
}
echo sprintf("\n%d links, %d working, %d broken.\n", count($results), count($results) - count($broken), count($broken));
if ($broken !== []) {
    echo "Fix a broken link from the admin dashboard: «قصص الأنبياء» → the prophet → its audio.\n";
}
exit($broken === [] ? 0 : 1);
