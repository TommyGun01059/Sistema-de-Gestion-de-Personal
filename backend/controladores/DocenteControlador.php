<?php
/**
 * Censo del personal docente (RF-03): profesorado con su categoría,
 * departamento, titulaciones y horas lectivas del curso consultado.
 *
 * Todas las acciones admiten curso_academico (AAAA/AA); si no se indica se
 * usa el último curso con POD cargado.
 */
class DocenteControlador extends ControladorCrud
{
    /** @var string */
    private $curso = '';

    public function ejecutar(string $accion, array $params): array
    {
        $this->curso = Censo::cursoDe($params, $this->bd, $this->config);
        return parent::ejecutar($accion, $params);
    }

    protected function entidad(): string
    {
        return 'el docente';
    }

    protected function tabla(): string
    {
        return 'docente';
    }

    protected function campos(): array
    {
        return [
            'identificador' => ['tipo' => 'texto', 'etiqueta' => 'Identificador', 'requerido' => true, 'max' => 30, 'mayusculas' => true,
                                'patron' => ImportadorPod::PATRON_IDENTIFICADOR, 'mensaje_patron' => 'El identificador solo admite letras sin tilde, números, punto, guion y barra.'],
            'nombre' => ['tipo' => 'texto', 'etiqueta' => 'Nombre', 'requerido' => true, 'max' => 150],
            'email' => ['tipo' => 'texto', 'etiqueta' => 'Correo', 'max' => 150,
                        'patron' => '/^[^@\s]+@[^@\s]+\.[^@\s]+$/u', 'mensaje_patron' => 'El correo no tiene un formato válido.'],
            'categoria_id' => ['tipo' => 'fk', 'etiqueta' => 'Categoría', 'requerido' => true, 'tabla' => 'categoria'],
            'departamento_id' => ['tipo' => 'fk', 'etiqueta' => 'Departamento', 'requerido' => true, 'tabla' => 'departamento'],
            // E4: 1 = tiene tutorías, 0 = no (los invitados sin tutorías no reciben despacho)
            'tutorias' => ['tipo' => 'entero', 'etiqueta' => 'Tutorías', 'min' => 0, 'max' => 1],
        ];
    }

    protected function consulta(): string
    {
        $c = $this->bd->quote($this->curso);
        return "SELECT t.id, t.identificador, t.nombre, t.email, t.tutorias,
                       t.categoria_id, ca.codigo AS categoria_codigo, ca.nombre AS categoria_nombre,
                       t.departamento_id, dp.codigo AS departamento_codigo, dp.nombre AS departamento_nombre,
                       COALESCE(h.horas, 0) AS horas, COALESCE(h.asignaturas, 0) AS num_asignaturas, h.titulaciones,
                       {$c} AS curso_academico
                  FROM docente t
                  JOIN categoria ca ON ca.id = t.categoria_id
                  JOIN departamento dp ON dp.id = t.departamento_id
             LEFT JOIN (SELECT dc.docente_id, SUM(dc.horas) AS horas, COUNT(DISTINCT dc.asignatura_id) AS asignaturas,
                               GROUP_CONCAT(DISTINCT ti.codigo ORDER BY ti.codigo SEPARATOR ',') AS titulaciones
                          FROM docencia dc
                          JOIN asignatura a ON a.id = dc.asignatura_id
                          JOIN titulacion ti ON ti.id = a.titulacion_id
                         WHERE dc.curso_academico = {$c}
                      GROUP BY dc.docente_id) h ON h.docente_id = t.id";
    }

    protected function filtros(): array
    {
        $c = $this->bd->quote($this->curso);
        return [
            'departamento_id' => ['expr' => 't.departamento_id', 'modo' => 'igual'],
            'categoria_id'    => ['expr' => 't.categoria_id', 'modo' => 'igual'],
            'titulacion_id'   => ['modo' => 'cond', 'sql' => "EXISTS (SELECT 1 FROM docencia dc2 JOIN asignatura a2 ON a2.id = dc2.asignatura_id
                                    WHERE dc2.docente_id = t.id AND dc2.curso_academico = {$c} AND a2.titulacion_id = ?)"],
            'centro_id'       => ['modo' => 'cond', 'sql' => "EXISTS (SELECT 1 FROM docencia dc3 JOIN asignatura a3 ON a3.id = dc3.asignatura_id
                                    JOIN titulacion t3 ON t3.id = a3.titulacion_id WHERE dc3.docente_id = t.id AND dc3.curso_academico = {$c} AND t3.centro_id = ?)"],
            'tutorias'        => ['modo' => 'sql', 'opciones' => ['si' => 't.tutorias = 1', 'no' => 't.tutorias = 0']],
            'con_pod'         => ['modo' => 'sql', 'opciones' => ['si' => 'h.horas IS NOT NULL', 'no' => 'h.horas IS NULL']],
            'q'               => ['modo' => 'q', 'exprs' => ['t.identificador', 't.nombre', 't.email']],
        ];
    }

