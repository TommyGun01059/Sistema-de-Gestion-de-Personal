<?php
use PHPUnit\Framework\TestCase;

/**
 * E5: tablas resumen, comparador y exportación, sin base de datos (datos
 * sintéticos con la misma forma que guarda un escenario).
 */
final class ComparadorTest extends TestCase
{
    private static function despacho(int $id, int $centro, string $cc, int $edif, string $ec, int $asignados, int $libres, int $fijos = 0): array
    {
        return ['despacho_id' => $id, 'codigo' => 'D' . $id, 'capacidad' => $asignados + $libres + $fijos, 'centro_id' => $centro, 'centro_codigo' => $cc,
                'edificio_id' => $edif, 'edificio_codigo' => $ec, 'planta_numero' => 0, 'asignados' => $asignados, 'fijos' => $fijos, 'libres' => $libres,
                'fuera' => 0, 'puestos' => []];
    }

    private static function resumen(array $centros, array $totales = []): array
    {
        $pc = [];
        foreach ($centros as [$id, $cod, $demanda, $asig, $sin, $bolsa, $libres, $fijos]) {
            $pc[] = ['centro_id' => $id, 'codigo' => $cod, 'nombre' => 'Centro ' . $cod, 'demanda' => $demanda, 'asignados' => $asig, 'sin_plaza' => $sin,
                     'puestos_bolsa' => $bolsa, 'puestos_libres' => $libres, 'puestos_fijos' => $fijos, 'balance' => $bolsa - $demanda];
        }
        return ['totales' => $totales + ['alcance' => 0, 'asignados' => 0, 'sin_plaza' => 0, 'excluidos' => 0, 'mantienen' => 0, 'cambian' => 0,
                'nuevos' => 0, 'pierden' => 0, 'puestos_bolsa' => 0, 'puestos_fijos' => 0, 'puestos_libres' => 0, 'puestos_fuera' => 0,
                'desajuste_actual' => 0, 'desajuste_escenario' => 0, 'sin_centro' => 0], 'por_centro' => $pc, 'por_nivel' => []];
    }

    private static function docente(int $id, string $estado, ?int $puesto, int $orden = 1): array
    {
        $u = $puesto === null ? null : ['puesto_id' => $puesto, 'numero' => 1, 'despacho_id' => $puesto, 'despacho_codigo' => 'D' . $puesto,
                                         'edificio_codigo' => 'E', 'centro_id' => 1, 'centro_codigo' => 'C1'];
        return ['docente_id' => $id, 'identificador' => sprintf('D%04d', $id), 'nombre' => 'Docente ' . $id, 'categoria_codigo' => 'TU',
                'departamento_codigo' => 'DEP', 'departamento_nombre' => 'Departamento', 'orden' => $orden, 'estado' => $estado,
                'cambio' => $estado === 'asignado' ? 'nuevo' : 'sin_cambio', 'zona_centro_codigo' => 'C1', 'actual' => null, 'propuesto' => $u];
    }

    private static function escenario(int $id, array $resumen, array $despachos, array $docentes, string $curso = '2026/27', bool $viejo = false): array
    {
        return ['cabecera' => ['id' => $id, 'nombre' => 'Esc ' . $id, 'curso_academico' => $curso, 'politica' => 'titulacion',
                               'parametros' => ['politica' => 'titulacion', 'departamentos_aparte' => [], 'mantener' => true], 'creado' => '2026-12-01 10:00:00',
                               'conservado' => false, 'desactualizado' => $viejo, 'resumen' => $resumen],
                'resultado' => ['docentes' => $docentes, 'despachos' => $despachos]];
    }

    // ---------------------------------------------------------------- despachos necesarios

