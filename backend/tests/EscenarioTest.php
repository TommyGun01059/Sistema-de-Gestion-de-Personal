<?php
/**
 * E4: asignación por políticas y escenarios por la API, sobre los datos demo
 * (96 docentes; 4 invitados sin tutorías; escasez en FCED y FCIEN).
 */
final class EscenarioTest extends ApiTestCase
{
    private static function todas(string $c, string $a, array $p = []): array
    {
        $l = [];
        for ($n = 1; ; $n++) {
            [$e, $r] = self::api($c, $a, $p + ['pagina' => $n, 'tam_pagina' => 100]);
            if ($e !== 200) {
                throw new RuntimeException(json_encode($r));
            }
            $l = array_merge($l, $r['datos']);
            if ($r['paginacion']['pagina'] >= $r['paginacion']['paginas']) {
                return $l;
            }
        }
    }

    private static function calcular(array $p): array
    {
        [$e, $r] = self::api('asignacion', 'CALCULAR', $p);
        if ($e !== 201) {
            throw new RuntimeException(json_encode($r));
        }
        return $r['datos'];
    }

    public static function tearDownAfterClass(): void
    {
        // Deja la BD de pruebas sin escenarios para las demás pruebas
        $c = podspace_config()['bd'];
        $bd = new PDO("mysql:host={$c['host']};dbname={$c['nombre']};charset=utf8mb4", $c['usuario'], $c['clave']);
        $bd->exec('DELETE FROM escenario');
    }

    /** @return array<string, array> */
    public function politicas(): array
    {
        return [
            'por titulación' => [['politica' => 'titulacion']],
            'por departamento' => [['politica' => 'departamento']],
            'titulación con Matemáticas aparte' => [['politica' => 'titulacion', 'departamentos_aparte' => 'MATEMATICAS']],
            'sin mantener puestos' => [['politica' => 'titulacion', 'mantener' => 'no']],
        ];
    }

    /** @dataProvider politicas */
    public function testNingunaReglaVioladaEnLosDatosDemo(array $param): void
    {
        $c = self::calcular($param);
        $docentes = self::todas('escenario', 'DOCENTES', ['id' => $c['id']]);
        $despachos = self::todas('escenario', 'DESPACHOS', ['id' => $c['id']]);
        $t = $c['resumen']['totales'];
        $this->assertCount($t['alcance'], $docentes);
        $this->assertSame($t['alcance'], $t['asignados'] + $t['sin_plaza'] + $t['excluidos']);
        $this->assertSame(4, $t['excluidos'], 'Los 4 invitados sin tutorías de la demo');
        // Exclusión
        foreach ($docentes as $d) {
            $this->assertSame($d['categoria_codigo'] === 'VIS' && !$d['tutorias'], $d['estado'] === 'excluido', $d['identificador']);
        }
        // Capacidad y un docente por puesto
        $usados = [];
        foreach ($despachos as $d) {
            $this->assertLessThanOrEqual($d['capacidad'], $d['asignados'] + $d['fijos'], 'Capacidad de ' . $d['codigo']);
            $this->assertSame(count($d['puestos']), $d['asignados'] + $d['fijos'] + $d['libres'] + $d['fuera']);
        }
        foreach ($docentes as $d) {
            if ($d['propuesto']) {
                $this->assertArrayNotHasKey($d['propuesto']['puesto_id'], $usados);
                $usados[$d['propuesto']['puesto_id']] = true;
                $this->assertSame($d['zona_centro_id'], $d['propuesto']['centro_id'], 'En su centro');
            }
        }
        $this->assertSame($t['asignados'], array_sum(array_column($despachos, 'asignados')));
        // Prioridad: en cada centro, nadie con menos prioridad tiene plaza si alguien con más se ha quedado sin ella
        $ultimoAsignado = [];
        $primerSinPlaza = [];
        foreach ($docentes as $d) {
            $z = $d['zona_centro_id'];
            if ($d['estado'] === 'asignado') {
                $ultimoAsignado[$z] = max($ultimoAsignado[$z] ?? 0, $d['orden']);
            } elseif ($d['estado'] === 'sin_plaza') {
                $primerSinPlaza[$z] = min($primerSinPlaza[$z] ?? PHP_INT_MAX, $d['orden']);
            }
        }
        foreach ($primerSinPlaza as $z => $o) {
            $this->assertLessThan($o, $ultimoAsignado[$z] ?? 0, "Prioridad en el centro {$z}");
        }
        // Orden de prioridad: niveles no decrecientes y, dentro del nivel, horas no crecientes
        for ($i = 1; $i < count($docentes); $i++) {
            [$a, $b] = [$docentes[$i - 1], $docentes[$i]];
            $this->assertTrue($a['nivel'] < $b['nivel'] || ($a['nivel'] === $b['nivel'] && $a['horas'] >= $b['horas']));
        }
        // Por centro y por nivel cuadran
        $this->assertSame($t['asignados'], array_sum(array_column($c['resumen']['por_centro'], 'asignados')));
        $this->assertSame($t['alcance'], array_sum(array_column($c['resumen']['por_nivel'], 'docentes')));
    }

