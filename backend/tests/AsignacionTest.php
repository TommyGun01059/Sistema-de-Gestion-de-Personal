<?php
use PHPUnit\Framework\TestCase;

/**
 * Motor de asignación (RF-06): casos de referencia del cálculo puro, sin BD.
 * Los mismos casos están en frontend/tests/asignacion.test.js (modo demo).
 *
 * Centros: 1 = ESEI, 2 = FCIEN. Departamentos: 1 = INF, 2 = MAT.
 */
final class AsignacionTest extends TestCase
{
    private static function reglas(array $extra = []): array
    {
        return Asignacion::reglas(['asignacion' => $extra + ['prioridad' => Asignacion::prioridadDefecto()], 'ocupacion' => ['categorias_investigador' => ['INV']]]);
    }

    /** docente: id, categoría, horas, centro de la mayoría, departamento (1 INF, 2 MAT), titulación, tutorías, puestos actuales */
    private static function doc(int $id, string $cat, float $horas, ?int $centro, int $dep = 1, ?string $tit = 'GII', bool $tutorias = true, array $actuales = []): array
    {
        return ['id' => $id, 'identificador' => sprintf('D%03d', $id), 'nombre' => "Docente {$id}", 'categoria' => $cat,
                'departamento_id' => $dep, 'departamento_codigo' => $dep === 1 ? 'INF' : 'MAT', 'departamento_nombre' => $dep === 1 ? 'Informática' : 'Matemáticas',
                'horas' => $horas, 'centro_mayoria_id' => $centro, 'titulacion_codigo' => $tit, 'tutorias' => $tutorias, 'puestos_actuales' => $actuales];
    }

    /** Despacho de un centro con N puestos (ids consecutivos desde $primero). $estados: [numero => [estado, docente_id]] */
    private static function despacho(int $id, int $centro, int $capacidad, int $primero, string $codigo, array $estados = []): array
    {
        $r = [];
        for ($n = 1; $n <= $capacidad; $n++) {
            [$estado, $doc] = $estados[$n] ?? ['libre', null];
            $r[] = ['id' => $primero + $n - 1, 'despacho_id' => $id, 'despacho_codigo' => $codigo, 'capacidad' => $capacidad, 'centro_id' => $centro,
                    'edificio_id' => $centro, 'edificio_codigo' => $centro === 1 ? 'POL' : 'FAC', 'planta_numero' => 0, 'numero' => $n,
                    'estado' => $estado, 'docente_id' => $doc, 'ocupante' => $doc ? "Docente {$doc}" : ($estado === 'libre' ? null : 'Otra persona')];
        }
        return $r;
    }

    private static function calc(array $docentes, array $puestos, array $param = [], array $reglas = []): array
    {
        $e = ['docentes' => $docentes, 'puestos' => $puestos, 'centros' => [1 => 'ESEI', 2 => 'FCIEN']];
        $r = Asignacion::calcular($e, $param + ['politica' => 'titulacion', 'departamentos_aparte' => [], 'mantener' => true], self::reglas($reglas));
        $porId = [];
        foreach ($r['docentes'] as $d) {
            $porId[$d['docente_id']] = $d;
        }
        return $porId + ['_r' => $r];
    }

    public function testPrioridadCatedraticoTitularInvestigadorConEscasez(): void
    {
        // Un solo puesto en ESEI y tres docentes: gana el catedrático aunque tenga menos horas
        $r = self::calc([self::doc(1, 'INV', 300, 1), self::doc(2, 'TU', 250, 1), self::doc(3, 'CU', 10, 1)], self::despacho(1, 1, 1, 100, '0.01'));
        $this->assertSame('asignado', $r[3]['estado']);
        $this->assertSame('sin_plaza', $r[2]['estado']);
        $this->assertSame('sin_plaza', $r[1]['estado']);
        $this->assertSame([1, 2, 3], [$r[3]['orden'], $r[2]['orden'], $r[1]['orden']]);
    }

    public function testEmpateDeCategoriaPorHorasYDespuesIdentificador(): void
    {
        $r = self::calc([self::doc(5, 'TU', 100, 1), self::doc(4, 'TU', 100, 1), self::doc(6, 'TU', 150, 1)], self::despacho(1, 1, 2, 100, '0.01'));
        $this->assertSame(1, $r[6]['orden']);   // más horas
        $this->assertSame(2, $r[4]['orden']);   // a igualdad de horas, identificador menor
        $this->assertSame('sin_plaza', $r[5]['estado']);
    }

