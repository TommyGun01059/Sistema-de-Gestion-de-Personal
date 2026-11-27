<?php
/**
 * Despachos (capacidad y tipología) y su ocupación física.
 *
 * Regla de puestos: un despacho tiene tantos puestos como su capacidad. Al
 * crear el despacho se crean sus puestos libres; al cambiar la capacidad se
 * añaden puestos libres o se retiran los libres de número más alto. No se
 * puede bajar la capacidad por debajo de los puestos ocupados o reservados.
 */
class DespachoControlador extends ControladorCrud
{
    const SQL_OCUPADOS = "(SELECT COUNT(*) FROM puesto pu WHERE pu.despacho_id = t.id AND pu.estado = 'ocupado')";
    const SQL_RESERVADOS = "(SELECT COUNT(*) FROM puesto pu WHERE pu.despacho_id = t.id AND pu.estado = 'reservado')";

    public function acciones(): array
    {
        return array_merge(parent::acciones(), ['OCUPACION']);
    }

    protected function entidad(): string
    {
        return 'el despacho';
    }

    protected function tabla(): string
    {
        return 'despacho';
    }

    protected function campos(): array
    {
        $capMax = (int)($this->config['inventario']['capacidad_maxima'] ?? 12);
        return [
            'planta_id' => ['tipo' => 'fk', 'etiqueta' => 'Planta', 'requerido' => true, 'tabla' => 'planta'],
            'codigo' => ['tipo' => 'texto', 'etiqueta' => 'Código', 'requerido' => true, 'max' => 20, 'mayusculas' => true,
                         'patron' => '/^[A-Z0-9_.-]+$/u', 'mensaje_patron' => 'El código solo admite letras sin tilde, números, punto, guion y guion bajo.'],
            'capacidad' => ['tipo' => 'entero', 'etiqueta' => 'Capacidad', 'requerido' => true, 'min' => 1, 'max' => $capMax],
            'tipologia' => ['tipo' => 'opcion', 'etiqueta' => 'Tipología', 'requerido' => true, 'valores' => $this->opciones('tipologias')],
            'superficie_m2' => ['tipo' => 'decimal', 'etiqueta' => 'Superficie (m²)', 'min' => 1, 'max' => 500],
            'observaciones' => ['tipo' => 'texto', 'etiqueta' => 'Observaciones', 'max' => 255],
        ];
    }

    protected function consulta(): string
    {
        return 'SELECT t.id, t.planta_id, t.codigo, t.capacidad, t.tipologia, t.superficie_m2, t.observaciones,
                       p.numero AS planta_numero, p.nombre AS planta_nombre,
                       p.edificio_id, e.codigo AS edificio_codigo, e.nombre AS edificio_nombre,
                       e.centro_id, c.codigo AS centro_codigo, c.nombre AS centro_nombre,
                       (SELECT COUNT(*) FROM puesto pu WHERE pu.despacho_id = t.id) AS puestos_total,
                       ' . self::SQL_OCUPADOS . ' AS puestos_ocupados,
                       ' . self::SQL_RESERVADOS . ' AS puestos_reservados
                  FROM despacho t
                  JOIN planta p ON p.id = t.planta_id
                  JOIN edificio e ON e.id = p.edificio_id
                  JOIN centro c ON c.id = e.centro_id';
    }

    protected function filtros(): array
    {
        $ocu = self::SQL_OCUPADOS;
        return [
            'centro_id' => ['expr' => 'e.centro_id', 'modo' => 'igual'],
            'edificio_id' => ['expr' => 'p.edificio_id', 'modo' => 'igual'],
            'planta_id' => ['expr' => 't.planta_id', 'modo' => 'igual'],
            'tipologia' => ['expr' => 't.tipologia', 'modo' => 'igual'],
            'capacidad' => ['expr' => 't.capacidad', 'modo' => 'igual'],
            'codigo' => ['expr' => 't.codigo', 'modo' => 'like'],
            'ocupacion' => ['modo' => 'sql', 'opciones' => [
                'libre' => "{$ocu} = 0",
                'parcial' => "{$ocu} > 0 AND {$ocu} < t.capacidad",
                'completo' => "{$ocu} >= t.capacidad",
            ]],
            'q' => ['modo' => 'q', 'exprs' => ['t.codigo', 'e.codigo', 'c.codigo', 't.observaciones']],
        ];
    }

    protected function ordenes(): array
    {
        return [
            'ubicacion' => 'c.codigo, e.codigo, p.numero, t.codigo',
            'codigo' => 't.codigo',
            'capacidad' => 't.capacidad',
            'tipologia' => 't.tipologia',
            'ocupacion' => self::SQL_OCUPADOS . ' / t.capacidad',
        ];
    }

    protected function unicos(): array
    {
        return [['campos' => ['planta_id', 'codigo'], 'campo' => 'codigo', 'mensaje' => 'Ya existe un despacho con ese código en la planta.']];
    }

