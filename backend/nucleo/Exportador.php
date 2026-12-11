<?php
/**
 * Exportación de un escenario y de una comparación en CSV y PDF (E5).
 *
 * CSV: UTF-8 con BOM y «;» como separador, para que Excel en español lo abra
 * directamente. Igual en el modo demo (frontend/js/comparador.js).
 * PDF: FPDF (backend/lib/fpdf), A4 apaisado, solo con las fuentes estándar.
 */
class Exportador
{
    public const FORMATOS = ['csv' => 'text/csv; charset=utf-8', 'pdf' => 'application/pdf'];

    private const ESTADOS = ['asignado' => 'Asignado', 'sin_plaza' => 'Sin plaza', 'excluido' => 'Excluido'];
    private const CAMBIOS = ['mantiene' => 'Mantiene', 'cambia' => 'Cambia', 'nuevo' => 'Nuevo', 'pierde' => 'Pierde', 'sin_cambio' => 'Sin puesto'];
    private const POLITICAS = ['titulacion' => 'Por titulación', 'departamento' => 'Por departamento'];

    // ================================================================ contenido (común a CSV y PDF)

    /** Secciones del informe de un escenario: [titulo, cabeceras, filas][]. */
    public static function seccionesEscenario(array $cab, array $tablas, array $docentes): array
    {
        $centros = [];
        foreach (array_merge($tablas['por_centro'], [$tablas['total']]) as $c) {
            $centros[] = [$c['codigo'], $c['nombre'], $c['demanda'], $c['puestos_disponibles'], $c['balance'], $c['deficit_puestos'],
                          $c['despachos_necesarios'], $c['despachos_disponibles'], $c['despachos_usados'], $c['despachos_vacios'],
                          $c['asignados'], $c['sin_plaza'], self::pct($c['ocupacion'])];
        }
        $edificios = [];
        foreach ($tablas['por_edificio'] as $e) {
            $edificios[] = [$e['centro_codigo'], $e['codigo'], $e['despachos'], $e['despachos_usados'], $e['despachos_vacios'],
                            $e['puestos_disponibles'], $e['asignados'], $e['puestos_libres'], $e['puestos_fijos'], self::pct($e['ocupacion'])];
        }
        $docs = [];
        foreach ($docentes as $d) {
            $docs[] = [$d['orden'], $d['identificador'], $d['nombre'], $d['categoria_codigo'], $d['departamento_codigo'], $d['zona_centro_codigo'],
                       self::ESTADOS[$d['estado']] ?? $d['estado'], self::CAMBIOS[$d['cambio']] ?? $d['cambio'],
                       Comparador::textoPuesto($d['actual']), Comparador::textoPuesto($d['propuesto'])];
        }
        return [
            ['Despachos necesarios frente a disponibles por centro',
             ['Centro', 'Nombre', 'Demanda', 'Puestos disp.', 'Balance', 'Déficit', 'Desp. necesarios', 'Desp. disponibles', 'Desp. ocupados',
              'Desp. vacíos', 'Asignados', 'Sin plaza', 'Ocupación'], $centros],
            ['Resumen por edificio',
             ['Centro', 'Edificio', 'Despachos', 'Ocupados', 'Vacíos', 'Puestos disp.', 'Asignados', 'Libres', 'Fijos', 'Ocupación'], $edificios],
            ['Asignación por docente',
             ['Orden', 'Identificador', 'Docente', 'Cat.', 'Dpto.', 'Centro', 'Resultado', 'Cambio', 'Puesto actual', 'Puesto propuesto'], $docs],
        ];
    }

    public static function datosEscenario(array $cab): array
    {
        $p = $cab['parametros'];
        return [
            ['Escenario', $cab['nombre'] . ' (id ' . $cab['id'] . ')'],
            ['Curso', $cab['curso_academico']],
            ['Política', self::POLITICAS[$cab['politica']] ?? $cab['politica']],
            ['Departamentos aparte', $p['departamentos_aparte'] ? implode(', ', $p['departamentos_aparte']) : '—'],
            ['Mantener puestos actuales', $p['mantener'] ? 'Sí' : 'No'],
            ['Calculado', $cab['creado']],
        ];
    }

