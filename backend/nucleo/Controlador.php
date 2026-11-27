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

    /**
     * Paginación y orden de una lista ya calculada en PHP (mismas reglas y
     * mensajes que ControladorCrud): pagina, tam_pagina, orden, dir.
     *
     * @param array $ordenes clave => callable(fila) que da el valor por el que ordenar
     */
    protected function paginarLista(array $lista, array $p, array $ordenes, string $codigo): array
    {
        $cfg = $this->config['paginacion'] ?? [];
        $tamMax = (int)($cfg['tam_maximo'] ?? 100);
        $entero = function ($v, string $campo) {
            if (!preg_match('/^\d+$/', (string)$v) || (int)$v < 1) {
                throw new ErrorApi(422, 'VALIDACION', 'Parámetro de paginación no válido.', [$campo => 'Debe ser un entero mayor que 0.']);
            }
            return (int)$v;
        };
        $pagina = $entero($p['pagina'] ?? 1, 'pagina');
        $tam = $entero($p['tam_pagina'] ?? ($cfg['tam_defecto'] ?? 10), 'tam_pagina');
        if ($tam > $tamMax) {
            throw new ErrorApi(422, 'VALIDACION', 'Tamaño de página demasiado grande.', ['tam_pagina' => "Como máximo {$tamMax}."]);
        }
        $clave = (string)($p['orden'] ?? '');
        if (!isset($ordenes[$clave])) {
            $clave = (string)array_keys($ordenes)[0];
        }
        $dir = strtolower((string)($p['dir'] ?? 'asc')) === 'desc' ? -1 : 1;
        $f = $ordenes[$clave];
        $indices = array_keys($lista);
        usort($indices, function ($a, $b) use ($lista, $f, $dir) {
            $x = $f($lista[$a]);
            $y = $f($lista[$b]);
            $c = is_string($x) || is_string($y) ? strcmp(Texto::normalizar((string)$x), Texto::normalizar((string)$y)) : ($x <=> $y);
            return $c !== 0 ? $dir * $c : $a <=> $b;   // estable: a igualdad, el orden de origen
        });
        $total = count($lista);
        $trozo = [];
        foreach (array_slice($indices, ($pagina - 1) * $tam, $tam) as $i) {
            $trozo[] = $lista[$i];
        }
        return $this->ok($trozo, 200, $codigo, ['paginacion' => [
            'pagina' => $pagina, 'tam_pagina' => $tam, 'total' => $total, 'paginas' => (int)max(1, ceil($total / $tam)),
            'orden' => $clave, 'dir' => $dir === 1 ? 'asc' : 'desc',
        ]]);
    }
}
