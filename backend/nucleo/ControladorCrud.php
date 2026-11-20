<?php
/**
 * Controlador genérico con las operaciones estándar del esqueleto:
 *
 *   ADD          alta (devuelve el registro creado, HTTP 201)
 *   EDIT         modificación (admite datos parciales: lo no enviado se conserva)
 *   DELETE       borrado (409 si tiene registros dependientes)
 *   SEARCH       listado paginado y ordenado
 *   SEARCH_BY    búsqueda por campos, paginada y ordenada
 *   SHOWCURRENT  detalle de un registro
 *
 * Cada entidad solo declara su tabla, sus campos, su consulta de listado,
 * sus filtros y sus reglas propias (hooks antesDeGuardar / antesDeBorrar…).
 */
abstract class ControladorCrud extends Controlador
{
    /** Nombre con artículo para los mensajes: «el centro», «la planta»… */
    abstract protected function entidad(): string;

    abstract protected function tabla(): string;

    /** Definición de campos editables (ver Validador). */
    abstract protected function campos(): array;

    /** SELECT … FROM tabla t [JOIN …] sin WHERE ni ORDER BY. */
    abstract protected function consulta(): string;

    /** Filtros de SEARCH_BY: parámetro => ['expr' => 'SQL', 'modo' => 'igual'|'like'|'q'|'sql'|'cond']. */
    protected function filtros(): array
    {
        return [];
    }

    /** Ordenaciones permitidas: clave => expresión SQL. La primera es la de defecto. */
    abstract protected function ordenes(): array;

    /** Restricciones de unicidad: [['campos' => [...], 'campo' => 'codigo', 'mensaje' => '...']]. */
    protected function unicos(): array
    {
        return [];
    }

    /** Tablas que impiden el borrado: [['tabla' => 'edificio', 'campo' => 'centro_id', 'etiqueta' => 'edificio(s)']]. */
    protected function dependientes(): array
    {
        return [];
    }

    protected function antesDeGuardar(array $datos, ?array $actual): void
    {
    }

    protected function despuesDeGuardar(int $id, array $datos, ?array $actual): void
    {
    }

    protected function antesDeBorrar(array $actual): void
    {
    }

    /** Convierte tipos de una fila de listado (p. ej. DECIMAL a float). */
    protected function normalizarFila(array $fila): array
    {
        return $fila;
    }

    public function acciones(): array
    {
        return ['ADD', 'EDIT', 'DELETE', 'SEARCH', 'SEARCH_BY', 'SHOWCURRENT'];
    }

    // ------------------------------------------------------------------ ADD
    protected function accionAdd(array $p): array
    {
        $datos = $this->validarDatos($p, null);
        $this->bd->beginTransaction();
        try {
            $this->antesDeGuardar($datos, null);
            $cols = array_keys($datos);
            $sql = sprintf('INSERT INTO %s (%s) VALUES (%s)', $this->tabla(), implode(', ', $cols), implode(', ', array_fill(0, count($cols), '?')));
            $this->bd->prepare($sql)->execute(array_values($datos));
            $id = (int)$this->bd->lastInsertId();
            $this->despuesDeGuardar($id, $datos, null);
            $this->bd->commit();
        } catch (Throwable $e) {
            $this->bd->rollBack();
            throw $this->traducirExcepcion($e);
        }
        return $this->ok($this->buscarPorId($id), 201, 'ADD_OK');
    }

    // ----------------------------------------------------------------- EDIT
    protected function accionEdit(array $p): array
    {
        $id = Validador::id($p);
        $actual = $this->cargar($id);
        $mezcla = array_merge($actual, array_intersect_key($p, $this->campos()));
        $datos = $this->validarDatos($mezcla, $actual);
        $this->bd->beginTransaction();
        try {
            $this->antesDeGuardar($datos, $actual);
            $asignaciones = implode(', ', array_map(function ($c) {
                return "{$c} = ?";
            }, array_keys($datos)));
            $valores = array_values($datos);
            $valores[] = $id;
            $this->bd->prepare("UPDATE {$this->tabla()} SET {$asignaciones} WHERE id = ?")->execute($valores);
            $this->despuesDeGuardar($id, $datos, $actual);
            $this->bd->commit();
        } catch (Throwable $e) {
            $this->bd->rollBack();
            throw $this->traducirExcepcion($e);
        }
        return $this->ok($this->buscarPorId($id), 200, 'EDIT_OK');
    }