    protected function ordenes(): array
    {
        return [
            'nombre' => 't.nombre', 'identificador' => 't.identificador', 'categoria' => 'ca.codigo',
            'departamento' => 'dp.nombre', 'horas' => 'COALESCE(h.horas, 0)',
        ];
    }

    protected function unicos(): array
    {
        return [['campos' => ['identificador'], 'campo' => 'identificador', 'mensaje' => 'Ya existe un docente con ese identificador.']];
    }

    protected function dependientes(): array
    {
        return [['tabla' => 'docencia', 'campo' => 'docente_id', 'etiqueta' => 'asignación(es) docente en el POD']];
    }

    protected function validarDatos(array $entrada, ?array $actual): array
    {
        $datos = parent::validarDatos($entrada, $actual);
        if ($datos['email'] !== null) {
            $datos['email'] = strtolower($datos['email']);
        }
        if ($datos['tutorias'] === null) {
            $datos['tutorias'] = $actual !== null && isset($actual['tutorias']) ? (int)$actual['tutorias'] : 1;
        }
        return $datos;
    }

    protected function normalizarFila(array $f): array
    {
        $f['horas'] = round((float)$f['horas'], 2);
        $f['num_asignaturas'] = (int)$f['num_asignaturas'];
        $f['tutorias'] = (int)$f['tutorias'];
        $f['titulaciones'] = $f['titulaciones'] ? explode(',', $f['titulaciones']) : [];
        return $f;
    }

    /** Detalle con el desglose de horas por asignatura y por titulación del curso. */
    protected function accionShowcurrent(array $p): array
    {
        $fila = $this->buscarPorId(Validador::id($p));
        $st = $this->bd->prepare('SELECT dc.id, dc.grupo, dc.horas, a.id AS asignatura_id, a.codigo AS asignatura_codigo, a.nombre AS asignatura_nombre,
                                         ti.id AS titulacion_id, ti.codigo AS titulacion_codigo, ti.nombre AS titulacion_nombre, c.codigo AS centro_codigo
                                    FROM docencia dc
                                    JOIN asignatura a ON a.id = dc.asignatura_id
                                    JOIN titulacion ti ON ti.id = a.titulacion_id
                               LEFT JOIN centro c ON c.id = ti.centro_id
                                   WHERE dc.docente_id = ? AND dc.curso_academico = ?
                                ORDER BY ti.codigo, a.codigo, dc.grupo');
        $st->execute([$fila['id'], $this->curso]);
        $desglose = [];
        $porTit = [];
        foreach ($st as $d) {
            $d['horas'] = round((float)$d['horas'], 2);
            $desglose[] = $d;
            $k = $d['titulacion_id'];
            if (!isset($porTit[$k])) {
                $porTit[$k] = ['titulacion_id' => (int)$k, 'codigo' => $d['titulacion_codigo'], 'nombre' => $d['titulacion_nombre'],
                               'centro_codigo' => $d['centro_codigo'], 'horas' => 0.0, 'asignaturas' => 0];
            }
            $porTit[$k]['horas'] = round($porTit[$k]['horas'] + $d['horas'], 2);
            $porTit[$k]['asignaturas']++;
        }
        usort($porTit, function ($a, $b) {
            return $b['horas'] <=> $a['horas'] ?: strcmp($a['codigo'], $b['codigo']);
        });
        $st = $this->bd->prepare('SELECT DISTINCT curso_academico FROM docencia WHERE docente_id = ? ORDER BY curso_academico DESC');
        $st->execute([$fila['id']]);
        $fila['desglose'] = $desglose;
        $fila['por_titulacion'] = array_values($porTit);
        $fila['cursos'] = $st->fetchAll(PDO::FETCH_COLUMN);
        // E3: mayoría docente del curso y puestos que ocupa
        $may = Mayoria::delCurso($this->bd, $this->config, $this->curso);
        $fila['mayoria'] = $may[(int)$fila['id']] ?? null;
        $fila['puestos'] = MayoriaControlador::puestosDe($this->bd, (int)$fila['id']);
        return $this->ok($fila, 200, 'SHOWCURRENT_OK');
    }
}
