<?php
/**
 * Prepara el entorno de pruebas:
 *  1. Crea (o vacía) la BD de pruebas y su configuración temporal.
 *  2. Ejecuta las migraciones, crea el usuario de pruebas y carga los datos demo.
 *  3. Arranca `php -S` sobre backend/ y lo para al terminar.
 *
 * Por defecto conecta a MariaDB como root por socket (sudo vendor/bin/phpunit).
 * Con otro usuario: PODSPACE_TEST_USUARIO_BD / PODSPACE_TEST_CLAVE_BD; ese
 * usuario necesita permiso para crear y borrar la BD de pruebas.
 */
require dirname(__DIR__) . '/vendor/autoload.php';
require __DIR__ . '/ApiTestCase.php';
require dirname(__DIR__) . '/nucleo/arranque.php';   // autocarga de clases para las pruebas unitarias

$raiz = dirname(__DIR__);
$bd = getenv('PODSPACE_TEST_BD') ?: 'podspace_test';
$usuario = getenv('PODSPACE_TEST_USUARIO_BD') ?: 'root';
$clave = getenv('PODSPACE_TEST_CLAVE_BD') !== false ? getenv('PODSPACE_TEST_CLAVE_BD') : '';
$host = getenv('PODSPACE_TEST_HOST_BD') ?: 'localhost';
$puerto = (int)(getenv('PODSPACE_TEST_PUERTO') ?: 18089);

if (!preg_match('/^[a-z0-9_]+$/', $bd) || strpos($bd, 'test') === false) {
    fwrite(STDERR, "PODSPACE_TEST_BD debe contener «test» (por seguridad: la BD se borra).\n");
    exit(1);
}

$pdo = new PDO("mysql:host={$host};charset=utf8mb4", $usuario, $clave, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$pdo->exec("DROP DATABASE IF EXISTS `{$bd}`");
$pdo->exec("CREATE DATABASE `{$bd}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");

$config = require $raiz . '/config/config.ejemplo.php';
$config['bd'] = ['host' => $host, 'puerto' => 3306, 'nombre' => $bd, 'usuario' => $usuario, 'clave' => $clave];
$config['depuracion'] = true;
$rutaConfig = sys_get_temp_dir() . '/podspace_test_config_' . getmypid() . '.php';
file_put_contents($rutaConfig, '<?php return ' . var_export($config, true) . ';');
putenv('PODSPACE_CONFIG=' . $rutaConfig);

$php = escapeshellarg(PHP_BINARY);
foreach ([
    "bin/migrar.php",
    "bin/crear_usuario.php --login=prueba --nombre='Usuario de pruebas' --clave=prueba1234",
    "bin/cargar_demo.php",
] as $orden) {
    exec("cd " . escapeshellarg($raiz) . " && PODSPACE_CONFIG=" . escapeshellarg($rutaConfig) . " {$php} {$orden} 2>&1", $salida, $codigo);
    if ($codigo !== 0) {
        fwrite(STDERR, "Fallo al preparar la BD ({$orden}):\n" . implode("\n", $salida) . "\n");
        exit(1);
    }
}

$proc = proc_open(
    // Mismos límites que PHP trae por defecto en Debian 11 (Apache): así se prueba
    // que un POD grande cabe en ellos
    [PHP_BINARY, '-d', 'memory_limit=128M', '-d', 'max_execution_time=30', '-d', 'post_max_size=8M', '-d', 'upload_max_filesize=2M',
     '-S', "127.0.0.1:{$puerto}", '-t', $raiz],
    [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']],
    $tuberias,
    $raiz,
    array_merge(getenv(), ['PODSPACE_CONFIG' => $rutaConfig])
);
ApiTestCase::$base = "http://127.0.0.1:{$puerto}/index.php";
for ($i = 0; $i < 50; $i++) {
    if (@fsockopen('127.0.0.1', $puerto)) {
        break;
    }
    usleep(100000);
}

register_shutdown_function(function () use ($proc, $rutaConfig, $pdo, $bd) {
    proc_terminate($proc);
    @unlink($rutaConfig);
    if (!getenv('PODSPACE_TEST_CONSERVAR_BD')) {
        $pdo->exec("DROP DATABASE IF EXISTS `{$bd}`");
    }
});
