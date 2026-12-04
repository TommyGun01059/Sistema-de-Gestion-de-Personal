<?php
/**
 * Motor de asignación de despachos por políticas (RF-06, E4).
 *
 * Funciona por reglas, sin optimización, y es determinista: los mismos datos
 * y los mismos parámetros dan siempre el mismo resultado. La réplica exacta
 * para el modo demo está en frontend/js/asignacion.js.
 *
 *  1. Alcance: docentes del censo con POD en el curso y, aunque no tengan POD,
 *     los de las categorías de investigador.
 *  2. Exclusión: los invitados (asignacion.categorias_invitado) sin tutorías
 *     no reciben despacho; su puesto actual queda libre para el reparto.
 *  3. Orden: nivel de prioridad (asignacion.prioridad: Catedráticos > Titulares
 *     > resto del profesorado > Investigadores), después más horas en el POD
 *     y después identificador.
 *  4. Zona de cada docente:
 *       política «titulacion»   → el centro de su mayoría docente (E3);
 *       política «departamento» → el centro de su departamento.
 *     Con la política por titulación, los departamentos marcados «aparte»
 *     (p. ej. Matemáticas) se reparten por departamento.
 *  5. Puestos: los reservados y los ocupados por personas fuera del alcance
 *     (no vinculadas al censo, PAS, docentes sin POD…) no se tocan. Los demás
 *     forman la bolsa del reparto. Nunca se supera la capacidad del despacho.
 *  6. A cada docente, por orden, se le da un puesto libre de su zona:
 *       a) si «mantener» y uno de sus puestos actuales está en la zona y libre, ese;
 *       b) si no, el del despacho con más compañeros de su grupo (titulación o
 *          departamento) ya asignados; después el despacho más pequeño
 *          (capacidad); después por edificio, planta, despacho y número.
 *     Si no queda ninguno: «sin_plaza».
 */
class Asignacion
{
    public const POLITICAS = [
        'titulacion' => 'Por titulación (centro de la mayoría docente)',
        'departamento' => 'Por departamento (centro del departamento)',
    ];
    public const ESTADOS = [
        'asignado' => 'Asignado',
        'sin_plaza' => 'Sin plaza en su centro',
        'excluido' => 'Excluido (invitado sin tutorías)',
    ];
    public const CAMBIOS = [
        'mantiene' => 'Mantiene su puesto',
        'cambia' => 'Cambia de puesto',
        'nuevo' => 'Puesto nuevo (no tenía)',
        'pierde' => 'Pierde su puesto',
        'sin_cambio' => 'Sigue sin puesto',
    ];

    /** Reglas efectivas de config.php → asignacion. */
    public static function reglas(array $config): array
    {
        $a = $config['asignacion'] ?? [];
        $niveles = [];
        foreach ((array)($a['prioridad'] ?? self::prioridadDefecto()) as $n) {
            $cats = array_values(array_unique(array_map('strtoupper', array_map('strval', (array)($n['categorias'] ?? [])))));
            $niveles[] = ['nombre' => (string)($n['nombre'] ?? ('Nivel ' . (count($niveles) + 1))), 'categorias' => $cats];
        }
        $may = function ($l) {
            return array_values(array_unique(array_map('strtoupper', array_map('strval', (array)$l))));
        };
        return [
            'niveles' => $niveles,
            'categorias_invitado' => $may($a['categorias_invitado'] ?? ['VIS']),
            'categorias_investigador' => $may($config['ocupacion']['categorias_investigador'] ?? ['INV']),
            'politica_defecto' => isset(self::POLITICAS[$a['politica'] ?? '']) ? $a['politica'] : 'titulacion',
            'departamentos_aparte' => $may($a['departamentos_aparte'] ?? []),
            'mantener' => (bool)($a['mantener_puestos'] ?? true),
            'centro_departamento' => array_change_key_case(array_map('strval', (array)($a['centro_departamento'] ?? [])), CASE_UPPER),
            'max_escenarios' => max(1, (int)($a['max_escenarios'] ?? 20)),
        ];
    }

    public static function prioridadDefecto(): array
    {
        return [
            ['nombre' => 'Catedráticos', 'categorias' => ['CU', 'CEU']],
            ['nombre' => 'Titulares', 'categorias' => ['TU', 'TEU']],
            ['nombre' => 'Resto del profesorado', 'categorias' => ['PCD', 'PAD', 'PI', 'PAS', 'VIS']],
            ['nombre' => 'Investigadores', 'categorias' => ['INV']],
        ];
    }

    /** Nivel (0 = más prioritario) de una categoría; las no listadas van detrás de todos. */
    public static function nivel(array $reglas, string $categoria): int
    {
        foreach ($reglas['niveles'] as $i => $n) {
            if (in_array(strtoupper($categoria), $n['categorias'], true)) {
                return $i;
            }
        }
        return count($reglas['niveles']);
    }

    private static function cmp($a, $b): int
    {
        return $a < $b ? -1 : ($a > $b ? 1 : 0);
    }

