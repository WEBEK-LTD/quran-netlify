<?php
declare(strict_types=1);
// Automatic occasion greeting (app/Core/OccasionPush.php) against an in-memory stand-in for the database.
// Run: php api/tests/occasion-push.php   (no MySQL needed)
namespace NQ\Core;
class ApiError extends \Exception { public static function validation(array $e){ return new self(json_encode($e, JSON_UNESCAPED_UNICODE)); } }
class Background { public static bool $pushPending = false; }
final class Db {
  public static array $settings = []; public static array $queue = []; public static array $content = [];
  public static array $devices = [];
  public static function now(int $off = 0): string { return gmdate('Y-m-d H:i:s', time() + $off); }
  public static function one(string $sql, array $a = []): ?array {
    if (str_contains($sql, 'app_settings')) return isset(self::$settings[$a[0]]) ? ['value' => self::$settings[$a[0]]] : null;
    if (str_contains($sql, 'content_items')) return self::$content[$a[0]] ?? null;
    return null;
  }
  public static function all(string $sql, array $a = []): array { return self::$devices; }
  public static function exec(string $sql, array $a = []): int {
    if (str_contains($sql, 'app_settings')) { self::$settings[$a[0]] = $a[1]; return 1; }
    if (str_contains($sql, 'push_queue')) { $n = intdiv(count($a), 4); for ($i = 0; $i < $n; $i++) self::$queue[] = ['device' => $a[$i*4], 'payload' => $a[$i*4+1]]; return $n; }
    return 0;
  }
}
require dirname(__DIR__) . '/app/Core/OccasionPush.php';
require dirname(__DIR__) . '/app/Core/PushText.php';
$ok = 0; $bad = 0;
$check = function (string $name, bool $c) use (&$ok, &$bad) { echo ($c ? 'ok   ' : 'FAIL ') . $name . "\n"; $c ? $ok++ : $bad++; };
Db::$devices = [['id' => 1, 'app_version' => '1.0.5'], ['id' => 2, 'app_version' => '1.0.6'], ['id' => 3, 'app_version' => ''], ['id' => 4, 'app_version' => '1.1.0'], ['id' => 5, 'app_version' => '1.0.4']];
$riy = new \DateTimeZone('Asia/Riyadh');
$check('before 9:00 Makkah: nothing', OccasionPush::tick(new \DateTimeImmutable('2027-03-09 08:59', $riy)) === 0);
$n = OccasionPush::tick(new \DateTimeImmutable('2027-03-09 09:01', $riy));
$check("Eid al-Fitr 1448 at 9:01: 3 old-version phones (got $n)", $n === 3 && array_column(Db::$queue, 'device') === [1, 3, 5]);
$check('sent once only', OccasionPush::tick(new \DateTimeImmutable('2027-03-09 15:00', $riy)) === 0);
$p = json_decode(Db::$queue[0]['payload'], true);
$check('Arabic title: ' . $p['title'], str_contains($p['title'], 'عيد'));
$check('opens the calendar', $p['data']['path'] === '/calendar');
$en = PushText::payload($p, 'en');
$check('English device: ' . $en['title'], preg_match('/Eid/i', $en['title']) === 1 && !isset($en['i18n']));
$tr = PushText::payload($p, 'tr');
$check('Turkish device: ' . $tr['title'], $tr['title'] !== $p['title']);
// shift a day (moon sighting) and skip
Db::$queue = [];
OccasionPush::saveConfig(['shift' => ['eid-adha-1448' => 1]]);
$check('shifted: not on the Umm al-Qura day', OccasionPush::tick(new \DateTimeImmutable('2027-05-16 10:00', $riy)) === 0);
$check('shifted: sent the day after', OccasionPush::tick(new \DateTimeImmutable('2027-05-17 10:00', $riy)) === 3);
OccasionPush::saveConfig(['skip' => ['hijri-new-year-1449' => true]]);
$check('skipped occasion: nothing', OccasionPush::tick(new \DateTimeImmutable('2027-06-06 10:00', $riy)) === 0);
OccasionPush::saveConfig(['on' => false]);
$check('switched off: nothing on Ramadan 1449', OccasionPush::tick(new \DateTimeImmutable('2028-01-28 10:00', $riy)) === 0);
// sheikh edit wins
OccasionPush::saveConfig(['on' => true]);
Db::$content['ramadan'] = ['data' => json_encode(['title' => ['رمضان مبارك عليكم', 'Ramadan Mubarak to you']]), 'deleted' => 0];
$m = OccasionPush::message('ramadan', 1449);
$check('sheikh edit used: ' . $m['ar']['title'], $m['ar']['title'] === 'رمضان مبارك عليكم' && $m['en']['title'] === 'Ramadan Mubarak to you');
$check('year filled: ' . $m['ar']['body'], !str_contains($m['ar']['body'], '{year}'));
try { OccasionPush::saveConfig(['hour' => 3]); $check('hour 3 refused', false); } catch (ApiError $e) { $check('hour 3 refused', true); }
$up = OccasionPush::upcoming(3);
$check('upcoming list has dates: ' . implode(', ', array_map(fn ($u) => $u['key'] . '@' . $u['send_day'], $up)), count($up) === 3);
echo "\n$ok passed, $bad failed\n";
exit($bad ? 1 : 0);
