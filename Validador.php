<?php
/**
 * Validación y normalización de los datos de entrada según la definición de
 * campos de cada entidad. Devuelve los valores limpios y un mapa
 * campo => mensaje con los errores (vacío si todo es correcto).
 *
 * Tipos: texto, entero, decimal, opcion, fk.
 */
class Validador
{
    public static function validar(array $definiciones, array $datos): array
    {
        $limpios = [];
        $errores = [];
        foreach ($definiciones as $campo => $def) {
            $etiqueta = $def['etiqueta'] ?? $campo;
            $valor = array_key_exists($campo, $datos) ? $datos[$campo] : null;
            if (is_string($valor)) {
                $valor = trim($valor);
                if ($valor === '') {
                    $valor = null;
                }
            }
            if ($valor === null) {
                if (!empty($def['requerido'])) {
                    $errores[$campo] = "El campo «{$etiqueta}» es obligatorio.";
                }
                $limpios[$campo] = null;
                continue;
            }
            $error = null;
            switch ($def['tipo']) {
                case 'texto':
                    if (!is_scalar($valor)) {
                        $error = "«{$etiqueta}» debe ser un texto.";
                        break;
                    }
                    $valor = (string)$valor;
                    if (!empty($def['mayusculas'])) {
                        $valor = mb_strtoupper($valor, 'UTF-8');
                    }
                    if (isset($def['max']) && mb_strlen($valor, 'UTF-8') > $def['max']) {
                        $error = "«{$etiqueta}» admite como máximo {$def['max']} caracteres.";
                    } elseif (isset($def['patron']) && !preg_match($def['patron'], $valor)) {
                        $error = $def['mensaje_patron'] ?? "«{$etiqueta}» tiene un formato no válido.";
                    }
                    break;

                case 'entero':
                case 'fk':
                    if (is_int($valor) || (is_string($valor) && preg_match('/^-?\d+$/', $valor))) {
                        $valor = (int)$valor;
                    } elseif (is_float($valor) && floor($valor) == $valor) {
                        $valor = (int)$valor;
                    } else {
                        $error = "«{$etiqueta}» debe ser un número entero.";
                        break;
                    }
                    $min = $def['tipo'] === 'fk' ? 1 : ($def['min'] ?? null);
                    $max = $def['max'] ?? null;
                    if ($def['tipo'] === 'fk' && $valor < 1) {
                        $error = "Seleccione un valor válido para «{$etiqueta}».";
                    } elseif ($min !== null && $max !== null && ($valor < $min || $valor > $max)) {
                        $error = "«{$etiqueta}» debe estar entre {$min} y {$max}.";
                    } elseif ($min !== null && $valor < $min) {
                        $error = "«{$etiqueta}» debe ser como mínimo {$min}.";
                    } elseif ($max !== null && $valor > $max) {
                        $error = "«{$etiqueta}» debe ser como máximo {$max}.";
                    }
                    break;

                case 'decimal':
                    if (is_string($valor)) {
                        $valor = str_replace(',', '.', $valor);
                    }
                    if (!is_numeric($valor)) {
                        $error = "«{$etiqueta}» debe ser un número.";
                        break;
                    }
                    $valor = round((float)$valor, 2);
                    if (isset($def['min']) && $valor < $def['min']) {
                        $error = "«{$etiqueta}» debe ser como mínimo {$def['min']}.";
                    } elseif (isset($def['max']) && $valor > $def['max']) {
                        $error = "«{$etiqueta}» debe ser como máximo {$def['max']}.";
                    }
                    break;

                case 'opcion':
                    $valor = is_scalar($valor) ? (string)$valor : '';
                    $permitidos = array_keys($def['valores'] ?? []);
                    if (!in_array($valor, $permitidos, true)) {
                        $error = "«{$etiqueta}» debe ser uno de: " . implode(', ', $permitidos) . '.';
                    }
                    break;
            }
            if ($error !== null) {
                $errores[$campo] = $error;
            }
            $limpios[$campo] = $valor;
        }
        return [$limpios, $errores];
    }

    /** Valida un identificador obligatorio (id) y lo devuelve como entero. */
    public static function id(array $params, string $campo = 'id'): int
    {
        $v = $params[$campo] ?? null;
        if (is_int($v) && $v > 0) {
            return $v;
        }
        if (is_string($v) && preg_match('/^\d+$/', $v) && (int)$v > 0) {
            return (int)$v;
        }
        throw new ErrorApi(422, 'VALIDACION', 'Falta un identificador válido.', [$campo => 'Debe indicar un identificador numérico.']);
    }
}
