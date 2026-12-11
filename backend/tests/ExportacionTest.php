<?php
/**
 * E5 por la API sobre los datos demo: tablas resumen, comparador, docentes
 * comparados, exportación CSV/PDF, validaciones y que nada de esto cambia datos.
 */
final class ExportacionTest extends ApiTestCase
{
    /** @var int[] */
    private static $ids = [];

    public static function setUpBeforeClass(): void
    {
        foreach ([['politica' => 'titulacion', 'nombre' => 'E5 titulación'], ['politica' => 'departamento', 'nombre' => 'E5 departamento'],
                  ['politica' => 'titulacion', 'departamentos_aparte' => 'MATEMATICAS', 'mantener' => 'no', 'nombre' => 'E5 mates aparte']] as $p) {
            [$e, $r] = self::api('asignacion', 'CALCULAR', $p);
            if ($e !== 201) {
                throw new RuntimeException(json_encode($r));
            }
            self::$ids[] = $r['datos']['id'];
        }
    }

    public static function tearDownAfterClass(): void
    {
        $c = podspace_config()['bd'];
        $bd = new PDO("mysql:host={$c['host']};dbname={$c['nombre']};charset=utf8mb4", $c['usuario'], $c['clave']);
        $bd->exec('DELETE FROM escenario');
    }

    /** GET que devuelve el cuerpo tal cual (para los ficheros). @return array{0:int,1:array,2:string} */
    private static function bruto(array $params, $token = true): array
    {
        $cab = [];
        if ($token === true) {
            $cab[] = 'Authorization: Bearer ' . self::token();
        }
        $url = self::$base . '?' . http_build_query(['controlador' => 'escenario', 'action' => 'EXPORTAR'] + $params);
        $cuerpo = file_get_contents($url, false, stream_context_create(['http' => ['method' => 'GET', 'ignore_errors' => true, 'timeout' => 20,
                                                                                    'header' => implode("\r\n", $cab)]]));
        preg_match('#HTTP/\S+ (\d{3})#', $http_response_header[0], $m);
        $h = [];
        foreach (array_slice($http_response_header, 1) as $l) {
            [$k, $v] = array_map('trim', explode(':', $l, 2)) + [1 => ''];
            $h[strtolower($k)] = $v;
        }
        return [(int)$m[1], $h, (string)$cuerpo];
    }

    private static function todas(string $a, array $p): array
    {
        $l = [];
        for ($n = 1; ; $n++) {
            [$e, $r] = self::api('escenario', $a, $p + ['pagina' => $n, 'tam_pagina' => 100]);
            if ($e !== 200) {
                throw new RuntimeException(json_encode($r));
            }
            $l = array_merge($l, $r['datos']);
            if ($r['paginacion']['pagina'] >= $r['paginacion']['paginas']) {
                return $l;
            }
        }
    }

    public function testVersionDeLaEntrega(): void
    {
        [$e, $r] = self::api('sistema', 'PING', [], false);
        $this->assertSame(200, $e);
        $this->assertSame('E5', $r['datos']['entrega']);
        $this->assertSame('5.0.0', $r['datos']['version']);
        $this->assertSame(4, $r['datos']['esquema'], 'La E5 no cambia el esquema de la BD');
    }

