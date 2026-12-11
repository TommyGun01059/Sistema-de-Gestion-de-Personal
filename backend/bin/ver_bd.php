<?php
/** Muestra a qué bases de datos tiene acceso el usuario de config.php. Uso: php bin/ver_bd.php */
require __DIR__ . '/comun.php';
$bd = podspace_config()['bd'];
try {
    $pdo = new PDO(sprintf('mysql:host=%s;port=%d;charset=utf8mb4', $bd['host'], (int)($bd['puerto'] ?? 3306)),
        $bd['usuario'], $bd['clave'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 10]);
} catch (PDOException $e) {
    cli_fallo($e->getMessage());
}
echo "Bases de datos visibles para {$bd['usuario']}:\n";
foreach ($pdo->query('SHOW DATABASES')->fetchAll(PDO::FETCH_COLUMN) as $n) {
    echo "  - {$n}\n";
}
echo "\nPermisos:\n";
foreach ($pdo->query('SHOW GRANTS')->fetchAll(PDO::FETCH_COLUMN) as $g) {
    echo '  ' . preg_replace("/IDENTIFIED BY PASSWORD '[^']*'/", 'IDENTIFIED BY PASSWORD ***', $g) . "\n";
}
foreach ($pdo->query('SHOW DATABASES')->fetchAll(PDO::FETCH_COLUMN) as $n) {
    if (in_array($n, ['information_schema', 'performance_schema', 'mysql', 'sys'], true)) {
        continue;
    }
    $t = $pdo->query("SELECT TABLE_NAME, TABLE_ROWS FROM information_schema.TABLES WHERE TABLE_SCHEMA = " . $pdo->quote($n) . " ORDER BY TABLE_NAME")->fetchAll(PDO::FETCH_NUM);
    echo "\nTablas de {$n} (" . count($t) . "):\n";
    foreach ($t as [$nom]) {
        try {
            $filas = $pdo->query("SELECT COUNT(*) FROM `{$n}`.`{$nom}`")->fetchColumn();
        } catch (PDOException $e) {
            $filas = '?';
        }
        echo "  - {$nom} ({$filas} filas)\n";
    }
}
