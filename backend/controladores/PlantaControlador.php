<?php
/** Plantas de cada edificio. */
class PlantaControlador extends ControladorCrud
{
    protected function entidad(): string
    {
        return 'la planta';
    }

    protected function tabla(): string
    {
        return 'planta';
    }

    protected function campos(): array
    {
        return [
            'edificio_id' => ['tipo' => 'fk', 'etiqueta' => 'Edificio', 'requerido' => true, 'tabla' => 'edificio'],
            'numero' => ['tipo' => 'entero', 'etiqueta' => 'Número de planta', 'requerido' => true, 'min' => -5, 'max' => 30],
            'nombre' => ['tipo' => 'texto', 'etiqueta' => 'Nombre', 'requerido' => true, 'max' => 60],
        ];
    }

    protected function consulta(): string
    {
        return 'SELECT t.id, t.edificio_id, t.numero, t.nombre,
                       e.codigo AS edificio_codigo, e.nombre AS edificio_nombre,
                       e.centro_id, c.codigo AS centro_codigo,
                       (SELECT COUNT(*) FROM despacho d WHERE d.planta_id = t.id) AS num_despachos
                  FROM planta t
                  JOIN edificio e ON e.id = t.edificio_id
                  JOIN centro c ON c.id = e.centro_id';
    }

    protected function filtros(): array
    {
        return [
            'edificio_id' => ['expr' => 't.edificio_id', 'modo' => 'igual'],
            'centro_id' => ['expr' => 'e.centro_id', 'modo' => 'igual'],
            'numero' => ['expr' => 't.numero', 'modo' => 'igual'],
            'nombre' => ['expr' => 't.nombre', 'modo' => 'like'],
        ];
    }

    protected function ordenes(): array
    {
        return ['numero' => 'c.codigo, e.codigo, t.numero', 'nombre' => 't.nombre'];
    }

    protected function unicos(): array
    {
        return [['campos' => ['edificio_id', 'numero'], 'campo' => 'numero', 'mensaje' => 'Ese edificio ya tiene una planta con ese número.']];
    }

    protected function dependientes(): array
    {
        return [['tabla' => 'despacho', 'campo' => 'planta_id', 'etiqueta' => 'despacho(s)']];
    }
}