    public function testTablasCuadranConElResultadoDelEscenario(): void
    {
        $id = self::$ids[0];
        [$e, $r] = self::api('escenario', 'TABLAS', ['id' => $id]);
        $this->assertSame(200, $e);
        $this->assertSame('TABLAS_OK', $r['codigo']);
        $t = $r['datos'];
        [, $sc] = self::api('escenario', 'SHOWCURRENT', ['id' => $id]);
        $tot = $sc['datos']['resumen']['totales'];
        $despachos = self::todas('DESPACHOS', ['id' => $id]);

        $this->assertSame($tot['puestos_bolsa'], $t['total']['puestos_disponibles']);
        $this->assertSame($tot['asignados'], $t['total']['asignados']);
        $this->assertSame($tot['alcance'] - $tot['excluidos'] - $tot['sin_centro'], $t['total']['demanda']);
        $this->assertSame(count($despachos), $t['total']['despachos_total']);
        $this->assertSame(count(array_filter($despachos, function ($d) {
            return $d['asignados'] > 0;
        })), $t['total']['despachos_usados']);
        foreach ($t['por_centro'] as $c) {
            $this->assertLessThanOrEqual($c['despachos_disponibles'], $c['despachos_necesarios'], $c['codigo']);
            $this->assertSame(max(0, $c['demanda'] - $c['puestos_disponibles']), $c['deficit_puestos'], $c['codigo']);
            $this->assertSame($c['despachos_disponibles'] - $c['despachos_necesarios'], $c['despachos_sobrantes'], $c['codigo']);
            $this->assertSame($c['despachos_disponibles'], $c['despachos_usados'] + $c['despachos_vacios'], $c['codigo']);
            if ($c['deficit_puestos'] > 0) {
                $this->assertSame($c['despachos_disponibles'], $c['despachos_necesarios'], 'Con déficit hacen falta todos: ' . $c['codigo']);
            }
        }
        $this->assertGreaterThan(0, $t['total']['deficit_puestos'], 'Los datos demo tienen escasez en FCED y FCIEN');
        $this->assertSame(array_sum(array_column($t['por_edificio'], 'despachos')), $t['total']['despachos_total']);
    }

    public function testCompararDiferenciasYDocentes(): void
    {
        [$e, $r] = self::api('escenario', 'COMPARAR', ['ids' => implode(',', self::$ids)]);
        $this->assertSame(200, $e);
        $c = $r['datos'];
        $this->assertSame(self::$ids, array_column($c['escenarios'], 'id'), 'Se respeta el orden pedido: el primero es la base');
        $this->assertSame([], $c['avisos']);
        foreach ($c['indicadores'] as $x) {
            $this->assertNull($x['diferencias'][0]);
            foreach ($x['valores'] as $i => $v) {
                if ($i > 0) {
                    $this->assertSame($v - $x['valores'][0], $x['diferencias'][$i], $x['clave']);
                }
            }
        }
        foreach (self::$ids as $i => $id) {
            [, $sc] = self::api('escenario', 'SHOWCURRENT', ['id' => $id]);
            $ind = array_column($c['indicadores'], null, 'clave');
            $this->assertSame($sc['datos']['resumen']['totales']['asignados'], $ind['asignados']['valores'][$i]);
            $this->assertSame($sc['datos']['resumen']['totales']['sin_plaza'], $ind['sin_plaza']['valores'][$i]);
        }
        $this->assertSame('TOTAL', end($c['por_centro'])['codigo']);

        $distintos = self::todas('COMPARAR_DOCENTES', ['ids' => implode(',', self::$ids)]);
        $todos = self::todas('COMPARAR_DOCENTES', ['ids' => implode(',', self::$ids), 'solo_distintos' => 'no']);
        $this->assertCount($c['docentes']['distintos'], $distintos);
        $this->assertCount($c['docentes']['total'], $todos);
        $this->assertGreaterThan(0, count($distintos));
        foreach ($distintos as $d) {
            $this->assertTrue($d['distinto']);
            $this->assertCount(3, $d['valores']);
        }
        [, $r] = self::api('escenario', 'COMPARAR_DOCENTES', ['ids' => implode(',', self::$ids), 'q' => $distintos[0]['identificador']]);
        $this->assertSame([$distintos[0]['docente_id']], array_column($r['datos'], 'docente_id'));
        [, $r] = self::api('escenario', 'COMPARAR_DOCENTES', ['ids' => implode(',', self::$ids), 'tam_pagina' => 5, 'pagina' => 2, 'orden' => 'nombre']);
        $this->assertCount(5, $r['datos']);
        $this->assertSame(2, $r['paginacion']['pagina']);
    }

