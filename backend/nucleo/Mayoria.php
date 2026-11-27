<?php
/**
 * Mayoría docente (RF-04).
 *
 * Para cada docente con horas en el POD de un curso:
 *   · titulación mayoritaria: la titulación en la que imparte más horas;
 *   · centro de adscripción: por defecto, el centro en el que imparte más horas
 *     (suma de todas sus titulaciones de ese centro). Con
 *     mayoria.centro = 'titulacion' es el centro de la titulación mayoritaria.
 *
 * Empates (mismas horas, al céntimo de hora) — reglas en config.php → mayoria:
 *   desempate_titulacion (en este orden, se aplica cada una hasta que queda una):
 *     centro_despacho     la titulación cuyo centro coincide con el de su despacho actual
 *     centro_mayoritario  la titulación del centro en el que más horas imparte
 *     mas_asignaturas     la titulación en la que imparte más asignaturas
 *     codigo              el código de titulación menor (orden alfabético; siempre decide)
 *   desempate_centro:
 *     centro_despacho     el centro de su despacho actual
 *     centro_titulacion   el centro de la titulación mayoritaria
 *     codigo              el código de centro menor (siempre decide)
 *
 * Las horas de titulaciones sin centro cuentan para la titulación pero no para
 * ningún centro. El resultado es determinista: mismos datos, mismo resultado.
 */
class Mayoria
{
    public const REGLAS_TITULACION = [
        'centro_despacho'    => 'Centro de su despacho actual',
        'centro_mayoritario' => 'Centro en el que más horas imparte',
        'mas_asignaturas'    => 'Más asignaturas en la titulación',
        'codigo'             => 'Código de titulación (orden alfabético)',
    ];
    public const REGLAS_CENTRO = [
        'centro_despacho'   => 'Centro de su despacho actual',
        'centro_titulacion' => 'Centro de la titulación mayoritaria',
        'codigo'            => 'Código de centro (orden alfabético)',
    ];

    /** Reglas efectivas de config.php (las desconocidas se ignoran; «codigo» siempre al final). */
    public static function reglas(array $config): array
    {
        $m = $config['mayoria'] ?? [];
        $limpiar = function ($lista, array $validas) {
            $r = [];
            foreach ((array)$lista as $x) {
                if (isset($validas[$x]) && $x !== 'codigo' && !in_array($x, $r, true)) {
                    $r[] = $x;
                }
            }
            $r[] = 'codigo';
            return $r;
        };
        return [
            'centro' => ($m['centro'] ?? 'horas_centro') === 'titulacion' ? 'titulacion' : 'horas_centro',
            'desempate_titulacion' => $limpiar($m['desempate_titulacion'] ?? ['centro_despacho', 'centro_mayoritario', 'mas_asignaturas'], self::REGLAS_TITULACION),
            'desempate_centro' => $limpiar($m['desempate_centro'] ?? ['centro_despacho', 'centro_titulacion'], self::REGLAS_CENTRO),
        ];
    }

    /**
     * Cálculo puro (sin BD).
     *
     * @param array $filas   docencia agregada: [docente_id, titulacion_id, titulacion_codigo, centro_id|null, centro_codigo|null, horas, asignaturas]
     *                       (una fila por docente y titulación; horas y nº de asignaturas de esa titulación)
     * @param array $despachoCentros docente_id => [centro_id, …] de los puestos que ocupa
     * @param array $reglas  resultado de reglas()
     * @return array docente_id => resultado
     */
    public static function calcular(array $filas, array $despachoCentros, array $reglas): array
    {
        $porDocente = [];
        foreach ($filas as $f) {
            $porDocente[(int)$f[0]][] = $f;
        }
        $r = [];
        foreach ($porDocente as $id => $tits) {
            $r[$id] = self::calcularDocente($tits, $despachoCentros[$id] ?? [], $reglas);
        }
        return $r;
    }

    private static function centimos(float $h): int
    {
        return (int)round($h * 100);
    }

