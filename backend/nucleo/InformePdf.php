<?php
/**
 * Maquetación de los informes PDF (E5) sobre FPDF: cabecera, pie con número de
 * página y tablas con anchos ajustados al contenido y cabecera repetida en cada
 * página. Los textos llegan ya en Windows-1252 (Exportador::w).
 */
require_once dirname(__DIR__) . '/lib/fpdf/fpdf.php';

class InformePdf extends FPDF
{
    /** @var string */
    public $titulo = '';
    /** @var string */
    public $pie = '';

    private const ALTO_FILA = 5.0;
    private const RELLENO = 1.6;

    public function Header()
    {
        $this->SetFont('Helvetica', 'B', 13);
        $this->SetTextColor(20, 40, 80);
        $this->Cell(0, 7, $this->titulo, 0, 1);
        $this->SetDrawColor(20, 40, 80);
        $this->Line($this->lMargin, $this->GetY(), $this->w - $this->rMargin, $this->GetY());
        $this->SetTextColor(0, 0, 0);
        $this->Ln(2);
    }

    public function Footer()
    {
        $this->SetY(-10);
        $this->SetFont('Helvetica', '', 7);
        $this->SetTextColor(110, 110, 110);
        $this->Cell(0, 5, $this->pie, 0, 0, 'L');
        $this->Cell(0, 5, Exportador::w('Página ') . $this->PageNo() . ' / {nb}', 0, 0, 'R');
        $this->SetTextColor(0, 0, 0);
    }

    /**
     * Tabla con anchos proporcionales al texto más largo de cada columna (con
     * tope) y textos recortados con «...» si no caben. Los números van a la derecha.
     */
    public function tabla(array $cab, array $filas): void
    {
        $ancho = $this->w - $this->lMargin - $this->rMargin;
        // Se mide en negrita (las filas de total lo van) para que nada se recorte de más
        $this->SetFont('Helvetica', 'B', 8);
        $n = count($cab);
        $medidas = array_fill(0, $n, 0.0);
        $numerica = array_fill(0, $n, true);
        foreach ($filas as $f) {
            foreach ($f as $i => $v) {
                $medidas[$i] = max($medidas[$i], min(70.0, $this->GetStringWidth($v)));
                if ($v !== '' && !preg_match('/^[+\-]?\d+(,\d+)?( %)?$/', $v) && $v !== '-') {
                    $numerica[$i] = false;
                }
            }
        }
        // Las columnas numéricas se quedan con lo que necesitan (cabecera incluida);
        // las de texto se reparten el resto. Si aun así no cabe, se escala todo.
        $this->SetFont('Helvetica', 'B', 8);
        $fijo = 0.0;
        $texto = 0.0;
        foreach ($cab as $i => $c) {
            $hc = $this->GetStringWidth($c);
            $medidas[$i] = ($numerica[$i] ? max($medidas[$i], $hc) : max($medidas[$i], min(30.0, $hc))) + 2 * self::RELLENO;
            if ($numerica[$i]) {
                $fijo += $medidas[$i];
            } else {
                $texto += $medidas[$i];
            }
        }
        $anchos = $medidas;
        if ($fijo + $texto > $ancho) {
            // Cada columna de texto conserva hasta 18 mm; solo se recorta lo que pase de ahí.
            $minimos = [];
            $exceso = 0.0;
            foreach ($medidas as $i => $m) {
                if (!$numerica[$i]) {
                    $minimos[$i] = min($m, 18.0);
                    $exceso += $m - $minimos[$i];
                }
            }
            $disponible = $ancho - $fijo - array_sum($minimos);
            if ($disponible >= 0) {
                foreach ($minimos as $i => $min) {
                    $anchos[$i] = $min + ($exceso > 0 ? ($medidas[$i] - $min) * min(1.0, $disponible / $exceso) : 0);
                }
            } else {
                foreach ($anchos as $i => $m) {
                    $anchos[$i] = $m * $ancho / ($fijo + $texto);
                }
            }
        }

        $this->cabeceraTabla($cab, $anchos);
        $this->SetFont('Helvetica', '', 8);
        foreach ($filas as $k => $f) {
            if ($this->GetY() + self::ALTO_FILA > $this->PageBreakTrigger) {
                $this->AddPage($this->CurOrientation);
                $this->cabeceraTabla($cab, $anchos);
                $this->SetFont('Helvetica', '', 8);
            }
            $total = isset($f[0]) && ($f[0] === 'TOTAL');
            $this->SetFont('Helvetica', $total ? 'B' : '', 8);
            $this->SetFillColor(244, 246, 250);
            foreach ($f as $i => $v) {
                $this->Cell($anchos[$i], self::ALTO_FILA, $this->recortar($v, $anchos[$i] - 2 * self::RELLENO), 'B', 0,
                    $numerica[$i] ? 'R' : 'L', $k % 2 === 1);
            }
            $this->Ln();
        }
    }

    private function cabeceraTabla(array $cab, array $anchos): void
    {
        $this->SetFont('Helvetica', 'B', 8);
        $this->SetFillColor(20, 40, 80);
        $this->SetTextColor(255, 255, 255);
        foreach ($cab as $i => $c) {
            $this->Cell($anchos[$i], self::ALTO_FILA + 1, $this->recortar($c, $anchos[$i] - 2 * self::RELLENO), 0, 0, 'L', true);
        }
        $this->Ln();
        $this->SetTextColor(0, 0, 0);
    }

    private function recortar(string $s, float $max): string
    {
        if ($this->GetStringWidth($s) <= $max) {
            return $s;
        }
        while ($s !== '' && $this->GetStringWidth($s . '...') > $max) {
            $s = substr($s, 0, -1);
        }
        return $s . '...';
    }
}

