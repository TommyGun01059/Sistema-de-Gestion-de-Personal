<?php
/**
 * Utilidades de texto UTF-8 que NO dependen de la extensión mbstring.
 *
 * En Debian 11, `apt install php` no instala php-mbstring, y el instalador no
 * debe añadir paquetes al sistema (RNF-02). Si mbstring está disponible se
 * usa; si no, se recurre a expresiones regulares con /u y a tablas propias.
 */
class Texto
{
    private const MAYUSCULAS = [
        'á' => 'Á', 'é' => 'É', 'í' => 'Í', 'ó' => 'Ó', 'ú' => 'Ú', 'à' => 'À', 'è' => 'È', 'ì' => 'Ì', 'ò' => 'Ò', 'ù' => 'Ù',
        'ä' => 'Ä', 'ë' => 'Ë', 'ï' => 'Ï', 'ö' => 'Ö', 'ü' => 'Ü', 'â' => 'Â', 'ê' => 'Ê', 'î' => 'Î', 'ô' => 'Ô', 'û' => 'Û',
        'ñ' => 'Ñ', 'ç' => 'Ç',
    ];
    private const SIN_TILDES = [
        'á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'à' => 'a', 'è' => 'e', 'ì' => 'i', 'ò' => 'o', 'ù' => 'u',
        'ä' => 'a', 'ë' => 'e', 'ï' => 'i', 'ö' => 'o', 'ü' => 'u', 'â' => 'a', 'ê' => 'e', 'î' => 'i', 'ô' => 'o', 'û' => 'u',
        'ñ' => 'n', 'ç' => 'c', 'Á' => 'a', 'É' => 'e', 'Í' => 'i', 'Ó' => 'o', 'Ú' => 'u', 'À' => 'a', 'È' => 'e', 'Ì' => 'i',
        'Ò' => 'o', 'Ù' => 'u', 'Ä' => 'a', 'Ë' => 'e', 'Ï' => 'i', 'Ö' => 'o', 'Ü' => 'u', 'Â' => 'a', 'Ê' => 'e', 'Î' => 'i',
        'Ô' => 'o', 'Û' => 'u', 'Ñ' => 'n', 'Ç' => 'c', 'º' => 'o', 'ª' => 'a',
    ];
    /** Palabras que no cuentan para formar siglas («de», «y»…). */
    private const VACIAS = ['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'en', 'a', 'o', 'u', 'da', 'do', 'das', 'dos', 'para', 'por', 'con'];

    public static function esUtf8(string $s): bool
    {
        return preg_match('//u', $s) === 1;
    }

    public static function longitud(string $s): int
    {
        if (function_exists('mb_strlen')) {
            return mb_strlen($s, 'UTF-8');
        }
        return (int)preg_match_all('/./us', $s);
    }

    public static function mayusculas(string $s): string
    {
        if (function_exists('mb_strtoupper')) {
            return mb_strtoupper($s, 'UTF-8');
        }
        return strtr(strtoupper($s), self::MAYUSCULAS);
    }

    /** Primeros $n caracteres (no bytes). */
    public static function recortar(string $s, int $n): string
    {
        if (self::longitud($s) <= $n) {
            return $s;
        }
        preg_match('/^.{0,' . $n . '}/us', $s, $m);
        return $m[0];
    }

    /** Forma comparable: minúsculas, sin tildes, solo letras y números separados por un espacio. */
    public static function normalizar(string $s): string
    {
        $s = strtolower(strtr($s, self::SIN_TILDES));
        $s = preg_replace('/[^a-z0-9]+/', ' ', $s);
        return trim($s);
    }

    /** Clave de cabecera: «Horas lectivas» → «horas_lectivas». */
    public static function clave(string $s): string
    {
        return str_replace(' ', '_', self::normalizar($s));
    }

    /**
     * Código corto a partir de un nombre:
     * «Ingeniería de Sistemas y Automática» → ISA; «INF» → INF.
     */
    public static function codigoDesde(string $valor, int $max = 20): string
    {
        $limpio = trim($valor);
        if (preg_match('/^[A-Za-z0-9_-]{1,' . $max . '}$/', $limpio)) {
            return strtoupper($limpio);
        }
        $palabras = array_values(array_filter(explode(' ', self::normalizar($limpio)), function ($p) {
            return $p !== '' && !in_array($p, self::VACIAS, true);
        }));
        $siglas = '';
        foreach ($palabras as $p) {
            $siglas .= ctype_digit($p) ? $p : $p[0];
        }
        if (strlen($siglas) >= 2) {
            return substr(strtoupper($siglas), 0, $max);
        }
        $base = strtoupper(str_replace(' ', '_', self::normalizar($limpio)));
        return substr($base !== '' ? $base : 'X', 0, $max);
    }

    /** Parecido entre dos textos (0–100) sobre su forma normalizada. */
    public static function parecido(string $a, string $b): float
    {
        $a = self::normalizar($a);
        $b = self::normalizar($b);
        if ($a === '' || $b === '') {
            return 0.0;
        }
        if ($a === $b) {
            return 100.0;
        }
        // Uno contenido en el otro («informatica» / «dpto informatica»)
        if ((strlen($a) >= 5 && strpos($b, $a) !== false) || (strlen($b) >= 5 && strpos($a, $b) !== false)) {
            return 90.0;
        }
        similar_text($a, $b, $porcentaje);
        return round($porcentaje, 1);
    }
}
