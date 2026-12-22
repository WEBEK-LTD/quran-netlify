<?php
declare(strict_types=1);

/**
 * Fetch the country/city database now (otherwise the server fetches it by itself in the background,
 * once and then monthly):   php tools/geo-update.php
 * Database: DB-IP «IP to City Lite», CC BY 4.0 (https://db-ip.com). Kept in storage/geo/.
 */
if (PHP_SAPI !== 'cli') {
    exit(1);
}
require __DIR__ . '/../app/bootstrap.php';

use NQ\Core\Config;
use NQ\Core\Geo;

if (!is_file(nq_config_path())) {
    fwrite(STDERR, "config.php not found — install the API first.\n");
    exit(2);
}
Config::init(nq_base_dir(), (array) require nq_config_path());

try {
    $v = Geo::update();
    $s = Geo::status();
    echo "geo database ready ({$v}), " . ($s['ready'] ? 'both files in place' : 'files missing') . "\n";
} catch (\Throwable $e) {
    fwrite(STDERR, 'geo database update failed: ' . $e->getMessage() . "\n");
    exit(1);
}
