<?php
use PHPUnit\Framework\TestCase;

/** Base de las pruebas: cliente HTTP mínimo y login compartido. */
abstract class ApiTestCase extends TestCase
{
    /** @var string */
    public static $base = '';
    /** @var string|null */
    protected static $token = null;

    /**
     * Llama a la API. GET para lecturas; POST JSON para el resto.
     * @return array{0:int,1:array}
     */
    protected static function api(string $controlador, string $accion, array $params = [], $token = true, string $metodo = ''): array
    {
        if ($token === true) {
            $token = self::token();
        }
        $escribe = in_array($accion, ['ADD', 'EDIT', 'DELETE', 'LOGIN', 'LOGOUT', 'VALIDAR', 'APLICAR', 'DESCARTAR', 'VINCULAR', 'CALCULAR'], true);
        $metodo = $metodo ?: ($escribe ? 'POST' : 'GET');
        $cabeceras = ['Accept: application/json'];
        if ($token) {
            $cabeceras[] = 'Authorization: Bearer ' . $token;
        }
        $url = self::$base . '?' . http_build_query(['controlador' => $controlador, 'action' => $accion]);
        $opciones = ['method' => $metodo, 'ignore_errors' => true, 'timeout' => 10];
        if ($metodo === 'POST') {
            $cabeceras[] = 'Content-Type: application/json';
            $opciones['content'] = json_encode($params);
        } elseif ($params) {
            $url .= '&' . http_build_query($params);
        }
        $opciones['header'] = implode("\r\n", $cabeceras);
        $cuerpo = file_get_contents($url, false, stream_context_create(['http' => $opciones]));
        preg_match('#HTTP/\S+ (\d{3})#', $http_response_header[0], $m);
        $json = json_decode((string)$cuerpo, true);
        if (!is_array($json)) {
            throw new RuntimeException("Respuesta no JSON ({$m[1]}): " . substr((string)$cuerpo, 0, 300));
        }
        return [(int)$m[1], $json];
    }

    protected static function token(): string
    {
        if (self::$token === null) {
            [$estado, $r] = self::api('auth', 'LOGIN', ['login' => 'prueba', 'clave' => 'prueba1234'], false);
            if ($estado !== 200) {
                throw new RuntimeException('No se pudo iniciar sesión en las pruebas: ' . json_encode($r));
            }
            self::$token = $r['datos']['token'];
        }
        return self::$token;
    }

    /** Primera planta disponible (datos demo). */
    protected static function unaPlanta(): array
    {
        [, $r] = self::api('planta', 'SEARCH', ['tam_pagina' => 1]);
        return $r['datos'][0];
    }

    protected static function nuevoDespacho(int $capacidad, string $tipologia = 'compartido'): int
    {
        static $n = 0;
        $n++;
        [$estado, $r] = self::api('despacho', 'ADD', [
            'planta_id' => self::unaPlanta()['id'],
            'codigo' => 'T' . getmypid() % 1000 . '.' . $n,
            'capacidad' => $capacidad,
            'tipologia' => $tipologia,
        ]);
        if ($estado !== 201) {
            throw new RuntimeException('No se pudo crear el despacho de prueba: ' . json_encode($r));
        }
        return (int)$r['datos']['id'];
    }
}
