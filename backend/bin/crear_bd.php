<?php
/**
 * Crea la base de datos de config.php si no existe (útil cuando la BD está en
 * otro servidor y no se usa instalar.sh). Uso: php bin/crear_bd.php
 */
require __DIR__ . '/comun.php';

$bd = podspace_config()['bd'];
$nombre = $bd['nombre'] ?? 'podspace';
if (!preg_match('/^[A-Za-z0-9_]+$/', $nombre)) {
    cli_fallo("Nombre de base de datos no válido: {$nombre}");
}
try {
    $pdo = new PDO(
        sprintf('mysql:host=%s;port=%d;charset=utf8mb4', $bd['host'] ?? 'localhost', (int)($bd['puerto'] ?? 3306)),
        $bd['usuario'] ?? '',
        $bd['clave'] ?? '',
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 10]
    );
    $existe = $pdo->query('SHOW DATABASES LIKE ' . $pdo->quote($nombre))->fetchColumn();
    if (!$existe) {
        $pdo->exec("CREATE DATABASE `{$nombre}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    }
} catch (PDOException $e) {
    cli_fallo('No se puede conectar al servidor de BD: ' . $e->getMessage());
}
cli_info("Base de datos «{$nombre}» lista en {$bd['host']}.");
