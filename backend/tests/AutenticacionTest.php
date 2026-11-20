<?php
/** RF-09: acceso con token Bearer. */
final class AutenticacionTest extends ApiTestCase
{
    public function testPingEsPublico(): void
    {
        [$estado, $r] = self::api('sistema', 'PING', [], false);
        $this->assertSame(200, $estado);
        $this->assertTrue($r['ok']);
        $this->assertSame(PODSPACE_ENTREGA, $r['datos']['entrega']);
    }

    public function testSinTokenDevuelve401(): void
    {
        [$estado, $r] = self::api('centro', 'SEARCH', [], false);
        $this->assertSame(401, $estado);
        $this->assertSame('TOKEN_AUSENTE', $r['codigo']);
    }

    public function testTokenInventadoDevuelve401(): void
    {
        [$estado, $r] = self::api('centro', 'SEARCH', [], str_repeat('a', 64));
        $this->assertSame(401, $estado);
        $this->assertFalse($r['ok']);
    }

    public function testClaveIncorrectaDevuelve401(): void
    {
        [$estado] = self::api('auth', 'LOGIN', ['login' => 'prueba', 'clave' => 'otra'], false);
        $this->assertSame(401, $estado);
    }

    public function testLoginDevuelveTokenYUsuario(): void
    {
        [$estado, $r] = self::api('auth', 'LOGIN', ['login' => 'prueba', 'clave' => 'prueba1234'], false);
        $this->assertSame(200, $estado);
        $this->assertMatchesRegularExpression('/^[a-f0-9]{64}$/', $r['datos']['token']);
        $this->assertArrayNotHasKey('clave_hash', $r['datos']['usuario']);
    }

    public function testLogoutInvalidaElToken(): void
    {
        [, $r] = self::api('auth', 'LOGIN', ['login' => 'prueba', 'clave' => 'prueba1234'], false);
        $t = $r['datos']['token'];
        $this->assertSame(200, self::api('auth', 'ME', [], $t)[0]);
        $this->assertSame(200, self::api('auth', 'LOGOUT', [], $t)[0]);
        $this->assertSame(401, self::api('auth', 'ME', [], $t)[0]);
    }

    public function testEscrituraPorGetNoSePermite(): void
    {
        [$estado] = self::api('centro', 'ADD', ['codigo' => 'X'], true, 'GET');
        $this->assertSame(405, $estado);
    }

    public function testControladorDesconocido(): void
    {
        [$estado] = self::api('aula', 'SEARCH');
        $this->assertSame(404, $estado);
    }
}
