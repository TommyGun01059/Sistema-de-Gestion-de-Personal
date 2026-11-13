<?php
/**
 * Autenticación por token Bearer (RF-09).
 *
 * El token se entrega en claro una sola vez (LOGIN) y en la base de datos se
 * guarda solo su hash SHA-256, de modo que una copia de la BD no permite
 * suplantar sesiones.
 */
class Autenticacion
{
    /** @var PDO */
    private $bd;
    /** @var int */
    private $horas;

    public function __construct(PDO $bd, array $config)
    {
        $this->bd = $bd;
        $this->horas = max(1, (int)($config['token']['horas_validez'] ?? 8));
    }

    public function iniciarSesion(string $login, string $clave): array
    {
        $st = $this->bd->prepare('SELECT id, login, nombre, rol, hash_clave FROM usuario WHERE login = ? AND activo = 1');
        $st->execute([$login]);
        $usuario = $st->fetch();
        if (!$usuario || !password_verify($clave, $usuario['hash_clave'])) {
            throw new ErrorApi(401, 'CREDENCIALES_INCORRECTAS', 'Usuario o contraseña incorrectos.');
        }

        $this->bd->exec('DELETE FROM token_acceso WHERE expira < UTC_TIMESTAMP()');

        $token = bin2hex(random_bytes(32));
        $expira = gmdate('Y-m-d H:i:s', time() + $this->horas * 3600);
        $st = $this->bd->prepare('INSERT INTO token_acceso (usuario_id, hash_token, expira) VALUES (?, ?, ?)');
        $st->execute([$usuario['id'], hash('sha256', $token), $expira]);

        return [
            'token'   => $token,
            'tipo'    => 'Bearer',
            'expira'  => str_replace(' ', 'T', $expira) . 'Z',
            'usuario' => $this->publico($usuario),
        ];
    }

    /** Devuelve el usuario del token o lanza 401. */
    public function validar(?string $token): array
    {
        if ($token === null || $token === '') {
            throw new ErrorApi(401, 'TOKEN_AUSENTE', 'Falta el token de acceso (cabecera Authorization: Bearer).');
        }
        $st = $this->bd->prepare(
            'SELECT u.id, u.login, u.nombre, u.rol, t.id AS token_id
               FROM token_acceso t JOIN usuario u ON u.id = t.usuario_id
              WHERE t.hash_token = ? AND t.expira > UTC_TIMESTAMP() AND u.activo = 1'
        );
        $st->execute([hash('sha256', $token)]);
        $fila = $st->fetch();
        if (!$fila) {
            throw new ErrorApi(401, 'TOKEN_INVALIDO', 'El token no es válido o ha caducado. Vuelva a iniciar sesión.');
        }
        $this->bd->prepare('UPDATE token_acceso SET ultimo_uso = UTC_TIMESTAMP() WHERE id = ?')->execute([$fila['token_id']]);
        return $this->publico($fila);
    }

    public function cerrarSesion(?string $token): void
    {
        if ($token) {
            $this->bd->prepare('DELETE FROM token_acceso WHERE hash_token = ?')->execute([hash('sha256', $token)]);
        }
    }

    private function publico(array $u): array
    {
        return ['id' => (int)$u['id'], 'login' => $u['login'], 'nombre' => $u['nombre'], 'rol' => $u['rol']];
    }
}
