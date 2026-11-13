<?php
/**
 * Operaciones propias del inventario que no son CRUD:
 *   RESUMEN    cifras globales para la pantalla de inicio
 *   CATALOGOS  listas configurables (tipologías, tipos de ocupante…) para los formularios
 */
class InventarioControlador extends Controlador
{
    public function acciones(): array
    {
        return ['RESUMEN', 'CATALOGOS'];
    }

    protected function accionResumen(array $p): array
    {
        $uno = function (string $sql) {
            return (int)$this->bd->query($sql)->fetchColumn();
        };
        $capacidad = $uno('SELECT COALESCE(SUM(capacidad), 0) FROM despacho');
        $ocupados = $uno("SELECT COUNT(*) FROM puesto WHERE estado = 'ocupado'");
        $reservados = $uno("SELECT COUNT(*) FROM puesto WHERE estado = 'reservado'");

        $porTipologia = [];
        $etiquetas = $this->config['inventario']['tipologias'] ?? [];
        foreach ($this->bd->query('SELECT tipologia, COUNT(*) AS despachos, SUM(capacidad) AS capacidad FROM despacho GROUP BY tipologia ORDER BY tipologia') as $f) {
            $porTipologia[] = [
                'tipologia' => $f['tipologia'],
                'etiqueta' => $etiquetas[$f['tipologia']] ?? $f['tipologia'],
                'despachos' => (int)$f['despachos'],
                'capacidad' => (int)$f['capacidad'],
            ];
        }

        $porCentro = [];
        $sql = "SELECT c.id, c.codigo, c.nombre,
                       COUNT(DISTINCT d.id) AS despachos,
                       COALESCE(SUM(CASE WHEN pu.estado = 'ocupado' THEN 1 ELSE 0 END), 0) AS ocupados,
                       COUNT(pu.id) AS puestos
                  FROM centro c
                  LEFT JOIN edificio e ON e.centro_id = c.id
                  LEFT JOIN planta p ON p.edificio_id = e.id
                  LEFT JOIN despacho d ON d.planta_id = p.id
                  LEFT JOIN puesto pu ON pu.despacho_id = d.id
              GROUP BY c.id, c.codigo, c.nombre
              ORDER BY c.codigo";
        foreach ($this->bd->query($sql) as $f) {
            $porCentro[] = [
                'id' => (int)$f['id'], 'codigo' => $f['codigo'], 'nombre' => $f['nombre'],
                'despachos' => (int)$f['despachos'], 'puestos' => (int)$f['puestos'], 'ocupados' => (int)$f['ocupados'],
            ];
        }

        return $this->ok([
            'centros' => $uno('SELECT COUNT(*) FROM centro'),
            'edificios' => $uno('SELECT COUNT(*) FROM edificio'),
            'plantas' => $uno('SELECT COUNT(*) FROM planta'),
            'despachos' => $uno('SELECT COUNT(*) FROM despacho'),
            'capacidad_total' => $capacidad,
            'puestos_ocupados' => $ocupados,
            'puestos_reservados' => $reservados,
            'puestos_libres' => max(0, $capacidad - $ocupados - $reservados),
            'porcentaje_ocupacion' => $capacidad > 0 ? round(100 * $ocupados / $capacidad, 1) : 0.0,
            'por_tipologia' => $porTipologia,
            'por_centro' => $porCentro,
        ], 200, 'RESUMEN_OK');
    }

    protected function accionCatalogos(array $p): array
    {
        $inv = $this->config['inventario'] ?? [];
        $lista = function (array $mapa) {
            $r = [];
            foreach ($mapa as $valor => $etiqueta) {
                $r[] = ['valor' => (string)$valor, 'etiqueta' => $etiqueta];
            }
            return $r;
        };
        return $this->ok([
            'tipologias' => $lista($inv['tipologias'] ?? []),
            'tipos_ocupante' => $lista($inv['tipos_ocupante'] ?? []),
            'estados_puesto' => $lista(PuestoControlador::ESTADOS),
            'capacidad_maxima' => (int)($inv['capacidad_maxima'] ?? 12),
            'tam_pagina' => (int)($this->config['paginacion']['tam_defecto'] ?? 10),
            'tam_pagina_maximo' => (int)($this->config['paginacion']['tam_maximo'] ?? 100),
        ], 200, 'CATALOGOS_OK');
    }
}
