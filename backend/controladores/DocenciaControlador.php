<?php
/**
 * Docencia del POD: horas de un docente en una asignatura (y grupo) en un
 * curso académico. Normalmente llega con la carga del POD; aquí se puede
 * corregir a mano.
 */
class DocenciaControlador extends ControladorCrud
{
    protected function entidad(): string
    {
        return 'la asignación docente';
    }

    protected function tabla(): string
    {
        return 'docencia';
    }

    protected function campos(): array
    {
        return [
            'docente_id' => ['tipo' => 'fk', 'etiqueta' => 'Docente', 'requerido' => true, 'tabla' => 'docente'],
            'asignatura_id' => ['tipo' => 'fk', 'etiqueta' => 'Asignatura', 'requerido' => true, 'tabla' => 'asignatura'],
            'curso_academico' => ['tipo' => 'texto', 'etiqueta' => 'Curso académico', 'requerido' => true, 'max' => 7,
                                  'patron' => '/^\d{4}\/\d{2}$/', 'mensaje_patron' => 'Use el formato AAAA/AA, p. ej. 2026/27.'],
            'grupo' => ['tipo' => 'texto', 'etiqueta' => 'Grupo', 'max' => 20],
            'horas' => ['tipo' => 'decimal', 'etiqueta' => 'Horas', 'requerido' => true, 'min' => 0.01,
                        'max' => (float)($this->config['censo']['horas_maximas_fila'] ?? 300)],
        ];
    }

    protected function consulta(): string
    {
        return 'SELECT t.id, t.docente_id, d.identificador AS docente_identificador, d.nombre AS docente_nombre,
                       t.asignatura_id, a.codigo AS asignatura_codigo, a.nombre AS asignatura_nombre,
                       a.titulacion_id, ti.codigo AS titulacion_codigo, t.curso_academico, t.grupo, t.horas, t.importacion_id
                  FROM docencia t
                  JOIN docente d ON d.id = t.docente_id
                  JOIN asignatura a ON a.id = t.asignatura_id
                  JOIN titulacion ti ON ti.id = a.titulacion_id';
    }

    protected function filtros(): array
    {
        return [
            'docente_id'      => ['expr' => 't.docente_id', 'modo' => 'igual'],
            'asignatura_id'   => ['expr' => 't.asignatura_id', 'modo' => 'igual'],
            'titulacion_id'   => ['expr' => 'a.titulacion_id', 'modo' => 'igual'],
            'curso_academico' => ['expr' => 't.curso_academico', 'modo' => 'igual'],
        ];
    }

    protected function ordenes(): array
    {
        return ['docente' => 'd.nombre', 'asignatura' => 'a.codigo', 'horas' => 't.horas', 'curso' => 't.curso_academico'];
    }

    protected function unicos(): array
    {
        return [['campos' => ['docente_id', 'asignatura_id', 'curso_academico', 'grupo'], 'campo' => 'asignatura_id',
                 'mensaje' => 'Ese docente ya tiene esa asignatura y grupo en ese curso.']];
    }

    protected function validarDatos(array $entrada, ?array $actual): array
    {
        if (isset($entrada['curso_academico']) && is_string($entrada['curso_academico'])
            && preg_match('/^\d{4}\/\d{2}$/', trim($entrada['curso_academico'])) && !ImportadorPod::cursoValido(trim($entrada['curso_academico']))) {
            throw new ErrorApi(422, 'VALIDACION', 'Revise los datos: hay campos no válidos.',
                ['curso_academico' => 'Los dos años del curso deben ser consecutivos, p. ej. 2026/27.']);
        }
        $datos = parent::validarDatos($entrada, $actual);
        if ($datos['grupo'] === null) {
            // Sin grupo se guarda '' (la comprobación genérica de duplicados no ve el NULL)
            $datos['grupo'] = '';
            $st = $this->bd->prepare("SELECT COUNT(*) FROM docencia WHERE docente_id = ? AND asignatura_id = ? AND curso_academico = ? AND grupo = ''"
                . ($actual ? ' AND id <> ?' : ''));
            $st->execute(array_merge([$datos['docente_id'], $datos['asignatura_id'], $datos['curso_academico']], $actual ? [(int)$actual['id']] : []));
            if ((int)$st->fetchColumn() > 0) {
                $msg = 'Ese docente ya tiene esa asignatura y grupo en ese curso.';
                throw new ErrorApi(409, 'DUPLICADO', $msg, ['asignatura_id' => $msg]);
            }
        }
        return $datos;
    }

    protected function normalizarFila(array $f): array
    {
        $f['horas'] = round((float)$f['horas'], 2);
        return $f;
    }
}
