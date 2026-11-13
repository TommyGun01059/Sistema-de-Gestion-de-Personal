<?php
/** Ocupación física: puestos de cada despacho y reglas de capacidad. */
final class OcupacionTest extends ApiTestCase
{
    private static function puestos(int $despacho): array
    {
        [, $r] = self::api('despacho', 'OCUPACION', ['id' => $despacho]);
        return $r['datos']['puestos'];
    }

    private static function ocupar(int $puesto, string $quien = 'Docente 900'): array
    {
        return self::api('puesto', 'EDIT', ['id' => $puesto, 'estado' => 'ocupado', 'ocupante' => $quien, 'tipo_ocupante' => 'docente']);
    }

    public function testSeCreanTantosPuestosComoCapacidad(): void
    {
        $id = self::nuevoDespacho(3);
        $p = self::puestos($id);
        $this->assertCount(3, $p);
        $this->assertSame([1, 2, 3], array_map('intval', array_column($p, 'numero')));
        $this->assertSame(['libre'], array_values(array_unique(array_column($p, 'estado'))));
    }

    public function testOcupadoExigeOcupante(): void
    {
        $p = self::puestos(self::nuevoDespacho(1));
        [$e, $r] = self::api('puesto', 'EDIT', ['id' => $p[0]['id'], 'estado' => 'ocupado']);
        $this->assertSame(422, $e);
        $this->assertArrayHasKey('ocupante', $r['errores']);
    }

    public function testCambiarCapacidadAnadeOQuitaPuestosLibres(): void
    {
        $id = self::nuevoDespacho(2);
        $this->assertSame(200, self::api('despacho', 'EDIT', ['id' => $id, 'capacidad' => 4])[0]);
        $this->assertCount(4, self::puestos($id));
        $this->assertSame(200, self::api('despacho', 'EDIT', ['id' => $id, 'capacidad' => 1])[0]);
        $this->assertCount(1, self::puestos($id));
    }

    public function testNoSeBajaLaCapacidadPorDebajoDeLoOcupado(): void
    {
        $id = self::nuevoDespacho(2);
        foreach (self::puestos($id) as $p) {
            $this->assertSame(200, self::ocupar((int)$p['id'])[0]);
        }
        [$e, $r] = self::api('despacho', 'EDIT', ['id' => $id, 'capacidad' => 1]);
        $this->assertSame(409, $e);
        $this->assertSame('CAPACIDAD_INSUFICIENTE', $r['codigo']);
    }

    public function testDespachoLlenoNoAdmiteMasPuestos(): void
    {
        $id = self::nuevoDespacho(1);
        [$e, $r] = self::api('puesto', 'ADD', ['despacho_id' => $id, 'numero' => 2, 'estado' => 'libre']);
        $this->assertSame(409, $e);
        $this->assertSame('CAPACIDAD_COMPLETA', $r['codigo']);
    }

    public function testNoSeBorraUnDespachoOcupadoNiUnPuestoEnUso(): void
    {
        $id = self::nuevoDespacho(1);
        $p = self::puestos($id)[0];
        self::ocupar((int)$p['id']);
        [$e, $r] = self::api('despacho', 'DELETE', ['id' => $id]);
        $this->assertSame(409, $e);
        $this->assertSame('DESPACHO_OCUPADO', $r['codigo']);
        [$e, $r] = self::api('puesto', 'DELETE', ['id' => $p['id']]);
        $this->assertSame(409, $e);
        $this->assertSame('PUESTO_EN_USO', $r['codigo']);
    }

    public function testDespachoLibreSeBorraConSusPuestos(): void
    {
        $id = self::nuevoDespacho(2);
        $this->assertSame(200, self::api('despacho', 'DELETE', ['id' => $id])[0]);
        $this->assertSame(404, self::api('despacho', 'OCUPACION', ['id' => $id])[0]);
    }
}
