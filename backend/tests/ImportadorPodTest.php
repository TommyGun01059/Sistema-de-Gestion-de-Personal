<?php
use PHPUnit\Framework\TestCase;

/**
 * Parser del POD (1.2.4.1): formatos cambiantes y tablas extensas.
 * Pruebas unitarias: no usan la BD.
 */
final class ImportadorPodTest extends TestCase
{
    /** @var ImportadorPod */
    private $imp;

    private const CABECERA = ['curso_academico', 'identificador', 'docente', 'email', 'categoria', 'departamento', 'titulacion', 'centro', 'cod_asignatura', 'asignatura', 'grupo', 'horas'];

    protected function setUp(): void
    {
        $this->imp = new ImportadorPod(require dirname(__DIR__) . '/config/config.ejemplo.php');
    }

    private static function csv(array $filas, string $sep = ';', ?array $cab = null): string
    {
        $h = fopen('php://temp', 'w+');
        fputcsv($h, $cab ?? self::CABECERA, $sep);
        foreach ($filas as $f) {
            fputcsv($h, $f, $sep);
        }
        rewind($h);
        return stream_get_contents($h);
    }

    private static function fila(string $id, string $asig, string $horas, string $grupo = 'T1', string $nombre = ''): array
    {
        return ['2026/27', $id, $nombre ?: "Docente {$id}", '', 'TU', 'Informática', 'Grado en Ingeniería Informática', 'ESEI', $asig, 'Asignatura ' . $asig, $grupo, $horas];
    }

    public function testPodDeReferenciaCuadraConElFichero(): void
    {
        $fichero = dirname(__DIR__) . '/datos/pod_demo.csv';
        $a = $this->imp->analizar(file_get_contents($fichero), null);
        // Horas por docente calculadas de forma independiente leyendo el CSV
        $esperado = [];
        $h = fopen($fichero, 'r');
        fgetcsv($h, 0, ';');
        while (($f = fgetcsv($h, 0, ';')) !== false) {
            $esperado[$f[1]] = ($esperado[$f[1]] ?? 0) + (float)str_replace(',', '.', $f[11]);
        }
        $this->assertSame(0, $a['resumen']['filas_rechazadas']);
        $this->assertCount(count($esperado), $a['docentes']);
        foreach ($esperado as $id => $horas) {
            $this->assertEqualsWithDelta($horas, $a['docentes'][$id]['horas'], 0.001, "Horas de {$id}");
        }
        $this->assertSame('2026/27', $a['curso'], 'El curso se toma del propio fichero');
    }

    public function testDetectaSeparadoresYCodificaciones(): void
    {
        $filas = [self::fila('D1', 'A1', '22,5', 'T1', 'José Núñez'), self::fila('D1', 'A2', '10')];
        $casos = [
            'utf8 ;'          => [self::csv($filas, ';'), 'UTF-8', 'punto y coma'],
            'utf8 BOM ,'      => ["\xEF\xBB\xBF" . self::csv($filas, ','), 'UTF-8', 'coma'],
            'tabulador'       => [self::csv($filas, "\t"), 'UTF-8', 'tabulador'],
            'barra'           => [self::csv($filas, '|'), 'UTF-8', 'barra vertical'],
            'windows-1252 ;'  => [iconv('UTF-8', 'CP1252', self::csv($filas, ';')), 'Windows-1252', 'punto y coma'],
            'utf-16le (Excel)' => ["\xFF\xFE" . iconv('UTF-8', 'UTF-16LE', self::csv($filas, "\t")), 'UTF-16LE', 'tabulador'],
            'fin de línea CR' => [str_replace("\n", "\r", self::csv($filas, ';')), 'UTF-8', 'punto y coma'],
        ];
        foreach ($casos as $nombre => $c) {
            $a = $this->imp->analizar($c[0], '2026/27');
            $this->assertSame($c[1], $a['estructura']['codificacion'], $nombre);
            $this->assertSame($c[2], $a['estructura']['separador'], $nombre);
            $this->assertSame(2, $a['resumen']['filas_validas'], $nombre);
            $this->assertSame('José Núñez', $a['docentes']['D1']['nombre'], $nombre);
            $this->assertSame(32.5, $a['docentes']['D1']['horas'], $nombre);
        }
    }