    public function testCompararConElMismoEscenarioRepetidoNoBasta(): void
    {
        [$e, $r] = self::api('escenario', 'COMPARAR', ['ids' => self::$ids[0] . ',' . self::$ids[0]]);
        $this->assertSame(422, $e, 'Repetir el mismo id cuenta como uno solo');
        $this->assertArrayHasKey('ids', $r['errores']);
    }

    /** @return array<string, array> */
    public function idsNoValidos(): array
    {
        return ['vacío' => [''], 'uno' => ['1'], 'cinco' => ['1,2,3,4,5'], 'texto' => ['1,a'], 'cero' => ['0,1'], 'negativo' => ['-1,2']];
    }

    /** @dataProvider idsNoValidos */
    public function testValidacionDeIds(string $ids): void
    {
        [$e, $r] = self::api('escenario', 'COMPARAR', ['ids' => $ids]);
        $this->assertSame(422, $e, $ids);
        $this->assertSame('VALIDACION', $r['codigo']);
    }

    public function testErroresDeExportacionLleganEnJson(): void
    {
        [$e, $r] = self::api('escenario', 'COMPARAR', ['ids' => self::$ids[0] . ',999999']);
        $this->assertSame(404, $e);
        [$e, $h, $b] = self::bruto(['id' => self::$ids[0], 'formato' => 'xls']);
        $this->assertSame(422, $e);
        $this->assertStringStartsWith('application/json', $h['content-type']);
        $this->assertSame('csv o pdf', substr(json_decode($b, true)['errores']['formato'], 4, 9));
        [$e, $h] = self::bruto(['id' => 999999, 'formato' => 'csv']);
        $this->assertSame(404, $e);
        [$e] = self::bruto(['id' => self::$ids[0], 'formato' => 'csv'], false);
        $this->assertSame(401, $e, 'Exportar también exige sesión');
    }

    public function testExportarEscenarioEnCsv(): void
    {
        $id = self::$ids[0];
        [$e, $h, $b] = self::bruto(['id' => $id, 'formato' => 'csv']);
        $this->assertSame(200, $e);
        $this->assertStringStartsWith('text/csv', $h['content-type']);
        $this->assertSame('attachment; filename="escenario_' . $id . '.csv"', $h['content-disposition']);
        $this->assertSame((string)strlen($b), $h['content-length']);
        $this->assertStringStartsWith("\u{FEFF}PODSpace · Escenario de asignación\r\n", $b);
        $lineas = explode("\r\n", $b);
        $this->assertContains('Despachos necesarios frente a disponibles por centro', $lineas);
        $this->assertContains('Resumen por edificio', $lineas);
        $i = array_search('Asignación por docente', $lineas, true);
        [, $sc] = self::api('escenario', 'SHOWCURRENT', ['id' => $id]);
        $filas = array_filter(array_slice($lineas, $i + 2), 'strlen');
        $this->assertCount($sc['datos']['resumen']['totales']['alcance'], $filas, 'Una fila por docente del alcance');
        foreach ($lineas as $l) {
            if ($l !== '' && strpos($l, 'PODSpace') === false) {
                $this->assertDoesNotMatchRegularExpression('/(^|;)[=@]/', $l, 'Ningún campo empieza por = o @');
            }
        }
    }

    public function testExportarComparacionEnCsvYEnPdf(): void
    {
        $ids = implode(',', self::$ids);
        [$e, $h, $b] = self::bruto(['ids' => $ids, 'formato' => 'csv']);
        $this->assertSame(200, $e);
        $this->assertSame('attachment; filename="comparacion_' . str_replace(',', '-', $ids) . '.csv"', $h['content-disposition']);
        $this->assertStringContainsString("\r\nIndicadores (diferencias respecto a A)\r\n", $b);
        $this->assertStringContainsString(';Dif. B−A;', $b);
        $this->assertStringContainsString(';Dif. C−A', $b);

        [$e, $h, $pdf] = self::bruto(['ids' => $ids, 'formato' => 'pdf']);
        $this->assertSame(200, $e);
        $this->assertSame('application/pdf', $h['content-type']);
        $this->assertStringStartsWith('%PDF-', $pdf);
        $this->assertGreaterThan(2, preg_match_all('#/Type /Page\b#', $pdf), 'Varias páginas: indicadores, centros y docentes');

        [$e, $h, $pdf] = self::bruto(['id' => self::$ids[1], 'formato' => 'pdf']);
        $this->assertSame(200, $e);
        $this->assertSame('attachment; filename="escenario_' . self::$ids[1] . '.pdf"', $h['content-disposition']);
        $this->assertStringStartsWith('%PDF-', $pdf);
    }