    public function testDespachosNecesariosUsaPrimeroLosQueMasPuestosTienen(): void
    {
        $this->assertSame(0, Comparador::despachosNecesarios([3, 2], 0));
        $this->assertSame(1, Comparador::despachosNecesarios([1, 3, 2], 3));
        $this->assertSame(2, Comparador::despachosNecesarios([1, 3, 2], 4), '3 + 2 cubren 4');
        $this->assertSame(2, Comparador::despachosNecesarios([1, 3, 2], 5));
        $this->assertSame(3, Comparador::despachosNecesarios([1, 3, 2], 6));
        $this->assertSame(3, Comparador::despachosNecesarios([1, 3, 2], 50), 'Si no llegan, son todos los disponibles');
        $this->assertSame(0, Comparador::despachosNecesarios([], 0));
        $this->assertSame(0, Comparador::despachosNecesarios([], 4), 'Sin despachos no hay nada que usar');
    }

    // ---------------------------------------------------------------- tablas

    public function testTablasPorCentroTotalYEdificio(): void
    {
        $res = self::resumen([[1, 'C1', 4, 4, 0, 6, 2, 1], [2, 'C2', 5, 3, 2, 3, 0, 0]]);
        $desp = [
            self::despacho(1, 1, 'C1', 10, 'E1', 3, 0, 1),   // 3 puestos de bolsa, ocupado
            self::despacho(2, 1, 'C1', 10, 'E1', 1, 1),      // 2
            self::despacho(3, 1, 'C1', 11, 'E2', 0, 1),      // 1, vacío
            self::despacho(4, 2, 'C2', 20, 'E3', 3, 0),      // 3
            self::despacho(5, 2, 'C2', 20, 'E3', 0, 0, 2),   // solo fijos: no disponible
        ];
        $t = Comparador::tablas($res, $desp);

        [$c1, $c2] = $t['por_centro'];
        $this->assertSame('C1', $c1['codigo']);
        $this->assertSame(3, $c1['despachos_total']);
        $this->assertSame(3, $c1['despachos_disponibles']);
        $this->assertSame(2, $c1['despachos_usados']);
        $this->assertSame(1, $c1['despachos_vacios']);
        $this->assertSame(2, $c1['despachos_necesarios'], 'Demanda 4: 3 + 2');
        $this->assertSame(1, $c1['despachos_sobrantes']);
        $this->assertSame(0, $c1['deficit_puestos']);
        $this->assertEquals(66.7, $c1['ocupacion']);

        $this->assertSame(2, $c2['despachos_total']);
        $this->assertSame(1, $c2['despachos_disponibles'], 'Un despacho solo con puestos fijos no cuenta como disponible');
        $this->assertSame(1, $c2['despachos_necesarios']);
        $this->assertSame(2, $c2['deficit_puestos']);
        $this->assertSame(-2, $c2['balance']);

        $tot = $t['total'];
        $this->assertSame('TOTAL', $tot['codigo']);
        $this->assertSame(9, $tot['demanda']);
        $this->assertSame(9, $tot['puestos_disponibles']);
        $this->assertSame(3, $tot['despachos_necesarios']);
        $this->assertSame(2, $tot['deficit_puestos'], 'El déficit se suma por centro: el sobrante de un centro no cubre el de otro');
        $this->assertEquals(77.8, $tot['ocupacion']);

        $this->assertSame(['E1', 'E2', 'E3'], array_column($t['por_edificio'], 'codigo'));
        $this->assertSame([2, 1, 2], array_column($t['por_edificio'], 'despachos'));
        $this->assertSame([5, 1, 3], array_column($t['por_edificio'], 'puestos_disponibles'));
        $this->assertSame([0, 1, 0], array_column($t['por_edificio'], 'despachos_vacios'));
    }

    public function testTablasConDespachoDeUnCentroSinDemanda(): void
    {
        $t = Comparador::tablas(self::resumen([[1, 'C1', 1, 1, 0, 1, 0, 0]]), [
            self::despacho(1, 1, 'C1', 10, 'E1', 1, 0), self::despacho(2, 9, 'C9', 90, 'E9', 0, 2),
        ]);
        $this->assertSame(['C1', 'C9'], array_column($t['por_centro'], 'codigo'));
        $this->assertSame(0, $t['por_centro'][1]['despachos_necesarios']);
        $this->assertSame(1, $t['por_centro'][1]['despachos_vacios']);
    }

