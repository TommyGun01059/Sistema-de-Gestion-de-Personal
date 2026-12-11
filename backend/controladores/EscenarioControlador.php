<?php
/**
 * Escenarios de asignación (RF-07, E4). Cada cálculo de asignacion/CALCULAR es un escenario.
 *
 *   SEARCH / SEARCH_BY  historial (más recientes primero). Filtros: curso_academico,
 *                       politica, conservado (si|no), q (nombre)
 *   SHOWCURRENT         cabecera, parámetros, resumen y si está desactualizado
 *   DOCENTES            resultado por docente (id; filtros: estado, cambio, centro_id
 *                       (zona), departamento_id, nivel, q; orden: orden, nombre, estado, centro)
 *   DESPACHOS           resultado por despacho (id; filtros: centro_id, edificio_id,
 *                       con_libres=si, q)
 *   EDIT                (POST) nombre, notas, conservado (si|no)
 *   DELETE              (POST) borra el escenario
 *
 * E5 (tablas resumen, comparador y exportación):
 *   TABLAS              despachos necesarios frente a disponibles por centro y
 *                       resumen por edificio (id)
 *   COMPARAR            ids (2–4, separados por comas): indicadores con diferencias
 *                       respecto al primero, tabla por centro y recuento de docentes
 *   COMPARAR_DOCENTES   ids; resultado de cada docente en cada escenario, paginado.
 *                       Filtros: solo_distintos (si por defecto|no), q; orden: orden, nombre
 *   EXPORTAR            formato (csv|pdf) e id (un escenario) o ids (una comparación).
 *                       Devuelve el fichero, no JSON
 */
class EscenarioControlador extends Controlador
{
    public function acciones(): array
    {
        return ['SEARCH', 'SEARCH_BY', 'SHOWCURRENT', 'DOCENTES', 'DESPACHOS', 'EDIT', 'DELETE', 'TABLAS', 'COMPARAR', 'COMPARAR_DOCENTES', 'EXPORTAR'];
    }

    private function servicio(): Escenarios
    {
        return new Escenarios($this->bd, $this->config);
    }

    private function id(array $p): int
    {
        $id = $p['id'] ?? '';
        if (!preg_match('/^\d+$/', (string)$id) || (int)$id < 1) {
            throw new ErrorApi(422, 'VALIDACION', 'Identificador no válido.', ['id' => 'Debe ser un entero positivo.']);
        }
        return (int)$id;
    }

    /** Huellas actuales por curso (para marcar escenarios desactualizados), calculadas una vez por petición. */
    private $huellas = [];

    private function huella(Escenarios $es, string $curso): string
    {
        if (!isset($this->huellas[$curso])) {
            $this->huellas[$curso] = $es->huellaActual($curso);
        }
        return $this->huellas[$curso];
    }

    protected function accionSearch(array $p): array
    {
        return $this->buscar(array_intersect_key($p, array_flip(['pagina', 'tam_pagina', 'orden', 'dir'])), 'SEARCH_OK');
    }

    protected function accionSearchBy(array $p): array
    {
        return $this->buscar($p, 'SEARCH_BY_OK');
    }

    private function buscar(array $p, string $codigo): array
    {
        $where = [];
        $args = [];
        if (($p['curso_academico'] ?? '') !== '') {
            $where[] = 'e.curso_academico = ?';
            $args[] = Censo::cursoDe($p, $this->bd, $this->config);
        }
        if (($p['politica'] ?? '') !== '') {
            if (!isset(Asignacion::POLITICAS[$p['politica']])) {
                throw new ErrorApi(422, 'VALIDACION', 'Filtro no válido.', ['politica' => 'Use titulacion o departamento.']);
            }
            $where[] = 'e.politica = ?';
            $args[] = $p['politica'];
        }
        if (($p['conservado'] ?? '') !== '') {
            $where[] = 'e.conservado = ' . ($p['conservado'] === 'si' ? 1 : 0);
        }
        if (trim((string)($p['q'] ?? '')) !== '') {
            $where[] = 'e.nombre LIKE ?';
            $args[] = '%' . trim($p['q']) . '%';
        }
        $st = $this->bd->prepare('SELECT e.id, e.nombre, e.notas, e.curso_academico, e.politica, e.parametros, e.huella, e.resumen, e.conservado, e.creado,
                                         u.nombre AS usuario_nombre
                                    FROM escenario e LEFT JOIN usuario u ON u.id = e.usuario_id'
                                 . ($where ? ' WHERE ' . implode(' AND ', $where) : '') . ' ORDER BY e.id DESC');
        $st->execute($args);
        $es = $this->servicio();
        $lista = [];
        foreach ($st->fetchAll() as $f) {
            $lista[] = Escenarios::cabecera($f, $this->huella($es, $f['curso_academico']));
        }
        return $this->paginarLista($lista, $p, [
            'reciente' => function ($x) { return -$x['id']; },
            'nombre' => function ($x) { return $x['nombre']; },
            'asignados' => function ($x) { return $x['resumen']['totales']['asignados']; },
        ], $codigo);
    }