    public function testCriterioDeExitoElDesajusteConLaMayoriaNoEmpeora(): void
    {
        $t = self::calcular(['politica' => 'titulacion'])['resumen']['totales'];
        $this->assertLessThanOrEqual($t['desajuste_actual'], $t['desajuste_escenario']);
        $this->assertSame(0, $t['puestos_fuera']);
        // Por titulación, todos los asignados están en el centro de su mayoría: solo los sin plaza cuentan como desajuste
        $this->assertSame($t['sin_plaza'], $t['desajuste_escenario']);
    }

    public function testDeterministaYNoCambiaLaOcupacionReal(): void
    {
        [, $antes] = self::api('ocupacion', 'RESUMEN');
        $a = self::calcular(['politica' => 'departamento', 'nombre' => 'A']);
        $b = self::calcular(['politica' => 'departamento', 'nombre' => 'B']);
        $this->assertSame(self::todas('escenario', 'DOCENTES', ['id' => $a['id']]), self::todas('escenario', 'DOCENTES', ['id' => $b['id']]));
        $this->assertSame($a['resumen'], $b['resumen']);
        [, $despues] = self::api('ocupacion', 'RESUMEN');
        $this->assertSame($antes['datos'], $despues['datos'], 'Un escenario es una propuesta: no toca los puestos');
    }

    public function testCambioDePoliticaYVueltaExactaAlAnterior(): void
    {
        $tit = self::calcular(['politica' => 'titulacion']);
        $listaTit = self::todas('escenario', 'DOCENTES', ['id' => $tit['id']]);
        $desp = self::todas('escenario', 'DESPACHOS', ['id' => $tit['id']]);
        $dep = self::calcular(['politica' => 'departamento']);
        $this->assertNotSame($tit['resumen'], $dep['resumen']);
        // Cambian los datos: el escenario anterior se recupera igual y avisa de que está desactualizado
        [, $o] = self::api('puesto', 'SEARCH_BY', ['estado' => 'libre', 'tam_pagina' => 1]);
        $puesto = $o['datos'][0]['id'];
        self::api('puesto', 'EDIT', ['id' => $puesto, 'estado' => 'reservado']);
        [, $vuelta] = self::api('escenario', 'SHOWCURRENT', ['id' => $tit['id']]);
        $this->assertTrue($vuelta['datos']['desactualizado']);
        $this->assertSame($tit['resumen'], $vuelta['datos']['resumen']);
        $this->assertSame($listaTit, self::todas('escenario', 'DOCENTES', ['id' => $tit['id']]));
        $this->assertSame($desp, self::todas('escenario', 'DESPACHOS', ['id' => $tit['id']]));
        self::api('puesto', 'EDIT', ['id' => $puesto, 'estado' => 'libre']);
        [, $otra] = self::api('escenario', 'SHOWCURRENT', ['id' => $tit['id']]);
        $this->assertFalse($otra['datos']['desactualizado']);
    }