    // ---------------------------------------------------------------- comparador

    public function testCompararDiferenciasRespectoALaBaseYDocentesDistintos(): void
    {
        $desp = [self::despacho(1, 1, 'C1', 10, 'E1', 1, 1)];
        $a = self::escenario(10, self::resumen([[1, 'C1', 2, 1, 1, 2, 1, 0]], ['asignados' => 1, 'sin_plaza' => 1]), $desp,
            [self::docente(1, 'asignado', 100, 1), self::docente(2, 'sin_plaza', null, 2), self::docente(3, 'asignado', 101, 3)]);
        $b = self::escenario(11, self::resumen([[1, 'C1', 2, 2, 0, 2, 0, 0]], ['asignados' => 2, 'sin_plaza' => 0]), $desp,
            [self::docente(1, 'asignado', 100, 1), self::docente(2, 'asignado', 102, 2), self::docente(3, 'asignado', 101, 3)]);
        $c = self::escenario(12, self::resumen([[1, 'C1', 2, 1, 1, 2, 1, 0]], ['asignados' => 1, 'sin_plaza' => 1]), $desp,
            [self::docente(1, 'asignado', 100, 1), self::docente(2, 'sin_plaza', null, 2)], '2025/26', true);

        $r = Comparador::comparar([$a, $b, $c]);
        $this->assertSame([10, 11, 12], array_column($r['escenarios'], 'id'));
        $ind = array_column($r['indicadores'], null, 'clave');
        $this->assertSame(array_keys(Comparador::INDICADORES), array_column($r['indicadores'], 'clave'));
        $this->assertSame([1, 2, 1], $ind['asignados']['valores']);
        $this->assertSame([null, 1, 0], $ind['asignados']['diferencias']);
        $this->assertSame([null, -1, 0], $ind['sin_plaza']['diferencias']);
        $this->assertSame(1, $ind['asignados']['sentido']);
        $this->assertSame(-1, $ind['sin_plaza']['sentido']);
        $this->assertSame(0, $ind['despachos_necesarios']['sentido'], 'Más o menos despachos necesarios no es mejor ni peor por sí mismo');

        $this->assertCount(2, $r['avisos'], 'Cursos distintos y escenario desactualizado');
        $this->assertStringContainsString('cursos distintos', $r['avisos'][0]);
        $this->assertStringContainsString('Esc 12', $r['avisos'][1]);

        $this->assertSame('TOTAL', end($r['por_centro'])['codigo']);
        $this->assertSame(['total' => 3, 'distintos' => 2, 'iguales' => 1], $r['docentes']);

        $docs = Comparador::docentes([$a, $b, $c]);
        $this->assertSame([1, 2, 3], array_column($docs, 'docente_id'));
        $this->assertSame([false, true, true], array_column($docs, 'distinto'), 'El 2 cambia de resultado; el 3 falta en C');
        $this->assertNull($docs[2]['valores'][2]);
        $this->assertSame([1, 2, 3], array_column($docs, 'orden'));
    }

    public function testCompararDosEscenariosIgualesNoTieneDiferencias(): void
    {
        $desp = [self::despacho(1, 1, 'C1', 10, 'E1', 1, 0)];
        $e = self::escenario(1, self::resumen([[1, 'C1', 1, 1, 0, 1, 0, 0]], ['asignados' => 1]), $desp, [self::docente(1, 'asignado', 100)]);
        $f = $e;
        $f['cabecera']['id'] = 2;
        $r = Comparador::comparar([$e, $f]);
        foreach ($r['indicadores'] as $x) {
            $this->assertSame(0, $x['diferencias'][1], $x['clave']);
        }
        $this->assertSame([], $r['avisos']);
        $this->assertSame(0, $r['docentes']['distintos']);
    }