    public function testInvitadoSinTutoriasExcluidoYLiberaSuPuesto(): void
    {
        $puestos = self::despacho(1, 1, 1, 100, '0.01', [1 => ['ocupado', 1]]);
        $r = self::calc([self::doc(1, 'VIS', 200, 1, 1, 'GII', false, [100]), self::doc(2, 'PAD', 50, 1)], $puestos);
        $this->assertSame('excluido', $r[1]['estado']);
        $this->assertSame('pierde', $r[1]['cambio']);
        $this->assertNull($r[1]['puesto_id']);
        $this->assertSame(100, $r[2]['puesto_id']);   // su puesto queda para otro
        // Con tutorías sí participa (y como lo ocupa, lo mantiene)
        $r = self::calc([self::doc(1, 'VIS', 200, 1, 1, 'GII', true, [100]), self::doc(2, 'PAD', 50, 1)], $puestos);
        $this->assertSame('mantiene', $r[1]['cambio']);
        $this->assertSame('sin_plaza', $r[2]['estado']);
        // Un docente no invitado sin tutorías no se excluye
        $r = self::calc([self::doc(3, 'TU', 10, 1, 1, 'GII', false)], self::despacho(1, 1, 1, 100, '0.01'));
        $this->assertSame('asignado', $r[3]['estado']);
    }

    public function testNuncaSeSuperaLaCapacidadNiSeTocanLosFijos(): void
    {
        // Despacho de capacidad 3 con 4 puestos (uno sobra), un reservado y uno de una persona sin vincular
        $p = self::despacho(1, 1, 3, 100, '0.01', [1 => ['reservado', null], 2 => ['ocupado', null]]);
        $p[] = ['id' => 103, 'despacho_id' => 1, 'despacho_codigo' => '0.01', 'capacidad' => 3, 'centro_id' => 1, 'edificio_id' => 1, 'edificio_codigo' => 'POL',
                'planta_numero' => 0, 'numero' => 4, 'estado' => 'libre', 'docente_id' => null, 'ocupante' => null];
        $r = self::calc([self::doc(1, 'CU', 10, 1), self::doc(2, 'TU', 10, 1)], $p);
        $this->assertSame([102], $r['_r']['puestos_bolsa']);
        $this->assertSame([100, 101], $r['_r']['puestos_fijos']);
        $this->assertSame(102, $r[1]['puesto_id']);
        $this->assertSame('sin_plaza', $r[2]['estado']);
    }

    public function testCadaDocenteVaAlCentroDeSuMayoria(): void
    {
        $p = array_merge(self::despacho(1, 1, 2, 100, '0.01'), self::despacho(2, 2, 2, 200, '1.01'));
        $r = self::calc([self::doc(1, 'CU', 10, 2, 1, 'GCA'), self::doc(2, 'TU', 10, 1)], $p);
        $this->assertSame(200, $r[1]['puesto_id']);
        $this->assertSame(100, $r[2]['puesto_id']);
        // Sin plazas en FCIEN no se le manda a ESEI
        $r = self::calc([self::doc(1, 'CU', 10, 2, 1, 'GCA')], self::despacho(1, 1, 2, 100, '0.01'));
        $this->assertSame('sin_plaza', $r[1]['estado']);
        $this->assertSame('No quedan puestos libres en su centro', $r[1]['motivo']);
    }

    public function testPoliticaPorDepartamentoYDepartamentosAparte(): void
    {
        // MAT: dos docentes adscritos a FCIEN y uno a ESEI → su centro de departamento es FCIEN
        $docs = [self::doc(1, 'TU', 100, 1, 2, 'GII'), self::doc(2, 'TU', 90, 2, 2, 'GCA'), self::doc(3, 'TU', 80, 2, 2, 'GCA'), self::doc(4, 'TU', 70, 1, 1, 'GII')];
        $p = array_merge(self::despacho(1, 1, 4, 100, '0.01'), self::despacho(2, 2, 4, 200, '1.01'));
        $porTit = self::calc($docs, $p);
        $this->assertSame(2, $porTit['_r']['centros_departamento'][2]);   // MAT → FCIEN
        $this->assertSame(1, $porTit[1]['zona_centro_id']);
        $porDep = self::calc($docs, $p, ['politica' => 'departamento']);
        $this->assertSame(2, $porDep[1]['zona_centro_id']);
        $this->assertSame('departamento', $porDep[1]['reparto']);
        $this->assertTrue($porDep[1]['desajuste_escenario']);   // su mayoría es ESEI
        // Por titulación con MAT aparte: MAT por departamento, INF por titulación
        $mix = self::calc($docs, $p, ['departamentos_aparte' => ['MAT']]);
        $this->assertSame(['departamento', 2], [$mix[1]['reparto'], $mix[1]['zona_centro_id']]);
        $this->assertSame(['titulacion', 1], [$mix[4]['reparto'], $mix[4]['zona_centro_id']]);
        // Centro de departamento fijado en configuración
        $fijo = self::calc($docs, $p, ['politica' => 'departamento'], ['centro_departamento' => ['MAT' => 'ESEI']]);
        $this->assertSame(1, $fijo[2]['zona_centro_id']);
    }

