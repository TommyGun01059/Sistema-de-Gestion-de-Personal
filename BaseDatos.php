<?php
/**
 * Conexión PDO a MariaDB.
 */
class BaseDatos
{
    public static function conectar(array $bd): PDO
    {
        $dsn = sprintf(
            'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
            $bd['host'] ?? 'localhost',
            (int)($bd['puerto'] ?? 3306),
            $bd['nombre'] ?? 'podspace'
        );
        $pdo = new PDO($dsn, $bd['usuario'] ?? '', $bd['clave'] ?? '', [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
            PDO::ATTR_STRINGIFY_FETCHES  => false,
        ]);
        $pdo->exec("SET time_zone = '+00:00'");
        return $pdo;
    }
}