    public function testComillasConSeparadorYSaltoDeLineaDentro(): void
    {
        $csv = implode("\n", [
            implode(',', self::CABECERA),
            '2026/27,D1,"Pérez, Ana",,TU,Informática,"Grado en Ingeniería Informática",ESEI,A1,"Programación, I","T1",30',
            '2026/27,D2,"Gil, Luis",,TU,Informática,"Grado en Ingeniería Informática",ESEI,A2,"Línea uno' . "\n" . 'línea dos",P1,"22,5"',
        ]);
        $a = $this->imp->analizar($csv, '2026/27');
        $this->assertSame(2, $a['resumen']['filas_validas']);
        $this->assertSame('Pérez, Ana', $a['docentes']['D1']['nombre']);
        $this->assertSame('Línea uno línea dos', $a['asignaturas']['A2']['nombre']);
        $this->assertSame(22.5, $a['docentes']['D2']['horas']);
    }

    public function testCabecerasAlternativasEnOtroOrden(): void
    {
        $cab = ['Horas lectivas', 'Materia', 'Código asignatura', 'NIF', 'Profesor/a', 'Categoría profesional', 'Dpto', 'Plan de estudios', 'Columna extra'];
        $csv = self::csv([['45', 'Cálculo', 'A1', 'd9', 'Ana', 'CU', 'Matemáticas', 'Grado en Física', 'x']], ';', $cab);
        $a = $this->imp->analizar($csv, '2026/27');
        $this->assertSame(1, $a['resumen']['filas_validas']);
        $this->assertSame(['Columna extra'], $a['estructura']['columnas_ignoradas']);
        $this->assertArrayHasKey('D9', $a['docentes'], 'El identificador se pasa a mayúsculas');
        $this->assertSame(45.0, $a['docentes']['D9']['horas']);
    }

    public function testMapeoManual(): void
    {
        $cab = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8'];
        $csv = self::csv([['D1', 'Ana', 'TU', 'Física', 'Grado en Física', 'F1', 'Física I', '60']], ';', $cab);
        try {
            $this->imp->analizar($csv, '2026/27');
            $this->fail('Sin mapeo no se reconocen las columnas');
        } catch (ErrorApi $e) {
            $this->assertSame('ESTRUCTURA_INVALIDA', $e->codigo);
            $this->assertArrayHasKey('horas', $e->errores);
            $this->assertSame($cab, $e->extra['estructura']['cabecera'], 'Devuelve la cabecera para el mapeo manual');
        }
        $a = $this->imp->analizar($csv, '2026/27', [
            'docente_identificador' => 'C1', 'docente_nombre' => 'c2', 'categoria' => 'C3', 'departamento' => 'C4',
            'titulacion' => 'C5', 'asignatura_codigo' => '5', 'asignatura_nombre' => 'C7', 'horas' => 'C8',
        ]);
        $this->assertSame(60.0, $a['docentes']['D1']['horas']);
    }

    public function testFilasInvalidasSeRechazanConSuMotivo(): void
    {
        $filas = [
            self::fila('D1', 'A1', '30'),
            self::fila('D1', 'A1', '30'),                 // duplicada
            self::fila('', 'A2', '30'),                   // sin identificador
            self::fila('D2', 'A3', 'mucho'),              // horas no numéricas
            self::fila('D3', 'A4', '0'),                  // horas 0
            self::fila('D4', 'A5', '301'),                // supera horas_maximas_fila
            self::fila('D 5', 'A6', '10'),                // identificador con espacio
            array_replace(self::fila('D6', 'A7', '10'), [0 => '2025/26']), // otro curso
            self::fila('D7', 'A8', '10', 'T1', 'Ana'),
            self::fila('D7', 'A9', '10', 'T1', 'Ana María'),   // aviso: nombre distinto
        ];
        $a = $this->imp->analizar(self::csv($filas), '2026/27');
        $r = $a['resumen'];
        $this->assertSame(10, $r['filas_total']);
        $this->assertSame(3, $r['filas_validas']);
        $this->assertSame(7, $r['filas_rechazadas']);
        $this->assertSame(1, $r['avisos']);
        $porFila = [];
        foreach ($a['inconsistencias'] as $i) {
            $porFila[$i['fila']][] = $i;
        }
        $this->assertStringContainsString('duplicada', $porFila[3][0]['motivo']);
        $this->assertSame('docente_identificador', $porFila[4][0]['campo']);
        $this->assertSame('horas', $porFila[5][0]['campo']);
        $this->assertSame('horas', $porFila[6][0]['campo']);
        $this->assertStringContainsString('300', $porFila[7][0]['motivo']);
        $this->assertSame('docente_identificador', $porFila[8][0]['campo']);
        $this->assertSame('curso_academico', $porFila[9][0]['campo']);
        $this->assertSame('aviso', $porFila[11][0]['nivel']);
        $this->assertSame(30.0, $a['docentes']['D1']['horas'], 'La fila duplicada no suma');
    }