    protected function accionShowcurrent(array $p): array
    {
        $es = $this->servicio();
        $f = $es->buscar($this->id($p));
        $c = Escenarios::cabecera($f, $this->huella($es, $f['curso_academico']));
        $res = json_decode($f['resultado'], true);
        $c['centros_departamento'] = $res['centros_departamento'];
        $c['reglas'] = AsignacionControlador::reglasPublicas($es->reglas());
        return $this->ok($c, 200, 'SHOWCURRENT_OK');
    }

    private function resultado(array $p): array
    {
        $f = $this->servicio()->buscar($this->id($p));
        return json_decode($f['resultado'], true);
    }

    private static function entero(array $p, string $k): ?int
    {
        if (($p[$k] ?? '') === '' || !isset($p[$k])) {
            return null;
        }
        if (!preg_match('/^\d+$/', (string)$p[$k])) {
            throw new ErrorApi(422, 'VALIDACION', 'Filtro no válido.', [$k => 'Debe ser un identificador numérico.']);
        }
        return (int)$p[$k];
    }

    protected function accionDocentes(array $p): array
    {
        $res = $this->resultado($p);
        $estado = (string)($p['estado'] ?? '');
        if ($estado !== '' && !isset(Asignacion::ESTADOS[$estado])) {
            throw new ErrorApi(422, 'VALIDACION', 'Filtro no válido.', ['estado' => 'Use ' . implode(', ', array_keys(Asignacion::ESTADOS)) . '.']);
        }
        $cambio = (string)($p['cambio'] ?? '');
        if ($cambio !== '' && !isset(Asignacion::CAMBIOS[$cambio])) {
            throw new ErrorApi(422, 'VALIDACION', 'Filtro no válido.', ['cambio' => 'Use ' . implode(', ', array_keys(Asignacion::CAMBIOS)) . '.']);
        }
        $centro = self::entero($p, 'centro_id');
        $dep = self::entero($p, 'departamento_id');
        $nivel = ($p['nivel'] ?? '') === '' ? null : self::entero($p, 'nivel');
        $q = trim((string)($p['q'] ?? '')) === '' ? '' : Texto::normalizar($p['q']);
        $lista = array_values(array_filter($res['docentes'], function ($d) use ($estado, $cambio, $centro, $dep, $nivel, $q) {
            return ($estado === '' || $d['estado'] === $estado) && ($cambio === '' || $d['cambio'] === $cambio)
                && ($centro === null || $d['zona_centro_id'] === $centro) && ($dep === null || $d['departamento_id'] === $dep)
                && ($nivel === null || $d['nivel'] === $nivel)
                && ($q === '' || strpos(Texto::normalizar($d['nombre'] . ' ' . $d['identificador'] . ' ' . $d['departamento_nombre']), $q) !== false);
        }));
        $est = array_keys(Asignacion::ESTADOS);
        return $this->paginarLista($lista, $p, [
            'orden' => function ($d) { return $d['orden']; },
            'nombre' => function ($d) { return $d['nombre']; },
            'estado' => function ($d) use ($est) { return array_search($d['estado'], $est, true); },
            'centro' => function ($d) { return (string)$d['zona_centro_codigo']; },
        ], 'DOCENTES_OK');
    }

