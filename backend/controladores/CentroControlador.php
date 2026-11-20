<?php
/** Centros (ESEI, facultades…). */
class CentroControlador extends ControladorCrud
{
    protected function entidad(): string
    {
        return 'el centro';
    }

    protected function tabla(): string
    {
        return 'centro';
    }

    protected function campos(): array
    {
        return [
            'codigo' => ['tipo' => 'texto', 'etiqueta' => 'Código', 'requerido' => true, 'max' => 20, 'mayusculas' => true,
                         'patron' => '/^[A-Z0-9_-]+$/u', 'mensaje_patron' => 'El código solo admite letras sin tilde, números, guion y guion bajo.'],
            'nombre' => ['tipo' => 'texto', 'etiqueta' => 'Nombre', 'requerido' => true, 'max' => 150],
            'campus' => ['tipo' => 'texto', 'etiqueta' => 'Campus', 'requerido' => true, 'max' => 80],
            'direccion' => ['tipo' => 'texto', 'etiqueta' => 'Dirección', 'max' => 200],
        ];
    }

    protected function consulta(): string
    {
        return 'SELECT t.id, t.codigo, t.nombre, t.campus, t.direccion,
                       (SELECT COUNT(*) FROM edificio e WHERE e.centro_id = t.id) AS num_edificios,
                       (SELECT COUNT(*) FROM despacho d JOIN planta p ON p.id = d.planta_id JOIN edificio e ON e.id = p.edificio_id
                         WHERE e.centro_id = t.id) AS num_despachos
                  FROM centro t';
    }

    protected function filtros(): array
    {
        return [
            'codigo' => ['expr' => 't.codigo', 'modo' => 'like'],
            'nombre' => ['expr' => 't.nombre', 'modo' => 'like'],
            'campus' => ['expr' => 't.campus', 'modo' => 'like'],
            'q'      => ['modo' => 'q', 'exprs' => ['t.codigo', 't.nombre', 't.campus']],
        ];
    }

    protected function ordenes(): array
    {
        return ['codigo' => 't.codigo', 'nombre' => 't.nombre', 'campus' => 't.campus'];
    }

    protected function unicos(): array
    {
        return [['campos' => ['codigo'], 'campo' => 'codigo', 'mensaje' => 'Ya existe un centro con ese código.']];
    }

    protected function dependientes(): array
    {
        return [
            ['tabla' => 'edificio', 'campo' => 'centro_id', 'etiqueta' => 'edificio(s)'],
            ['tabla' => 'titulacion', 'campo' => 'centro_id', 'etiqueta' => 'titulación(es)'],
        ];
    }
}
