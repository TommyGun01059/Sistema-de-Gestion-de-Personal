<?php
/**
 * Arranque común: versión, autocarga de clases y lectura de la configuración.
 */
define('PODSPACE_VERSION', '1.0.0');
define('PODSPACE_ENTREGA', 'E1');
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
    if (!is_file($ruta)) {
        throw new ErrorApi(500, 'SIN_CONFIGURACION',
            'Falta config/config.php. Ejecute el instalador o copie config.ejemplo.php como config.php.');
    }
    $config = require $ruta;
    if (!is_array($config)) {
        throw new ErrorApi(500, 'CONFIGURACION_INVALIDA', 'config/config.php debe devolver un array.');
    }
    return $config;
}
