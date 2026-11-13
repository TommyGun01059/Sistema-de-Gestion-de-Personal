<?php
/** RF-01: inventario de centros, edificios, plantas y despachos. */
final class InventarioTest extends ApiTestCase
{
    public function testSearchPaginaDespachos(): void
    {
        [$estado, $r] = self::api('despacho', 'SEARCH', ['pagina' => 2, 'tam_pagina' => 10]);
        $this->assertSame(200, $estado);
        $this->assertCount(10, $r['datos']);
        $this->assertSame(2, $r['paginacion']['pagina']);
        $this->assertSame(47, $r['paginacion']['total']);
        $this->assertSame(5, $r['paginacion']['paginas']);
    }

    public function testTamPaginaPorEncimaDelMaximoSeRechaza(): void
    {
        [$e, $r] = self::api('despacho', 'SEARCH', ['tam_pagina' => 1000]);
        $this->assertSame(422, $e);
        $this->assertArrayHasKey('tam_pagina', $r['errores']);
    }

    public function testCicloCompletoDeCentro(): void
    {
        [$e, $r] = self::api('centro', 'ADD', ['codigo' => 'tst', 'nombre' => 'Centro de prueba', 'campus' => 'Ourense']);
        $this->assertSame(201, $e);
        $this->assertSame('ADD_OK', $r['codigo']);
        $this->assertSame('TST', $r['datos']['codigo'], 'El código se guarda en mayúsculas');
        $id = $r['datos']['id'];

        [$e, $r] = self::api('centro', 'EDIT', ['id' => $id, 'nombre' => 'Centro renombrado']);
        $this->assertSame(200, $e);
        $this->assertSame('Centro renombrado', $r['datos']['nombre']);
        $this->assertSame('Ourense', $r['datos']['campus'], 'EDIT parcial conserva el resto');

        [$e, $r] = self::api('centro', 'SEARCH_BY', ['codigo' => 'TST']);
        $this->assertSame(200, $e);
        $this->assertCount(1, $r['datos']);

        [$e, $r] = self::api('centro', 'SHOWCURRENT', ['id' => $id]);
        $this->assertSame('Centro renombrado', $r['datos']['nombre']);

        [$e] = self::api('centro', 'DELETE', ['id' => $id]);
        $this->assertSame(200, $e);
        [$e] = self::api('centro', 'SHOWCURRENT', ['id' => $id]);
        $this->assertSame(404, $e);
    }

    public function testCodigoDuplicadoDevuelve409(): void
    {
        [$e, $r] = self::api('centro', 'ADD', ['codigo' => 'ESEI', 'nombre' => 'Otra', 'campus' => 'Ourense']);
        $this->assertSame(409, $e);
        $this->assertArrayHasKey('codigo', $r['errores']);
    }

    public function testValidacionDevuelve422ConErroresPorCampo(): void
    {
        [$e, $r] = self::api('despacho', 'ADD', [
            'planta_id' => self::unaPlanta()['id'], 'codigo' => '9.99', 'capacidad' => 0, 'tipologia' => 'sala',
        ]);
        $this->assertSame(422, $e);
        $this->assertArrayHasKey('capacidad', $r['errores']);
        $this->assertArrayHasKey('tipologia', $r['errores']);
    }

    public function testReferenciaInexistente(): void
    {
        [$e, $r] = self::api('despacho', 'ADD', ['planta_id' => 999999, 'codigo' => '9.98', 'capacidad' => 1, 'tipologia' => 'individual']);
        $this->assertSame(422, $e);
        $this->assertArrayHasKey('planta_id', $r['errores']);
    }

    public function testNoSeBorraUnCentroConEdificios(): void
    {
        [, $r] = self::api('centro', 'SEARCH_BY', ['codigo' => 'ESEI']);
        [$e, $r] = self::api('centro', 'DELETE', ['id' => $r['datos'][0]['id']]);
        $this->assertSame(409, $e);
        $this->assertSame('TIENE_DEPENDENCIAS', $r['codigo']);
    }

    public function testFiltroDeOcupacionLibre(): void
    {
        [$e, $r] = self::api('despacho', 'SEARCH_BY', ['ocupacion' => 'libre', 'tam_pagina' => 100]);
        $this->assertSame(200, $e);
        $this->assertNotEmpty($r['datos']);
        foreach ($r['datos'] as $d) {
            $this->assertSame(0, (int)$d['puestos_ocupados']);
        }
    }

    public function testResumenDelInventario(): void
    {
        [$e, $r] = self::api('inventario', 'RESUMEN');
        $this->assertSame(200, $e);
        $this->assertSame(3, (int)$r['datos']['centros']);
        $d = $r['datos'];
        $this->assertSame(119, (int)$d['capacidad_total']);
        $this->assertSame((int)$d['capacidad_total'], (int)$d['puestos_ocupados'] + (int)$d['puestos_reservados'] + (int)$d['puestos_libres']);
    }
}
