<?php
/**
 * Puestos de cada despacho (ocupación física).
 *
 * Normalmente se crean solos al fijar la capacidad del despacho; aquí se
 * gestiona su estado (libre, ocupado, reservado) y su ocupante.
 *
 * E3: el ocupante puede vincularse a un docente del censo (docente_id). Si se
 * vincula, el nombre del ocupante se toma del censo y, si no se indica el tipo,
 * es «investigador» para las categorías de ocupacion.categorias_investigador y
 * «docente» para el resto. Sin vínculo, el ocupante sigue siendo texto libre.
 */
class PuestoControlador extends ControladorCrud
{
    const ESTADOS = ['libre' => 'Libre', 'ocupado' => 'Ocupado', 'reservado' => 'Reservado'];

    /** @var array Parámetros tal como los envió el cliente (EDIT los mezcla con el registro actual) */
    private $enviado = [];

    protected function accionAdd(array $p): array
    {
        $this->enviado = $p;
        return parent::accionAdd($p);
    }

    protected function accionEdit(array $p): array
    {
        $this->enviado = $p;
        return parent::accionEdit($p);
    }

    protected function entidad(): string
    {
        return 'el puesto';
    }

    protected function tabla(): string
    {
        return 'puesto';
    }

    protected function campos(): array
    {
        $capMax = (int)($this->config['inventario']['capacidad_maxima'] ?? 12);
        return [
            'despacho_id' => ['tipo' => 'fk', 'etiqueta' => 'Despacho', 'requerido' => true, 'tabla' => 'despacho'],
            'numero' => ['tipo' => 'entero', 'etiqueta' => 'Número de puesto', 'requerido' => true, 'min' => 1, 'max' => $capMax],
            'estado' => ['tipo' => 'opcion', 'etiqueta' => 'Estado', 'requerido' => true, 'valores' => self::ESTADOS],
            'ocupante' => ['tipo' => 'texto', 'etiqueta' => 'Ocupante', 'max' => 150],
            'tipo_ocupante' => ['tipo' => 'opcion', 'etiqueta' => 'Tipo de ocupante', 'valores' => $this->opciones('tipos_ocupante')],
            'docente_id' => ['tipo' => 'fk', 'etiqueta' => 'Docente del censo', 'tabla' => 'docente'],
        ];
    }

    protected function consulta(): string
    {
        return 'SELECT t.id, t.despacho_id, t.numero, t.estado, t.ocupante, t.tipo_ocupante, t.docente_id,
                       doc.identificador AS docente_identificador,
                       d.codigo AS despacho_codigo, d.capacidad,
                       e.codigo AS edificio_codigo, c.codigo AS centro_codigo
                  FROM puesto t
                  JOIN despacho d ON d.id = t.despacho_id
                  JOIN planta p ON p.id = d.planta_id
                  JOIN edificio e ON e.id = p.edificio_id
                  JOIN centro c ON c.id = e.centro_id
             LEFT JOIN docente doc ON doc.id = t.docente_id';
    }

    protected function filtros(): array
    {
        return [
            'despacho_id' => ['expr' => 't.despacho_id', 'modo' => 'igual'],
            'estado' => ['expr' => 't.estado', 'modo' => 'igual'],
            'tipo_ocupante' => ['expr' => 't.tipo_ocupante', 'modo' => 'igual'],
            'docente_id' => ['expr' => 't.docente_id', 'modo' => 'igual'],
            'vinculado' => ['modo' => 'sql', 'opciones' => ['si' => 't.docente_id IS NOT NULL', 'no' => "t.docente_id IS NULL AND t.estado <> 'libre'"]],
            'q' => ['modo' => 'q', 'exprs' => ['t.ocupante', 'd.codigo', 'doc.identificador']],
        ];
    }

    protected function ordenes(): array
    {
        return ['despacho' => 'c.codigo, e.codigo, d.codigo, t.numero', 'estado' => 't.estado'];
    }

    protected function unicos(): array
    {
        return [['campos' => ['despacho_id', 'numero'], 'campo' => 'numero', 'mensaje' => 'Ese despacho ya tiene un puesto con ese número.']];
    }

    protected function validarDatos(array $entrada, ?array $actual): array
    {
        // Si se cambia el texto del ocupante sin decir nada del vínculo, el vínculo anterior deja de valer
        if ($actual !== null && !array_key_exists('docente_id', $this->enviado) && isset($this->enviado['ocupante'])
            && Texto::normalizar((string)$this->enviado['ocupante']) !== Texto::normalizar((string)$actual['ocupante'])) {
            $entrada['docente_id'] = null;
        }
        $datos = parent::validarDatos($entrada, $actual);
        if ($datos['estado'] === 'libre') {
            // Un puesto libre no tiene ocupante
            $datos['ocupante'] = null;
            $datos['tipo_ocupante'] = null;
            $datos['docente_id'] = null;
            return $datos;
        }
        if ($datos['docente_id'] !== null) {
            $st = $this->bd->prepare('SELECT d.nombre, ca.codigo FROM docente d JOIN categoria ca ON ca.id = d.categoria_id WHERE d.id = ?');
            $st->execute([$datos['docente_id']]);
            $doc = $st->fetch();
            $datos['ocupante'] = $doc['nombre'];
            if ($datos['tipo_ocupante'] === null || !array_key_exists('tipo_ocupante', $this->enviado)) {
                $inv = array_map('strtoupper', (array)($this->config['ocupacion']['categorias_investigador'] ?? ['INV']));
                $datos['tipo_ocupante'] = in_array(strtoupper($doc['codigo']), $inv, true) ? 'investigador' : 'docente';
            }
        }
        if ($datos['estado'] === 'ocupado') {
            $errores = [];
            if ($datos['ocupante'] === null) {
                $errores['ocupante'] = 'Indique quién ocupa el puesto.';
            }
            if ($datos['tipo_ocupante'] === null) {
                $errores['tipo_ocupante'] = 'Indique el tipo de ocupante.';
            }
            if ($errores) {
                throw new ErrorApi(422, 'VALIDACION', 'Un puesto ocupado necesita ocupante y tipo de ocupante.', $errores);
            }
        }
        return $datos;
    }

    protected function antesDeGuardar(array $datos, ?array $actual): void
    {
        $cambiaDespacho = $actual === null || (int)$actual['despacho_id'] !== (int)$datos['despacho_id'];
        if (!$cambiaDespacho) {
            return;
        }
        $st = $this->bd->prepare('SELECT d.capacidad, d.codigo, (SELECT COUNT(*) FROM puesto p WHERE p.despacho_id = d.id) AS n
                                    FROM despacho d WHERE d.id = ?');
        $st->execute([$datos['despacho_id']]);
        $d = $st->fetch();
        if ((int)$d['n'] >= (int)$d['capacidad']) {
            throw new ErrorApi(409, 'CAPACIDAD_COMPLETA',
                "El despacho {$d['codigo']} ya tiene {$d['n']} puestos, que es su capacidad. Aumente la capacidad del despacho para añadir puestos.");
        }
    }

    protected function antesDeBorrar(array $actual): void
    {
        if ($actual['estado'] !== 'libre') {
            throw new ErrorApi(409, 'PUESTO_EN_USO', 'El puesto está ' . $actual['estado'] . '. Libérelo antes de borrarlo.');
        }
    }
}