    /**
     * Centro de cada departamento: el de config (centro_departamento, por código)
     * o, si no, el centro al que están adscritos más docentes del departamento;
     * a igualdad, el de más horas y después el de código menor.
     *
     * @param array $docentes entrada de calcular()
     * @param array $centros  centro_id => codigo
     * @return array departamento_id => centro_id|null
     */
    public static function centrosDepartamento(array $docentes, array $centros, array $reglas): array
    {
        $porCodigo = array_flip(array_map('strval', $centros));
        $cuenta = [];
        $codigosDep = [];
        foreach ($docentes as $d) {
            $dep = (int)$d['departamento_id'];
            $codigosDep[$dep] = strtoupper((string)$d['departamento_codigo']);
            if ($d['centro_mayoria_id'] === null) {
                continue;
            }
            $c = (int)$d['centro_mayoria_id'];
            if (!isset($cuenta[$dep][$c])) {
                $cuenta[$dep][$c] = [0, 0];
            }
            $cuenta[$dep][$c][0]++;
            $cuenta[$dep][$c][1] += (int)round($d['horas'] * 100);
        }
        $r = [];
        ksort($codigosDep);
        foreach ($codigosDep as $dep => $codigo) {
            if (isset($reglas['centro_departamento'][$codigo]) && isset($porCodigo[$reglas['centro_departamento'][$codigo]])) {
                $r[$dep] = (int)$porCodigo[$reglas['centro_departamento'][$codigo]];
                continue;
            }
            $mejor = null;
            foreach ($cuenta[$dep] ?? [] as $c => $v) {
                if ($mejor === null || $v[0] > $mejor[1] || ($v[0] === $mejor[1] && ($v[1] > $mejor[2]
                        || ($v[1] === $mejor[2] && strcmp((string)$centros[$c], (string)$centros[$mejor[0]]) < 0)))) {
                    $mejor = [$c, $v[0], $v[1]];
                }
            }
            $r[$dep] = $mejor ? $mejor[0] : null;
        }
        return $r;
    }

