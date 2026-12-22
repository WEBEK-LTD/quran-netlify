<?php
declare(strict_types=1);

namespace NQ\Core;

/**
 * Runtime schema upgrades for installs created from an older schema.sql.
 *
 * schema.sql stays the source of truth (fresh installs and phpMyAdmin imports get every column).
 * Servers that only received new app/ files are upgraded here: each change is checked against
 * information_schema and applied only when missing. Once everything is in place a small marker file
 * in storage/ records the version, so normal requests cost one file read and no queries.
 */
final class Migrations
{
    /** Bump when a step is added below. */
    public const VERSION = 9;

    /** Whether every column of VERSION is known to exist (false only when an upgrade failed). */
    private static bool $ready = true;

    /** Code writing new columns checks this, so a failed upgrade never breaks signups or logins. */
    public static function ready(): bool
    {
        self::ensure();
        return self::$ready;
    }

    public static function ensure(): void
    {
        static $checked = false;
        if ($checked) {
            return;
        }
        $checked = true;
        $db = Config::db();
        $marker = Config::storageDir() . '/schema-' . substr(hash('sha256', $db['host'] . '|' . $db['port'] . '|' . $db['name']), 0, 12) . '.version';
        if (is_file($marker) && (int) @file_get_contents($marker) >= self::VERSION) {
            return;
        }
        try {
            self::apply();
            @file_put_contents($marker, (string) self::VERSION, LOCK_EX);
        } catch (\Throwable $e) {
            self::$ready = false;
            // never break the request; the next request retries
            error_log('[nq] schema migration failed: ' . $e->getMessage());
        }
    }

    private static function apply(): void
    {
        // v1: throttle for "new message from the team" emails
        self::addColumn('support_tickets', 'last_notified_at', 'DATETIME NULL AFTER updated_at');
        // v2: language of the account's emails, and the language carried through Google sign-in
        self::addColumn('users', 'lang', "VARCHAR(5) NOT NULL DEFAULT 'ar' AFTER name");
        self::addColumn('oauth_states', 'lang', 'VARCHAR(5) NULL AFTER client');
        // v3: uploaded profile photo (file name in storage/avatars; avatar_url keeps the Google picture)
        self::addColumn('users', 'avatar_file', 'VARCHAR(100) NULL AFTER avatar_url');
        // v4: voice rooms & community — new tables, created from schema.sql (CREATE TABLE IF NOT EXISTS, in file order)
        self::createMissingTables();
        // v5: Sign in with Apple — the Apple account id, and the refresh token (encrypted) revoked when the account is deleted
        self::addColumn('users', 'apple_sub', 'VARCHAR(191) NULL AFTER google_sub');
        self::addColumn('users', 'apple_refresh_token', 'TEXT NULL AFTER apple_sub');
        self::addUniqueIndex('users', 'uq_users_apple_sub', 'apple_sub');
        // v5: rooms & community — when the member agreed to the terms (zero tolerance for abuse, App Store 1.2)
        self::addColumn('community_profiles', 'terms_accepted_at', 'DATETIME NULL AFTER claps_received');
        // v6: iOS Live Activity (live_installs, live_items) — new tables, created by createMissingTables() above
        // v7: editable content (stories of the prophets, their audio links, quiz questions) — table
        //     content_items from schema.sql, created by createMissingTables() above
        // v8: admin announcements as phone notifications to everyone: phones without an account
        //     (devices.user_id NULL) with their language, and how many phones each announcement went to
        self::makeNullable('devices', 'user_id', 'INT UNSIGNED NULL');
        self::addColumn('devices', 'lang', 'VARCHAR(5) NULL AFTER app_version');
        self::addColumn('broadcasts', 'push_count', 'INT UNSIGNED NULL AFTER expires_at');
        // v9: the dashboard's «where from, on what»: members' last country/city/platform/device (and at signup),
        //     and each visit's start, page count, source, country/city, platform and device (never the IP)
        foreach ([
            ['country', 'CHAR(2) CHARACTER SET ascii NULL AFTER last_seen_at'],
            ['city', 'VARCHAR(80) NULL AFTER country'],
            ['platform', 'VARCHAR(10) CHARACTER SET ascii NULL AFTER city'],
            ['device', 'VARCHAR(80) NULL AFTER platform'],
            ['signup_country', 'CHAR(2) CHARACTER SET ascii NULL AFTER device'],
            ['signup_platform', 'VARCHAR(10) CHARACTER SET ascii NULL AFTER signup_country'],
        ] as [$col, $def]) {
            self::addColumn('users', $col, $def);
        }
        foreach ([
            ['started_at', 'DATETIME NULL AFTER last_seen'],
            ['pages', 'SMALLINT UNSIGNED NOT NULL DEFAULT 1 AFTER started_at'],
            ['source', 'VARCHAR(60) NULL AFTER pages'],
            ['country', 'CHAR(2) CHARACTER SET ascii NULL AFTER source'],
            ['city', 'VARCHAR(80) NULL AFTER country'],
            ['platform', 'VARCHAR(10) CHARACTER SET ascii NULL AFTER city'],
            ['device', 'VARCHAR(80) NULL AFTER platform'],
        ] as [$col, $def]) {
            self::addColumn('presence', $col, $def);
        }
    }

