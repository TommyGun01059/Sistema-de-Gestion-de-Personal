<?php
/**
 * Informe de ocupación actual de despachos (RF-05).
 *
 * Cada puesto se clasifica para un curso académico:
 *   docente_pod   ocupado por un docente del censo con horas en el POD del curso
 *   investigador  ocupado por personal investigador sin POD (tipo de ocupante
 *                 «investigador» o docente de una categoría de
 *                 config.php → ocupacion.categorias_investigador)
 *   sin_pod       ocupado por otra persona sin POD (PAS, docente sin horas,
 *                 ocupante que no está en el censo…)
 *   reservado     reservado
 *   libre         libre
 *
 * Desajustes:
 *   no_vinculado    puesto de tipo «docente» cuyo ocupante no está vinculado al censo
 *   otro_centro     docente con POD en un despacho de un centro distinto al de su mayoría docente
 *   varios_puestos  el mismo docente ocupa más de un puesto
 *   sin_despacho    docente con POD sin ningún puesto (se cuenta en su centro de adscripción)
 *
 * Todos los totales salen de la misma lista de puestos filtrada, así que el
 * resumen cuadra siempre con el detalle.
 */
class Ocupacion
{
    public const CLASES = [
        'docente_pod' => 'Docente con POD', 'investigador' => 'Investigador/a', 'sin_pod' => 'Sin POD',
        'reservado' => 'Reservado', 'libre' => 'Libre',
    ];
    public const DESAJUSTES = [
        'no_vinculado' => 'Ocupante no vinculado al censo',
        'otro_centro' => 'Docente en un centro distinto al de su mayoría',
        'varios_puestos' => 'Docente con más de un puesto',
        'sin_despacho' => 'Docente con POD sin despacho',
    ];

    /** @var PDO */
    private $bd;
    /** @var array */
    private $config;
    /** @var string */
    private $curso;
    /** @var array|null */
    private $cache;

    public function __construct(PDO $bd, array $config, string $curso)
    {
        $this->bd = $bd;
        $this->config = $config;
        $this->curso = $curso;
    }

    private function categoriasInvestigador(): array
    {
        return array_map('strtoupper', (array)($this->config['ocupacion']['categorias_investigador'] ?? ['INV']));
    }