    /**
     * Cálculo puro (sin BD).
     *
     * @param array $entrada [
     *   'docentes' => [[id, identificador, categoria, departamento_id, departamento_codigo, horas,
     *                   centro_mayoria_id|null, titulacion_codigo|null, tutorias(bool), puestos_actuales[]], …],
     *   'puestos'  => [[id, despacho_id, despacho_codigo, capacidad, centro_id, edificio_codigo, planta_numero,
     *                   numero, estado, docente_id|null], …],
     *   'centros'  => [centro_id => codigo],
     * ]
     * @param array $param ['politica', 'departamentos_aparte' => [codigos], 'mantener' => bool]
     */
    public static function calcular(array $entrada, array $param, array $reglas): array
    {
        $politica = $param['politica'];
        $aparte = array_map('strtoupper', $param['departamentos_aparte']);
        $mantener = (bool)$param['mantener'];
        $centros = $entrada['centros'];
        $docentes = $entrada['docentes'];
        $centroDep = self::centrosDepartamento($docentes, $centros, $reglas);

        // ------------------------------------------------ orden de prioridad
        foreach ($docentes as &$d) {
            $d['nivel'] = self::nivel($reglas, (string)$d['categoria']);
            $d['_cent'] = (int)round($d['horas'] * 100);
            $d['excluido'] = in_array(strtoupper((string)$d['categoria']), $reglas['categorias_invitado'], true) && !$d['tutorias'];
            sort($d['puestos_actuales']);
        }
        unset($d);
        usort($docentes, function ($a, $b) {
            return self::cmp($a['nivel'], $b['nivel']) ?: (self::cmp($b['_cent'], $a['_cent']) ?: strcmp((string)$a['identificador'], (string)$b['identificador']));
        });
        $enAlcance = [];
        foreach ($docentes as $d) {
            $enAlcance[(int)$d['id']] = true;
        }

        // ------------------------------------------------ bolsa de puestos
        $puestos = $entrada['puestos'];
        usort($puestos, function ($a, $b) {
            return strcmp((string)$a['edificio_codigo'], (string)$b['edificio_codigo']) ?: (self::cmp($a['planta_numero'], $b['planta_numero'])
                ?: (strcmp((string)$a['despacho_codigo'], (string)$b['despacho_codigo']) ?: (self::cmp($a['despacho_id'], $b['despacho_id']) ?: self::cmp($a['numero'], $b['numero']))));
        });
        $bloqueados = [];   // despacho_id => nº de puestos fijos
        $bolsa = [];        // puesto_id => puesto (en orden)
        $porDespacho = [];
        foreach ($puestos as $p) {
            $porDespacho[(int)$p['despacho_id']][] = $p;
        }
        $fijos = [];
        foreach ($porDespacho as $dId => $lista) {
            $fijo = 0;
            $libres = [];
            foreach ($lista as $p) {
                $doc = $p['docente_id'] === null ? null : (int)$p['docente_id'];
                if ($p['estado'] === 'reservado' || ($p['estado'] === 'ocupado' && ($doc === null || !isset($enAlcance[$doc])))) {
                    $fijo++;
                    $fijos[(int)$p['id']] = true;
                } else {
                    $libres[] = $p;
                }
            }
            $bloqueados[$dId] = $fijo;
            $cabe = max(0, (int)$lista[0]['capacidad'] - $fijo);
            foreach ($libres as $i => $p) {
                if ($i < $cabe) {
                    $bolsa[(int)$p['id']] = $p;
                }
            }
        }
        $disponibles = $bolsa;
        $ocupadoPor = [];            // puesto_id => docente_id
        $grupoEnDespacho = [];       // despacho_id => grupo => n

        // ------------------------------------------------ reparto
        $res = [];
        $orden = 0;
        $puestoCentro = [];
        foreach ($puestos as $p) {
            $puestoCentro[(int)$p['id']] = (int)$p['centro_id'];
        }
        foreach ($docentes as $d) {
            $orden++;
            $dep = (int)$d['departamento_id'];
            $porDep = $politica === 'departamento' || in_array(strtoupper((string)$d['departamento_codigo']), $aparte, true);
            if ($porDep) {
                $zona = $centroDep[$dep] ?? null;
                $grupo = 'D:' . $d['departamento_codigo'];
            } else {
                $zona = $d['centro_mayoria_id'] !== null ? (int)$d['centro_mayoria_id'] : ($centroDep[$dep] ?? null);
                $grupo = $d['titulacion_codigo'] !== null ? 'T:' . $d['titulacion_codigo'] : 'D:' . $d['departamento_codigo'];
            }
            $actual = $d['puestos_actuales'] ? (int)$d['puestos_actuales'][0] : null;
            $r = [
                'docente_id' => (int)$d['id'], 'orden' => $orden, 'nivel' => $d['nivel'], 'reparto' => $porDep ? 'departamento' : 'titulacion',
                'zona_centro_id' => $zona, 'grupo' => $grupo, 'puesto_actual_id' => $actual, 'puesto_id' => null,
                'estado' => null, 'motivo' => null, 'cambio' => null,
            ];
            if ($d['excluido']) {
                $r['estado'] = 'excluido';
                $r['motivo'] = 'Invitado/a sin tutorías';
            } elseif ($zona === null) {
                $r['estado'] = 'sin_plaza';
                $r['motivo'] = 'No se puede determinar su centro';
            } else {
                $elegido = null;
                if ($mantener) {
                    foreach ($d['puestos_actuales'] as $pa) {
                        if (isset($disponibles[$pa]) && (int)$disponibles[$pa]['centro_id'] === $zona) {
                            $elegido = $disponibles[$pa];
                            break;
                        }
                    }
                }
                if ($elegido === null) {
                    $mejor = null;
                    foreach ($disponibles as $p) {
                        if ((int)$p['centro_id'] !== $zona) {
                            continue;
                        }
                        $g = $grupoEnDespacho[(int)$p['despacho_id']][$grupo] ?? 0;
                        // puestos en orden de ubicación: solo hace falta mejorar el grupo o reducir la capacidad
                        if ($mejor === null || $g > $mejor[1] || ($g === $mejor[1] && (int)$p['capacidad'] < (int)$mejor[0]['capacidad'])) {
                            $mejor = [$p, $g];
                        }
                    }
                    $elegido = $mejor ? $mejor[0] : null;
                }
                if ($elegido === null) {
                    $r['estado'] = 'sin_plaza';
                    $r['motivo'] = 'No quedan puestos libres en su centro';
                } else {
                    $pid = (int)$elegido['id'];
                    unset($disponibles[$pid]);
                    $ocupadoPor[$pid] = (int)$d['id'];
                    $dId = (int)$elegido['despacho_id'];
                    $grupoEnDespacho[$dId][$grupo] = ($grupoEnDespacho[$dId][$grupo] ?? 0) + 1;
                    $r['estado'] = 'asignado';
                    $r['puesto_id'] = $pid;
                }
            }
            if ($r['estado'] === 'asignado') {
                $r['cambio'] = in_array($r['puesto_id'], $d['puestos_actuales'], true) ? 'mantiene' : ($d['puestos_actuales'] ? 'cambia' : 'nuevo');
            } else {
                $r['cambio'] = $d['puestos_actuales'] ? 'pierde' : 'sin_cambio';
            }
            // desajuste con la mayoría docente (como en el informe de ocupación, E3)
            $may = $d['centro_mayoria_id'] === null ? null : (int)$d['centro_mayoria_id'];
            $r['desajuste_actual'] = !$d['excluido'] && $may !== null && ($d['puestos_actuales']
                ? !in_array($may, array_map(function ($x) use ($puestoCentro) { return $puestoCentro[$x] ?? -1; }, $d['puestos_actuales']), true)
                : true);
            $r['desajuste_escenario'] = !$d['excluido'] && $may !== null && ($r['puesto_id'] === null || $puestoCentro[$r['puesto_id']] !== $may);
            $res[] = $r;
        }

        return [
            'docentes' => $res,
            'puestos_bolsa' => array_keys($bolsa),
            'puestos_fijos' => array_keys($fijos),
            'ocupacion' => $ocupadoPor,
            'centros_departamento' => $centroDep,
        ];
    }
}
