<?php
/**
 * Petición a la API al estilo del esqueleto: un único punto de entrada
 * (index.php) que recibe el controlador y la acción (ADD, EDIT, DELETE,
 * SEARCH, SEARCH_BY, SHOWCURRENT o una acción propia del dominio).
 *
 * Los parámetros pueden llegar por la URL, como formulario o como JSON.
 */
class Peticion
{
    /** @var string */
    public $metodo = 'GET';
    /** @var string */
    public $controlador = '';
    /** @var string */
    public $accion = '';
    /** @var array */
    public $params = [];
    /** @var string|null */
    public $token = null;

    public static function desdeGlobales(): Peticion
    {
        $p = new Peticion();
        $p->metodo = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

        $cuerpo = [];
        $tipo = $_SERVER['CONTENT_TYPE'] ?? ($_SERVER['HTTP_CONTENT_TYPE'] ?? '');
        if (stripos($tipo, 'application/json') !== false) {
            $crudo = file_get_contents('php://input');
            if ($crudo !== false && trim($crudo) !== '') {
                $cuerpo = json_decode($crudo, true);
                if (!is_array($cuerpo)) {
                    throw new ErrorApi(400, 'JSON_INVALIDO', 'El cuerpo de la petición no es un JSON válido.');
                }
            }
        } else {
            $cuerpo = $_POST;
        }

        $params = array_merge($_GET, $cuerpo);
        $p->controlador = strtolower(trim((string)($params['controlador'] ?? '')));
        $p->accion = strtoupper(trim((string)($params['action'] ?? ($params['accion'] ?? ''))));
        unset($params['controlador'], $params['action'], $params['accion']);
        $p->params = $params;
        $p->token = self::leerToken();
        return $p;
    }

    /** Lee el token de la cabecera Authorization (esquema Bearer). */
    private static function leerToken(): ?string
    {
        $cabecera = $_SERVER['HTTP_AUTHORIZATION'] ?? ($_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? null);
        if ($cabecera === null && function_exists('getallheaders')) {
            foreach (getallheaders() as $nombre => $valor) {
                if (strcasecmp($nombre, 'Authorization') === 0) {
                    $cabecera = $valor;
                    break;
                }
            }
        }
        if ($cabecera !== null && preg_match('/^Bearer\s+([A-Za-z0-9._~+\/=-]+)$/i', trim($cabecera), $m)) {
            return $m[1];
        }
        return null;
    }
}
