<?php
/**
 * Tablas resumen y comparador de escenarios (E5).
 *
 * Trabaja solo con lo que guarda cada escenario (resumen + resultado), así que
 * no necesita tablas nuevas ni vuelve a ejecutar el motor. La réplica exacta
 * para el modo demo está en frontend/js/comparador.js.
 *
 * Despachos necesarios: número mínimo de despachos del centro que hacen falta
 * para dar puesto a toda su demanda, usando primero los que más puestos de la
 * bolsa tienen. Si no llegan, son todos los disponibles y queda déficit.
 */
class Comparador
{
    /** Indicadores del comparador: clave => [etiqueta, sentido]. Sentido: 1 más es mejor, -1 menos es mejor, 0 neutro. */
    public const INDICADORES = [
        'asignados' => ['Docentes con puesto', 1],
        'sin_plaza' => ['Sin plaza en su centro', -1],
        'excluidos' => ['Excluidos (invitados sin tutorías)', 0],
        'mantienen' => ['Mantienen su puesto', 1],
        'cambian' => ['Cambian de puesto', -1],
        'nuevos' => ['Puesto nuevo', 0],
        'pierden' => ['Pierden su puesto', -1],
        'desajuste_escenario' => ['Fuera del centro de su mayoría', -1],
        'puestos_libres' => ['Puestos libres', 0],
        'despachos_necesarios' => ['Despachos necesarios', 0],
        'despachos_usados' => ['Despachos ocupados', 0],
        'deficit_puestos' => ['Déficit de puestos', -1],
    ];

    public const MIN_ESCENARIOS = 2;
    public const MAX_ESCENARIOS = 4;

    // ================================================================ tablas de un escenario

    /**
     * Despachos necesarios frente a disponibles, por centro y por edificio.
     *
     * @param array $resumen   resumen guardado del escenario
     * @param array $despachos resultado['despachos'] del escenario
     */
    public static function tablas(array $resumen, array $despachos): array
    {
        $porCentro = [];
        foreach ($resumen['por_centro'] as $c) {
            $porCentro[$c['centro_id']] = [
                'centro_id' => $c['centro_id'], 'codigo' => $c['codigo'], 'nombre' => $c['nombre'],
                'demanda' => $c['demanda'], 'asignados' => $c['asignados'], 'sin_plaza' => $c['sin_plaza'],
                'puestos_disponibles' => $c['puestos_bolsa'], 'puestos_libres' => $c['puestos_libres'], 'puestos_fijos' => $c['puestos_fijos'],
                'balance' => $c['balance'], 'deficit_puestos' => max(0, $c['demanda'] - $c['puestos_bolsa']),
                'despachos_total' => 0, 'despachos_disponibles' => 0, 'despachos_usados' => 0, 'despachos_vacios' => 0,
                'despachos_necesarios' => 0, 'despachos_sobrantes' => 0, 'ocupacion' => 0.0, '_capacidades' => [],
            ];
        }
        $porEdificio = [];
        foreach ($despachos as $d) {
            $bolsa = $d['asignados'] + $d['libres'];
            $cid = $d['centro_id'];
            if (!isset($porCentro[$cid])) {
                $porCentro[$cid] = ['centro_id' => $cid, 'codigo' => (string)$d['centro_codigo'], 'nombre' => (string)$d['centro_codigo'], 'demanda' => 0,
                    'asignados' => 0, 'sin_plaza' => 0, 'puestos_disponibles' => 0, 'puestos_libres' => 0, 'puestos_fijos' => 0, 'balance' => 0,
                    'deficit_puestos' => 0, 'despachos_total' => 0, 'despachos_disponibles' => 0, 'despachos_usados' => 0, 'despachos_vacios' => 0,
                    'despachos_necesarios' => 0, 'despachos_sobrantes' => 0, 'ocupacion' => 0.0, '_capacidades' => []];
            }
            $c = &$porCentro[$cid];
            $c['despachos_total']++;
            if ($bolsa > 0) {
                $c['despachos_disponibles']++;
                $c['_capacidades'][] = $bolsa;
                if ($d['asignados'] === 0) {
                    $c['despachos_vacios']++;
                }
            }
            if ($d['asignados'] > 0) {
                $c['despachos_usados']++;
            }
            unset($c);

            $k = $d['edificio_id'];
            if (!isset($porEdificio[$k])) {
                $porEdificio[$k] = ['edificio_id' => $k, 'codigo' => $d['edificio_codigo'], 'centro_id' => $cid, 'centro_codigo' => $d['centro_codigo'],
                    'despachos' => 0, 'despachos_usados' => 0, 'despachos_vacios' => 0, 'puestos_disponibles' => 0, 'asignados' => 0,
                    'puestos_libres' => 0, 'puestos_fijos' => 0, 'ocupacion' => 0.0];
            }
            $e = &$porEdificio[$k];
            $e['despachos']++;
            $e['despachos_usados'] += $d['asignados'] > 0 ? 1 : 0;
            $e['despachos_vacios'] += ($bolsa > 0 && $d['asignados'] === 0) ? 1 : 0;
            $e['puestos_disponibles'] += $bolsa;
            $e['asignados'] += $d['asignados'];
            $e['puestos_libres'] += $d['libres'];
            $e['puestos_fijos'] += $d['fijos'];
            unset($e);
        }

        $total = ['codigo' => 'TOTAL', 'nombre' => 'Total', 'demanda' => 0, 'asignados' => 0, 'sin_plaza' => 0, 'puestos_disponibles' => 0,
            'puestos_libres' => 0, 'puestos_fijos' => 0, 'balance' => 0, 'deficit_puestos' => 0, 'despachos_total' => 0, 'despachos_disponibles' => 0,
            'despachos_usados' => 0, 'despachos_vacios' => 0, 'despachos_necesarios' => 0, 'despachos_sobrantes' => 0, 'ocupacion' => 0.0];
        foreach ($porCentro as &$c) {
            $c['despachos_necesarios'] = self::despachosNecesarios($c['_capacidades'], $c['demanda']);
            $c['despachos_sobrantes'] = $c['despachos_disponibles'] - $c['despachos_necesarios'];
            $c['ocupacion'] = self::porcentaje($c['asignados'], $c['puestos_disponibles']);
            unset($c['_capacidades']);
            foreach ($total as $k => $v) {
                if (is_int($v)) {
                    $total[$k] += $c[$k];
                }
            }
        }
        unset($c);
        $total['ocupacion'] = self::porcentaje($total['asignados'], $total['puestos_disponibles']);
        foreach ($porEdificio as &$e) {
            $e['ocupacion'] = self::porcentaje($e['asignados'], $e['puestos_disponibles']);
        }
        unset($e);

        $pc = array_values($porCentro);
        usort($pc, function ($a, $b) {
            return strcmp((string)$a['codigo'], (string)$b['codigo']);
        });
        $pe = array_values($porEdificio);
        usort($pe, function ($a, $b) {
            return strcmp((string)$a['centro_codigo'], (string)$b['centro_codigo']) ?: strcmp((string)$a['codigo'], (string)$b['codigo']);
        });
        return ['por_centro' => $pc, 'total' => $total, 'por_edificio' => $pe, 'sin_centro' => $resumen['totales']['sin_centro'] ?? 0];
    }

