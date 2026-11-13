<?php
/**
 * Crea (o actualiza con --actualizar) un usuario con el rol de responsable
 * de espacios. La clave se puede pasar en la variable de entorno
 * PODSPACE_CLAVE para que no quede en el historial de la consola.
 *
 * Uso: PODSPACE_CLAVE='...' php bin/crear_usuario.php --login=admin --nombre="Responsable de espacios" [--actualizar]
 */
require __DIR__ . '/comun.php';

$a = cli_args($argv);
$login = trim((string)($a['login'] ?? ''));
$nombre = trim((string)($a['nombre'] ?? 'Responsable de espacios'));
$clave = getenv('PODSPACE_CLAVE') !== false ? (string)getenv('PODSPACE_CLAVE') : (string)($a['clave'] ?? '');

if (!preg_match('/^[A-Za-z0-9._-]{3,60}$/', $login)) {
    cli_fallo('El login debe tener entre 3 y 60 caracteres (letras, números, punto, guion o guion bajo).');
}
if (strlen($clave) < 8) {
    cli_fallo('La contraseña debe tener al menos 8 caracteres.');
}

$bd = cli_bd();
$st = $bd->prepare('SELECT id FROM usuario WHERE login = ?');
$st->execute([$login]);
$id = $st->fetchColumn();
$hash = password_hash($clave, PASSWORD_DEFAULT);

if ($id) {
    if (empty($a['actualizar'])) {
        cli_info("El usuario «{$login}» ya existe; no se modifica (use --actualizar para cambiar su contraseña).");
        exit(0);
    }
    $bd->prepare('UPDATE usuario SET nombre = ?, hash_clave = ?, activo = 1 WHERE id = ?')->execute([$nombre, $hash, $id]);
    $bd->prepare('DELETE FROM token_acceso WHERE usuario_id = ?')->execute([$id]);
    cli_info("Usuario «{$login}» actualizado.");
} else {
    $bd->prepare("INSERT INTO usuario (login, nombre, hash_clave, rol) VALUES (?, ?, ?, 'responsable_espacios')")
       ->execute([$login, $nombre, $hash]);
    cli_info("Usuario «{$login}» creado.");
}