    private static function calcularDocente(array $tits, array $centrosDespacho, array $reglas): array
    {
        $total = 0;
        $porCentro = [];
        $porTit = [];
        foreach ($tits as $t) {
            $c = self::centimos((float)$t[5]);
            $total += $c;
            $porTit[] = ['titulacion_id' => (int)$t[1], 'codigo' => (string)$t[2], 'centro_id' => $t[3] === null ? null : (int)$t[3],
                         'centro_codigo' => $t[4], 'centimos' => $c, 'asignaturas' => (int)$t[6]];
            if ($t[3] !== null) {
                $k = (int)$t[3];
                if (!isset($porCentro[$k])) {
                    $porCentro[$k] = ['centro_id' => $k, 'codigo' => (string)$t[4], 'centimos' => 0, 'titulaciones' => 0];
                }
                $porCentro[$k]['centimos'] += $c;
                $porCentro[$k]['titulaciones']++;
            }
        }
        $centrosDespacho = array_map('intval', $centrosDespacho);

        // ---------------------------------------------------- titulación mayoritaria
        $max = max(array_column($porTit, 'centimos'));
        $cand = array_values(array_filter($porTit, function ($t) use ($max) {
            return $t['centimos'] === $max;
        }));
        $empateTit = count($cand) > 1;
        $reglaTit = 'horas';
        foreach ($reglas['desempate_titulacion'] as $regla) {
            if (count($cand) === 1) {
                break;
            }
            $antes = count($cand);
            switch ($regla) {
                case 'centro_despacho':
                    $f = array_values(array_filter($cand, function ($t) use ($centrosDespacho) {
                        return $t['centro_id'] !== null && in_array($t['centro_id'], $centrosDespacho, true);
                    }));
                    break;
                case 'centro_mayoritario':
                    $hc = function ($t) use ($porCentro) {
                        return $t['centro_id'] === null ? -1 : $porCentro[$t['centro_id']]['centimos'];
                    };
                    $m = max(array_map($hc, $cand));
                    $f = array_values(array_filter($cand, function ($t) use ($hc, $m) {
                        return $hc($t) === $m;
                    }));
                    break;
                case 'mas_asignaturas':
                    $m = max(array_column($cand, 'asignaturas'));
                    $f = array_values(array_filter($cand, function ($t) use ($m) {
                        return $t['asignaturas'] === $m;
                    }));
                    break;
                default: // codigo
                    usort($cand, function ($a, $b) {
                        return strcmp($a['codigo'], $b['codigo']);
                    });
                    $f = [$cand[0]];
            }
            if ($f && count($f) < $antes) {
                $cand = $f;
                $reglaTit = $regla;
            }
        }
        $tit = $cand[0];

        // ---------------------------------------------------- centro de adscripción
        $centro = null;
        $empateCentro = false;
        $reglaCentro = null;
        if ($reglas['centro'] === 'titulacion') {
            if ($tit['centro_id'] !== null) {
                $centro = $porCentro[$tit['centro_id']];
                $reglaCentro = 'titulacion';
            }
        } elseif ($porCentro) {
            $maxC = max(array_column($porCentro, 'centimos'));
            $candC = array_values(array_filter($porCentro, function ($c) use ($maxC) {
                return $c['centimos'] === $maxC;
            }));
            $empateCentro = count($candC) > 1;
            $reglaCentro = 'horas';
            foreach ($reglas['desempate_centro'] as $regla) {
                if (count($candC) === 1) {
                    break;
                }
                $antes = count($candC);
                switch ($regla) {
                    case 'centro_despacho':
                        $f = array_values(array_filter($candC, function ($c) use ($centrosDespacho) {
                            return in_array($c['centro_id'], $centrosDespacho, true);
                        }));
                        break;
                    case 'centro_titulacion':
                        $f = array_values(array_filter($candC, function ($c) use ($tit) {
                            return $c['centro_id'] === $tit['centro_id'];
                        }));
                        break;
                    default:
                        usort($candC, function ($a, $b) {
                            return strcmp($a['codigo'], $b['codigo']);
                        });
                        $f = [$candC[0]];
                }
                if ($f && count($f) < $antes) {
                    $candC = $f;
                    $reglaCentro = $regla;
                }
            }
            $centro = $candC[0];
        }

        usort($porTit, function ($a, $b) {
            return $b['centimos'] <=> $a['centimos'] ?: strcmp($a['codigo'], $b['codigo']);
        });
        $porCentro = array_values($porCentro);
        usort($porCentro, function ($a, $b) {
            return $b['centimos'] <=> $a['centimos'] ?: strcmp($a['codigo'], $b['codigo']);
        });
        $pct = function ($c) use ($total) {
            return $total ? round(100 * $c / $total, 1) : 0.0;
        };
        return [
            'horas' => $total / 100,
            'titulacion_id' => $tit['titulacion_id'],
            'titulacion_codigo' => $tit['codigo'],
            'titulacion_horas' => $tit['centimos'] / 100,
            'titulacion_porcentaje' => $pct($tit['centimos']),
            'empate_titulacion' => $empateTit,
            'regla_titulacion' => $reglaTit,
            'centro_id' => $centro ? $centro['centro_id'] : null,
            'centro_codigo' => $centro ? $centro['codigo'] : null,
            'centro_horas' => $centro ? $centro['centimos'] / 100 : 0.0,
            'centro_porcentaje' => $centro ? $pct($centro['centimos']) : 0.0,
            'empate_centro' => $empateCentro,
            'regla_centro' => $reglaCentro,
            // La titulación mayoritaria se imparte en otro centro distinto del de adscripción
            'titulacion_en_otro_centro' => $centro !== null && $tit['centro_id'] !== null && $tit['centro_id'] !== $centro['centro_id'],
            'por_titulacion' => array_map(function ($t) use ($pct) {
                return ['titulacion_id' => $t['titulacion_id'], 'codigo' => $t['codigo'], 'centro_id' => $t['centro_id'], 'centro_codigo' => $t['centro_codigo'],
                        'horas' => $t['centimos'] / 100, 'porcentaje' => $pct($t['centimos']), 'asignaturas' => $t['asignaturas']];
            }, $porTit),
            'por_centro' => array_map(function ($c) use ($pct) {
                return ['centro_id' => $c['centro_id'], 'codigo' => $c['codigo'], 'horas' => $c['centimos'] / 100, 'porcentaje' => $pct($c['centimos']), 'titulaciones' => $c['titulaciones']];
            }, $porCentro),
        ];
    }