    protected function normalizarFila(array $fila): array
    {
        if (isset($fila['superficie_m2']) && $fila['superficie_m2'] !== null) {
            $fila['superficie_m2'] = (float)$fila['superficie_m2'];
        }
        if (isset($fila['capacidad'], $fila['puestos_ocupados'], $fila['puestos_reservados'])) {
            $fila['puestos_libres'] = max(0, (int)$fila['puestos_total'] - (int)$fila['puestos_ocupados'] - (int)$fila['puestos_reservados']);
        }
        return $fila;
    }

    protected function antesDeGuardar(array $datos, ?array $actual): void
    {
        if ($actual === null) {
            return;
        }
        $st = $this->bd->prepare("SELECT COUNT(*) FROM puesto WHERE despacho_id = ? AND estado <> 'libre'");
        $st->execute([$actual['id']]);
        $enUso = (int)$st->fetchColumn();
        if ($datos['capacidad'] < $enUso) {
            throw new ErrorApi(409, 'CAPACIDAD_INSUFICIENTE',
                "No se puede bajar la capacidad a {$datos['capacidad']}: hay {$enUso} puestos ocupados o reservados. Libere puestos antes.",
                ['capacidad' => "Mínimo {$enUso} (puestos en uso)."]);
        }
    }

    protected function despuesDeGuardar(int $id, array $datos, ?array $actual): void
    {
        $this->sincronizarPuestos($id, (int)$datos['capacidad']);
    }

    protected function antesDeBorrar(array $actual): void
    {
        $st = $this->bd->prepare("SELECT COUNT(*) FROM puesto WHERE despacho_id = ? AND estado <> 'libre'");
        $st->execute([$actual['id']]);
        $enUso = (int)$st->fetchColumn();
        if ($enUso > 0) {
            throw new ErrorApi(409, 'DESPACHO_OCUPADO',
                "No se puede borrar el despacho {$actual['codigo']}: tiene {$enUso} puesto(s) ocupado(s) o reservado(s). Libérelos antes.");
        }
        // Los puestos libres se borran en cascada (clave ajena ON DELETE CASCADE).
    }

    /** Ajusta el número de puestos a la capacidad. */
    private function sincronizarPuestos(int $despachoId, int $capacidad): void
    {
        $st = $this->bd->prepare('SELECT id, numero, estado FROM puesto WHERE despacho_id = ? ORDER BY numero');
        $st->execute([$despachoId]);
        $puestos = $st->fetchAll();
        $n = count($puestos);

        if ($n < $capacidad) {
            $usados = array_map('intval', array_column($puestos, 'numero'));
            $ins = $this->bd->prepare("INSERT INTO puesto (despacho_id, numero, estado) VALUES (?, ?, 'libre')");
            $numero = 1;
            for ($i = $n; $i < $capacidad; $i++) {
                while (in_array($numero, $usados, true)) {
                    $numero++;
                }
                $ins->execute([$despachoId, $numero]);
                $usados[] = $numero;
            }
        } elseif ($n > $capacidad) {
            $libres = array_values(array_filter($puestos, function ($p) {
                return $p['estado'] === 'libre';
            }));
            $sobran = $n - $capacidad;
            $borrar = array_slice(array_reverse($libres), 0, $sobran);
            $del = $this->bd->prepare('DELETE FROM puesto WHERE id = ?');
            foreach ($borrar as $p) {
                $del->execute([$p['id']]);
            }
        }
    }

    // ------------------------------------------------------------ OCUPACION
    /** Vista de ocupación física: el despacho, sus puestos y un resumen. */
    protected function accionOcupacion(array $p): array
    {
        $id = Validador::id($p);
        $despacho = $this->buscarPorId($id);
        $st = $this->bd->prepare(
            'SELECT id, numero, estado, ocupante, tipo_ocupante, docente_id FROM puesto WHERE despacho_id = ? ORDER BY numero'
        );
        $st->execute([$id]);
        $puestos = $st->fetchAll();
        // E3: clase de ocupación, vínculo con el censo y desajustes de cada puesto (curso por defecto o el pedido)
        $ocu = new Ocupacion($this->bd, $this->config, Censo::cursoDe($p, $this->bd, $this->config));
        $info = [];
        foreach ($ocu->puestosFiltrados([]) as $x) {
            if ($x['despacho_id'] === $id) {
                $info[$x['id']] = $x;
            }
        }
        foreach ($puestos as &$pu) {
            $x = $info[(int)$pu['id']] ?? null;
            $pu['docente_id'] = $pu['docente_id'] === null ? null : (int)$pu['docente_id'];
            foreach (['clase', 'docente_identificador', 'horas', 'titulacion_codigo', 'centro_mayoria_codigo', 'desajustes'] as $k) {
                $pu[$k] = $x[$k] ?? null;
            }
        }
        unset($pu);
        $resumen = [
            'capacidad' => (int)$despacho['capacidad'],
            'ocupados' => (int)$despacho['puestos_ocupados'],
            'reservados' => (int)$despacho['puestos_reservados'],
            'libres' => (int)$despacho['puestos_libres'],
            'porcentaje_ocupacion' => $despacho['capacidad'] > 0
                ? round(100 * $despacho['puestos_ocupados'] / $despacho['capacidad'], 1) : 0.0,
        ];
        return $this->ok(['despacho' => $despacho, 'puestos' => $puestos, 'resumen' => $resumen], 200, 'OCUPACION_OK');
    }
}
