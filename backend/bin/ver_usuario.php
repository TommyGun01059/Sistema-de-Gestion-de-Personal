<?php
/**
 * Diagnóstico de acceso (solo lectura): columnas de la tabla usuario y, para el
 * login indicado, si existe, si está activo y en qué formato está su clave.
 * No muestra claves ni hashes. Uso: php bin/ver_usuario.php <login>
 */
require __DIR__ . '/comun.php';
$login = $argv[1] ?? '';
$bd = cli_bd();
echo "Columnas de usuario:\n";
foreach ($bd->query('SHOW COLUMNS FROM usuario')->fetchAll(PDO::FETCH_ASSOC) as $c) {
    echo "  - {$c['Field']} ({$c['Type']})\n";
}
echo "\nUsuarios: " . $bd->query('SELECT COUNT(*) FROM usuario')->fetchColumn() . "\n";
$cols = array_column($bd->query('SHOW COLUMNS FROM usuario')->fetchAll(PDO::FETCH_ASSOC), 'Field');
$texto = array_values(array_filter($cols, function ($c) { return !in_array($c, ['hash_clave', 'clave', 'password', 'contrasena'], true); }));
$donde = implode(' OR ', array_map(function ($c) { return "CAST(`$c` AS CHAR) = ?"; }, $texto));
$st = $bd->prepare("SELECT * FROM usuario WHERE $donde");
$st->execute(array_fill(0, count($texto), $login));
$filas = $st->fetchAll(PDO::FETCH_ASSOC);
echo "\nFilas con «{$login}» en alguna columna: " . count($filas) . "\n";
foreach ($filas as $f) {
    foreach ($f as $k => $v) {
        if (in_array($k, ['hash_clave', 'clave', 'password', 'contrasena'], true)) {
            $v = (string)$v;
            $tipo = preg_match('/^\$2[aby]\$/', $v) ? 'bcrypt (password_hash)' : (strpos($v, '$argon2') === 0 ? 'argon2 (password_hash)'
                : (preg_match('/^[0-9a-f]{32}$/i', $v) ? 'MD5 en hexadecimal' : (preg_match('/^[0-9a-f]{40}$/i', $v) ? 'SHA-1 en hexadecimal'
                : (preg_match('/^[0-9a-f]{64}$/i', $v) ? 'SHA-256 en hexadecimal' : 'otro formato (¿texto plano?), ' . strlen($v) . ' caracteres'))));
            echo "  {$k}: {$tipo}\n";
        } else {
            echo "  {$k}: " . ($k === 'login' || $k === 'activo' || $k === 'rol' || $k === 'id' ? $v : '…') . "\n";
        }
    }
}