    public function testNadaDeLaE5ModificaDatos(): void
    {
        [, $antes] = self::api('escenario', 'SEARCH', ['tam_pagina' => 100]);
        [, $ocAntes] = self::api('ocupacion', 'RESUMEN');
        self::api('escenario', 'TABLAS', ['id' => self::$ids[0]]);
        self::api('escenario', 'COMPARAR', ['ids' => implode(',', self::$ids)]);
        self::bruto(['ids' => implode(',', self::$ids), 'formato' => 'pdf']);
        self::bruto(['id' => self::$ids[0], 'formato' => 'csv']);
        [, $despues] = self::api('escenario', 'SEARCH', ['tam_pagina' => 100]);
        [, $ocDespues] = self::api('ocupacion', 'RESUMEN');
        $this->assertSame($antes['datos'], $despues['datos']);
        $this->assertSame($ocAntes['datos'], $ocDespues['datos']);
    }

    public function testEdificioDeUnCentroQueNoExisteNoRompeElCalculo(): void
    {
        // Datos de otra aplicación en la misma BD: un edificio que apunta a un centro inexistente
        $c = podspace_config()['bd'];
        $bd = new PDO("mysql:host={$c['host']};dbname={$c['nombre']};charset=utf8mb4", $c['usuario'], $c['clave'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        $bd->exec('SET FOREIGN_KEY_CHECKS=0');
        $bd->exec("INSERT INTO edificio (id, centro_id, codigo, nombre) VALUES (9900, 99999, 'HUERF', 'Edificio huérfano')");
        $bd->exec("INSERT INTO planta (id, edificio_id, numero, nombre) VALUES (9900, 9900, 0, 'Baja')");
        $bd->exec("INSERT INTO despacho (id, planta_id, codigo, capacidad, tipologia) VALUES (9900, 9900, 'H1', 2, 'individual')");
        $bd->exec("INSERT INTO puesto (despacho_id, numero, estado) VALUES (9900, 1, 'libre'), (9900, 2, 'libre')");
        $bd->exec('SET FOREIGN_KEY_CHECKS=1');
        try {
            [$e, $r] = self::api('asignacion', 'CALCULAR', ['politica' => 'titulacion', 'nombre' => 'huérfano']);
            $this->assertSame(201, $e, json_encode($r));
            $pc = array_column($r['datos']['resumen']['por_centro'], null, 'codigo');
            $this->assertArrayHasKey('#99999', $pc);
            $this->assertSame(2, $pc['#99999']['puestos_bolsa']);
            [$e, $t] = self::api('escenario', 'TABLAS', ['id' => $r['datos']['id']]);
            $this->assertSame(200, $e);
            [$e] = self::bruto(['id' => $r['datos']['id'], 'formato' => 'pdf']);
            $this->assertSame(200, $e);
        } finally {
            $bd->exec('SET FOREIGN_KEY_CHECKS=0');
            $bd->exec('DELETE FROM puesto WHERE despacho_id = 9900');
            $bd->exec('DELETE FROM despacho WHERE id = 9900');
            $bd->exec('DELETE FROM planta WHERE id = 9900');
            $bd->exec('DELETE FROM edificio WHERE id = 9900');
            $bd->exec('SET FOREIGN_KEY_CHECKS=1');
        }
    }
}
