<?php
/**
 * Informe de ocupación actual de despachos (RF-05).
 *
 *   RESUMEN     totales por clase de ocupación, por centro (con docentes con POD
 *               adscritos por mayoría, sin despacho y balance) y por edificio
 *   DESPACHOS   despachos con el reparto de sus puestos (paginado)
 *   PUESTOS     detalle por puesto y ocupante (paginado)
 *   DESAJUSTES  incidencias (paginado; filtro tipo)
 *   VINCULAR    (POST) vincula con el censo los ocupantes cuyo nombre o identificador coincide
 *
 * Filtros comunes: curso_academico, centro_id, edificio_id, titulacion_id
 * (mayoritaria del ocupante), estado (del despacho: libre/parcial/completo),
 * clase (docente_pod, investigador, sin_pod, reservado, libre), desajustes=si, q.
 */
class OcupacionControlador extends Controlador
{
    public function acciones(): array
    {
        return ['RESUMEN', 'DESPACHOS', 'PUESTOS', 'DESAJUSTES', 'VINCULAR'];
    }

    private function servicio(array $p): Ocupacion
    {
        return new Ocupacion($this->bd, $this->config, Censo::cursoDe($p, $this->bd, $this->config));
    }

    protected function accionResumen(array $p): array
    {
        $r = $this->servicio($p)->resumen(Ocupacion::validarFiltros($p));
        $r['clases'] = Ocupacion::CLASES;
        $r['tipos_desajuste'] = Ocupacion::DESAJUSTES;
        return $this->ok($r, 200, 'RESUMEN_OK');
    }

    protected function accionPuestos(array $p): array
    {
        $lista = $this->servicio($p)->puestosFiltrados(Ocupacion::validarFiltros($p));
        $i = 0;
        foreach ($lista as &$x) {
            $x['_orden'] = $i++;
        }
        unset($x);
        $r = $this->paginarLista($lista, $p, [
            'ubicacion' => function ($x) { return $x['_orden']; },
            'ocupante' => function ($x) { return (string)$x['ocupante']; },
            'clase' => function ($x) { return array_search($x['clase'], array_keys(Ocupacion::CLASES), true); },
            'horas' => function ($x) { return $x['horas']; },
        ], 'PUESTOS_OK');
        foreach ($r['cuerpo']['datos'] as &$x) {
            unset($x['_orden']);
        }
        return $r;
    }

    protected function accionDespachos(array $p): array
    {
        $porDespacho = [];
        foreach ($this->servicio($p)->puestosFiltrados(Ocupacion::validarFiltros($p)) as $x) {
            $k = $x['despacho_id'];
            if (!isset($porDespacho[$k])) {
                $porDespacho[$k] = [
                    'id' => $k, 'codigo' => $x['despacho_codigo'], 'capacidad' => $x['capacidad'], 'tipologia' => $x['tipologia'],
                    'estado' => $x['estado_despacho'], 'planta_numero' => $x['planta_numero'],
                    'edificio_id' => $x['edificio_id'], 'edificio_codigo' => $x['edificio_codigo'],
                    'centro_id' => $x['centro_id'], 'centro_codigo' => $x['centro_codigo'],
                    'puestos' => 0, 'docente_pod' => 0, 'investigador' => 0, 'sin_pod' => 0, 'reservado' => 0, 'libre' => 0,
                    'desajustes' => 0, 'ocupantes' => [], '_orden' => count($porDespacho),
                ];
            }
            $d = &$porDespacho[$k];
            $d['puestos']++;
            $d[$x['clase']]++;
            $d['desajustes'] += count($x['desajustes']);
            if ($x['ocupante'] !== null && $x['estado'] !== 'libre') {
                $d['ocupantes'][] = ['numero' => $x['numero'], 'nombre' => $x['ocupante'], 'clase' => $x['clase'], 'desajustes' => $x['desajustes']];
            }
            unset($d);
        }
        $r = $this->paginarLista(array_values($porDespacho), $p, [
            'ubicacion' => function ($d) { return $d['_orden']; },
            'libres' => function ($d) { return $d['libre']; },
            'desajustes' => function ($d) { return $d['desajustes']; },
        ], 'DESPACHOS_OK');
        foreach ($r['cuerpo']['datos'] as &$d) {
            unset($d['_orden']);
        }
        return $r;
    }

    protected function accionDesajustes(array $p): array
    {
        $tipo = (string)($p['tipo'] ?? '');
        if ($tipo !== '' && !isset(Ocupacion::DESAJUSTES[$tipo])) {
            throw new ErrorApi(422, 'VALIDACION', 'Filtro no válido.', ['tipo' => 'Use ' . implode(', ', array_keys(Ocupacion::DESAJUSTES)) . '.']);
        }
        $lista = $this->servicio($p)->desajustes(Ocupacion::validarFiltros($p), $tipo);
        foreach ($lista as $i => &$x) {
            $x['_orden'] = $i;
        }
        unset($x);
        $r = $this->paginarLista($lista, $p, [
            'ubicacion' => function ($x) { return $x['_orden']; },
            'tipo' => function ($x) { return $x['tipo']; },
        ], 'DESAJUSTES_OK');
        foreach ($r['cuerpo']['datos'] as &$x) {
            unset($x['_orden']);
        }
        return $r;
    }

    protected function accionVincular(array $p): array
    {
        $this->bd->beginTransaction();
        try {
            $r = Ocupacion::vincular($this->bd);
            $this->bd->commit();
        } catch (Throwable $e) {
            $this->bd->rollBack();
            throw $e;
        }
        return $this->ok($r, 200, 'VINCULAR_OK');
    }
}
