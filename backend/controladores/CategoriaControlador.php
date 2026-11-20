<?php
/** Categorías o figuras del profesorado (censo, E2). */
class CategoriaControlador extends ControladorCrud
{
    protected function entidad(): string
    {
        return 'la categoría';
    }

    protected function tabla(): string
    {
        return 'categoria';
    }

    protected function campos(): array
    {
        return [
            'codigo' => ['tipo' => 'texto', 'etiqueta' => 'Código', 'requerido' => true, 'max' => 20, 'mayusculas' => true,
                         'patron' => '/^[A-Z0-9_-]+$/u', 'mensaje_patron' => 'El código solo admite letras sin tilde, números, guion y guion bajo.'],
            'nombre' => ['tipo' => 'texto', 'etiqueta' => 'Nombre', 'requerido' => true, 'max' => 120],
        ];
    }

    protected function consulta(): string
    {
        return 'SELECT t.id, t.codigo, t.nombre, (SELECT COUNT(*) FROM docente d WHERE d.categoria_id = t.id) AS num_docentes
                  FROM categoria t';
    }

    protected function filtros(): array
    {
        return ['q' => ['modo' => 'q', 'exprs' => ['t.codigo', 't.nombre']]];
    }

    protected function ordenes(): array
    {
        return ['nombre' => 't.nombre', 'codigo' => 't.codigo', 'docentes' => '(SELECT COUNT(*) FROM docente d WHERE d.categoria_id = t.id)'];
    }

    protected function unicos(): array
    {
        return [['campos' => ['codigo'], 'campo' => 'codigo', 'mensaje' => 'Ya existe una categoría con ese código.']];
    }

    protected function dependientes(): array
    {
        return [['tabla' => 'docente', 'campo' => 'categoria_id', 'etiqueta' => 'docente(s)']];
    }

    protected function normalizarFila(array $f): array
    {
        $f['num_docentes'] = (int)$f['num_docentes'];
        return $f;
    }
}