    /** Secciones de una comparación. */
    public static function seccionesComparacion(array $cmp, array $docentes): array
    {
        $nombres = array_map(function ($e) {
            return $e['nombre'];
        }, $cmp['escenarios']);
        $cabInd = ['Indicador'];
        foreach ($nombres as $i => $n) {
            $cabInd[] = self::letra($i) . '. ' . $n;
            if ($i > 0) {
                $cabInd[] = 'Dif. ' . self::letra($i) . '−A';
            }
        }
        $ind = [];
        foreach ($cmp['indicadores'] as $x) {
            $f = [$x['nombre']];
            foreach ($x['valores'] as $i => $v) {
                $f[] = $v;
                if ($i > 0) {
                    $f[] = self::signo($x['diferencias'][$i]);
                }
            }
            $ind[] = $f;
        }
        $metricas = ['demanda' => 'Demanda', 'puestos_disponibles' => 'Puestos disponibles', 'balance' => 'Balance',
                     'despachos_necesarios' => 'Despachos necesarios', 'despachos_disponibles' => 'Despachos disponibles', 'sin_plaza' => 'Sin plaza'];
        $cabCen = ['Centro', 'Dato'];
        foreach ($nombres as $i => $n) {
            $cabCen[] = self::letra($i);
        }
        $cen = [];
        foreach ($cmp['por_centro'] as $c) {
            foreach ($metricas as $k => $et) {
                $f = [$c['codigo'], $et];
                foreach ($c['valores'] as $v) {
                    $f[] = $v === null ? '—' : $v[$k];
                }
                $cen[] = $f;
            }
        }
        $cabDoc = ['Identificador', 'Docente', 'Dpto.'];
        foreach ($nombres as $i => $n) {
            $cabDoc[] = self::letra($i) . ' resultado';
            $cabDoc[] = self::letra($i) . ' puesto';
        }
        $doc = [];
        foreach ($docentes as $d) {
            if (!$d['distinto']) {
                continue;
            }
            $f = [$d['identificador'], $d['nombre'], $d['departamento_codigo']];
            foreach ($d['valores'] as $v) {
                $f[] = $v === null ? '—' : (self::ESTADOS[$v['estado']] ?? $v['estado']);
                $f[] = $v === null ? '' : Comparador::textoPuesto($v['propuesto']);
            }
            $doc[] = $f;
        }
        return [
            ['Indicadores (diferencias respecto a A)', $cabInd, $ind],
            ['Despachos necesarios frente a disponibles por centro', $cabCen, $cen],
            ['Docentes con resultado distinto (' . count($doc) . ' de ' . count($docentes) . ')', $cabDoc, $doc],
        ];
    }

    public static function datosComparacion(array $cmp): array
    {
        $r = [];
        foreach ($cmp['escenarios'] as $i => $e) {
            $r[] = [self::letra($i), $e['nombre'] . ' (id ' . $e['id'] . ', ' . (self::POLITICAS[$e['politica']] ?? $e['politica']) . ', ' . $e['curso_academico'] . ')'];
        }
        foreach ($cmp['avisos'] as $a) {
            $r[] = ['Aviso', $a];
        }
        return $r;
    }

    public static function letra(int $i): string
    {
        return chr(65 + $i);
    }

    public static function signo($v): string
    {
        if ($v === null) {
            return '';
        }
        return $v > 0 ? '+' . $v : (string)$v;
    }

    private static function pct(float $v): string
    {
        return str_replace('.', ',', number_format($v, 1, '.', '')) . ' %';
    }

    // ================================================================ CSV