    /** Mínimo de despachos (por puestos de la bolsa, de mayor a menor) que cubren la demanda. */
    public static function despachosNecesarios(array $capacidades, int $demanda): int
    {
        if ($demanda <= 0) {
            return 0;
        }
        rsort($capacidades);
        $n = 0;
        $suma = 0;
        foreach ($capacidades as $cap) {
            if ($suma >= $demanda) {
                break;
            }
            $suma += $cap;
            $n++;
        }
        return $n;
    }

    private static function porcentaje(int $parte, int $total): float
    {
        return $total > 0 ? round($parte * 100 / $total, 1) : 0.0;
    }

    // ================================================================ comparador

    /**
     * Compara 2–4 escenarios. Cada uno: ['cabecera' => …, 'resultado' => ['docentes', 'despachos']].
     * Las diferencias se calculan respecto al primero (la base).
     */
    public static function comparar(array $escenarios): array
    {
        $cab = [];
        $tablas = [];
        foreach ($escenarios as $e) {
            $c = $e['cabecera'];
            $cab[] = ['id' => $c['id'], 'nombre' => $c['nombre'], 'curso_academico' => $c['curso_academico'], 'politica' => $c['politica'],
                      'parametros' => $c['parametros'], 'creado' => $c['creado'], 'conservado' => $c['conservado'], 'desactualizado' => $c['desactualizado']];
            $tablas[] = self::tablas($c['resumen'], $e['resultado']['despachos']);
        }

        $avisos = [];
        $cursos = array_values(array_unique(array_column($cab, 'curso_academico')));
        if (count($cursos) > 1) {
            $avisos[] = 'Los escenarios son de cursos distintos (' . implode(', ', $cursos) . '): las diferencias mezclan datos de cursos diferentes.';
        }
        $viejos = array_values(array_filter($cab, function ($c) {
            return $c['desactualizado'];
        }));
        if ($viejos) {
            $avisos[] = 'Hay escenarios calculados con datos que han cambiado después (' . implode(', ', array_column($viejos, 'nombre'))
                . '): vuelva a calcularlos si quiere compararlos con los datos actuales.';
        }

        $indicadores = [];
        foreach (self::INDICADORES as $k => [$etiqueta, $sentido]) {
            $valores = [];
            foreach ($escenarios as $i => $e) {
                $t = $e['cabecera']['resumen']['totales'];
                $valores[] = array_key_exists($k, $t) ? $t[$k] : $tablas[$i]['total'][$k];
            }
            $indicadores[] = ['clave' => $k, 'nombre' => $etiqueta, 'sentido' => $sentido, 'valores' => $valores,
                              'diferencias' => self::diferencias($valores)];
        }

        $centros = [];
        foreach ($tablas as $i => $t) {
            foreach ($t['por_centro'] as $c) {
                if (!isset($centros[$c['codigo']])) {
                    $centros[$c['codigo']] = ['centro_id' => $c['centro_id'], 'codigo' => $c['codigo'], 'nombre' => $c['nombre'],
                                              'valores' => array_fill(0, count($escenarios), null)];
                }
                $centros[$c['codigo']]['valores'][$i] = self::filaCentro($c);
            }
        }
        ksort($centros, SORT_STRING);
        $centros = array_values($centros);
        $centros[] = ['centro_id' => null, 'codigo' => 'TOTAL', 'nombre' => 'Total', 'valores' => array_map(function ($t) {
            return self::filaCentro($t['total']);
        }, $tablas)];

        $docs = self::docentes($escenarios);
        $distintos = count(array_filter($docs, function ($d) {
            return $d['distinto'];
        }));
        return ['escenarios' => $cab, 'avisos' => $avisos, 'indicadores' => $indicadores, 'por_centro' => $centros,
                'docentes' => ['total' => count($docs), 'distintos' => $distintos, 'iguales' => count($docs) - $distintos]];
    }