    /** Carga y clasifica todo (una vez por petición). */
    public function datos(): array
    {
        if ($this->cache !== null) {
            return $this->cache;
        }
        $mayoria = Mayoria::delCurso($this->bd, $this->config, $this->curso);
        $docentes = [];
        foreach ($this->bd->query('SELECT d.id, d.identificador, d.nombre, d.departamento_id, ca.codigo AS categoria_codigo
                                     FROM docente d JOIN categoria ca ON ca.id = d.categoria_id') as $d) {
            $docentes[(int)$d['id']] = $d;
        }
        $titulaciones = [];
        foreach ($this->bd->query('SELECT id, codigo, nombre FROM titulacion') as $t) {
            $titulaciones[(int)$t['id']] = $t;
        }
        $puestos = $this->bd->query(
            "SELECT pu.id, pu.numero, pu.estado, pu.ocupante, pu.tipo_ocupante, pu.docente_id,
                    d.id AS despacho_id, d.codigo AS despacho_codigo, d.capacidad, d.tipologia,
                    pl.numero AS planta_numero, e.id AS edificio_id, e.codigo AS edificio_codigo, e.nombre AS edificio_nombre,
                    c.id AS centro_id, c.codigo AS centro_codigo, c.nombre AS centro_nombre
               FROM puesto pu
               JOIN despacho d ON d.id = pu.despacho_id
               JOIN planta pl ON pl.id = d.planta_id
               JOIN edificio e ON e.id = pl.edificio_id
               JOIN centro c ON c.id = e.centro_id
           ORDER BY c.codigo, e.codigo, pl.numero, d.codigo, pu.numero"
        )->fetchAll();

        // Cuántos puestos ocupa cada docente y estado de cada despacho (sin filtros)
        $puestosDocente = [];
        $usoDespacho = [];
        foreach ($puestos as $p) {
            $usoDespacho[$p['despacho_id']] = ($usoDespacho[$p['despacho_id']] ?? 0) + ($p['estado'] !== 'libre' ? 1 : 0);
            if ($p['docente_id'] !== null && $p['estado'] !== 'libre') {
                $puestosDocente[(int)$p['docente_id']] = ($puestosDocente[(int)$p['docente_id']] ?? 0) + 1;
            }
        }
        $inv = $this->categoriasInvestigador();
        $filas = [];
        foreach ($puestos as $p) {
            $did = $p['docente_id'] === null ? null : (int)$p['docente_id'];
            $doc = $did !== null ? ($docentes[$did] ?? null) : null;
            $may = $did !== null ? ($mayoria[$did] ?? null) : null;
            if ($p['estado'] === 'libre') {
                $clase = 'libre';
            } elseif ($p['estado'] === 'reservado') {
                $clase = 'reservado';
            } elseif ($may !== null) {
                $clase = 'docente_pod';
            } elseif ($p['tipo_ocupante'] === 'investigador' || ($doc && in_array(strtoupper($doc['categoria_codigo']), $inv, true))) {
                $clase = 'investigador';
            } else {
                $clase = 'sin_pod';
            }
            $des = [];
            if ($p['estado'] === 'ocupado' && $did === null && $p['tipo_ocupante'] === 'docente') {
                $des[] = 'no_vinculado';
            }
            if ($clase === 'docente_pod' && $may['centro_id'] !== null && $may['centro_id'] !== (int)$p['centro_id']) {
                $des[] = 'otro_centro';
            }
            if ($did !== null && $p['estado'] !== 'libre' && ($puestosDocente[$did] ?? 0) > 1) {
                $des[] = 'varios_puestos';
            }
            $uso = $usoDespacho[$p['despacho_id']];
            $filas[] = [
                'id' => (int)$p['id'], 'numero' => (int)$p['numero'], 'estado' => $p['estado'], 'clase' => $clase,
                'ocupante' => $p['ocupante'], 'tipo_ocupante' => $p['tipo_ocupante'],
                'docente_id' => $did, 'docente_identificador' => $doc['identificador'] ?? null, 'docente_nombre' => $doc['nombre'] ?? null,
                'categoria_codigo' => $doc['categoria_codigo'] ?? null,
                'horas' => $may ? $may['horas'] : 0.0,
                'titulacion_id' => $may['titulacion_id'] ?? null, 'titulacion_codigo' => $may['titulacion_codigo'] ?? null,
                'centro_mayoria_id' => $may['centro_id'] ?? null, 'centro_mayoria_codigo' => $may['centro_codigo'] ?? null,
                'desajustes' => $des,
                'despacho_id' => (int)$p['despacho_id'], 'despacho_codigo' => $p['despacho_codigo'], 'capacidad' => (int)$p['capacidad'],
                'tipologia' => $p['tipologia'],
                'estado_despacho' => $uso === 0 ? 'libre' : ($uso < (int)$p['capacidad'] ? 'parcial' : 'completo'),
                'planta_numero' => (int)$p['planta_numero'],
                'edificio_id' => (int)$p['edificio_id'], 'edificio_codigo' => $p['edificio_codigo'], 'edificio_nombre' => $p['edificio_nombre'],
                'centro_id' => (int)$p['centro_id'], 'centro_codigo' => $p['centro_codigo'], 'centro_nombre' => $p['centro_nombre'],
            ];
        }

        // Docentes con POD sin ningún puesto
        $sinDespacho = [];
        foreach ($mayoria as $id => $m) {
            if (!isset($puestosDocente[$id]) && isset($docentes[$id])) {
                $sinDespacho[] = [
                    'docente_id' => $id, 'identificador' => $docentes[$id]['identificador'], 'nombre' => $docentes[$id]['nombre'],
                    'categoria_codigo' => $docentes[$id]['categoria_codigo'], 'horas' => $m['horas'],
                    'titulacion_id' => $m['titulacion_id'], 'titulacion_codigo' => $m['titulacion_codigo'],
                    'centro_id' => $m['centro_id'], 'centro_codigo' => $m['centro_codigo'],
                ];
            }
        }
        usort($sinDespacho, function ($a, $b) {
            return strcmp((string)$a['centro_codigo'], (string)$b['centro_codigo']) ?: strcmp($a['nombre'], $b['nombre']);
        });
        $centros = $this->bd->query('SELECT id, codigo, nombre FROM centro ORDER BY codigo')->fetchAll();
        return $this->cache = ['puestos' => $filas, 'mayoria' => $mayoria, 'sin_despacho' => $sinDespacho,
                               'centros' => $centros, 'titulaciones' => $titulaciones];
    }

    /** Filtros comunes: centro_id, edificio_id, titulacion_id, estado (del despacho), clase, desajustes=si, q. */
    public static function validarFiltros(array $p): array
    {
        $f = [];
        foreach (['centro_id', 'edificio_id', 'titulacion_id'] as $k) {
            if (isset($p[$k]) && $p[$k] !== '') {
                if (!preg_match('/^\d+$/', (string)$p[$k])) {
                    throw new ErrorApi(422, 'VALIDACION', 'Filtro no válido.', [$k => 'Debe ser un identificador numérico.']);
                }
                $f[$k] = (int)$p[$k];
            }
        }
        if (isset($p['estado']) && $p['estado'] !== '') {
            if (!in_array($p['estado'], ['libre', 'parcial', 'completo'], true)) {
                throw new ErrorApi(422, 'VALIDACION', 'Filtro no válido.', ['estado' => 'Use libre, parcial o completo.']);
            }
            $f['estado'] = $p['estado'];
        }
        if (isset($p['clase']) && $p['clase'] !== '') {
            if (!isset(self::CLASES[$p['clase']])) {
                throw new ErrorApi(422, 'VALIDACION', 'Filtro no válido.', ['clase' => 'Use ' . implode(', ', array_keys(self::CLASES)) . '.']);
            }
            $f['clase'] = $p['clase'];
        }
        if (($p['desajustes'] ?? '') === 'si') {
            $f['desajustes'] = true;
        }
        if (isset($p['q']) && trim((string)$p['q']) !== '') {
            $f['q'] = Texto::normalizar((string)$p['q']);
        }
        return $f;
    }

    public function puestosFiltrados(array $f): array
    {
        return array_values(array_filter($this->datos()['puestos'], function ($x) use ($f) {
            if (isset($f['centro_id']) && $x['centro_id'] !== $f['centro_id']) {
                return false;
            }
            if (isset($f['edificio_id']) && $x['edificio_id'] !== $f['edificio_id']) {
                return false;
            }
            if (isset($f['titulacion_id']) && $x['titulacion_id'] !== $f['titulacion_id']) {
                return false;
            }
            if (isset($f['estado']) && $x['estado_despacho'] !== $f['estado']) {
                return false;
            }
            if (isset($f['clase']) && $x['clase'] !== $f['clase']) {
                return false;
            }
            if (!empty($f['desajustes']) && !$x['desajustes']) {
                return false;
            }
            if (isset($f['q'])) {
                $texto = Texto::normalizar(implode(' ', [$x['ocupante'], $x['docente_identificador'], $x['despacho_codigo'], $x['edificio_codigo']]));
                if (strpos($texto, $f['q']) === false) {
                    return false;
                }
            }
            return true;
        }));
    }

    /** Docentes con POD sin despacho que caen dentro de los filtros (centro y titulación). */
    public function sinDespachoFiltrados(array $f): array
    {
        if (isset($f['edificio_id']) || isset($f['estado']) || (isset($f['clase']) && $f['clase'] !== 'docente_pod')) {
            return [];   // no tienen despacho: no pertenecen a ningún edificio ni estado
        }
        return array_values(array_filter($this->datos()['sin_despacho'], function ($d) use ($f) {
            return (!isset($f['centro_id']) || $d['centro_id'] === $f['centro_id'])
                && (!isset($f['titulacion_id']) || $d['titulacion_id'] === $f['titulacion_id'])
                && (!isset($f['q']) || strpos(Texto::normalizar($d['nombre'] . ' ' . $d['identificador']), $f['q']) !== false);
        }));
    }

    private static function vacio(): array
    {
        $r = ['despachos' => 0, 'puestos' => 0, 'ocupados' => 0, 'con_desajuste' => 0];
        foreach (array_keys(self::CLASES) as $c) {
            $r[$c] = 0;
        }
        return $r;
    }

    /** Resumen: totales, por centro y por edificio, a partir de los puestos filtrados. */
    public function resumen(array $f): array
    {
        $d = $this->datos();
        $puestos = $this->puestosFiltrados($f);
        $sinDesp = $this->sinDespachoFiltrados($f);
        $tot = self::vacio();
        $porCentro = [];
        $porEdificio = [];
        $desp = ['total' => [], 'centro' => [], 'edificio' => []];
        $desaj = array_fill_keys(array_keys(self::DESAJUSTES), 0);
        foreach ($puestos as $x) {
            $kc = $x['centro_id'];
            $ke = $x['edificio_id'];
            if (!isset($porCentro[$kc])) {
                $porCentro[$kc] = array_merge(['centro_id' => $kc, 'codigo' => $x['centro_codigo'], 'nombre' => $x['centro_nombre']], self::vacio());
            }
            if (!isset($porEdificio[$ke])) {
                $porEdificio[$ke] = array_merge(['edificio_id' => $ke, 'codigo' => $x['edificio_codigo'], 'nombre' => $x['edificio_nombre'],
                                                 'centro_id' => $kc, 'centro_codigo' => $x['centro_codigo']], self::vacio());
            }
            foreach ([&$tot, &$porCentro[$kc], &$porEdificio[$ke]] as &$g) {
                $g['puestos']++;
                $g[$x['clase']]++;
                if ($x['estado'] === 'ocupado') {
                    $g['ocupados']++;
                }
                if ($x['desajustes']) {
                    $g['con_desajuste']++;
                }
            }
            unset($g);
            $desp['total'][$x['despacho_id']] = true;
            $desp['centro'][$kc][$x['despacho_id']] = true;
            $desp['edificio'][$ke][$x['despacho_id']] = true;
            foreach ($x['desajustes'] as $k) {
                $desaj[$k]++;
            }
        }
        $tot['despachos'] = count($desp['total']);
        foreach ($porCentro as $k => &$c) {
            $c['despachos'] = count($desp['centro'][$k]);
        }
        unset($c);
        foreach ($porEdificio as $k => &$e) {
            $e['despachos'] = count($desp['edificio'][$k]);
        }
        unset($e);

        // Población docente por centro (mayoría): docentes con POD adscritos frente a puestos
        $adscritos = [];
        foreach ($d['mayoria'] as $id => $m) {
            if (isset($f['titulacion_id']) && $m['titulacion_id'] !== $f['titulacion_id']) {
                continue;
            }
            $k = $m['centro_id'] ?? 0;
            $adscritos[$k] = ($adscritos[$k] ?? 0) + 1;
        }
        $sinPorCentro = [];
        foreach ($sinDesp as $s) {
            $k = $s['centro_id'] ?? 0;
            $sinPorCentro[$k] = ($sinPorCentro[$k] ?? 0) + 1;
            $desaj['sin_despacho']++;
        }
        $centrosFiltro = isset($f['edificio_id']) ? array_keys($porCentro) : array_map('intval', array_column($d['centros'], 'id'));
        if (isset($f['centro_id'])) {
            $centrosFiltro = [$f['centro_id']];
        }
        foreach ($d['centros'] as $c) {
            $k = (int)$c['id'];
            if (!in_array($k, $centrosFiltro, true) || (!isset($porCentro[$k]) && !isset($adscritos[$k]))) {
                continue;
            }
            if (!isset($porCentro[$k])) {
                $porCentro[$k] = array_merge(['centro_id' => $k, 'codigo' => $c['codigo'], 'nombre' => $c['nombre']], self::vacio());
            }
            $porCentro[$k]['docentes_pod'] = $adscritos[$k] ?? 0;
            $porCentro[$k]['docentes_sin_despacho'] = $sinPorCentro[$k] ?? 0;
            // Balance: puestos del centro menos docentes con POD adscritos (negativo = faltan puestos)
            $porCentro[$k]['balance'] = $porCentro[$k]['puestos'] - $porCentro[$k]['docentes_pod'];
        }
        $porCentro = array_values($porCentro);
        usort($porCentro, function ($a, $b) {
            return strcmp($a['codigo'], $b['codigo']);
        });
        $porEdificio = array_values($porEdificio);
        usort($porEdificio, function ($a, $b) {
            return strcmp($a['centro_codigo'] . $a['codigo'], $b['centro_codigo'] . $b['codigo']);
        });
        $tot['docentes_pod'] = isset($f['centro_id']) ? ($adscritos[$f['centro_id']] ?? 0) : array_sum($adscritos);
        $tot['docentes_sin_despacho'] = count($sinDesp);
        $tot['docentes_sin_centro'] = isset($f['centro_id']) ? 0 : ($adscritos[0] ?? 0);
        return [
            'curso_academico' => $this->curso,
            'totales' => $tot,
            'desajustes' => $desaj,
            'por_centro' => $porCentro,
            'por_edificio' => $porEdificio,
        ];
    }

    /** Lista de desajustes (por puesto y docentes sin despacho). */
    public function desajustes(array $f, string $tipo = ''): array
    {
        $r = [];
        foreach ($this->puestosFiltrados($f) as $x) {
            foreach ($x['desajustes'] as $k) {
                if ($tipo !== '' && $k !== $tipo) {
                    continue;
                }
                $r[] = ['tipo' => $k, 'descripcion' => self::DESAJUSTES[$k], 'mensaje' => self::mensaje($k, $x),
                        'centro_codigo' => $x['centro_codigo'], 'edificio_codigo' => $x['edificio_codigo'], 'despacho_id' => $x['despacho_id'],
                        'despacho_codigo' => $x['despacho_codigo'], 'puesto_id' => $x['id'], 'puesto_numero' => $x['numero'],
                        'ocupante' => $x['ocupante'], 'docente_id' => $x['docente_id'], 'docente_identificador' => $x['docente_identificador']];
            }
        }
        if ($tipo === '' || $tipo === 'sin_despacho') {
            foreach ($this->sinDespachoFiltrados($f) as $s) {
                $r[] = ['tipo' => 'sin_despacho', 'descripcion' => self::DESAJUSTES['sin_despacho'],
                        'mensaje' => "{$s['nombre']} ({$s['identificador']}) imparte " . self::horas($s['horas']) . ' h y no tiene despacho'
                            . ($s['centro_codigo'] ? "; su centro de adscripción es {$s['centro_codigo']}." : '.'),
                        'centro_codigo' => $s['centro_codigo'], 'edificio_codigo' => null, 'despacho_id' => null, 'despacho_codigo' => null,
                        'puesto_id' => null, 'puesto_numero' => null, 'ocupante' => null, 'docente_id' => $s['docente_id'],
                        'docente_identificador' => $s['identificador']];
            }
        }
        return $r;
    }

    private static function horas(float $h): string
    {
        return rtrim(rtrim(number_format($h, 2, ',', '.'), '0'), ',');
    }

    private static function mensaje(string $k, array $x): string
    {
        $donde = "{$x['centro_codigo']} · {$x['edificio_codigo']} · {$x['despacho_codigo']} (puesto {$x['numero']})";
        switch ($k) {
            case 'no_vinculado':
                return "«{$x['ocupante']}» ocupa {$donde} pero no está vinculado a ningún docente del censo.";
            case 'otro_centro':
                return "{$x['docente_nombre']} ocupa {$donde}, pero su mayoría docente está en {$x['centro_mayoria_codigo']} ({$x['titulacion_codigo']}).";
            default:
                return "{$x['docente_nombre']} ocupa {$donde} y otro puesto más.";
        }
    }

    /**
     * Vincula los puestos ocupados o reservados sin docente con el censo cuando el
     * texto del ocupante coincide (sin tildes ni mayúsculas) con el nombre o el
     * identificador de un único docente.
     */
    public static function vincular(PDO $bd): array
    {
        $indice = [];
        foreach ($bd->query('SELECT id, identificador, nombre FROM docente') as $d) {
            foreach ([$d['nombre'], $d['identificador']] as $t) {
                $k = Texto::normalizar((string)$t);
                $indice[$k][(int)$d['id']] = true;
            }
        }
        $pendientes = $bd->query("SELECT pu.id, pu.ocupante, pu.tipo_ocupante, d.codigo AS despacho_codigo
                                    FROM puesto pu JOIN despacho d ON d.id = pu.despacho_id
                                   WHERE pu.docente_id IS NULL AND pu.estado <> 'libre' AND pu.ocupante IS NOT NULL")->fetchAll();
        $upd = $bd->prepare('UPDATE puesto SET docente_id = ? WHERE id = ?');
        $vinculados = 0;
        $sin = [];
        $ambiguos = [];
        foreach ($pendientes as $p) {
            $ids = array_keys($indice[Texto::normalizar((string)$p['ocupante'])] ?? []);
            if (count($ids) === 1) {
                $upd->execute([$ids[0], $p['id']]);
                $vinculados++;
            } elseif (count($ids) > 1) {
                $ambiguos[] = ['puesto_id' => (int)$p['id'], 'ocupante' => $p['ocupante'], 'despacho_codigo' => $p['despacho_codigo']];
            } else {
                $sin[] = ['puesto_id' => (int)$p['id'], 'ocupante' => $p['ocupante'], 'tipo_ocupante' => $p['tipo_ocupante'], 'despacho_codigo' => $p['despacho_codigo']];
            }
        }
        return ['revisados' => count($pendientes), 'vinculados' => $vinculados, 'ambiguos' => $ambiguos, 'sin_coincidencia' => $sin];
    }
}
