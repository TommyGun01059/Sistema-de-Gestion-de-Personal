<?php
/**
 * Acceso:
 *   LOGIN   (pública) login + clave → token Bearer
 *   LOGOUT  invalida el token de la petición
 *   ME      datos del usuario del token
 */
class AuthControlador extends Controlador
{
    public function acciones(): array
    {
        return ['LOGIN', 'LOGOUT', 'ME'];
    }

    protected function accionLogin(array $p): array
    {
        $login = trim((string)($p['login'] ?? ''));
        $clave = (string)($p['clave'] ?? '');
        $errores = [];
        if ($login === '') {
            $errores['login'] = 'Indique el usuario.';
        }
        if ($clave === '') {
            $errores['clave'] = 'Indique la contraseña.';
        }
        if ($errores) {
            throw new ErrorApi(422, 'VALIDACION', 'Faltan las credenciales.', $errores);
        }
        return $this->ok($this->auth->iniciarSesion($login, $clave), 200, 'LOGIN_OK');
    }

    protected function accionLogout(array $p): array
    {
        $this->auth->cerrarSesion($this->peticion->token);
        return $this->ok(null, 200, 'LOGOUT_OK');
    }

    protected function accionMe(array $p): array
    {
        return $this->ok($this->usuario, 200, 'ME_OK');
    }
}