    // ================================================================ con la BD

    /** Docencia agregada por docente y titulación del curso (entrada de calcular()). */
    public static function filasDeBd(PDO $bd, string $curso): array
    {
        $st = $bd->prepare('SELECT dc.docente_id, ti.id, ti.codigo, ti.centro_id, c.codigo, SUM(dc.horas), COUNT(DISTINCT dc.asignatura_id)
                              FROM docencia dc
                              JOIN asignatura a ON a.id = dc.asignatura_id
                              JOIN titulacion ti ON ti.id = a.titulacion_id
                         LEFT JOIN centro c ON c.id = ti.centro_id
                             WHERE dc.curso_academico = ?
                          GROUP BY dc.docente_id, ti.id, ti.codigo, ti.centro_id, c.codigo');
        $st->execute([$curso]);
        return $st->fetchAll(PDO::FETCH_NUM);
    }

    /** docente_id => [centro_id, …] de los puestos que ocupa (vinculados al censo). */
    public static function centrosDeDespacho(PDO $bd): array
    {
        $r = [];
        $q = $bd->query("SELECT pu.docente_id, e.centro_id FROM puesto pu
                           JOIN despacho d ON d.id = pu.despacho_id JOIN planta pl ON pl.id = d.planta_id JOIN edificio e ON e.id = pl.edificio_id
                          WHERE pu.docente_id IS NOT NULL AND pu.estado <> 'libre'");
        foreach ($q as $f) {
            $r[(int)$f['docente_id']][] = (int)$f['centro_id'];
        }
        return $r;
    }

    /** Mayoría de todos los docentes con POD en el curso. */
    public static function delCurso(PDO $bd, array $config, string $curso): array
    {
        return self::calcular(self::filasDeBd($bd, $curso), self::centrosDeDespacho($bd), self::reglas($config));
    }
}