    private static function filaCentro(array $c): array
    {
        return ['demanda' => $c['demanda'], 'puestos_disponibles' => $c['puestos_disponibles'], 'balance' => $c['balance'],
                'asignados' => $c['asignados'], 'sin_plaza' => $c['sin_plaza'], 'despachos_necesarios' => $c['despachos_necesarios'],
                'despachos_disponibles' => $c['despachos_disponibles'], 'despachos_usados' => $c['despachos_usados']];
    }

    private static function diferencias(array $valores): array
    {
        $base = $valores[0];
        $r = [null];
        for ($i = 1; $i < count($valores); $i++) {
            $r[] = ($base === null || $valores[$i] === null) ? null : $valores[$i] - $base;
        }
        return $r;
    }

    /**
     * Resultado de cada docente en cada escenario. «distinto» si el estado o el
     * puesto propuesto no coinciden en todos los escenarios en que aparece (o
     * si falta en alguno).
     */
    public static function docentes(array $escenarios): array
    {
        $n = count($escenarios);
        $filas = [];
        foreach ($escenarios as $i => $e) {
            foreach ($e['resultado']['docentes'] as $d) {
                $k = $d['docente_id'];
                if (!isset($filas[$k])) {
                    $filas[$k] = ['docente_id' => $k, 'identificador' => $d['identificador'], 'nombre' => $d['nombre'],
                                  'categoria_codigo' => $d['categoria_codigo'], 'departamento_codigo' => $d['departamento_codigo'],
                                  'departamento_nombre' => $d['departamento_nombre'], 'actual' => $d['actual'],
                                  'valores' => array_fill(0, $n, null), '_orden' => $d['orden']];
                }
                $filas[$k]['valores'][$i] = ['estado' => $d['estado'], 'cambio' => $d['cambio'], 'zona_centro_codigo' => $d['zona_centro_codigo'],
                                             'propuesto' => $d['propuesto']];
            }
        }
        foreach ($filas as &$f) {
            $claves = [];
            foreach ($f['valores'] as $v) {
                $claves[] = $v === null ? '-' : $v['estado'] . '|' . ($v['propuesto']['puesto_id'] ?? '');
            }
            $f['distinto'] = count(array_unique($claves)) > 1;
        }
        unset($f);
        $filas = array_values($filas);
        usort($filas, function ($a, $b) {
            return $a['_orden'] <=> $b['_orden'] ?: $a['docente_id'] <=> $b['docente_id'];
        });
        foreach ($filas as $i => &$f) {
            $f['orden'] = $i + 1;
            unset($f['_orden']);
        }
        unset($f);
        return $filas;
    }

    /** Texto de un puesto: «CENTRO EDIFICIO DESPACHO p.N». */
    public static function textoPuesto(?array $u): string
    {
        return $u === null ? '' : trim($u['centro_codigo'] . ' ' . $u['edificio_codigo'] . ' ' . $u['despacho_codigo']) . ' p.' . $u['numero'];
    }
}
