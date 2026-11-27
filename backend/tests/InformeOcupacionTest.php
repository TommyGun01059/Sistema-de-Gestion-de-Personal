<?php
/**
 * E3: mayoría docente por la API, informe de ocupación (RF-05) y vínculo
 * puesto–docente. Comprueba que los totales cuadran con el detalle para
 * varias combinaciones de filtros (tolerancia cero).
 */
final class InformeOcupacionTest extends ApiTestCase
{
    private static function todas(string $controlador, string $accion, array $p = []): array
    {
        $l = [];
        for ($n = 1; ; $n++) {
            [$e, $r] = self::api($controlador, $accion, $p + ['pagina' => $n, 'tam_pagina' => 100]);
            if ($e !== 200) {
                throw new RuntimeException(json_encode($r));
            }
            $l = array_merge($l, $r['datos']);
            if ($r['paginacion']['pagina'] >= $r['paginacion']['paginas']) {
                return $l;
            }
        }
    }

    /** @return array<string, array> */
    public function filtros(): array
    {
        return [
            'sin filtros' => [[]],
            'centro 1' => [['centro_id' => 1]],
            'centro 2' => [['centro_id' => 2]],
            'edificio 1' => [['edificio_id' => 1]],
            'titulación 1' => [['titulacion_id' => 1]],
            'despachos parciales' => [['estado' => 'parcial']],
            'despachos completos' => [['estado' => 'completo']],
            'solo docentes con POD' => [['clase' => 'docente_pod']],
            'con desajustes' => [['desajustes' => 'si']],
            'búsqueda' => [['q' => 'docente']],
            'centro + clase libre' => [['centro_id' => 1, 'clase' => 'libre']],
        ];
    }

    /** @dataProvider filtros */
    public function testElResumenCuadraConElDetalle(array $f): void
    {
        [$e, $r] = self::api('ocupacion', 'RESUMEN', $f);
        $this->assertSame(200, $e, json_encode($r));
        $res = $r['datos'];
        $t = $res['totales'];
        $puestos = self::todas('ocupacion', 'PUESTOS', $f);
        $this->assertSame($t['puestos'], count($puestos));
        $clases = ['docente_pod', 'investigador', 'sin_pod', 'reservado', 'libre'];
        $suma = 0;
        foreach ($clases as $c) {
            $n = count(array_filter($puestos, function ($x) use ($c) { return $x['clase'] === $c; }));
            $this->assertSame($n, $t[$c], "clase {$c}");
            $suma += $t[$c];
        }
        $this->assertSame($t['puestos'], $suma, 'las clases suman el total de puestos');
        $this->assertSame(count(array_unique(array_column($puestos, 'despacho_id'))), $t['despachos']);
        // Por centro y por edificio suman los totales
        foreach (array_merge(['puestos', 'despachos', 'con_desajuste', 'ocupados'], $clases) as $k) {
            $this->assertSame($t[$k], array_sum(array_column($res['por_centro'], $k)), "por_centro.{$k}");
            $this->assertSame($t[$k], array_sum(array_column($res['por_edificio'], $k)), "por_edificio.{$k}");
        }
        // Lista de despachos: mismas cifras
        $despachos = self::todas('ocupacion', 'DESPACHOS', $f);
        $this->assertCount($t['despachos'], $despachos);
        $this->assertSame($t['puestos'], array_sum(array_column($despachos, 'puestos')));
        // Desajustes: el recuento del resumen es la longitud de la lista
        $des = self::todas('ocupacion', 'DESAJUSTES', $f);
        $this->assertSame(array_sum($res['desajustes']), count($des));
        $this->assertSame($t['docentes_sin_despacho'], $res['desajustes']['sin_despacho']);
    }

    public function testFiltrosNoValidos(): void
    {
        foreach ([['estado' => 'medio'], ['clase' => 'x'], ['centro_id' => 'a']] as $f) {
            [$e, $r] = self::api('ocupacion', 'RESUMEN', $f);
            $this->assertSame(422, $e);
            $this->assertSame('VALIDACION', $r['codigo']);
        }
        [$e] = self::api('ocupacion', 'DESAJUSTES', ['tipo' => 'raro']);
        $this->assertSame(422, $e);
        [$e] = self::api('ocupacion', 'VINCULAR', [], true, 'GET');
        $this->assertSame(405, $e);
    }

    public function testDatosDemoMuestranTodasLasClasesYDesajustes(): void
    {
        $r = self::api('ocupacion', 'RESUMEN')[1]['datos'];
        foreach (['docente_pod', 'investigador', 'reservado', 'libre'] as $c) {
            $this->assertGreaterThan(0, $r['totales'][$c], $c);
        }
        foreach (['no_vinculado', 'otro_centro', 'varios_puestos', 'sin_despacho'] as $k) {
            $this->assertGreaterThan(0, $r['desajustes'][$k], $k);
        }
    }

