<?php
/**
 * Escenarios de asignación (RF-07, E4).
 *
 * Cada cálculo del motor (Asignacion) se guarda como un escenario con una
 * fotografía completa del resultado: así un escenario anterior se recupera
 * exactamente igual aunque después cambien el inventario o el POD. La huella
 * de los datos de entrada permite avisar de que el escenario está desactualizado.
 *
 * Los escenarios no tocan la ocupación real de los puestos: son propuestas.
 * Se guardan los últimos asignacion.max_escenarios sin conservar; los marcados
 * como conservados no se borran nunca solos.
 */
class Escenarios
{
    /** @var PDO */
    private $bd;
    /** @var array */
    private $config;
    /** @var array */
    private $reglas;

    public function __construct(PDO $bd, array $config)
    {
        $this->bd = $bd;
        $this->config = $config;
        $this->reglas = Asignacion::reglas($config);
    }

    public function reglas(): array
    {
        return $this->reglas;
    }

    // ================================================================ entrada del motor

    /** Datos actuales del curso en el formato de Asignacion::calcular() y diccionarios para enriquecer. */
    public function entrada(string $curso): array
    {
        $may = Mayoria::delCurso($this->bd, $this->config, $curso);
        $centros = [];
        $centrosInfo = [];
        foreach ($this->bd->query('SELECT id, codigo, nombre FROM centro ORDER BY codigo') as $c) {
            $centros[(int)$c['id']] = $c['codigo'];
            $centrosInfo[(int)$c['id']] = $c;
        }
        $puestos = [];
        $actuales = [];
        $q = $this->bd->query("SELECT pu.id, pu.numero, pu.estado, pu.ocupante, pu.docente_id, d.id AS despacho_id, d.codigo AS despacho_codigo,
                                      d.capacidad, pl.numero AS planta_numero, e.id AS edificio_id, e.codigo AS edificio_codigo, e.centro_id
                                 FROM puesto pu JOIN despacho d ON d.id = pu.despacho_id JOIN planta pl ON pl.id = d.planta_id
                                 JOIN edificio e ON e.id = pl.edificio_id ORDER BY pu.id");
        foreach ($q as $p) {
            $p = [
                'id' => (int)$p['id'], 'despacho_id' => (int)$p['despacho_id'], 'despacho_codigo' => $p['despacho_codigo'],
                'capacidad' => (int)$p['capacidad'], 'centro_id' => (int)$p['centro_id'], 'edificio_id' => (int)$p['edificio_id'],
                'edificio_codigo' => $p['edificio_codigo'], 'planta_numero' => (int)$p['planta_numero'], 'numero' => (int)$p['numero'],
                'estado' => $p['estado'], 'docente_id' => $p['docente_id'] === null ? null : (int)$p['docente_id'], 'ocupante' => $p['ocupante'],
            ];
            $puestos[] = $p;
            if ($p['docente_id'] !== null && $p['estado'] !== 'libre') {
                $actuales[$p['docente_id']][] = $p['id'];
            }
        }
        $inv = $this->reglas['categorias_investigador'];
        $docentes = [];
        $q = $this->bd->query('SELECT d.id, d.identificador, d.nombre, d.tutorias, d.departamento_id, dp.codigo AS departamento_codigo,
                                      dp.nombre AS departamento_nombre, ca.codigo AS categoria
                                 FROM docente d JOIN categoria ca ON ca.id = d.categoria_id JOIN departamento dp ON dp.id = d.departamento_id
                             ORDER BY d.id');
        foreach ($q as $d) {
            $id = (int)$d['id'];
            $m = $may[$id] ?? null;
            if ($m === null && !in_array(strtoupper($d['categoria']), $inv, true)) {
                continue;   // fuera del alcance: sin POD y no investigador
            }
            $docentes[] = [
                'id' => $id, 'identificador' => $d['identificador'], 'nombre' => $d['nombre'], 'categoria' => $d['categoria'],
                'departamento_id' => (int)$d['departamento_id'], 'departamento_codigo' => $d['departamento_codigo'],
                'departamento_nombre' => $d['departamento_nombre'],
                'horas' => $m ? $m['horas'] : 0.0, 'centro_mayoria_id' => $m ? $m['centro_id'] : null,
                'titulacion_codigo' => $m ? $m['titulacion_codigo'] : null, 'tutorias' => (bool)$d['tutorias'],
                'puestos_actuales' => $actuales[$id] ?? [],
            ];
        }
        return ['docentes' => $docentes, 'puestos' => $puestos, 'centros' => $centros, 'centros_info' => $centrosInfo];
    }

    /** Huella de los datos que usa el motor (si cambia, el escenario está desactualizado). */
    public static function huella(array $entrada, array $reglas): string
    {
        $limpia = ['d' => [], 'p' => [], 'c' => $entrada['centros'], 'r' => $reglas];
        foreach ($entrada['docentes'] as $d) {
            $limpia['d'][] = [$d['id'], $d['categoria'], $d['departamento_id'], (int)round($d['horas'] * 100), $d['centro_mayoria_id'],
                              $d['titulacion_codigo'], $d['tutorias'], $d['puestos_actuales']];
        }
        foreach ($entrada['puestos'] as $p) {
            $limpia['p'][] = [$p['id'], $p['despacho_id'], $p['capacidad'], $p['centro_id'], $p['numero'], $p['estado'], $p['docente_id']];
        }
        return hash('sha256', json_encode($limpia));
    }

    // ================================================================ parámetros

    /** Valida política, departamentos aparte (ids o códigos) y «mantener». */
    public function parametros(array $p): array
    {
        $politica = (string)($p['politica'] ?? $this->reglas['politica_defecto']);
        if (!isset(Asignacion::POLITICAS[$politica])) {
            throw new ErrorApi(422, 'VALIDACION', 'Política no válida.', ['politica' => 'Use titulacion o departamento.']);
        }
        $aparte = array_key_exists('departamentos_aparte', $p) ? $p['departamentos_aparte'] : $this->reglas['departamentos_aparte'];
        if (is_string($aparte)) {
            $aparte = trim($aparte) === '' ? [] : explode(',', $aparte);
        }
        $deps = [];
        foreach ($this->bd->query('SELECT id, codigo FROM departamento') as $d) {
            $deps[(string)$d['id']] = $d['codigo'];
            $deps['c:' . strtoupper($d['codigo'])] = $d['codigo'];
        }
        $codigos = [];
        foreach ((array)$aparte as $x) {
            $x = trim((string)$x);
            if ($x === '') {
                continue;
            }
            $c = $deps[$x] ?? ($deps['c:' . strtoupper($x)] ?? null);
            if ($c === null) {
                throw new ErrorApi(422, 'VALIDACION', 'Departamento no válido.', ['departamentos_aparte' => "No existe el departamento «{$x}»."]);
            }
            $codigos[strtoupper($c)] = $c;
        }
        ksort($codigos);
        $mantener = array_key_exists('mantener', $p) ? !in_array(strtolower(trim((string)$p['mantener'])), ['no', '0', 'false', ''], true) : $this->reglas['mantener'];
        if (is_bool($p['mantener'] ?? null)) {
            $mantener = $p['mantener'];
        }
        return ['politica' => $politica, 'departamentos_aparte' => $politica === 'departamento' ? [] : array_values($codigos), 'mantener' => $mantener];
    }

    // ================================================================ cálculo y fotografía

    /** Ejecuta el motor y devuelve la fotografía completa (sin guardar). */
    public function calcular(string $curso, array $param): array
    {
        $e = $this->entrada($curso);
        $r = Asignacion::calcular($e, $param, $this->reglas);
        return self::fotografia($e, $r, $param, $this->reglas) + ['huella' => self::huella($e, $this->reglas)];
    }

    /** Resultado enriquecido (lo que se guarda y se muestra). Igual en el modo demo (js/asignacion.js). */
    public static function fotografia(array $e, array $r, array $param, array $reglas): array
    {
        $puestos = [];
        foreach ($e['puestos'] as $p) {
            $puestos[$p['id']] = $p;
        }
        $docInfo = [];
        foreach ($e['docentes'] as $d) {
            $docInfo[$d['id']] = $d;
        }
        $cod = function ($c) use ($e) {
            return $c === null ? null : ($e['centros'][$c] ?? null);
        };
        $ubic = function ($pid) use ($puestos, $cod) {
            if ($pid === null) {
                return null;
            }
            $p = $puestos[$pid];
            return ['puesto_id' => $pid, 'numero' => $p['numero'], 'despacho_id' => $p['despacho_id'], 'despacho_codigo' => $p['despacho_codigo'],
                    'edificio_codigo' => $p['edificio_codigo'], 'centro_id' => $p['centro_id'], 'centro_codigo' => $cod($p['centro_id'])];
        };
        $nombresNivel = array_column($reglas['niveles'], 'nombre');
        $docentes = [];
        foreach ($r['docentes'] as $x) {
            $d = $docInfo[$x['docente_id']];
            $docentes[] = [
                'docente_id' => $x['docente_id'], 'identificador' => $d['identificador'], 'nombre' => $d['nombre'], 'categoria_codigo' => $d['categoria'],
                'departamento_id' => $d['departamento_id'], 'departamento_codigo' => $d['departamento_codigo'], 'departamento_nombre' => $d['departamento_nombre'],
                'horas' => $d['horas'], 'titulacion_codigo' => $d['titulacion_codigo'], 'tutorias' => $d['tutorias'],
                'centro_mayoria_id' => $d['centro_mayoria_id'], 'centro_mayoria_codigo' => $cod($d['centro_mayoria_id']),
                'orden' => $x['orden'], 'nivel' => $x['nivel'], 'nivel_nombre' => $nombresNivel[$x['nivel']] ?? 'Otras categorías',
                'reparto' => $x['reparto'], 'grupo' => substr($x['grupo'], 2), 'zona_centro_id' => $x['zona_centro_id'], 'zona_centro_codigo' => $cod($x['zona_centro_id']),
                'estado' => $x['estado'], 'motivo' => $x['motivo'], 'cambio' => $x['cambio'],
                'actual' => $ubic($x['puesto_actual_id']), 'propuesto' => $ubic($x['puesto_id']),
                'desajuste_actual' => $x['desajuste_actual'], 'desajuste_escenario' => $x['desajuste_escenario'],
            ];
        }

        // ---------------------------------------------- despachos
        $bolsa = array_flip($r['puestos_bolsa']);
        $fijos = array_flip($r['puestos_fijos']);
        $porId = [];
        foreach ($docentes as $d) {
            $porId[$d['docente_id']] = $d;
        }
        $despachos = [];
        foreach ($e['puestos'] as $p) {
            $k = $p['despacho_id'];
            if (!isset($despachos[$k])) {
                $despachos[$k] = ['despacho_id' => $k, 'codigo' => $p['despacho_codigo'], 'capacidad' => $p['capacidad'], 'centro_id' => $p['centro_id'],
                    'centro_codigo' => $cod($p['centro_id']), 'edificio_id' => $p['edificio_id'], 'edificio_codigo' => $p['edificio_codigo'],
                    'planta_numero' => $p['planta_numero'], 'asignados' => 0, 'fijos' => 0, 'libres' => 0, 'fuera' => 0, 'puestos' => []];
            }
            $did = $r['ocupacion'][$p['id']] ?? null;
            if ($did !== null) {
                $tipo = 'asignado';
                $ocupante = $porId[$did]['nombre'];
            } elseif (isset($fijos[$p['id']])) {
                $tipo = 'fijo';
                $ocupante = $p['estado'] === 'reservado' ? ($p['ocupante'] ?? 'Reservado') : $p['ocupante'];
            } elseif (isset($bolsa[$p['id']])) {
                $tipo = 'libre';
                $ocupante = null;
            } else {
                $tipo = 'fuera';   // por encima de la capacidad del despacho
                $ocupante = null;
            }
            $despachos[$k][$tipo === 'asignado' ? 'asignados' : ($tipo === 'fijo' ? 'fijos' : ($tipo === 'libre' ? 'libres' : 'fuera'))]++;
            $despachos[$k]['puestos'][] = ['puesto_id' => $p['id'], 'numero' => $p['numero'], 'tipo' => $tipo, 'ocupante' => $ocupante,
                'docente_id' => $did, 'estado_actual' => $p['estado'], 'ocupante_actual' => $p['estado'] === 'libre' ? null : $p['ocupante'],
                'cambio' => $did !== null ? $porId[$did]['cambio'] : null];
        }
        foreach ($despachos as &$d) {
            usort($d['puestos'], function ($a, $b) {
                return $a['numero'] <=> $b['numero'];
            });
        }
        unset($d);
        $despachos = array_values($despachos);
        usort($despachos, function ($a, $b) {
            return strcmp((string)$a['centro_codigo'], (string)$b['centro_codigo']) ?: (strcmp((string)$a['edificio_codigo'], (string)$b['edificio_codigo'])
                ?: ($a['planta_numero'] <=> $b['planta_numero'] ?: (strcmp((string)$a['codigo'], (string)$b['codigo']) ?: $a['despacho_id'] <=> $b['despacho_id'])));
        });

        return ['parametros' => $param, 'resumen' => self::resumen($docentes, $despachos, $e, $reglas), 'docentes' => $docentes, 'despachos' => $despachos,
                'centros_departamento' => $r['centros_departamento']];
    }

    public static function resumen(array $docentes, array $despachos, array $e, array $reglas): array
    {
        $t = ['alcance' => count($docentes), 'asignados' => 0, 'sin_plaza' => 0, 'excluidos' => 0, 'mantienen' => 0, 'cambian' => 0, 'nuevos' => 0,
              'pierden' => 0, 'puestos_bolsa' => 0, 'puestos_fijos' => 0, 'puestos_libres' => 0, 'puestos_fuera' => 0,
              'desajuste_actual' => 0, 'desajuste_escenario' => 0];
        $porCentro = [];
        foreach ($e['centros_info'] ?? [] as $id => $c) {
            $porCentro[$id] = ['centro_id' => $id, 'codigo' => $c['codigo'], 'nombre' => $c['nombre'], 'demanda' => 0, 'asignados' => 0, 'sin_plaza' => 0,
                               'puestos_bolsa' => 0, 'puestos_libres' => 0, 'puestos_fijos' => 0];
        }
        if (!$porCentro) {
            foreach ($e['centros'] as $id => $c) {
                $porCentro[$id] = ['centro_id' => $id, 'codigo' => $c, 'nombre' => $c, 'demanda' => 0, 'asignados' => 0, 'sin_plaza' => 0,
                                   'puestos_bolsa' => 0, 'puestos_libres' => 0, 'puestos_fijos' => 0];
            }
        }
        $porNivel = [];
        foreach ($reglas['niveles'] as $i => $n) {
            $porNivel[$i] = ['nivel' => $i, 'nombre' => $n['nombre'], 'docentes' => 0, 'asignados' => 0, 'sin_plaza' => 0, 'excluidos' => 0];
        }
        $claves = ['asignado' => 'asignados', 'sin_plaza' => 'sin_plaza', 'excluido' => 'excluidos'];
        $cambios = ['mantiene' => 'mantienen', 'cambia' => 'cambian', 'nuevo' => 'nuevos', 'pierde' => 'pierden'];
        foreach ($docentes as $d) {
            $t[$claves[$d['estado']]]++;
            if (isset($cambios[$d['cambio']])) {
                $t[$cambios[$d['cambio']]]++;
            }
            $t['desajuste_actual'] += $d['desajuste_actual'] ? 1 : 0;
            $t['desajuste_escenario'] += $d['desajuste_escenario'] ? 1 : 0;
            if (!isset($porNivel[$d['nivel']])) {
                $porNivel[$d['nivel']] = ['nivel' => $d['nivel'], 'nombre' => $d['nivel_nombre'], 'docentes' => 0, 'asignados' => 0, 'sin_plaza' => 0, 'excluidos' => 0];
            }
            $porNivel[$d['nivel']]['docentes']++;
            $porNivel[$d['nivel']][$claves[$d['estado']]]++;
            if ($d['estado'] !== 'excluido' && $d['zona_centro_id'] !== null) {
                $porCentro[$d['zona_centro_id']]['demanda']++;
                $porCentro[$d['zona_centro_id']][$d['estado'] === 'asignado' ? 'asignados' : 'sin_plaza']++;
            }
        }
        foreach ($despachos as $d) {
            if (!isset($porCentro[$d['centro_id']])) {
                // Edificio con un centro que no está en la tabla centro (datos de otra aplicación o incompletos)
                $porCentro[$d['centro_id']] = ['centro_id' => $d['centro_id'], 'codigo' => '#' . $d['centro_id'],
                    'nombre' => $d['centro_id'] ? 'Centro no encontrado (id ' . $d['centro_id'] . ')' : 'Sin centro',
                    'demanda' => 0, 'asignados' => 0, 'sin_plaza' => 0, 'puestos_bolsa' => 0, 'puestos_libres' => 0, 'puestos_fijos' => 0];
            }
            $t['puestos_bolsa'] += $d['asignados'] + $d['libres'];
            $t['puestos_fijos'] += $d['fijos'];
            $t['puestos_libres'] += $d['libres'];
            $t['puestos_fuera'] += $d['fuera'];
            $porCentro[$d['centro_id']]['puestos_bolsa'] += $d['asignados'] + $d['libres'];
            $porCentro[$d['centro_id']]['puestos_libres'] += $d['libres'];
            $porCentro[$d['centro_id']]['puestos_fijos'] += $d['fijos'];
        }
        foreach ($porCentro as &$c) {
            $c['balance'] = $c['puestos_bolsa'] - $c['demanda'];
        }
        unset($c);
        ksort($porNivel);
        $sinCentro = 0;
        foreach ($docentes as $d) {
            if ($d['estado'] !== 'excluido' && $d['zona_centro_id'] === null) {
                $sinCentro++;
            }
        }
        $t['sin_centro'] = $sinCentro;
        $pc = array_values($porCentro);
        usort($pc, function ($a, $b) {
            return strcmp((string)$a['codigo'], (string)$b['codigo']);
        });
        return ['totales' => $t, 'por_centro' => $pc, 'por_nivel' => array_values($porNivel)];
    }

    // ================================================================ persistencia

    public function guardar(string $curso, array $foto, ?string $nombre, ?int $usuarioId): int
    {
        $param = $foto['parametros'];
        if ($nombre === null || trim($nombre) === '') {
            $nombre = self::nombrePorDefecto($param);
        }
        $nombre = mb_substr(trim($nombre), 0, 120);
        $st = $this->bd->prepare('INSERT INTO escenario (nombre, curso_academico, politica, parametros, huella, resumen, resultado, usuario_id)
                                  VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        $st->execute([$nombre, $curso, $param['politica'], json_encode($param, JSON_UNESCAPED_UNICODE), $foto['huella'],
                      json_encode($foto['resumen'], JSON_UNESCAPED_UNICODE),
                      json_encode(['docentes' => $foto['docentes'], 'despachos' => $foto['despachos'], 'centros_departamento' => $foto['centros_departamento']], JSON_UNESCAPED_UNICODE),
                      $usuarioId]);
        $id = (int)$this->bd->lastInsertId();
        $this->podar();
        return $id;
    }

    public static function nombrePorDefecto(array $param): string
    {
        $n = $param['politica'] === 'departamento' ? 'Por departamento' : 'Por titulación';
        if ($param['departamentos_aparte']) {
            $n .= ' (aparte: ' . implode(', ', $param['departamentos_aparte']) . ')';
        }
        return $n . ($param['mantener'] ? '' : ' · sin mantener puestos');
    }

    /** Borra los escenarios no conservados más antiguos por encima del máximo. */
    public function podar(): int
    {
        $max = $this->reglas['max_escenarios'];
        $ids = $this->bd->query('SELECT id FROM escenario WHERE conservado = 0 ORDER BY id DESC')->fetchAll(PDO::FETCH_COLUMN);
        $sobran = array_slice($ids, $max);
        if ($sobran) {
            $this->bd->exec('DELETE FROM escenario WHERE id IN (' . implode(',', array_map('intval', $sobran)) . ')');
        }
        return count($sobran);
    }

    /** Cabecera de un escenario (sin el resultado completo). */
    public static function cabecera(array $f, ?string $huellaActual): array
    {
        return [
            'id' => (int)$f['id'], 'nombre' => $f['nombre'], 'notas' => $f['notas'], 'curso_academico' => $f['curso_academico'],
            'politica' => $f['politica'], 'parametros' => json_decode($f['parametros'], true), 'conservado' => (bool)$f['conservado'],
            'creado' => $f['creado'], 'usuario' => $f['usuario_nombre'] ?? null,
            'desactualizado' => $huellaActual !== null && $huellaActual !== $f['huella'],
            'resumen' => json_decode($f['resumen'], true),
        ];
    }

    public function buscar(int $id): array
    {
        $st = $this->bd->prepare('SELECT e.*, u.nombre AS usuario_nombre FROM escenario e LEFT JOIN usuario u ON u.id = e.usuario_id WHERE e.id = ?');
        $st->execute([$id]);
        $f = $st->fetch();
        if (!$f) {
            throw new ErrorApi(404, 'NO_ENCONTRADO', "El escenario con id {$id} no existe.");
        }
        return $f;
    }

    public function huellaActual(string $curso): string
    {
        return self::huella($this->entrada($curso), $this->reglas);
    }
}