    // --------------------------------------------------------------- DELETE
    protected function accionDelete(array $p): array
    {
        $id = Validador::id($p);
        $actual = $this->cargar($id);
        $bloqueos = [];
        foreach ($this->dependientes() as $dep) {
            $st = $this->bd->prepare("SELECT COUNT(*) FROM {$dep['tabla']} WHERE {$dep['campo']} = ?");
            $st->execute([$id]);
            $n = (int)$st->fetchColumn();
            if ($n > 0) {
                $bloqueos[] = "{$n} {$dep['etiqueta']}";
            }
        }
        if ($bloqueos) {
            throw new ErrorApi(409, 'TIENE_DEPENDENCIAS',
                'No se puede borrar ' . $this->entidad() . ' porque tiene ' . implode(' y ', $bloqueos) . '. Bórrelos o muévalos antes.');
        }
        $this->bd->beginTransaction();
        try {
            $this->antesDeBorrar($actual);
            $this->bd->prepare("DELETE FROM {$this->tabla()} WHERE id = ?")->execute([$id]);
            $this->bd->commit();
        } catch (Throwable $e) {
            $this->bd->rollBack();
            throw $this->traducirExcepcion($e);
        }
        return $this->ok(['id' => $id], 200, 'DELETE_OK');
    }

    // --------------------------------------------------------------- SEARCH
    protected function accionSearch(array $p): array
    {
        return $this->listar([], [], $p, 'SEARCH_OK');
    }

    // ------------------------------------------------------------ SEARCH_BY
    protected function accionSearchBy(array $p): array
    {
        $condiciones = [];
        $valores = [];
        foreach ($this->filtros() as $param => $f) {
            if (!array_key_exists($param, $p)) {
                continue;
            }
            $v = is_string($p[$param]) ? trim($p[$param]) : $p[$param];
            if ($v === null || $v === '' || is_array($v)) {
                continue;
            }
            switch ($f['modo']) {
                case 'igual':
                    $condiciones[] = "{$f['expr']} = ?";
                    $valores[] = $v;
                    break;
                case 'like':
                    $condiciones[] = "{$f['expr']} LIKE ?";
                    $valores[] = '%' . $this->escaparLike((string)$v) . '%';
                    break;
                case 'q':
                    $partes = [];
                    foreach ($f['exprs'] as $expr) {
                        $partes[] = "{$expr} LIKE ?";
                        $valores[] = '%' . $this->escaparLike((string)$v) . '%';
                    }
                    $condiciones[] = '(' . implode(' OR ', $partes) . ')';
                    break;
                case 'cond':
                    // Condición SQL propia con un único «?» (p. ej. un EXISTS)
                    $condiciones[] = $f['sql'];
                    $valores[] = $v;
                    break;
                case 'sql':
                    // Filtro con valores cerrados: $f['opciones'][valor] => condición SQL
                    if (!isset($f['opciones'][$v])) {
                        throw new ErrorApi(422, 'VALIDACION', 'Filtro no válido.',
                            [$param => 'Valores admitidos: ' . implode(', ', array_keys($f['opciones'])) . '.']);
                    }
                    $condiciones[] = $f['opciones'][$v];
                    break;
            }
        }
        return $this->listar($condiciones, $valores, $p, 'SEARCH_BY_OK');
    }

    // ---------------------------------------------------------- SHOWCURRENT
    protected function accionShowcurrent(array $p): array
    {
        return $this->ok($this->buscarPorId(Validador::id($p)), 200, 'SHOWCURRENT_OK');
    }

    // ------------------------------------------------------------- comunes
    protected function listar(array $condiciones, array $valores, array $p, string $codigo): array
    {
        $cfg = $this->config['paginacion'] ?? [];
        $tamDefecto = (int)($cfg['tam_defecto'] ?? 10);
        $tamMax = (int)($cfg['tam_maximo'] ?? 100);

        $pagina = $this->enteroPositivo($p['pagina'] ?? 1, 'pagina');
        $tam = $this->enteroPositivo($p['tam_pagina'] ?? $tamDefecto, 'tam_pagina');
        if ($tam > $tamMax) {
            throw new ErrorApi(422, 'VALIDACION', 'Tamaño de página demasiado grande.', ['tam_pagina' => "Como máximo {$tamMax}."]);
        }

        $ordenes = $this->ordenes();
        $claveOrden = (string)($p['orden'] ?? '');
        if ($claveOrden === '' || !isset($ordenes[$claveOrden])) {
            $claveOrden = array_keys($ordenes)[0];
        }
        $dir = strtolower((string)($p['dir'] ?? 'asc')) === 'desc' ? 'DESC' : 'ASC';

        $where = $condiciones ? ' WHERE ' . implode(' AND ', $condiciones) : '';
        $base = $this->consulta() . $where;

        $st = $this->bd->prepare("SELECT COUNT(*) FROM ({$base}) AS x");
        $st->execute($valores);
        $total = (int)$st->fetchColumn();

        $sql = "{$base} ORDER BY {$ordenes[$claveOrden]} {$dir}, t.id ASC LIMIT ? OFFSET ?";
        $st = $this->bd->prepare($sql);
        $i = 1;
        foreach ($valores as $v) {
            $st->bindValue($i++, $v);
        }
        $st->bindValue($i++, $tam, PDO::PARAM_INT);
        $st->bindValue($i, ($pagina - 1) * $tam, PDO::PARAM_INT);
        $st->execute();
        $filas = array_map([$this, 'normalizarFila'], $st->fetchAll());

        return $this->ok($filas, 200, $codigo, [
            'paginacion' => [
                'pagina'     => $pagina,
                'tam_pagina' => $tam,
                'total'      => $total,
                'paginas'    => (int)max(1, ceil($total / $tam)),
                'orden'      => $claveOrden,
                'dir'        => strtolower($dir),
            ],
        ]);
    }

