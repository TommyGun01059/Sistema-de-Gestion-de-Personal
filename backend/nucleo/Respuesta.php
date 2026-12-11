<?php
/**
 * Envío de respuestas JSON y cabeceras CORS.
 */
class Respuesta
{
    public static function cors(array $config): void
    {
        $permitidos = $config['cors']['origenes'] ?? ['*'];
        $origen = $_SERVER['HTTP_ORIGIN'] ?? '';
        if (in_array('*', $permitidos, true)) {
            header('Access-Control-Allow-Origin: *');
        } elseif ($origen !== '' && in_array($origen, $permitidos, true)) {
            header('Access-Control-Allow-Origin: ' . $origen);
            header('Vary: Origin');
        }
        header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
        header('Access-Control-Allow-Headers: Authorization, Content-Type');
        header('Access-Control-Max-Age: 600');
    }

    public static function enviar(int $estado, array $cuerpo): void
    {
        http_response_code($estado);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');
        echo json_encode($cuerpo, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION);
    }

    /** Envía un fichero para descargar (exportaciones CSV/PDF). */
    public static function archivo(array $a): void
    {
        http_response_code(200);
        header('Content-Type: ' . $a['tipo']);
        header('Content-Disposition: attachment; filename="' . preg_replace('/[^A-Za-z0-9._-]/', '_', $a['nombre']) . '"');
        header('Content-Length: ' . strlen($a['contenido']));
        header('Access-Control-Expose-Headers: Content-Disposition');
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');
        echo $a['contenido'];
    }
}
