<?php
/**
 * Error controlado de la API. Se convierte en una respuesta JSON con su
 * código HTTP, un código de error estable y, opcionalmente, errores por campo.
 */
class ErrorApi extends Exception
{
    /** @var int */
    public $estado;
    /** @var string */
    public $codigo;
    /** @var array<string,string> */
    public $errores;
    /** @var array Datos adicionales para el cliente (p. ej. la cabecera leída de un CSV) */
    public $extra;

    public function __construct(int $estado, string $codigo, string $mensaje, array $errores = [], array $extra = [])
    {
        parent::__construct($mensaje);
        $this->estado = $estado;
        $this->codigo = $codigo;
        $this->errores = $errores;
        $this->extra = $extra;
    }

    public function cuerpo(): array
    {
        $cuerpo = [
            'ok'      => false,
            'codigo'  => $this->codigo,
            'mensaje' => $this->getMessage(),
        ];
        if ($this->errores) {
            $cuerpo['errores'] = $this->errores;
        }
        return array_merge($cuerpo, $this->extra);
    }
}