    public function testMayoriaPorLaApiYPoblacionPorCentro(): void
    {
        $lista = self::todas('mayoria', 'SEARCH');
        $this->assertNotEmpty($lista);
        [, $cen] = self::api('mayoria', 'CENTROS');
        $c = $cen['datos'];
        $this->assertSame(count($lista), $c['docentes_con_pod']);
        $this->assertSame($c['docentes_con_pod'], array_sum(array_column($c['centros'], 'docentes_adscritos')) + $c['docentes_sin_centro']);
        foreach ($c['centros'] as $centro) {
            $this->assertSame($centro['puestos'] - $centro['docentes_adscritos'], $centro['balance']);
            $this->assertSame($centro['docentes_adscritos'], array_sum(array_column($centro['por_categoria'], 'docentes')));
        }
        // Las horas de la mayoría coinciden con las del censo (al céntimo)
        $censo = [];
        foreach (self::todas('docente', 'SEARCH_BY', ['con_pod' => 'si']) as $d) {
            $censo[$d['id']] = (int)round($d['horas'] * 100);
        }
        foreach ($lista as $d) {
            $this->assertSame($censo[$d['id']], (int)round($d['horas'] * 100), "horas de {$d['identificador']}");
        }
        // Filtros
        $empates = self::todas('mayoria', 'SEARCH_BY', ['empate' => 'si']);
        $this->assertNotEmpty($empates);
        foreach ($empates as $d) {
            $this->assertTrue($d['empate_titulacion'] || $d['empate_centro']);
        }
        [$e, $r] = self::api('mayoria', 'SHOWCURRENT', ['id' => $empates[0]['id']]);
        $this->assertSame(200, $e);
        $this->assertNotNull($r['datos']['mayoria']);
        $this->assertContains('codigo', array_column($r['datos']['reglas']['desempate_titulacion'], 'regla'));
        [$e] = self::api('mayoria', 'SEARCH_BY', ['centro_id' => 'x']);
        $this->assertSame(422, $e);
    }

    public function testVinculoDelPuestoConElCenso(): void
    {
        $despacho = self::nuevoDespacho(2);
        [, $o] = self::api('despacho', 'OCUPACION', ['id' => $despacho]);
        $p = $o['datos']['puestos'][0]['id'];
        $docente = self::todas('mayoria', 'SEARCH')[0];

        // Con docente: el nombre y el tipo se toman del censo
        [$e, $r] = self::api('puesto', 'EDIT', ['id' => $p, 'estado' => 'ocupado', 'docente_id' => $docente['id']]);
        $this->assertSame(200, $e, json_encode($r));
        $this->assertSame($docente['nombre'], $r['datos']['ocupante']);
        $this->assertSame('docente', $r['datos']['tipo_ocupante']);
        $this->assertSame($docente['identificador'], $r['datos']['docente_identificador']);
        [, $o] = self::api('despacho', 'OCUPACION', ['id' => $despacho]);
        $this->assertSame('docente_pod', $o['datos']['puestos'][0]['clase']);

        // Cambiar el texto del ocupante sin docente_id rompe el vínculo
        [, $r] = self::api('puesto', 'EDIT', ['id' => $p, 'ocupante' => 'Persona externa']);
        $this->assertNull($r['datos']['docente_id']);
        [, $o] = self::api('despacho', 'OCUPACION', ['id' => $despacho]);
        $this->assertContains('no_vinculado', $o['datos']['puestos'][0]['desajustes']);

        // VINCULAR no vincula textos que no coinciden; sí los que coinciden con el censo
        self::api('puesto', 'EDIT', ['id' => $p, 'ocupante' => mb_strtoupper($docente['nombre']), 'tipo_ocupante' => 'docente']);
        [$e, $v] = self::api('ocupacion', 'VINCULAR');
        $this->assertSame(200, $e);
        $this->assertGreaterThanOrEqual(1, $v['datos']['vinculados']);
        [, $o] = self::api('despacho', 'OCUPACION', ['id' => $despacho]);
        $this->assertSame((int)$docente['id'], $o['datos']['puestos'][0]['docente_id']);

        // Docente inexistente
        [$e, $r] = self::api('puesto', 'EDIT', ['id' => $p, 'docente_id' => 999999]);
        $this->assertSame(422, $e);
        $this->assertArrayHasKey('docente_id', $r['errores']);

        // Liberar quita el vínculo
        [, $r] = self::api('puesto', 'EDIT', ['id' => $p, 'estado' => 'libre']);
        $this->assertNull($r['datos']['docente_id']);
        $this->assertNull($r['datos']['ocupante']);

        // Deja el inventario como estaba (otras pruebas cuentan despachos)
        $this->assertSame(200, self::api('despacho', 'DELETE', ['id' => $despacho])[0]);
    }

    public function testFichaDelDocenteIncluyeMayoriaYPuestos(): void
    {
        $d = self::todas('mayoria', 'SEARCH')[0];
        [, $r] = self::api('docente', 'SHOWCURRENT', ['id' => $d['id']]);
        $this->assertSame($d['titulacion_codigo'], $r['datos']['mayoria']['titulacion_codigo']);
        $this->assertArrayHasKey('puestos', $r['datos']);
    }
}
