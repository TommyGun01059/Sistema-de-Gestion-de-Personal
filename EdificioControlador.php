<?php
/** Edificios de cada centro. */
class EdificioControlador extends ControladorCrud
{
    protected function entidad(): string
    {
        return 'el edificio';
    }

    protected function tabla(): string
    {
        return 'edificio';
    }

    protected function campos(): array
    {
        return [
            'centro_id' => ['tipo' => 'fk', 'etiqueta' => 'Centro', 'requerido' => true, 'tabla' => 'centro'],
            'codigo' => ['tipo' => 'texto', 'etiqueta' => 'Código', 'requerido' => true, 'max' => 20, 'mayusculas' => true,
                         'patron' => '/^[A-Z0-9_-]+$/u', 'mensaje_patron' => 'El código solo admite letras sin tilde, números, guion y guion bajo.'],
            'nombre' => ['tipo' => 'texto', 'etiqueta' => 'Nombre', 'requerido' => true, 'max' => 150],
            'direccion' => ['tipo' => 'texto', 'etiqueta' => 'Dirección', 'max' => 200],
        ];
    }

    protected function consulta(): string
    {
        return 'SELECT t.id, t.centro_id, t.codigo, t.nombre, t.direccion,
                       c.codigo AS centro_codigo, c.nombre AS centro_nombre,
                       (SELECT COUNT(*) FROM planta p WHERE p.edificio_id = t.id) AS num_plantas,
                       (SELECT COUNT(*) FROM despacho d JOIN planta p ON p.id = d.planta_id WHERE p.edificio_id = t.id) AS num_despachos
                  FROM edificio t
                  JOIN centro c ON c.id = t.centro_id';
    }

    protected function filtros(): array
    {
        return [
            'centro_id' => ['expr' => 't.centro_id', 'modo' => 'igual'],
            'codigo' => ['expr' => 't.codigo', 'modo' => 'like'],
            'nombre' => ['expr' => 't.nombre', 'modo' => 'like'],
            'q' => ['modo' => 'q', 'exprs' => ['t.codigo', 't.nombre', 'c.codigo']],
        ];
    }

    protected function ordenes(): array
    {
        return ['centro' => 'c.codigo, t.codigo', 'codigo' => 't.codigo', 'nombre' => 't.nombre'];
    }

    protected function unicos(): array
    {
        return [['campos' => ['centro_id', 'codigo'], 'campo' => 'codigo', 'mensaje' => 'Ya existe un edificio con ese código en el centro.']];
    }

    protected function dependientes(): array
    {
        return [['tabla' => 'planta', 'campo' => 'edificio_id', 'etiqueta' => 'planta(s)']];
    }
}
