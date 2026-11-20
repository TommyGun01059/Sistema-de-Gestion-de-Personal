<?php
/** Departamentos del profesorado (censo, E2). */
class DepartamentoControlador extends ControladorCrud
{
    protected function entidad(): string
    {
        return 'el departamento';
    }

    protected function tabla(): string
    {
        return 'departamento';
    }

    protected function campos(): array
    {
        return [
            'codigo' => ['tipo' => 'texto', 'etiqueta' => 'Código', 'requerido' => true, 'max' => 20, 'mayusculas' => true,
                         'patron' => '/^[A-Z0-9_-]+$/u', 'mensaje_patron' => 'El código solo admite letras sin tilde, números, guion y guion bajo.'],
            'nombre' => ['tipo' => 'texto', 'etiqueta' => 'Nombre', 'requerido' => true, 'max' => 150],
        ];
    }

    protected function consulta(): string
    {
        return 'SELECT t.id, t.codigo, t.nombre, (SELECT COUNT(*) FROM docente d WHERE d.departamento_id = t.id) AS num_docentes
                  FROM departamento t';
    }

    protected function filtros(): array
    {
        return ['q' => ['modo' => 'q', 'exprs' => ['t.codigo', 't.nombre']]];
    }

    protected function ordenes(): array
    {
        return ['nombre' => 't.nombre', 'codigo' => 't.codigo', 'docentes' => '(SELECT COUNT(*) FROM docente d WHERE d.departamento_id = t.id)'];
    }

    protected function unicos(): array
    {
        return [['campos' => ['codigo'], 'campo' => 'codigo', 'mensaje' => 'Ya existe un departamento con ese código.']];
    }

    protected function dependientes(): array
    {
        return [['tabla' => 'docente', 'campo' => 'departamento_id', 'etiqueta' => 'docente(s)']];
    }

    protected function normalizarFila(array $f): array
    {
        $f['num_docentes'] = (int)$f['num_docentes'];
        return $f;
    }
}