    private static function makeNullable(string $table, string $column, string $definition): void
    {
        $nullable = Db::value(
            'SELECT IS_NULLABLE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
            [$table, $column]
        );
        if ($nullable === null || $nullable === 'YES') {
            return; // no such table yet (schema.sql creates it right) or already done
        }
        Db::exec('ALTER TABLE `' . $table . '` MODIFY `' . $column . '` ' . $definition);
    }

    private static function addUniqueIndex(string $table, string $name, string $column): void
    {
        $has = (int) Db::value(
            'SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?',
            [$table, $name]
        ) > 0;
        if ($has) {
            return;
        }
        try {
            Db::exec('ALTER TABLE `' . $table . '` ADD UNIQUE KEY `' . $name . '` (`' . $column . '`)');
        } catch (\PDOException $e) {
            if ((int) ($e->errorInfo[1] ?? 0) !== 1061) { // 1061 = duplicate key name: another request won the race
                throw $e;
            }
        }
    }

    /** Run every `CREATE TABLE IF NOT EXISTS` of schema.sql whose table is missing (never touches existing tables). */
    private static function createMissingTables(): void
    {
        $file = Config::baseDir() . '/schema.sql';
        if (!is_file($file)) {
            throw new \RuntimeException('schema.sql not found next to app/ (upload it with the update)');
        }
        $existing = array_flip(array_map('strtolower', array_column(
            Db::all('SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()'),
            't'
        )));
        $lines = [];
        foreach (preg_split('/\R/', (string) file_get_contents($file)) ?: [] as $line) {
            $t = ltrim($line);
            if ($t !== '' && !str_starts_with($t, '--') && !str_starts_with($t, '#')) {
                $lines[] = $line;
            }
        }
        foreach (preg_split('/;\s*(?:\R|$)/', implode("\n", $lines)) ?: [] as $stmt) {
            $stmt = trim($stmt);
            if (preg_match('/^CREATE TABLE IF NOT EXISTS\s+`?([a-z0-9_]+)`?/i', $stmt, $m) && !isset($existing[strtolower($m[1])])) {
                Db::pdo()->exec($stmt);
            }
        }
    }

    private static function addColumn(string $table, string $column, string $definition): void
    {
        $tableExists = (int) Db::value(
            'SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
            [$table]
        ) > 0;
        if (!$tableExists) {
            return; // created later by schema.sql, which already has the column
        }
        $has = (int) Db::value(
            'SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
            [$table, $column]
        ) > 0;
        if ($has) {
            return;
        }
        try {
            Db::exec('ALTER TABLE `' . $table . '` ADD COLUMN `' . $column . '` ' . $definition);
        } catch (\PDOException $e) {
            if ((int) ($e->errorInfo[1] ?? 0) !== 1060) { // 1060 = duplicate column: another request won the race
                throw $e;
            }
        }
    }
}