    // ---------------------------------------------------------------- exportación

    public function testCsvConBomSeparadorYCamposSeguros(): void
    {
        $csv = Exportador::csv('Prueba', [['Clave', 'valor']], [
            ['Sección', ['A', 'B', 'C', 'D', 'E', 'F'], [['=SUMA(A1)', 'texto; con "comillas"', -3, '+2', 69.8, '@x'], ['-', null, true, '', 0, 'línea' . "\n" . 'dos']]],
        ]);
        $this->assertStringStartsWith("\u{FEFF}PODSpace · Prueba\r\n", $csv);
        $lineas = explode("\r\n", $csv);
        $this->assertSame('Clave;valor', $lineas[1]);
        $this->assertSame('', $lineas[2], 'Línea en blanco entre secciones');
        $this->assertSame('Sección', $lineas[3]);
        $this->assertSame('A;B;C;D;E;F', $lineas[4]);
        $this->assertSame("'=SUMA(A1);\"texto; con \"\"comillas\"\"\";-3;+2;69,8;'@x", $lineas[5],
            'Las fórmulas se neutralizan; los números con signo, no');
        $this->assertStringStartsWith("'-;;Sí;;0;\"línea\ndos\"", $lineas[6]);
        $this->assertStringEndsWith("\r\n", $csv);
    }

    public function testPdfValidoConAcentos(): void
    {
        $pdf = Exportador::pdf('Comparación', [['Política', 'Por titulación']], [
            ['Tabla', ['Centro', 'Demanda'], [['ESEI', '37'], ['TOTAL', '92']]],
            ['Vacía', ['X'], []],
        ]);
        $this->assertStringStartsWith('%PDF-', $pdf);
        $this->assertStringContainsString('%%EOF', substr($pdf, -10));
        $this->assertSame("Comparaci\xF3n", Exportador::w('Comparación'), 'Windows-1252 para las fuentes estándar');
        $this->assertSame('Dif. B-A', Exportador::w('Dif. B−A'));
    }

    public function testSeccionesDelEscenarioYDeLaComparacion(): void
    {
        $desp = [self::despacho(1, 1, 'C1', 10, 'E1', 1, 1)];
        $a = self::escenario(1, self::resumen([[1, 'C1', 2, 1, 1, 2, 1, 0]], ['asignados' => 1]), $desp, [self::docente(1, 'asignado', 100), self::docente(2, 'sin_plaza', null, 2)]);
        $b = self::escenario(2, self::resumen([[1, 'C1', 2, 2, 0, 2, 0, 0]], ['asignados' => 2]), $desp, [self::docente(1, 'asignado', 100), self::docente(2, 'asignado', 101, 2)]);

        $s = Exportador::seccionesEscenario($a['cabecera'], Comparador::tablas($a['cabecera']['resumen'], $desp), $a['resultado']['docentes']);
        $this->assertCount(3, $s);
        $this->assertSame('TOTAL', end($s[0][2])[0], 'La tabla por centro termina en el total');
        $this->assertCount(2, $s[2][2], 'Una fila por docente');
        $this->assertSame('C1 E D100 p.1', $s[2][2][0][9]);

        $cmp = Comparador::comparar([$a, $b]);
        $sc = Exportador::seccionesComparacion($cmp, Comparador::docentes([$a, $b]));
        $this->assertSame(['Indicador', 'A. Esc 1', 'B. Esc 2', 'Dif. B−A'], $sc[0][1]);
        $this->assertSame(['Docentes con puesto', 1, 2, '+1'], $sc[0][2][0]);
        $this->assertCount(1, $sc[2][2], 'Solo los docentes con resultado distinto');
        $this->assertStringContainsString('(1 de 2)', $sc[2][0]);
    }
}
