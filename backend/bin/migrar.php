<?php
/**
 * Aplica las migraciones pendientes de sql/migraciones (NNN_nombre.sql) en
 * orden. Cada migración se registra en version_esquema y no se vuelve a
 * aplicar, de modo que actualizar de una entrega a otra conserva los datos.
 *
 * Uso: php bin/migrar.php
 */
require __DIR__ . '/comun.php';

$bd = cli_bd();
// Solo se crea si falta: así funciona también con un usuario sin permiso CREATE
// cuando el esquema ya está al día.
if (!$bd->query("SHOW TABLES LIKE 'version_esquema'")->fetchColumn()) {
    $bd->exec('CREATE TABLE version_esquema (
    version   INT UNSIGNED NOT NULL,
    nombre    VARCHAR(120) NOT NULL,
    aplicada  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci');
}

$aplicadas = array_map('intval', $bd->query('SELECT version FROM version_esquema')->fetchAll(PDO::FETCH_COLUMN));
$ficheros = glob(PODSPACE_RAIZ . '/sql/migraciones/*.sql');
sort($ficheros);

$n = 0;
foreach ($ficheros as $fichero) {
    $nombre = basename($fichero);
    if (!preg_match('/^(\d+)_/', $nombre, $m)) {
        continue;
    }
    $version = (int)$m[1];
    if (in_array($version, $aplicadas, true)) {
        continue;
    }
    $sql = file_get_contents($fichero);
    // Quita comentarios de línea y separa por «;» al final de línea
    $sql = preg_replace('/^\s*--.*$/m', '', $sql);
    $sentencias = array_filter(array_map('trim', preg_split('/;\s*$/m', $sql)));
    try {
        foreach ($sentencias as $s) {
            $bd->exec($s);
        }
        $bd->prepare('INSERT INTO version_esquema (version, nombre) VALUES (?, ?)')->execute([$version, $nombre]);
    } catch (PDOException $e) {
        cli_fallo("La migración {$nombre} ha fallado: " . $e->getMessage());
    }
    cli_info("  migración aplicada: {$nombre}");
    $n++;
}
$actual = (int)$bd->query('SELECT COALESCE(MAX(version), 0) FROM version_esquema')->fetchColumn();
cli_info($n ? "Esquema actualizado a la versión {$actual}." : "El esquema ya estaba al día (versión {$actual}).");
