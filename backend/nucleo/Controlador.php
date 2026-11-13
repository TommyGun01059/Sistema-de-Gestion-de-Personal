<?php
/**
 * Base de todos los controladores. Traduce la acción del esqueleto
 * (ADD, SEARCH_BY…) al método accionAdd(), accionSearchBy()…
 */
abstract class Controlador
{
    /** @var PDO */
    protected $bd;
    /** @var array */
    protected $config;
    /** @var array|null Usuario autenticado (null en acciones públicas) */
    protected $usuario;
    /** @var Autenticacion */
    protected $auth;
    /** @var Peticion */
    protected $peticion;

    public function __construct(PDO $bd, array $config, ?array $usuario, Autenticacion $auth, Peticion $peticion)
    {
        $this->bd = $bd;
        $this->config = $config;
        $this->usuario = $usuario;
        $this->auth = $auth;
        $this->peticion = $peticion;
    }

    /** Acciones que admite el controlador, en mayúsculas. */
    abstract public function acciones(): array;

    public function ejecutar(string $accion, array $params): array
    {
        if ($accion === '') {
            throw new ErrorApi(400, 'FALTA_ACCION', 'Indique la acción (parámetro action).');
        }
        $metodo = 'accion' . str_replace(' ', '', ucwords(strtolower(str_replace('_', ' ', $accion))));
        if (!in_array($accion, $this->acciones(), true) || !method_exists($this, $metodo)) {
            throw new ErrorApi(404, 'ACCION_DESCONOCIDA',
                "La acción {$accion} no existe en este controlador. Acciones disponibles: " . implode(', ', $this->acciones()) . '.');
        }
        return $this->$metodo($params);
    }

    protected function ok($datos, int $estado = 200, string $codigo = 'OK', array $extra = []): array
    {
        return [
            'estado' => $estado,
            'cuerpo' => array_merge(['ok' => true, 'codigo' => $codigo, 'datos' => $datos], $extra),
        ];
    }
}
