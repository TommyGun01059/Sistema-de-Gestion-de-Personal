<?php
/** Titulaciones (grados y másteres) y el centro que las imparte (censo, E2). */
class TitulacionControlador extends ControladorCrud
{
    protected function entidad(): string
    {
        return 'la titulación';
    }

    protected function tabla(): string
    {
        return 'titulacion';
    }

    protected function campos(): array
    {
        return [
            'codigo' => ['tipo' => 'texto', 'etiqueta' => 'Código', 'requerido' => true, 'max' => 20, 'mayusculas' => true,
                         'patron' => '/^[A-Z0-9_.-]+$/u', 'mensaje_patron' => 'El código solo admite letras sin tilde, números, punto, guion y guion bajo.'],
            'nombre' => ['tipo' => 'texto', 'etiqueta' => 'Nombre', 'requerido' => true, 'max' => 200],
            'centro_id' => ['tipo' => 'fk', 'etiqueta' => 'Centro', 'tabla' => 'centro'],
        ];
    }

    protected function consulta(): string
    {
        return 'SELECT t.id, t.codigo, t.nombre, t.centro_id, c.codigo AS centro_codigo, c.nombre AS centro_nombre,
                       (SELECT COUNT(*) FROM asignatura a WHERE a.titulacion_id = t.id) AS num_asignaturas
                  FROM titulacion t LEFT JOIN centro c ON c.id = t.centro_id';
    }

    protected function filtros(): array
    {
        return [
            'centro_id' => ['expr' => 't.centro_id', 'modo' => 'igual'],
            'q'         => ['modo' => 'q', 'exprs' => ['t.codigo', 't.nombre']],
        ];
    }

    protected function ordenes(): array
    {
        return ['codigo' => 't.codigo', 'nombre' => 't.nombre', 'centro' => 'c.codigo'];
    }

    protected function unicos(): array
    {
        return [['campos' => ['codigo'], 'campo' => 'codigo', 'mensaje' => 'Ya existe una titulación con ese código.']];
    }

    protected function dependientes(): array
    {
        return [['tabla' => 'asignatura', 'campo' => 'titulacion_id', 'etiqueta' => 'asignatura(s)']];
    }

    protected function normalizarFila(array $f): array
    {
        $f['num_asignaturas'] = (int)$f['num_asignaturas'];
        $f['centro_id'] = $f['centro_id'] === null ? null : (int)$f['centro_id'];
        return $f;
    }
}