    public function testAgrupaPorTitulacionYPrefiereDespachosPequenosParaLosPrimeros(): void
    {
        // Un individual y uno compartido de 3 en ESEI
        $p = array_merge(self::despacho(1, 1, 3, 100, '0.01'), self::despacho(2, 1, 1, 200, '0.02'));
        $r = self::calc([self::doc(1, 'CU', 10, 1, 1, 'GII'), self::doc(2, 'TU', 10, 1, 1, 'MII'), self::doc(3, 'TU', 9, 1, 1, 'MII')], $p);
        $this->assertSame(200, $r[1]['puesto_id']);   // el catedrático al individual
        $this->assertSame(100, $r[2]['puesto_id']);
        $this->assertSame(101, $r[3]['puesto_id']);   // con su compañero de titulación
    }

    public function testMantenerPuestoYSinMantener(): void
    {
        $p = array_merge(self::despacho(1, 1, 1, 100, '0.01'), self::despacho(2, 1, 2, 200, '0.02', [2 => ['ocupado', 1]]));
        $docs = [self::doc(1, 'TU', 10, 1, 1, 'GII', true, [201])];
        $this->assertSame(['mantiene', 201], [self::calc($docs, $p)[1]['cambio'], self::calc($docs, $p)[1]['puesto_id']]);
        $sin = self::calc($docs, $p, ['mantener' => false]);
        $this->assertSame(['cambia', 100], [$sin[1]['cambio'], $sin[1]['puesto_id']]);
        // Un docente con más prioridad sin puesto puede quedarse con el de otro
        $r = self::calc([self::doc(2, 'CU', 10, 1), self::doc(1, 'TU', 10, 1, 1, 'GII', true, [100])], self::despacho(1, 1, 1, 100, '0.01', [1 => ['ocupado', 1]]));
        $this->assertSame(['asignado', 'nuevo'], [$r[2]['estado'], $r[2]['cambio']]);
        $this->assertSame(['sin_plaza', 'pierde'], [$r[1]['estado'], $r[1]['cambio']]);
    }

    public function testDocenteSinCentroNiDepartamentoConCentro(): void
    {
        $r = self::calc([self::doc(1, 'INV', 0, null, 2, null)], self::despacho(1, 1, 1, 100, '0.01'));
        $this->assertSame('sin_plaza', $r[1]['estado']);
        $this->assertSame('No se puede determinar su centro', $r[1]['motivo']);
        // Investigador sin POD de un departamento con centro: va al centro del departamento
        $r = self::calc([self::doc(1, 'INV', 0, null, 1, null), self::doc(2, 'TU', 50, 1)], self::despacho(1, 1, 2, 100, '0.01'));
        $this->assertSame(['asignado', 1], [$r[1]['estado'], $r[1]['zona_centro_id']]);
        $this->assertFalse($r[1]['desajuste_escenario']);   // sin mayoría no hay desajuste
    }

    public function testDeterministaYReglasDePrioridadConfigurables(): void
    {
        $docs = [];
        for ($i = 1; $i <= 30; $i++) {
            $docs[] = self::doc($i, ['CU', 'TU', 'PCD', 'INV', 'XX'][$i % 5], ($i * 37) % 200, ($i % 3) ? 1 : 2, ($i % 2) + 1, ['GII', 'MII', 'GCA'][$i % 3]);
        }
        $p = array_merge(self::despacho(1, 1, 4, 100, '0.01'), self::despacho(2, 1, 1, 200, '0.02'), self::despacho(3, 2, 3, 300, '1.01'), self::despacho(4, 2, 6, 400, '1.02'));
        $a = self::calc($docs, $p)['_r'];
        $b = self::calc(array_reverse($docs), array_reverse($p))['_r'];
        $this->assertSame($a, $b, 'El orden de la entrada no cambia el resultado');
        // Las categorías no listadas (XX) van al final
        foreach ($a['docentes'] as $d) {
            if ($d['docente_id'] % 5 === 4) {
                $this->assertSame(4, $d['nivel']);
            }
        }
        // Otra prioridad: investigadores primero
        $r = self::calc([self::doc(1, 'INV', 1, 1), self::doc(2, 'CU', 300, 1)], self::despacho(1, 1, 1, 100, '0.01'), [],
                        ['prioridad' => [['nombre' => 'Inv', 'categorias' => ['INV']], ['nombre' => 'Cat', 'categorias' => ['CU']]]]);
        $this->assertSame('asignado', $r[1]['estado']);
    }

