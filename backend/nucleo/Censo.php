<?php
/** Utilidades comunes del censo docente: cursos académicos. */
class Censo
{
    /** Cursos con POD cargado (el más reciente primero) más el de config.php. */
    public static function cursos(PDO $bd, array $config): array
    {
        $cursos = $bd->query('SELECT DISTINCT curso_academico FROM docencia ORDER BY curso_academico DESC')->fetchAll(PDO::FETCH_COLUMN);
        $defecto = (string)($config['censo']['curso_academico'] ?? '');
        if ($defecto !== '' && !in_array($defecto, $cursos, true)) {
            $cursos[] = $defecto;
            rsort($cursos);
        }
        return array_values($cursos);
    }

    /** Curso que se muestra si no se pide otro: el último con POD o el de config.php. */
    public static function cursoPorDefecto(PDO $bd, array $config): string
    {
        $ultimo = $bd->query('SELECT MAX(curso_academico) FROM docencia')->fetchColumn();
        return $ultimo ?: (string)($config['censo']['curso_academico'] ?? '2026/27');
    }

    /** Curso pedido en la petición (parámetro curso_academico) o el de por defecto. */
    public static function cursoDe(array $params, PDO $bd, array $config): string
    {
        $c = trim((string)($params['curso_academico'] ?? ''));
        if ($c === '') {
            return self::cursoPorDefecto($bd, $config);
        }
        if (!ImportadorPod::cursoValido($c)) {
            throw new ErrorApi(422, 'VALIDACION', 'Curso académico no válido.',
                ['curso_academico' => 'Use el formato AAAA/AA con años consecutivos, p. ej. 2026/27.']);
        }
        return $c;
    }
}
