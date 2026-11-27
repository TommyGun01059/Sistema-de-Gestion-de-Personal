<?php
use PHPUnit\Framework\TestCase;

/**
 * Mayoría docente (RF-04): casos de referencia del cálculo puro, sin BD.
 * Filas: [docente_id, titulacion_id, titulacion_codigo, centro_id, centro_codigo, horas, asignaturas]
 */
final class MayoriaTest extends TestCase
{
    private const A = [1, 'ESEI'];
    private const B = [2, 'FCED'];
    private const C = [3, 'FCIEN'];

    private static function fila(int $doc, int $tit, string $cod, ?array $centro, float $horas, int $asig = 1): array
    {
        return [$doc, $tit, $cod, $centro[0] ?? null, $centro[1] ?? null, $horas, $asig];
    }

    private static function calc(array $filas, array $despachos = [], array $config = []): array
    {
        return Mayoria::calcular($filas, $despachos, Mayoria::reglas(['mayoria' => $config]));
    }

    public function testUnaSolaTitulacion(): void
    {
        $m = self::calc([self::fila(7, 10, 'GII', self::A, 120)])[7];
        $this->assertSame(10, $m['titulacion_id']);
        $this->assertSame(1, $m['centro_id']);
        $this->assertSame(100.0, $m['titulacion_porcentaje']);
        $this->assertSame(100.0, $m['centro_porcentaje']);
        $this->assertFalse($m['empate_titulacion']);
        $this->assertSame('horas', $m['regla_titulacion']);
        $this->assertSame('horas', $m['regla_centro']);
    }

    public function testGanaLaTitulacionConMasHoras(): void
    {
        $m = self::calc([self::fila(1, 10, 'GII', self::A, 60), self::fila(1, 20, 'GEP', self::B, 60.01)])[1];
        $this->assertSame('GEP', $m['titulacion_codigo']);   // la diferencia de un céntimo de hora cuenta
        $this->assertFalse($m['empate_titulacion']);
    }

    public function testCentroPorSumaDeHorasAunqueLaTitulacionMayoritariaSeaDeOtro(): void
    {
        // GEP (FCED) 50 h es la titulación con más horas, pero en ESEI suma 40 + 30 = 70 h
        $m = self::calc([self::fila(1, 20, 'GEP', self::B, 50), self::fila(1, 10, 'GII', self::A, 40), self::fila(1, 11, 'MII', self::A, 30)])[1];
        $this->assertSame('GEP', $m['titulacion_codigo']);
        $this->assertSame('ESEI', $m['centro_codigo']);
        $this->assertEquals(70.0, $m['centro_horas']);
        $this->assertTrue($m['titulacion_en_otro_centro']);
        $this->assertCount(2, $m['por_centro']);
    }

    public function testModoCentroDeLaTitulacion(): void
    {
        $filas = [self::fila(1, 20, 'GEP', self::B, 50), self::fila(1, 10, 'GII', self::A, 40), self::fila(1, 11, 'MII', self::A, 30)];
        $m = self::calc($filas, [], ['centro' => 'titulacion'])[1];
        $this->assertSame('FCED', $m['centro_codigo']);
        $this->assertSame('titulacion', $m['regla_centro']);
        $this->assertFalse($m['titulacion_en_otro_centro']);
    }

    public function testEmpateResueltoPorCentroDelDespacho(): void
    {
        $filas = [self::fila(1, 10, 'GII', self::A, 30), self::fila(1, 20, 'GEP', self::B, 30)];
        $m = self::calc($filas, [1 => [2]])[1];   // su despacho está en FCED
        $this->assertTrue($m['empate_titulacion']);
        $this->assertSame('GEP', $m['titulacion_codigo']);
        $this->assertSame('centro_despacho', $m['regla_titulacion']);
        $this->assertTrue($m['empate_centro']);
        $this->assertSame('FCED', $m['centro_codigo']);
        $this->assertSame('centro_despacho', $m['regla_centro']);
    }

    public function testEmpateResueltoPorCentroMayoritario(): void
    {
        // GII y GEP empatan a 30 h, pero ESEI suma además 10 h de MII
        $filas = [self::fila(1, 10, 'GII', self::A, 30), self::fila(1, 20, 'GEP', self::B, 30), self::fila(1, 11, 'MII', self::A, 10)];
        $m = self::calc($filas)[1];
        $this->assertSame('GII', $m['titulacion_codigo']);
        $this->assertSame('centro_mayoritario', $m['regla_titulacion']);
        $this->assertSame('ESEI', $m['centro_codigo']);
        $this->assertFalse($m['empate_centro']);
    }