    /** Invariantes en un escenario grande con escasez: ninguna regla violada. */
    public function testInvariantesConEscasez(): void
    {
        $docs = [];
        for ($i = 1; $i <= 60; $i++) {
            $docs[] = self::doc($i, ['CU', 'TU', 'TU', 'PCD', 'PAS', 'INV', 'VIS'][$i % 7], ($i * 53) % 250 + 1, ($i % 4) ? 1 : 2, ($i % 3) ? 1 : 2,
                                ['GII', 'MII'][$i % 2], $i % 2 === 0, $i < 20 ? [100 + $i] : []);
        }
        $p = array_merge(self::despacho(1, 1, 12, 100, '0.01', [1 => ['ocupado', 1], 3 => ['reservado', null]]),
                         self::despacho(2, 1, 8, 120, '0.02'), self::despacho(3, 2, 5, 300, '1.01'));
        foreach ([['politica' => 'titulacion'], ['politica' => 'departamento'], ['departamentos_aparte' => ['MAT']], ['mantener' => false]] as $param) {
            $r = self::calc($docs, $p, $param);
            $res = $r['_r'];
            $usado = [];
            $capacidad = [];
            foreach ($p as $x) {
                $capacidad[$x['despacho_id']] = $x['capacidad'];
            }
            $porDespacho = [];
            $peorAsignadoPorZona = [];
            $mejorSinPlazaPorZona = [];
            foreach ($res['docentes'] as $d) {
                $doc = $docs[$d['docente_id'] - 1];
                if ($doc['categoria'] === 'VIS' && !$doc['tutorias']) {
                    $this->assertSame('excluido', $d['estado']);
                }
                if ($d['estado'] === 'excluido') {
                    $this->assertNull($d['puesto_id']);
                    continue;
                }
                if ($d['puesto_id'] !== null) {
                    $this->assertArrayNotHasKey($d['puesto_id'], $usado, 'Un puesto, un docente');
                    $usado[$d['puesto_id']] = true;
                    $this->assertContains($d['puesto_id'], $res['puestos_bolsa'], 'Solo puestos de la bolsa');
                    $pu = array_values(array_filter($p, function ($x) use ($d) { return $x['id'] === $d['puesto_id']; }))[0];
                    $this->assertSame($d['zona_centro_id'], $pu['centro_id'], 'Siempre en su centro');
                    $porDespacho[$pu['despacho_id']] = ($porDespacho[$pu['despacho_id']] ?? 0) + 1;
                    $z = $d['zona_centro_id'];
                    $peorAsignadoPorZona[$z] = max($peorAsignadoPorZona[$z] ?? -1, $d['nivel']);
                } elseif ($d['estado'] === 'sin_plaza' && $d['zona_centro_id'] !== null) {
                    $z = $d['zona_centro_id'];
                    $mejorSinPlazaPorZona[$z] = min($mejorSinPlazaPorZona[$z] ?? 99, $d['nivel']);
                }
            }
            foreach ($porDespacho as $dId => $n) {
                $fijos = count(array_filter($res['puestos_fijos'], function ($id) use ($p, $dId) {
                    foreach ($p as $x) {
                        if ($x['id'] === $id) {
                            return $x['despacho_id'] === $dId;
                        }
                    }
                    return false;
                }));
                $this->assertLessThanOrEqual($capacidad[$dId], $n + $fijos, 'Capacidad');
            }
            foreach ($mejorSinPlazaPorZona as $z => $nivel) {
                // nadie de menos prioridad tiene plaza en un centro donde alguien de más prioridad se quedó sin ella
                $this->assertLessThanOrEqual($nivel, $peorAsignadoPorZona[$z] ?? -1, 'Prioridad respetada en ' . json_encode($param));
            }
        }
    }
}
