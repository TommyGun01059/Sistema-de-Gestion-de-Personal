<?php
/**
 * Comprobación de la instalación (pública, sin datos personales):
 *   PING  versión de la aplicación y del esquema de BD
 */
class SistemaControlador extends Controlador
{
    public function acciones(): array
    {
        return ['PING'];
    }

    protected function accionPing(array $p): array
    {
        $version = (int)$this->bd->query('SELECT COALESCE(MAX(version), 0) FROM version_esquema')->fetchColumn();
        return $this->ok([
            'aplicacion' => 'PODSpace',
            'entrega' => PODSPACE_ENTREGA,
            'version' => PODSPACE_VERSION,
            'esquema' => $version,
        ], 200, 'PING_OK');
    }
}