    public function testEmpateResueltoPorMasAsignaturas(): void
    {
        $filas = [self::fila(1, 10, 'GII', self::A, 30, 1), self::fila(1, 11, 'MII', self::A, 30, 3)];
        $m = self::calc($filas)[1];
        $this->assertSame('MII', $m['titulacion_codigo']);
        $this->assertSame('mas_asignaturas', $m['regla_titulacion']);
    }

    public function testEmpateTotalSeResuelvePorCodigoYEsDeterminista(): void
    {
        $filas = [self::fila(1, 11, 'MII', self::A, 30), self::fila(1, 20, 'GEP', self::B, 30), self::fila(1, 30, 'GCTA', self::C, 30)];
        $m1 = self::calc($filas)[1];
        $m2 = self::calc(array_reverse($filas))[1];
        $this->assertSame('GCTA', $m1['titulacion_codigo']);
        $this->assertSame('codigo', $m1['regla_titulacion']);
        // El centro: tres centros a 30 h; ninguno es el del despacho; gana el de la titulación mayoritaria
        $this->assertSame('FCIEN', $m1['centro_codigo']);
        $this->assertSame('centro_titulacion', $m1['regla_centro']);
        $this->assertSame($m1, $m2, 'El orden de las filas no cambia el resultado');
    }

    public function testReglasConfigurables(): void
    {
        $filas = [self::fila(1, 10, 'GII', self::A, 30, 1), self::fila(1, 20, 'GEP', self::B, 30, 4)];
        // Por defecto, con su despacho en ESEI, gana GII por centro_despacho
        $this->assertSame('GII', self::calc($filas, [1 => [1]])[1]['titulacion_codigo']);
        // Si mas_asignaturas va primero, gana GEP
        $m = self::calc($filas, [1 => [1]], ['desempate_titulacion' => ['mas_asignaturas', 'centro_despacho']])[1];
        $this->assertSame('GEP', $m['titulacion_codigo']);
        $this->assertSame('mas_asignaturas', $m['regla_titulacion']);
        // Reglas desconocidas se ignoran y «codigo» siempre cierra la lista
        $r = Mayoria::reglas(['mayoria' => ['desempate_titulacion' => ['inventada', 'codigo', 'mas_asignaturas'], 'centro' => 'raro']]);
        $this->assertSame(['mas_asignaturas', 'codigo'], $r['desempate_titulacion']);
        $this->assertSame('horas_centro', $r['centro']);
    }

    public function testTitulacionSinCentro(): void
    {
        $m = self::calc([self::fila(1, 40, 'MOOC', null, 50), self::fila(1, 10, 'GII', self::A, 10)])[1];
        $this->assertSame('MOOC', $m['titulacion_codigo']);
        $this->assertSame('ESEI', $m['centro_codigo']);   // solo cuentan las horas con centro
        $this->assertEquals(10.0, $m['centro_horas']);
        $solo = self::calc([self::fila(2, 40, 'MOOC', null, 50)])[2];
        $this->assertNull($solo['centro_id']);
        $this->assertNull($solo['regla_centro']);
    }

    public function testDocenteSinHorasNoApareceYLosTotalesCuadran(): void
    {
        $r = self::calc([self::fila(1, 10, 'GII', self::A, 22.5), self::fila(1, 20, 'GEP', self::B, 7.25), self::fila(1, 11, 'MII', self::A, 0.1)]);
        $this->assertArrayNotHasKey(2, $r);
        $m = $r[1];
        // Tolerancia cero: la suma de los desgloses es exactamente el total (en céntimos)
        $this->assertSame(2985, (int)round($m['horas'] * 100));
        $this->assertSame(2985, array_sum(array_map(function ($t) { return (int)round($t['horas'] * 100); }, $m['por_titulacion'])));
        $this->assertSame(2985, array_sum(array_map(function ($c) { return (int)round($c['horas'] * 100); }, $m['por_centro'])));
        $this->assertEquals(22.6, $m['centro_horas']);
    }

    public function testDocenciaEnVariosCentrosConEmpateDeCentro(): void
    {
        // Dos titulaciones en centros distintos a igualdad de horas y sin despacho: decide la titulación (código)
        $m = self::calc([self::fila(1, 20, 'GEP', self::B, 40), self::fila(1, 30, 'GCTA', self::C, 40)])[1];
        $this->assertSame('GCTA', $m['titulacion_codigo']);
        $this->assertTrue($m['empate_centro']);
        $this->assertSame('FCIEN', $m['centro_codigo']);
        $this->assertFalse($m['titulacion_en_otro_centro']);
    }
}
