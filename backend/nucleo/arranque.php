<?php
/**
 * Arranque común: versión, autocarga de clases y lectura de la configuración.
 */
define('PODSPACE_VERSION', '5.0.0');
define('PODSPACE_ENTREGA', 'E5');
define('PODSPACE_RAIZ', dirname(__DIR__));

spl_autoload_register(function ($clase) {
    foreach (['nucleo', 'controladores'] as $dir) {
        $ruta = PODSPACE_RAIZ . "/{$dir}/{$clase}.php";
        if (is_file($ruta)) {
            require $ruta;
            return;
        }
    }
});

function podspace_config(): array
{
    // PODSPACE_CONFIG permite usar otro fichero (lo usan las pruebas automáticas)
    $ruta = getenv('PODSPACE_CONFIG') ?: PODSPACE_RAIZ . '/config/config.php';
    if (is_file($ruta)) {
        $config = require $ruta;
    } elseif (getenv('PODSPACE_BD_HOST')) {
        // Sin config.php (p. ej. en Vercel): la conexión llega en variables de
        // entorno, para que la contraseña no esté en el repositorio.
        $config = ['bd' => [
            'host'    => getenv('PODSPACE_BD_HOST'),
            'puerto'  => (int)(getenv('PODSPACE_BD_PUERTO') ?: 3306),
            'nombre'  => (string)getenv('PODSPACE_BD_NOMBRE'),
            'usuario' => (string)getenv('PODSPACE_BD_USUARIO'),
            'clave'   => (string)getenv('PODSPACE_BD_CLAVE'),
        ]];
    } else {
        throw new ErrorApi(500, 'SIN_CONFIGURACION',
            'Falta config/config.php. Ejecute el instalador o copie config.ejemplo.php como config.php.');
    }
    if (!is_array($config)) {
        throw new ErrorApi(500, 'CONFIGURACION_INVALIDA', 'config/config.php debe devolver un array.');
    }
    // Al actualizar se conserva el config.php de la entrega anterior: las
    // secciones o claves nuevas que no tenga se toman de config.ejemplo.php.
    $defecto = require PODSPACE_RAIZ . '/config/config.ejemplo.php';
    foreach ($defecto as $clave => $valor) {
        if ($clave === 'bd') {
            continue;
        }
        if (!array_key_exists($clave, $config)) {
            $config[$clave] = $valor;
        } elseif (is_array($valor) && is_array($config[$clave]) && array_keys($valor) !== range(0, count($valor) - 1)) {
            $config[$clave] += $valor;
        }
    }
    return $config;
}