    protected function accionDespachos(array $p): array
    {
        $res = $this->resultado($p);
        $centro = self::entero($p, 'centro_id');
        $edif = self::entero($p, 'edificio_id');
        $libres = ($p['con_libres'] ?? '') === 'si';
        $q = trim((string)($p['q'] ?? '')) === '' ? '' : Texto::normalizar($p['q']);
        $lista = array_values(array_filter($res['despachos'], function ($d) use ($centro, $edif, $libres, $q) {
            if (($centro !== null && $d['centro_id'] !== $centro) || ($edif !== null && $d['edificio_id'] !== $edif) || ($libres && !$d['libres'])) {
                return false;
            }
            if ($q === '') {
                return true;
            }
            $txt = $d['codigo'] . ' ' . $d['edificio_codigo'];
            foreach ($d['puestos'] as $pu) {
                $txt .= ' ' . $pu['ocupante'];
            }
            return strpos(Texto::normalizar($txt), $q) !== false;
        }));
        foreach ($lista as $i => &$d) {
            $d['_orden'] = $i;
        }
        unset($d);
        $r = $this->paginarLista($lista, $p, [
            'ubicacion' => function ($d) { return $d['_orden']; },
            'libres' => function ($d) { return $d['libres']; },
            'asignados' => function ($d) { return $d['asignados']; },
        ], 'DESPACHOS_OK');
        foreach ($r['cuerpo']['datos'] as &$d) {
            unset($d['_orden']);
        }
        return $r;
    }

    protected function accionEdit(array $p): array
    {
        $es = $this->servicio();
        $f = $es->buscar($this->id($p));
        $sets = [];
        $args = [];
        $err = [];
        if (array_key_exists('nombre', $p)) {
            $n = trim((string)$p['nombre']);
            if ($n === '' || mb_strlen($n) > 120) {
                $err['nombre'] = 'Obligatorio, como máximo 120 caracteres.';
            }
            $sets[] = 'nombre = ?';
            $args[] = $n;
        }
        if (array_key_exists('notas', $p)) {
            $n = trim((string)$p['notas']);
            if (mb_strlen($n) > 500) {
                $err['notas'] = 'Como máximo 500 caracteres.';
            }
            $sets[] = 'notas = ?';
            $args[] = $n === '' ? null : $n;
        }
        if (array_key_exists('conservado', $p)) {
            $v = is_bool($p['conservado']) ? $p['conservado'] : in_array((string)$p['conservado'], ['si', '1', 'true'], true);
            $sets[] = 'conservado = ?';
            $args[] = $v ? 1 : 0;
        }
        if ($err) {
            throw new ErrorApi(422, 'VALIDACION', 'Datos no válidos.', $err);
        }
        if ($sets) {
            $args[] = (int)$f['id'];
            $this->bd->prepare('UPDATE escenario SET ' . implode(', ', $sets) . ' WHERE id = ?')->execute($args);
        }
        $es->podar();
        $f = $es->buscar((int)$f['id']);
        return $this->ok(Escenarios::cabecera($f, $this->huella($es, $f['curso_academico'])), 200, 'EDIT_OK');
    }

    protected function accionDelete(array $p): array
    {
        $es = $this->servicio();
        $f = $es->buscar($this->id($p));
        $this->bd->prepare('DELETE FROM escenario WHERE id = ?')->execute([(int)$f['id']]);
        return $this->ok(['id' => (int)$f['id']], 200, 'DELETE_OK');
    }

    // ================================================================ E5: tablas, comparador y exportación

    /** Cabecera + resultado de un escenario guardado. */
    private function cargar(Escenarios $es, int $id): array
    {
        $f = $es->buscar($id);
        return ['cabecera' => Escenarios::cabecera($f, $this->huella($es, $f['curso_academico'])),
                'resultado' => json_decode($f['resultado'], true)];
    }

