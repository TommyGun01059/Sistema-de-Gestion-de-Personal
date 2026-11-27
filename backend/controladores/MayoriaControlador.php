<?php
/**
 * Mayoría docente (RF-04): titulación y centro en los que cada docente imparte
 * más horas, desglose por titulación y centro y población docente por centro.
 *
 *   SEARCH / SEARCH_BY  docentes con su mayoría. Filtros: centro_id (de adscripción;
 *                       «0» = sin centro), titulacion_id (mayoritaria), departamento_id,
 *                       categoria_id, empate=si, otro_centro=si, q. Orden: nombre,
 *                       horas, porcentaje, titulacion, centro
 *   SHOWCURRENT         un docente: desglose y reglas aplicadas
 *   CENTROS             población docente por centro
 *   REGLAS              reglas de desempate en vigor
 * Todas admiten curso_academico (por defecto, el último con POD).
 */
class MayoriaControlador extends Controlador
{
    public function acciones(): array
    {
        return ['SEARCH', 'SEARCH_BY', 'SHOWCURRENT', 'CENTROS', 'REGLAS'];
    }

    /** Lista completa del curso: datos del docente + mayoría. */
    private function lista(string $curso): array
    {
        $may = Mayoria::delCurso($this->bd, $this->config, $curso);
        $tits = [];
        foreach ($this->bd->query('SELECT id, nombre FROM titulacion') as $t) {
            $tits[(int)$t['id']] = $t['nombre'];
        }
        $r = [];
        $q = $this->bd->query('SELECT d.id, d.identificador, d.nombre, d.categoria_id, ca.codigo AS categoria_codigo, ca.nombre AS categoria_nombre,
                                      d.departamento_id, dp.nombre AS departamento_nombre
                                 FROM docente d JOIN categoria ca ON ca.id = d.categoria_id JOIN departamento dp ON dp.id = d.departamento_id');
        foreach ($q as $d) {
            $id = (int)$d['id'];
            if (!isset($may[$id])) {
                continue;
            }
            $m = $may[$id];
            unset($m['por_titulacion'], $m['por_centro']);
            $d['id'] = $id;
            $d['categoria_id'] = (int)$d['categoria_id'];
            $d['departamento_id'] = (int)$d['departamento_id'];
            $m['titulacion_nombre'] = $tits[$m['titulacion_id']] ?? null;
            $r[] = array_merge($d, $m, ['curso_academico' => $curso]);
        }
        return $r;
    }

    protected function accionSearch(array $p): array
    {
        return $this->buscar(array_intersect_key($p, array_flip(['curso_academico', 'pagina', 'tam_pagina', 'orden', 'dir'])), 'SEARCH_OK');
    }

    protected function accionSearchBy(array $p): array
    {
        return $this->buscar($p, 'SEARCH_BY_OK');
    }

    private function buscar(array $p, string $codigo): array
    {
        $curso = Censo::cursoDe($p, $this->bd, $this->config);
        $lista = $this->lista($curso);
        foreach (['centro_id', 'titulacion_id', 'departamento_id', 'categoria_id'] as $k) {
            if (isset($p[$k]) && $p[$k] !== '' && !preg_match('/^\d+$/', (string)$p[$k])) {
                throw new ErrorApi(422, 'VALIDACION', 'Filtro no válido.', [$k => 'Debe ser un identificador numérico.']);
            }
        }
        $q = isset($p['q']) ? Texto::normalizar((string)$p['q']) : '';
        $lista = array_values(array_filter($lista, function ($d) use ($p, $q) {
            if (isset($p['centro_id']) && $p['centro_id'] !== '' && (int)($d['centro_id'] ?? 0) !== (int)$p['centro_id']) {
                return false;
            }
            foreach (['titulacion_id', 'departamento_id', 'categoria_id'] as $k) {
                if (isset($p[$k]) && $p[$k] !== '' && $d[$k] !== (int)$p[$k]) {
                    return false;
                }
            }
            if (($p['empate'] ?? '') === 'si' && !$d['empate_titulacion'] && !$d['empate_centro']) {
                return false;
            }
            if (($p['otro_centro'] ?? '') === 'si' && !$d['titulacion_en_otro_centro']) {
                return false;
            }
            return $q === '' || strpos(Texto::normalizar($d['nombre'] . ' ' . $d['identificador']), $q) !== false;
        }));
        return $this->paginarLista($lista, $p, [
            'nombre' => function ($d) { return $d['nombre']; },
            'horas' => function ($d) { return $d['horas']; },
            'porcentaje' => function ($d) { return $d['titulacion_porcentaje']; },
            'titulacion' => function ($d) { return $d['titulacion_codigo']; },
            'centro' => function ($d) { return (string)$d['centro_codigo']; },
        ], $codigo);
    }

    protected function accionShowcurrent(array $p): array
    {
        $id = Validador::id($p);
        $curso = Censo::cursoDe($p, $this->bd, $this->config);
        $st = $this->bd->prepare('SELECT d.id, d.identificador, d.nombre, ca.codigo AS categoria_codigo, ca.nombre AS categoria_nombre, dp.nombre AS departamento_nombre
                                    FROM docente d JOIN categoria ca ON ca.id = d.categoria_id JOIN departamento dp ON dp.id = d.departamento_id WHERE d.id = ?');
        $st->execute([$id]);
        $doc = $st->fetch();
        if (!$doc) {
            throw new ErrorApi(404, 'NO_ENCONTRADO', "El docente con id {$id} no existe.");
        }
        $may = Mayoria::delCurso($this->bd, $this->config, $curso);
        $doc['id'] = $id;
        $doc['curso_academico'] = $curso;
        $doc['mayoria'] = $may[$id] ?? null;
        $doc['reglas'] = $this->reglasPublicas();
        $doc['puestos'] = self::puestosDe($this->bd, $id);
        return $this->ok($doc, 200, 'SHOWCURRENT_OK');
    }

    /** Puestos que ocupa un docente (con su centro). */
    public static function puestosDe(PDO $bd, int $docenteId): array
    {
        $st = $bd->prepare("SELECT pu.id, pu.numero, pu.estado, d.id AS despacho_id, d.codigo AS despacho_codigo, e.codigo AS edificio_codigo,
                                   c.id AS centro_id, c.codigo AS centro_codigo
                              FROM puesto pu JOIN despacho d ON d.id = pu.despacho_id JOIN planta pl ON pl.id = d.planta_id
                              JOIN edificio e ON e.id = pl.edificio_id JOIN centro c ON c.id = e.centro_id
                             WHERE pu.docente_id = ? AND pu.estado <> 'libre' ORDER BY c.codigo, e.codigo, d.codigo, pu.numero");
        $st->execute([$docenteId]);
        return array_map(function ($f) {
            foreach (['id', 'numero', 'despacho_id', 'centro_id'] as $k) {
                $f[$k] = (int)$f[$k];
            }
            return $f;
        }, $st->fetchAll());
    }

    protected function accionCentros(array $p): array
    {
        $curso = Censo::cursoDe($p, $this->bd, $this->config);
        $lista = $this->lista($curso);
        // Docentes que imparten en cada centro (aunque estén adscritos a otro)
        $st = $this->bd->prepare('SELECT ti.centro_id, COUNT(DISTINCT dc.docente_id) AS docentes, SUM(dc.horas) AS horas
                                    FROM docencia dc JOIN asignatura a ON a.id = dc.asignatura_id JOIN titulacion ti ON ti.id = a.titulacion_id
                                   WHERE dc.curso_academico = ? AND ti.centro_id IS NOT NULL GROUP BY ti.centro_id');
        $st->execute([$curso]);
        $imparten = [];
        foreach ($st as $f) {
            $imparten[(int)$f['centro_id']] = ['docentes' => (int)$f['docentes'], 'horas' => round((float)$f['horas'], 2)];
        }
        $puestos = [];
        foreach ($this->bd->query('SELECT e.centro_id, SUM(d.capacidad) AS puestos, COUNT(*) AS despachos FROM despacho d
                                     JOIN planta pl ON pl.id = d.planta_id JOIN edificio e ON e.id = pl.edificio_id GROUP BY e.centro_id') as $f) {
            $puestos[(int)$f['centro_id']] = ['puestos' => (int)$f['puestos'], 'despachos' => (int)$f['despachos']];
        }
        $centros = [];
        foreach ($this->bd->query('SELECT id, codigo, nombre FROM centro ORDER BY codigo') as $c) {
            $centros[(int)$c['id']] = ['centro_id' => (int)$c['id'], 'codigo' => $c['codigo'], 'nombre' => $c['nombre'],
                'docentes_adscritos' => 0, 'horas_adscritos' => 0.0, 'horas_en_el_centro' => 0.0, 'empates' => 0, 'por_categoria' => [],
                'por_titulacion' => [], 'docentes_que_imparten' => $imparten[(int)$c['id']]['docentes'] ?? 0,
                'horas_impartidas' => $imparten[(int)$c['id']]['horas'] ?? 0.0,
                'despachos' => $puestos[(int)$c['id']]['despachos'] ?? 0, 'puestos' => $puestos[(int)$c['id']]['puestos'] ?? 0];
        }
        $sinCentro = 0;
        foreach ($lista as $d) {
            if ($d['centro_id'] === null || !isset($centros[$d['centro_id']])) {
                $sinCentro++;
                continue;
            }
            $c = &$centros[$d['centro_id']];
            $c['docentes_adscritos']++;
            $c['horas_adscritos'] += $d['horas'];
            $c['horas_en_el_centro'] += $d['centro_horas'];
            if ($d['empate_titulacion'] || $d['empate_centro']) {
                $c['empates']++;
            }
            $c['por_categoria'][$d['categoria_codigo']] = ($c['por_categoria'][$d['categoria_codigo']] ?? 0) + 1;
            $c['por_titulacion'][$d['titulacion_codigo']] = ($c['por_titulacion'][$d['titulacion_codigo']] ?? 0) + 1;
            unset($c);
        }
        foreach ($centros as &$c) {
            $c['horas_adscritos'] = round($c['horas_adscritos'], 2);
            $c['horas_en_el_centro'] = round($c['horas_en_el_centro'], 2);
            arsort($c['por_categoria']);
            arsort($c['por_titulacion']);
            $c['por_categoria'] = array_map(function ($k, $v) { return ['codigo' => (string)$k, 'docentes' => $v]; }, array_keys($c['por_categoria']), $c['por_categoria']);
            $c['por_titulacion'] = array_map(function ($k, $v) { return ['codigo' => (string)$k, 'docentes' => $v]; }, array_keys($c['por_titulacion']), $c['por_titulacion']);
            $c['balance'] = $c['puestos'] - $c['docentes_adscritos'];
        }
        unset($c);
        return $this->ok([
            'curso_academico' => $curso,
            'docentes_con_pod' => count($lista),
            'docentes_sin_centro' => $sinCentro,
            'centros' => array_values($centros),
            'reglas' => $this->reglasPublicas(),
        ], 200, 'CENTROS_OK');
    }

    private function reglasPublicas(): array
    {
        $r = Mayoria::reglas($this->config);
        $describir = function (array $claves, array $textos) {
            return array_map(function ($k) use ($textos) {
                return ['regla' => $k, 'descripcion' => $textos[$k]];
            }, $claves);
        };
        return [
            'centro' => $r['centro'],
            'centro_descripcion' => $r['centro'] === 'titulacion' ? 'Centro de la titulación mayoritaria' : 'Centro en el que más horas imparte',
            'desempate_titulacion' => $describir($r['desempate_titulacion'], Mayoria::REGLAS_TITULACION),
            'desempate_centro' => $r['centro'] === 'titulacion' ? [] : $describir($r['desempate_centro'], Mayoria::REGLAS_CENTRO),
        ];
    }

    protected function accionReglas(array $p): array
    {
        return $this->ok($this->reglasPublicas(), 200, 'REGLAS_OK');
    }
}