    public function testHistorialConservarRenombrarYBorrar(): void
    {
        $c = self::calcular(['politica' => 'titulacion', 'departamentos_aparte' => '3', 'nombre' => 'Para la junta']);
        $this->assertSame('Para la junta', $c['nombre']);
        [$e, $r] = self::api('escenario', 'EDIT', ['id' => $c['id'], 'conservado' => 'si', 'nombre' => 'Junta de centro', 'notas' => 'Propuesta 1']);
        $this->assertSame(200, $e);
        $this->assertTrue($r['datos']['conservado']);
        $this->assertSame(['Junta de centro', 'Propuesta 1'], [$r['datos']['nombre'], $r['datos']['notas']]);
        [$e] = self::api('escenario', 'EDIT', ['id' => $c['id'], 'nombre' => '']);
        $this->assertSame(422, $e);
        // Se guardan los últimos 20 sin conservar; los conservados no se borran solos
        for ($i = 0; $i < 22; $i++) {
            self::calcular(['politica' => $i % 2 ? 'titulacion' : 'departamento']);
        }
        $lista = self::todas('escenario', 'SEARCH');
        $this->assertCount(21, $lista);
        $this->assertContains($c['id'], array_column($lista, 'id'));
        $ids = array_column($lista, 'id');
        $orden = $ids;
        rsort($orden);
        $this->assertSame($orden, $ids, "Más recientes primero");
        $cons = self::todas('escenario', 'SEARCH_BY', ['conservado' => 'si']);
        $this->assertSame([$c['id']], array_column($cons, 'id'));
        [$e] = self::api('escenario', 'DELETE', ['id' => $c['id']]);
        $this->assertSame(200, $e);
        [$e] = self::api('escenario', 'SHOWCURRENT', ['id' => $c['id']]);
        $this->assertSame(404, $e);
    }

    public function testValidaciones(): void
    {
        foreach ([['politica' => 'otra'], ['departamentos_aparte' => 'NO_EXISTE'], ['nombre' => str_repeat('x', 121)], ['curso_academico' => '2026/28']] as $p) {
            [$e, $r] = self::api('asignacion', 'CALCULAR', $p);
            $this->assertSame(422, $e, json_encode($p));
            $this->assertSame('VALIDACION', $r['codigo']);
        }
        [$e] = self::api('asignacion', 'CALCULAR', [], true, 'GET');
        $this->assertSame(405, $e);
        [$e] = self::api('escenario', 'DOCENTES', ['id' => 999999]);
        $this->assertSame(404, $e);
        $c = self::calcular([]);
        [$e] = self::api('escenario', 'DOCENTES', ['id' => $c['id'], 'estado' => 'raro']);
        $this->assertSame(422, $e);
        [$e] = self::api('escenario', 'DESPACHOS', ['id' => $c['id'], 'centro_id' => 'x']);
        $this->assertSame(422, $e);
        [$e, $r] = self::api('asignacion', 'REGLAS');
        $this->assertSame(200, $e);
        $this->assertSame(['Catedráticos', 'Titulares', 'Resto del profesorado', 'Investigadores'], array_column($r['datos']['prioridad'], 'nombre'));
        $this->assertSame('FCIEN', array_values(array_filter($r['datos']['departamentos'], function ($d) { return $d['codigo'] === 'MATEMATICAS'; }))[0]['centro_codigo']);
    }

    public function testTutoriasEnElCensoYEfectoEnLaAsignacion(): void
    {
        $tit = self::todas('docente', 'SEARCH_BY', ['tutorias' => 'no']);
        $this->assertSame(['D0002', 'D0060', 'D0090', 'D0095'], array_column($tit, 'identificador'));
        $d = $tit[0];
        [$e] = self::api('docente', 'EDIT', ['id' => $d['id'], 'tutorias' => 2]);
        $this->assertSame(422, $e);
        [$e, $r] = self::api('docente', 'EDIT', ['id' => $d['id'], 'tutorias' => 1]);
        $this->assertSame([200, 1], [$e, $r['datos']['tutorias']]);
        $c = self::calcular(['politica' => 'titulacion']);
        $this->assertSame(3, $c['resumen']['totales']['excluidos']);
        // Sin enviar tutorías, se conserva el valor
        [, $r] = self::api('docente', 'EDIT', ['id' => $d['id'], 'nombre' => $d['nombre']]);
        $this->assertSame(1, $r['datos']['tutorias']);
        self::api('docente', 'EDIT', ['id' => $d['id'], 'tutorias' => 0]);
        // Alta sin indicar tutorías: por defecto, sí
        [$e, $r] = self::api('docente', 'ADD', ['identificador' => 'E4TUT', 'nombre' => 'Prueba E4', 'categoria_id' => $d['categoria_id'], 'departamento_id' => $d['departamento_id']]);
        $this->assertSame([201, 1], [$e, $r['datos']['tutorias']]);
        self::api('docente', 'DELETE', ['id' => $r['datos']['id']]);
    }
}
