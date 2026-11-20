<?php
/** Asignaturas de cada titulación (censo, E2). */
class AsignaturaControlador extends ControladorCrud
{
    protected function entidad(): string
    {
        return 'la asignatura';
    }

    protected function tabla(): string
    {
        return 'asignatura';
    }

    protected function campos(): array
    {
        return [
            'codigo' => ['tipo' => 'texto', 'etiqueta' => 'Código', 'requerido' => true, 'max' => 30, 'mayusculas' => true,
                         'patron' => '/^[A-Z0-9._\/-]+$/u', 'mensaje_patron' => 'El código solo admite letras sin tilde, números, punto, guion y barra.'],
            'nombre' => ['tipo' => 'texto', 'etiqueta' => 'Nombre', 'requerido' => true, 'max' => 200],
            'titulacion_id' => ['tipo' => 'fk', 'etiqueta' => 'Titulación', 'requerido' => true, 'tabla' => 'titulacion'],
        ];
    }

    protected function consulta(): string
    {
        return 'SELECT t.id, t.codigo, t.nombre, t.titulacion_id, ti.codigo AS titulacion_codigo, ti.nombre AS titulacion_nombre,
                       ti.centro_id, c.codigo AS centro_codigo,
                       (SELECT COUNT(DISTINCT dc.docente_id) FROM docencia dc WHERE dc.asignatura_id = t.id) AS num_docentes
                  FROM asignatura t JOIN titulacion ti ON ti.id = t.titulacion_id LEFT JOIN centro c ON c.id = ti.centro_id';
    }

    protected function filtros(): array
    {
        return [
            'titulacion_id' => ['expr' => 't.titulacion_id', 'modo' => 'igual'],
            'centro_id'     => ['expr' => 'ti.centro_id', 'modo' => 'igual'],
            'q'             => ['modo' => 'q', 'exprs' => ['t.codigo', 't.nombre']],
        ];
    }

    protected function ordenes(): array
    {
        return ['codigo' => 't.codigo', 'nombre' => 't.nombre', 'titulacion' => 'ti.codigo'];
    }

    protected function unicos(): array
    {
        return [['campos' => ['codigo'], 'campo' => 'codigo', 'mensaje' => 'Ya existe una asignatura con ese código.']];
    }

    protected function dependientes(): array
    {
        return [['tabla' => 'docencia', 'campo' => 'asignatura_id', 'etiqueta' => 'asignación(es) docente en el POD']];
    }

    protected function normalizarFila(array $f): array
    {
        $f['num_docentes'] = (int)$f['num_docentes'];
        return $f;
    }
}