    public static function csv(string $titulo, array $datos, array $secciones): string
    {
        $lineas = [self::lineaCsv(['PODSpace · ' . $titulo])];
        foreach ($datos as $d) {
            $lineas[] = self::lineaCsv($d);
        }
        foreach ($secciones as [$t, $cab, $filas]) {
            $lineas[] = '';
            $lineas[] = self::lineaCsv([$t]);
            $lineas[] = self::lineaCsv($cab);
            foreach ($filas as $f) {
                $lineas[] = self::lineaCsv($f);
            }
        }
        return "\u{FEFF}" . implode("\r\n", $lineas) . "\r\n";
    }

    public static function lineaCsv(array $campos): string
    {
        return implode(';', array_map([self::class, 'campoCsv'], $campos));
    }

    /** Entrecomilla si hace falta y neutraliza fórmulas (=, +, -, @) en los textos que no son números. */
    public static function campoCsv($v): string
    {
        if ($v === null) {
            return '';
        }
        if (is_bool($v)) {
            return $v ? 'Sí' : 'No';
        }
        if (is_int($v) || is_float($v)) {
            return str_replace('.', ',', (string)$v);
        }
        $v = (string)$v;
        if ($v !== '' && strpos('=+-@', $v[0]) !== false && !preg_match('/^[+-]\d+(,\d+)?$/', $v)) {
            $v = "'" . $v;
        }
        if (preg_match('/[;"\r\n]/', $v)) {
            $v = '"' . str_replace('"', '""', $v) . '"';
        }
        return $v;
    }

    // ================================================================ PDF

    public static function pdf(string $titulo, array $datos, array $secciones): string
    {
        require_once dirname(__DIR__) . '/lib/fpdf/fpdf.php';
        $pdf = new InformePdf('L', 'mm', 'A4');
        $pdf->titulo = self::w('PODSpace · ' . $titulo);
        $pdf->pie = self::w('Generado el ' . gmdate('d/m/Y H:i') . ' UTC · PODSpace ' . PODSPACE_VERSION);
        $pdf->SetCompression(function_exists('gzcompress'));
        $pdf->SetAutoPageBreak(true, 14);
        $pdf->SetMargins(10, 12, 10);
        $pdf->AliasNbPages();
        $pdf->AddPage();

        $pdf->SetFont('Helvetica', '', 9);
        foreach ($datos as [$k, $v]) {
            $pdf->SetFont('Helvetica', 'B', 9);
            $pdf->Cell(45, 5, self::w($k), 0, 0);
            $pdf->SetFont('Helvetica', '', 9);
            $pdf->MultiCell(0, 5, self::w((string)$v), 0, 'L');
        }
        foreach ($secciones as [$t, $cab, $filas]) {
            $pdf->Ln(3);
            $pdf->SetFont('Helvetica', 'B', 11);
            $pdf->Cell(0, 7, self::w($t), 0, 1);
            if (!$filas) {
                $pdf->SetFont('Helvetica', 'I', 9);
                $pdf->Cell(0, 6, self::w('Sin filas.'), 0, 1);
                continue;
            }
            $pdf->tabla(array_map([self::class, 'w'], $cab), array_map(function ($f) {
                return array_map(function ($v) {
                    return self::w(is_float($v) ? str_replace('.', ',', (string)$v) : (string)$v);
                }, $f);
            }, $filas));
        }
        return $pdf->Output('S');
    }

    /** UTF-8 → Windows-1252, que es lo que entienden las fuentes estándar de FPDF. */
    public static function w(string $s): string
    {
        $s = strtr($s, ['−' => '-', '«' => '"', '»' => '"', '—' => '-', '–' => '-', '…' => '...']);
        if (function_exists('iconv')) {
            $r = @iconv('UTF-8', 'Windows-1252//TRANSLIT', $s);
            if ($r !== false) {
                return $r;
            }
        }
        return mb_convert_encoding($s, 'Windows-1252', 'UTF-8');
    }
}