    public function testErroresDeEstructura(): void
    {
        $casos = [
            ['', 'FICHERO_VACIO'],
            ["identificador;docente\n", 'ESTRUCTURA_INVALIDA'],          // faltan columnas
            [implode(';', self::CABECERA) . "\n", 'ESTRUCTURA_INVALIDA'],  // solo cabecera
            ["una sola columna\nfila\n", 'ESTRUCTURA_INVALIDA'],          // sin separador
            ["\x00\x01\x02binario", 'FICHERO_NO_VALIDO'],
        ];
        foreach ($casos as $c) {
            try {
                $this->imp->analizar($c[0], '2026/27');
                $this->fail('Debería fallar: ' . json_encode($c[0]));
            } catch (ErrorApi $e) {
                $this->assertSame($c[1], $e->codigo, json_encode($c[0]));
                $this->assertSame(422, $e->estado);
            }
        }
        try {
            $this->imp->analizar(self::csv([self::fila('D1', 'A1', '1')]), '2026/28');
            $this->fail('Curso no consecutivo');
        } catch (ErrorApi $e) {
            $this->assertArrayHasKey('curso_academico', $e->errores);
        }
    }

    public function testTablaExtensaDentroDeLosLimites(): void
    {
        // 20.000 filas (~2 MB), como un POD grande de toda la universidad
        $h = fopen('php://temp', 'w+');
        fputcsv($h, self::CABECERA, ';');
        $esperado = 0.0;
        for ($i = 0; $i < 20000; $i++) {
            $horas = 7.5 + ($i % 8) * 7.5;
            $esperado += $horas;
            fputcsv($h, ['2026/27', sprintf('D%05d', $i % 2500), 'Docente ' . ($i % 2500), '', 'TU', 'Dep ' . ($i % 40),
                'Titulación ' . ($i % 30), '', sprintf('A%04d', $i % 900), 'Asignatura', 'G' . intdiv($i, 2500), str_replace('.', ',', (string)$horas)], ';');
        }
        rewind($h);
        $csv = stream_get_contents($h);
        $inicio = microtime(true);
        $memoria = memory_get_usage();
        $a = $this->imp->analizar($csv, null);
        $segundos = microtime(true) - $inicio;
        $this->assertSame(20000, $a['resumen']['filas_validas']);
        $this->assertSame(2500, $a['resumen']['docentes']);
        $this->assertEqualsWithDelta($esperado, $a['resumen']['horas_totales'], 0.01);
        $this->assertLessThan(15, $segundos, 'Debe validar 20.000 filas en pocos segundos');
        $this->assertLessThan(64 * 1048576, memory_get_peak_usage() - $memoria, 'Debe caber de sobra en memory_limit=128M');
        $paquete = ImportadorPod::empaquetar($a);
        $this->assertEquals($a['docencias'], ImportadorPod::desempaquetar($paquete)['docencias']);
    }

    public function testDemasiadasFilas(): void
    {
        $config = require dirname(__DIR__) . '/config/config.ejemplo.php';
        $config['pod']['max_filas'] = 3;
        $imp = new ImportadorPod($config);
        $this->expectExceptionMessage('más de 3 filas');
        $imp->analizar(self::csv([self::fila('D1', 'A1', '1'), self::fila('D1', 'A2', '1'), self::fila('D1', 'A3', '1'), self::fila('D1', 'A4', '1')]), '2026/27');
    }

    public function testFuncionaSinMbstring(): void
    {
        // Debian 11 no instala php-mbstring con «apt install php»: se simula desactivándolo
        $codigo = 'require ' . var_export(dirname(__DIR__) . '/nucleo/arranque.php', true) . ';'
            . 'echo json_encode([function_exists("mb_strlen"), Texto::longitud("Núñez"), Texto::mayusculas("áñb"), Texto::normalizar("Dpto. de Informática"),'
            . ' Validador::validar(["c" => ["tipo" => "texto", "max" => 3, "mayusculas" => true]], ["c" => "ñño"])]);';
        $salida = shell_exec(escapeshellarg(PHP_BINARY) . ' -d disable_functions=mb_strlen,mb_strtoupper,mb_substr -r ' . escapeshellarg($codigo));
        $this->assertSame([false, 5, 'ÁÑB', 'dpto de informatica', [['c' => 'ÑÑO'], []]], json_decode((string)$salida, true));
    }
}
