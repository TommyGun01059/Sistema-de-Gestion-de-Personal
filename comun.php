<?php
/**
 * Utilidades comunes de los scripts de línea de comandos (los usa el
 * instalador). No se pueden ejecutar desde el navegador.
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require dirname(__DIR__) . '/nucleo/arranque.php';

/** --clave=valor y --bandera → array */
function cli_args(array $argv): array
{
    $r = [];
    foreach (array_slice($argv, 1) as $a) {
        if (preg_match('/^--([a-z_-]+)(?:=(.*))?$/s', $a, $m)) {
            $r[str_replace('-', '_', $m[1])] = array_key_exists(2, $m) ? $m[2] : true;
        }
    }
    return $r;
}

function cli_bd(): PDO
{
    try {
        return BaseDatos::conectar(podspace_config()['bd']);
    } catch (ErrorApi $e) {
        cli_fallo($e->getMessage());
    } catch (PDOException $e) {
        cli_fallo('No se puede conectar a la base de datos: ' . $e->getMessage());
    }
}

function cli_fallo(string $mensaje): void
{
    fwrite(STDERR, "ERROR: {$mensaje}\n");
    exit(1);
}

function cli_info(string $mensaje): void
{
    fwrite(STDOUT, "{$mensaje}\n");
}
