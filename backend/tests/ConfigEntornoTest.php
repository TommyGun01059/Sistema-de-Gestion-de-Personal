<?php
use PHPUnit\Framework\TestCase;

/** Sin config.php, la conexión se toma de las variables PODSPACE_BD_* (despliegue en Vercel). */
class ConfigEntornoTest extends TestCase
{
    private $antes;

    protected function setUp(): void
    {
        $this->antes = getenv('PODSPACE_CONFIG');
        putenv('PODSPACE_CONFIG=' . sys_get_temp_dir() . '/no-existe-' . uniqid() . '.php');
    }

    protected function tearDown(): void
    {
        putenv('PODSPACE_CONFIG=' . $this->antes);
        foreach (['HOST', 'PUERTO', 'NOMBRE', 'USUARIO', 'CLAVE'] as $v) {
            putenv('PODSPACE_BD_' . $v);
        }
    }

    public function testSinConfigPhpUsaLasVariablesDeEntorno(): void
    {
        putenv('PODSPACE_BD_HOST=bd.ejemplo');
        putenv('PODSPACE_BD_PUERTO=3307');
        putenv('PODSPACE_BD_NOMBRE=dbuni_personal');
        putenv('PODSPACE_BD_USUARIO=personal_user');
        putenv('PODSPACE_BD_CLAVE=secreta');
        $c = podspace_config();
        $this->assertSame(['host' => 'bd.ejemplo', 'puerto' => 3307, 'nombre' => 'dbuni_personal',
            'usuario' => 'personal_user', 'clave' => 'secreta'], $c['bd']);
        $this->assertSame(8, $c['token']['horas_validez']);   // el resto, de config.ejemplo.php
        $this->assertFalse($c['depuracion']);
    }

    public function testSinConfigPhpNiVariablesFallaConSinConfiguracion(): void
    {
        try {
            podspace_config();
            $this->fail('Debía fallar');
        } catch (ErrorApi $e) {
            $this->assertSame('SIN_CONFIGURACION', $e->codigo);
        }
    }
}