    /** Registro tal como está en la tabla (para EDIT/DELETE). */
    protected function cargar(int $id): array
    {
        $st = $this->bd->prepare("SELECT * FROM {$this->tabla()} WHERE id = ?");
        $st->execute([$id]);
        $fila = $st->fetch();
        if (!$fila) {
            throw new ErrorApi(404, 'NO_ENCONTRADO', ucfirst($this->entidad()) . " con id {$id} no existe.");
        }
        return $fila;
    }

    /** Registro con los datos de la consulta de listado (nombres de padres, contadores…). */
    protected function buscarPorId(int $id): array
    {
        $st = $this->bd->prepare($this->consulta() . ' WHERE t.id = ?');
        $st->execute([$id]);
        $fila = $st->fetch();
        if (!$fila) {
            throw new ErrorApi(404, 'NO_ENCONTRADO', ucfirst($this->entidad()) . " con id {$id} no existe.");
        }
        return $this->normalizarFila($fila);
    }

    protected function validarDatos(array $entrada, ?array $actual): array
    {
        $definiciones = $this->campos();
        list($datos, $errores) = Validador::validar($definiciones, $entrada);
        if ($errores) {
            throw new ErrorApi(422, 'VALIDACION', 'Revise los datos: hay campos no válidos.', $errores);
        }

        // Claves ajenas: el registro padre debe existir
        foreach ($definiciones as $campo => $def) {
            if ($def['tipo'] === 'fk' && $datos[$campo] !== null) {
                $st = $this->bd->prepare("SELECT 1 FROM {$def['tabla']} WHERE id = ?");
                $st->execute([$datos[$campo]]);
                if (!$st->fetchColumn()) {
                    $errores[$campo] = "El valor de «{$def['etiqueta']}» no existe.";
                }
            }
        }
        if ($errores) {
            throw new ErrorApi(422, 'REFERENCIA_INEXISTENTE', 'Algún registro relacionado no existe.', $errores);
        }

        // Unicidad
        foreach ($this->unicos() as $u) {
            $conds = [];
            $vals = [];
            foreach ($u['campos'] as $c) {
                $conds[] = "{$c} = ?";
                $vals[] = $datos[$c];
            }
            if ($actual !== null) {
                $conds[] = 'id <> ?';
                $vals[] = (int)$actual['id'];
            }
            $st = $this->bd->prepare("SELECT COUNT(*) FROM {$this->tabla()} WHERE " . implode(' AND ', $conds));
            $st->execute($vals);
            if ((int)$st->fetchColumn() > 0) {
                throw new ErrorApi(409, 'DUPLICADO', $u['mensaje'], [$u['campo'] => $u['mensaje']]);
            }
        }
        return $datos;
    }

    protected function traducirExcepcion(Throwable $e): Throwable
    {
        if ($e instanceof PDOException && $e->getCode() === '23000') {
            $msg = $e->getMessage();
            if (stripos($msg, 'Duplicate') !== false) {
                return new ErrorApi(409, 'DUPLICADO', 'Ya existe un registro con esos datos.');
            }
            return new ErrorApi(409, 'INTEGRIDAD', 'La operación rompe la integridad de los datos (registros relacionados).');
        }
        return $e;
    }

    protected function enteroPositivo($v, string $campo): int
    {
        if ((is_int($v) || (is_string($v) && preg_match('/^\d+$/', $v))) && (int)$v >= 1) {
            return (int)$v;
        }
        throw new ErrorApi(422, 'VALIDACION', 'Parámetro de paginación no válido.', [$campo => 'Debe ser un entero mayor o igual que 1.']);
    }

    protected function escaparLike(string $v): string
    {
        return addcslashes($v, '%_\\');
    }

    /** Opciones configurables (tipologías, tipos de ocupante…). */
    protected function opciones(string $clave): array
    {
        return $this->config['inventario'][$clave] ?? [];
    }
}