    /** ids: «3,5» o [3, 5]. Entre 2 y 4 distintos. */
    private function ids(array $p): array
    {
        $v = $p['ids'] ?? '';
        $lista = is_array($v) ? $v : preg_split('/\s*,\s*/', trim((string)$v), -1, PREG_SPLIT_NO_EMPTY);
        $ids = [];
        foreach ($lista as $x) {
            if (!preg_match('/^\d+$/', trim((string)$x)) || (int)$x < 1) {
                throw new ErrorApi(422, 'VALIDACION', 'Identificadores no válidos.', ['ids' => 'Use identificadores numéricos separados por comas.']);
            }
            if (!in_array((int)$x, $ids, true)) {
                $ids[] = (int)$x;
            }
        }
        if (count($ids) < Comparador::MIN_ESCENARIOS || count($ids) > Comparador::MAX_ESCENARIOS) {
            throw new ErrorApi(422, 'VALIDACION', 'Elija entre ' . Comparador::MIN_ESCENARIOS . ' y ' . Comparador::MAX_ESCENARIOS . ' escenarios distintos.',
                ['ids' => 'Entre ' . Comparador::MIN_ESCENARIOS . ' y ' . Comparador::MAX_ESCENARIOS . ' escenarios distintos.']);
        }
        return $ids;
    }

    private function cargarVarios(array $p): array
    {
        $es = $this->servicio();
        return array_map(function ($id) use ($es) {
            return $this->cargar($es, $id);
        }, $this->ids($p));
    }

    protected function accionTablas(array $p): array
    {
        $e = $this->cargar($this->servicio(), $this->id($p));
        $t = Comparador::tablas($e['cabecera']['resumen'], $e['resultado']['despachos']);
        return $this->ok(['escenario' => ['id' => $e['cabecera']['id'], 'nombre' => $e['cabecera']['nombre']]] + $t, 200, 'TABLAS_OK');
    }

    protected function accionComparar(array $p): array
    {
        return $this->ok(Comparador::comparar($this->cargarVarios($p)), 200, 'COMPARAR_OK');
    }

    protected function accionCompararDocentes(array $p): array
    {
        $docs = Comparador::docentes($this->cargarVarios($p));
        $solo = ($p['solo_distintos'] ?? 'si') !== 'no';
        $q = trim((string)($p['q'] ?? '')) === '' ? '' : Texto::normalizar($p['q']);
        $lista = array_values(array_filter($docs, function ($d) use ($solo, $q) {
            return (!$solo || $d['distinto'])
                && ($q === '' || strpos(Texto::normalizar($d['nombre'] . ' ' . $d['identificador'] . ' ' . $d['departamento_nombre']), $q) !== false);
        }));
        return $this->paginarLista($lista, $p, [
            'orden' => function ($d) { return $d['orden']; },
            'nombre' => function ($d) { return $d['nombre']; },
        ], 'COMPARAR_DOCENTES_OK');
    }

    protected function accionExportar(array $p): array
    {
        $formato = (string)($p['formato'] ?? 'csv');
        if (!isset(Exportador::FORMATOS[$formato])) {
            throw new ErrorApi(422, 'VALIDACION', 'Formato no válido.', ['formato' => 'Use csv o pdf.']);
        }
        if (($p['ids'] ?? '') !== '' && ($p['ids'] ?? null) !== null) {
            $escs = $this->cargarVarios($p);
            $cmp = Comparador::comparar($escs);
            $titulo = 'Comparación de escenarios';
            $datos = Exportador::datosComparacion($cmp);
            $secciones = Exportador::seccionesComparacion($cmp, Comparador::docentes($escs));
            $nombre = 'comparacion_' . implode('-', array_column($cmp['escenarios'], 'id'));
        } else {
            $e = $this->cargar($this->servicio(), $this->id($p));
            $c = $e['cabecera'];
            $titulo = 'Escenario de asignación';
            $datos = Exportador::datosEscenario($c);
            $secciones = Exportador::seccionesEscenario($c, Comparador::tablas($c['resumen'], $e['resultado']['despachos']), $e['resultado']['docentes']);
            $nombre = 'escenario_' . $c['id'];
        }
        $contenido = $formato === 'pdf' ? Exportador::pdf($titulo, $datos, $secciones) : Exportador::csv($titulo, $datos, $secciones);
        return ['estado' => 200, 'archivo' => ['nombre' => $nombre . '.' . $formato, 'tipo' => Exportador::FORMATOS[$formato], 'contenido' => $contenido]];
    }
}
