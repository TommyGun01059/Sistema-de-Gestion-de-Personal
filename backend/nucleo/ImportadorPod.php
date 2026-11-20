<?php
/**
 * Ingesta del POD desde CSV (RF-02) y persistencia del censo docente (RF-03).
 *
 * Tres pasos, que usa el asistente de carga:
 *
 *   1. analizar()  Lee el fichero (detecta codificación y separador), asigna
 *                  las columnas (mapeo configurable o manual), valida cada fila
 *                  y devuelve las filas válidas preparadas y el informe de
 *                  inconsistencias (fila, campo, valor, motivo, nivel).
 *   2. conciliar() Compara lo leído con lo que ya hay en la BD: valores de
 *                  catálogo nuevos (categoría, departamento, titulación), centros
 *                  que no están en el inventario y docentes con datos distintos.
 *                  Para cada caso propone una decisión.
 *   3. aplicar()   Con las decisiones del usuario, guarda catálogos, docentes,
 *                  asignaturas y horas. Sustituye el POD del curso entero. Debe
 *                  llamarse dentro de una transacción (lo hace el controlador).
 *
 * No usa mbstring (ver Texto) y lee el CSV como flujo para no disparar la
 * memoria con PODs grandes.
 */
class ImportadorPod
{
    /** Columnas de la plantilla de carga: nombre interno => definición. */
    public const CAMPOS = [
        'curso_academico'       => ['etiqueta' => 'Curso académico', 'requerido' => false, 'max' => 7],
        'docente_identificador' => ['etiqueta' => 'Identificador del docente', 'requerido' => true, 'max' => 30],
        'docente_nombre'        => ['etiqueta' => 'Docente', 'requerido' => true, 'max' => 150],
        'email'                 => ['etiqueta' => 'Correo', 'requerido' => false, 'max' => 150],
        'categoria'             => ['etiqueta' => 'Categoría', 'requerido' => true, 'max' => 120],
        'departamento'          => ['etiqueta' => 'Departamento', 'requerido' => true, 'max' => 150],
        'titulacion'            => ['etiqueta' => 'Titulación', 'requerido' => true, 'max' => 200],
        'centro'                => ['etiqueta' => 'Centro', 'requerido' => false, 'max' => 150],
        'asignatura_codigo'     => ['etiqueta' => 'Código de asignatura', 'requerido' => true, 'max' => 30],
        'asignatura_nombre'     => ['etiqueta' => 'Asignatura', 'requerido' => false, 'max' => 200],
        'grupo'                 => ['etiqueta' => 'Grupo', 'requerido' => false, 'max' => 20],
        'horas'                 => ['etiqueta' => 'Horas', 'requerido' => true],
    ];
    public const SEPARADORES = [';' => 'punto y coma', ',' => 'coma', "\t" => 'tabulador', '|' => 'barra vertical'];
    public const PATRON_IDENTIFICADOR = '/^[A-Z0-9._\/-]{1,30}$/';
    public const PATRON_ASIGNATURA = '/^[A-Z0-9._\/-]{1,30}$/';
    public const MODOS = ['sustituir' => 'Sustituir todo el POD del curso', 'actualizar' => 'Actualizar solo los docentes del fichero'];

    /** Catálogos del censo: entidad => [tabla, clave en el análisis, longitud del código, del nombre]. */
    private const CATALOGOS = [
        'categoria'    => ['origen' => 'categorias', 'max_nombre' => 120],
        'departamento' => ['origen' => 'departamentos', 'max_nombre' => 150],
        'titulacion'   => ['origen' => 'titulaciones', 'max_nombre' => 200],
    ];

    /** @var array */
    private $pod;
    /** @var array */
    private $censo;

    public function __construct(array $config)
    {
        $this->pod = $config['pod'] ?? [];
        $this->censo = $config['censo'] ?? [];
    }

    // =================================================================== utilidades

    public static function cursoValido(string $curso): bool
    {
        return preg_match('/^(\d{4})\/(\d{2})$/', $curso, $m) === 1 && ((int)$m[1] + 1) % 100 === (int)$m[2];
    }

    /** Límites efectivos: el de config.php sin pasar del que permite PHP (post_max_size). */
    public function limites(): array
    {
        $maxConfig = (int)($this->pod['max_bytes'] ?? 5 * 1024 * 1024);
        $post = self::bytesIni((string)ini_get('post_max_size'));
        $upload = self::bytesIni((string)ini_get('upload_max_filesize'));
        // El asistente envía el fichero en base64 dentro de un JSON (ocupa 4/3)
        $porJson = $post > 0 ? (int)floor(($post - 4096) * 3 / 4) : PHP_INT_MAX;
        return [
            'max_bytes' => max(1024, min($maxConfig, $porJson)),
            'max_bytes_formulario' => $upload > 0 ? min($maxConfig, $upload) : $maxConfig,
            'max_filas' => (int)($this->pod['max_filas'] ?? 50000),
        ];
    }

    private static function bytesIni(string $v): int
    {
        $v = trim($v);
        if ($v === '' || $v === '-1' || $v === '0') {
            return 0;
        }
        $n = (int)$v;
        switch (strtolower(substr($v, -1))) {
            case 'g':
                $n *= 1024;
                // no break
            case 'm':
                $n *= 1024;
                // no break
            case 'k':
                $n *= 1024;
        }
        return $n;
    }

    /** Alias aceptados para cada columna (config.php → pod.columnas). */
    public function alias(string $campo): array
    {
        $lista = $this->pod['columnas'][$campo] ?? [];
        $lista[] = $campo;
        return array_values(array_unique(array_map([Texto::class, 'clave'], $lista)));
    }

    /** Definición de la plantilla para el asistente (acción PLANTILLA). */
    public function plantilla(): array
    {
        $campos = [];
        foreach (self::CAMPOS as $campo => $def) {
            $campos[] = [
                'campo' => $campo,
                'etiqueta' => $def['etiqueta'],
                'requerido' => $def['requerido'],
                'alias' => $this->alias($campo),
            ];
        }
        $separadores = [];
        foreach (self::SEPARADORES as $c => $n) {
            $separadores[] = ['caracter' => $c, 'nombre' => $n];
        }
        return [
            'campos' => $campos,
            'separadores' => $separadores,
            'limites' => $this->limites(),
            'horas_maximas_fila' => (float)($this->censo['horas_maximas_fila'] ?? 300),
            'horas_maximas_docente' => (float)($this->censo['horas_maximas_docente'] ?? 450),
        ];
    }

    // =================================================================== 1. analizar

    /** Pasa el fichero a texto UTF-8 con saltos de línea \n. Devuelve [texto, codificación]. */
    public function decodificar(string $bytes): array
    {
        if (strncmp($bytes, "\xEF\xBB\xBF", 3) === 0) {
            $texto = substr($bytes, 3);
            $cod = 'UTF-8';
        } elseif (strncmp($bytes, "\xFF\xFE", 2) === 0) {
            $texto = (string)@iconv('UTF-16LE', 'UTF-8', substr($bytes, 2));
            $cod = 'UTF-16LE';
        } elseif (strncmp($bytes, "\xFE\xFF", 2) === 0) {
            $texto = (string)@iconv('UTF-16BE', 'UTF-8', substr($bytes, 2));
            $cod = 'UTF-16BE';
        } elseif (Texto::esUtf8($bytes)) {
            $texto = $bytes;
            $cod = 'UTF-8';
        } else {
            // Excel en Windows guarda los CSV en Windows-1252 (Latin-1 ampliado)
            $texto = @iconv('CP1252', 'UTF-8//IGNORE', $bytes);
            if ($texto === false || $texto === '') {
                $texto = (string)@iconv('ISO-8859-1', 'UTF-8', $bytes);
            }
            $cod = 'Windows-1252';
        }
        if (strpos($texto, "\0") !== false) {
            throw new ErrorApi(422, 'FICHERO_NO_VALIDO', 'El fichero no es un CSV de texto. Guárdelo desde la hoja de cálculo como «CSV».');
        }
        return [str_replace(["\r\n", "\r"], "\n", $texto), $cod];
    }

    /** Elige el separador que más aparece en la cabecera (fuera de comillas). */
    public function detectarSeparador(string $texto): string
    {
        $primera = '';
        foreach (explode("\n", $texto, 50) as $linea) {
            if (trim($linea) !== '') {
                $primera = $linea;
                break;
            }
        }
        $sinComillas = preg_replace('/"[^"]*"/', '', $primera);
        $mejor = null;
        $max = 0;
        foreach (array_keys(self::SEPARADORES) as $s) {
            $n = substr_count($sinComillas, $s);
            if ($n > $max) {
                $max = $n;
                $mejor = $s;
            }
        }
        if ($mejor === null) {
            throw new ErrorApi(422, 'ESTRUCTURA_INVALIDA',
                'No se reconoce el separador de columnas. El CSV debe usar punto y coma, coma, tabulador o barra vertical.');
        }
        return $mejor;
    }

    /**
     * Asigna cada columna interna a una columna del fichero.
     * $manual: campo => cabecera del fichero (o su posición); '' para no usarla.
     * @return array<string,int|null> campo => índice de columna
     */
    public function mapearColumnas(array $cabecera, array $manual = []): array
    {
        $claves = array_map([Texto::class, 'clave'], $cabecera);
        $mapa = [];
        $usadas = [];
        foreach ($manual as $campo => $col) {
            if (!isset(self::CAMPOS[$campo])) {
                continue;
            }
            if ($col === null || $col === '') {
                $mapa[$campo] = null;
                continue;
            }
            $idx = (is_int($col) || ctype_digit((string)$col)) && isset($cabecera[(int)$col]) ? (int)$col : array_search(Texto::clave((string)$col), $claves, true);
            if ($idx === false) {
                throw new ErrorApi(422, 'ESTRUCTURA_INVALIDA', 'El mapeo de columnas no coincide con el fichero.',
                    [$campo => "El fichero no tiene la columna «{$col}»."]);
            }
            $mapa[$campo] = $idx;
            $usadas[$idx] = true;
        }
        foreach (array_keys(self::CAMPOS) as $campo) {
            if (array_key_exists($campo, $mapa)) {
                continue;
            }
            $mapa[$campo] = null;
            $alias = $this->alias($campo);
            foreach ($claves as $i => $k) {
                if (!isset($usadas[$i]) && in_array($k, $alias, true)) {
                    $mapa[$campo] = $i;
                    $usadas[$i] = true;
                    break;
                }
            }
        }
        return $mapa;
    }

    private static function filaVacia(array $fila): bool
    {
        foreach ($fila as $v) {
            if ($v !== null && trim((string)$v) !== '') {
                return false;
            }
        }
        return true;
    }

    /**
     * Lee y valida el POD. No toca la BD.
     *
     * @param string      $bytes  contenido del fichero tal cual
     * @param string|null $curso  curso que se carga (AAAA/AA); si es null se toma del fichero
     * @param array       $mapeo  asignación manual de columnas (opcional)
     */
    public function analizar(string $bytes, ?string $curso, array $mapeo = []): array
    {
        $lim = $this->limites();
        if (trim($bytes) === '') {
            throw new ErrorApi(422, 'FICHERO_VACIO', 'El fichero está vacío.');
        }
        if (strlen($bytes) > $lim['max_bytes']) {
            throw new ErrorApi(422, 'FICHERO_DEMASIADO_GRANDE', sprintf('El fichero ocupa %.1f MB y el máximo es %.1f MB (config.php → pod.max_bytes).',
                strlen($bytes) / 1048576, $lim['max_bytes'] / 1048576));
        }
        $curso = $curso === null ? '' : trim($curso);
        if ($curso !== '' && !self::cursoValido($curso)) {
            throw new ErrorApi(422, 'VALIDACION', 'Curso académico no válido.',
                ['curso_academico' => 'Use el formato AAAA/AA con años consecutivos, p. ej. 2026/27.']);
        }

        list($texto, $codificacion) = $this->decodificar($bytes);
        $sep = $this->detectarSeparador($texto);
        $h = fopen('php://temp', 'w+');
        fwrite($h, $texto);
        unset($texto);
        rewind($h);

        // ---------------------------------------------------------- cabecera
        $cabecera = null;
        $numero = 0;
        while (($fila = fgetcsv($h, 0, $sep, '"', '')) !== false) {
            $numero++;
            if (!self::filaVacia($fila)) {
                $cabecera = array_map(function ($c) {
                    return trim((string)$c);
                }, $fila);
                break;
            }
        }
        if ($cabecera === null) {
            fclose($h);
            throw new ErrorApi(422, 'ESTRUCTURA_INVALIDA', 'El fichero no tiene cabecera ni datos.');
        }
        $mapa = $this->mapearColumnas($cabecera, $mapeo);
        $estructura = $this->describirEstructura($cabecera, $mapa, $codificacion, $sep);
        $faltan = [];
        foreach (self::CAMPOS as $campo => $def) {
            if ($def['requerido'] && $mapa[$campo] === null) {
                $faltan[$campo] = "No se encuentra la columna «{$def['etiqueta']}». Cabeceras admitidas: " . implode(', ', $this->alias($campo)) . '.';
            }
        }
        if ($faltan) {
            fclose($h);
            $etiquetas = array_map(function ($c) {
                return self::CAMPOS[$c]['etiqueta'];
            }, array_keys($faltan));
            throw new ErrorApi(422, 'ESTRUCTURA_INVALIDA',
                'Faltan columnas obligatorias: ' . implode(', ', $etiquetas) . '. Revise la cabecera o asigne las columnas a mano.',
                $faltan, ['estructura' => $estructura]);
        }

        // ---------------------------------------------------------- filas
        $maxFilas = $lim['max_filas'];
        $maxInc = (int)($this->pod['max_inconsistencias'] ?? 5000);
        $hFila = (float)($this->censo['horas_maximas_fila'] ?? 300);
        $hDocente = (float)($this->censo['horas_maximas_docente'] ?? 450);
        $nCols = count($cabecera);

        $r = [
            'docentes' => [], 'asignaturas' => [], 'titulaciones' => [], 'categorias' => [],
            'departamentos' => [], 'centros' => [], 'docencias' => [],
        ];
        $vistas = [];
        $inc = [];
        $cuenta = ['error' => 0, 'aviso' => 0];
        $omitidas = 0;
        $anotar = function (int $fila, string $campo, $valor, string $motivo, string $nivel) use (&$inc, &$cuenta, &$omitidas, $maxInc) {
            $cuenta[$nivel]++;
            if (count($inc) >= $maxInc) {
                $omitidas++;
                return;
            }
            $inc[] = ['fila' => $fila, 'campo' => $campo, 'valor' => $valor === null ? null : Texto::recortar((string)$valor, 120), 'motivo' => $motivo, 'nivel' => $nivel];
        };
        $total = $validas = $rechazadas = $vacias = 0;

        while (($fila = fgetcsv($h, 0, $sep, '"', '')) !== false) {
            $numero++;
            if (self::filaVacia($fila)) {
                $vacias++;
                continue;
            }
            $total++;
            if ($total > $maxFilas) {
                fclose($h);
                throw new ErrorApi(422, 'DEMASIADAS_FILAS', "El fichero tiene más de {$maxFilas} filas de datos (config.php → pod.max_filas).");
            }
            // Columnas de más vacías (típico de Excel): se ignoran
            while (count($fila) > $nCols && trim((string)end($fila)) === '') {
                array_pop($fila);
            }
            if (count($fila) !== $nCols) {
                $anotar($numero, '*', null, 'La fila tiene ' . count($fila) . " columnas y la cabecera {$nCols}. Revise separadores o comillas.", 'error');
                $rechazadas++;
                continue;
            }
            $v = function (string $campo) use ($fila, $mapa) {
                $i = $mapa[$campo];
                return $i === null ? '' : preg_replace('/\s+/u', ' ', trim((string)($fila[$i] ?? '')));
            };
            $val = [];
            foreach (array_keys(self::CAMPOS) as $campo) {
                $val[$campo] = $v($campo);
            }
            $val['docente_identificador'] = strtoupper($val['docente_identificador']);
            $val['asignatura_codigo'] = strtoupper($val['asignatura_codigo']);

            $errores = [];
            foreach (self::CAMPOS as $campo => $def) {
                if ($def['requerido'] && $val[$campo] === '') {
                    $errores[] = [$campo, '', "El campo «{$def['etiqueta']}» está vacío."];
                } elseif (isset($def['max']) && Texto::longitud($val[$campo]) > $def['max']) {
                    $errores[] = [$campo, $val[$campo], "«{$def['etiqueta']}» admite como máximo {$def['max']} caracteres."];
                }
            }
            if ($val['docente_identificador'] !== '' && !preg_match(self::PATRON_IDENTIFICADOR, $val['docente_identificador'])) {
                $errores[] = ['docente_identificador', $val['docente_identificador'], 'El identificador solo admite letras sin tilde, números, punto, guion y barra.'];
            }
            if ($val['asignatura_codigo'] !== '' && !preg_match(self::PATRON_ASIGNATURA, $val['asignatura_codigo'])) {
                $errores[] = ['asignatura_codigo', $val['asignatura_codigo'], 'El código de asignatura solo admite letras sin tilde, números, punto, guion y barra.'];
            }
            $horas = null;
            if ($val['horas'] !== '') {
                $num = str_replace(',', '.', $val['horas']);
                if (!preg_match('/^\d+(\.\d+)?$/', $num) || (float)$num <= 0) {
                    $errores[] = ['horas', $val['horas'], 'Las horas deben ser un número mayor que 0 (p. ej. 45 o 22,5).'];
                } elseif ((float)$num > $hFila) {
                    $errores[] = ['horas', $val['horas'], "Las horas de una fila no pueden pasar de {$hFila} (config.php → censo.horas_maximas_fila)."];
                } else {
                    $horas = round((float)$num, 2);
                }
            }
            if ($val['curso_academico'] !== '') {
                if (!self::cursoValido($val['curso_academico'])) {
                    $errores[] = ['curso_academico', $val['curso_academico'], 'Curso académico no válido (formato AAAA/AA, p. ej. 2026/27).'];
                } elseif ($curso === '') {
                    $curso = $val['curso_academico'];
                } elseif ($val['curso_academico'] !== $curso) {
                    $errores[] = ['curso_academico', $val['curso_academico'], "La fila es del curso {$val['curso_academico']} y se está cargando el {$curso}."];
                }
            }
            if ($errores) {
                foreach ($errores as $e) {
                    $anotar($numero, $e[0], $e[1], $e[2], 'error');
                }
                $rechazadas++;
                continue;
            }

            $email = $val['email'] !== '' ? strtolower($val['email']) : null;
            if ($email !== null && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                $anotar($numero, 'email', $val['email'], 'Correo no válido: se carga la fila sin el correo.', 'aviso');
                $email = null;
            }

            $ident = $val['docente_identificador'];
            $asig = $val['asignatura_codigo'];
            $grupo = $val['grupo'];
            $clave = $ident . "\x1F" . $asig . "\x1F" . strtoupper($grupo);
            if (isset($vistas[$clave])) {
                $anotar($numero, 'asignatura_codigo', $asig,
                    "Fila duplicada: el docente {$ident} ya tiene la asignatura {$asig}" . ($grupo !== '' ? " (grupo {$grupo})" : '') . " en la fila {$vistas[$clave]}.", 'error');
                $rechazadas++;
                continue;
            }
            $vistas[$clave] = $numero;

            // Datos del docente: manda la primera fila en la que aparece
            if (!isset($r['docentes'][$ident])) {
                $r['docentes'][$ident] = [
                    'nombre' => $val['docente_nombre'], 'email' => $email, 'categoria' => $val['categoria'],
                    'departamento' => $val['departamento'], 'fila' => $numero, 'horas' => 0.0, 'filas' => 0,
                ];
            } else {
                $d = $r['docentes'][$ident];
                foreach (['nombre' => 'docente_nombre', 'categoria' => 'categoria', 'departamento' => 'departamento'] as $k => $campo) {
                    if (Texto::normalizar($d[$k]) !== Texto::normalizar($val[$campo])) {
                        $anotar($numero, $campo, $val[$campo],
                            "No coincide con la fila {$d['fila']} («{$d[$k]}») para el docente {$ident}: se usa el valor de esa fila.", 'aviso');
                    }
                }
                if ($d['email'] === null && $email !== null) {
                    $r['docentes'][$ident]['email'] = $email;
                }
            }
            $r['docentes'][$ident]['horas'] += $horas;
            $r['docentes'][$ident]['filas']++;

            // Asignatura: también manda la primera fila
            if (!isset($r['asignaturas'][$asig])) {
                $r['asignaturas'][$asig] = [
                    'nombre' => $val['asignatura_nombre'] !== '' ? $val['asignatura_nombre'] : $asig,
                    'titulacion' => $val['titulacion'], 'fila' => $numero,
                ];
            } elseif (Texto::normalizar($r['asignaturas'][$asig]['titulacion']) !== Texto::normalizar($val['titulacion'])) {
                $anotar($numero, 'titulacion', $val['titulacion'],
                    "La asignatura {$asig} ya aparece en la fila {$r['asignaturas'][$asig]['fila']} con la titulación «{$r['asignaturas'][$asig]['titulacion']}»: se usa esa.", 'aviso');
            }

            $tk = Texto::normalizar($val['titulacion']);
            if (!isset($r['titulaciones'][$tk])) {
                $r['titulaciones'][$tk] = ['valor' => $val['titulacion'], 'centro' => $val['centro'], 'fila' => $numero, 'filas' => 0];
            } elseif ($val['centro'] !== '') {
                $t = $r['titulaciones'][$tk];
                if ($t['centro'] === '') {
                    $r['titulaciones'][$tk]['centro'] = $val['centro'];
                } elseif (Texto::normalizar($t['centro']) !== Texto::normalizar($val['centro'])) {
                    $anotar($numero, 'centro', $val['centro'],
                        "La titulación «{$t['valor']}» ya aparece en la fila {$t['fila']} con el centro «{$t['centro']}»: se usa ese.", 'aviso');
                }
            }
            $r['titulaciones'][$tk]['filas']++;
            foreach (['categoria' => 'categorias', 'departamento' => 'departamentos', 'centro' => 'centros'] as $campo => $destino) {
                if ($val[$campo] === '') {
                    continue;
                }
                $k = Texto::normalizar($val[$campo]);
                if (!isset($r[$destino][$k])) {
                    $r[$destino][$k] = ['valor' => $val[$campo], 'filas' => 0];
                }
                $r[$destino][$k]['filas']++;
            }

            $r['docencias'][] = [$ident, $asig, $grupo, $horas, $numero];
            $validas++;
        }
        fclose($h);

        if ($total === 0) {
            throw new ErrorApi(422, 'ESTRUCTURA_INVALIDA', 'El fichero solo tiene la cabecera: no hay filas de datos.', [], ['estructura' => $estructura]);
        }
        if ($curso === '') {
            throw new ErrorApi(422, 'VALIDACION', 'Indique el curso académico: el fichero no lo trae.',
                ['curso_academico' => 'Indique el curso que se carga, p. ej. 2026/27.']);
        }

        $horasTotales = 0.0;
        foreach ($r['docentes'] as $ident => $d) {
            $r['docentes'][$ident]['horas'] = round($d['horas'], 2);
            $horasTotales += $d['horas'];
            if ($d['horas'] > $hDocente) {
                $anotar($d['fila'], 'horas', (string)round($d['horas'], 2),
                    "El docente {$ident} suma " . round($d['horas'], 2) . " horas, más de las {$hDocente} previstas (config.php → censo.horas_maximas_docente). Compruébelo.", 'aviso');
            }
        }
        usort($inc, function ($a, $b) {
            return $a['fila'] <=> $b['fila'] ?: strcmp($a['nivel'], $b['nivel']);
        });

        $r['curso'] = $curso;
        $r['estructura'] = $estructura;
        $r['inconsistencias'] = $inc;
        $r['inconsistencias_omitidas'] = $omitidas;
        $r['resumen'] = [
            'curso_academico' => $curso,
            'filas_total' => $total,
            'filas_validas' => $validas,
            'filas_rechazadas' => $rechazadas,
            'filas_vacias' => $vacias,
            'errores' => $cuenta['error'],
            'avisos' => $cuenta['aviso'],
            'docentes' => count($r['docentes']),
            'asignaturas' => count($r['asignaturas']),
            'titulaciones' => count($r['titulaciones']),
            'horas_totales' => round($horasTotales, 2),
        ];
        return $r;
    }

    private function describirEstructura(array $cabecera, array $mapa, string $codificacion, string $sep): array
    {
        $asignadas = [];
        $mapeo = [];
        foreach ($mapa as $campo => $i) {
            $mapeo[$campo] = $i === null ? null : ['indice' => $i, 'cabecera' => $cabecera[$i]];
            if ($i !== null) {
                $asignadas[$i] = true;
            }
        }
        $ignoradas = [];
        foreach ($cabecera as $i => $c) {
            if (!isset($asignadas[$i]) && $c !== '') {
                $ignoradas[] = $c;
            }
        }
        return [
            'codificacion' => $codificacion,
            'separador' => self::SEPARADORES[$sep],
            'separador_caracter' => $sep,
            'cabecera' => $cabecera,
            'mapeo' => $mapeo,
            'columnas_ignoradas' => $ignoradas,
        ];
    }

    /** Resumen de docentes para la vista previa (los primeros, por nombre). */
    public static function vistaPreviaDocentes(array $analisis, int $max = 25): array
    {
        $lista = [];
        foreach ($analisis['docentes'] as $ident => $d) {
            $lista[] = ['identificador' => $ident, 'nombre' => $d['nombre'], 'categoria' => $d['categoria'],
                        'departamento' => $d['departamento'], 'horas' => $d['horas'], 'filas' => $d['filas']];
        }
        usort($lista, function ($a, $b) {
            return strcmp(Texto::normalizar($a['nombre']), Texto::normalizar($b['nombre']));
        });
        return array_slice($lista, 0, $max);
    }

    // =================================================================== 2. conciliar

    /** Índice valor normalizado (código o nombre) => id de una tabla de catálogo. */
    private function indice(PDO $bd, string $tabla): array
    {
        $ind = [];
        foreach ($bd->query("SELECT id, codigo, nombre FROM {$tabla} ORDER BY id") as $f) {
            foreach ([$f['codigo'], $f['nombre']] as $texto) {
                $k = Texto::normalizar((string)$texto);
                if ($k !== '' && !isset($ind[$k])) {
                    $ind[$k] = (int)$f['id'];
                }
            }
        }
        return $ind;
    }

    private function candidatos(array $filas, string $valor): array
    {
        $c = [];
        foreach ($filas as $f) {
            $p = max(Texto::parecido($valor, (string)$f['nombre']), Texto::parecido($valor, (string)$f['codigo']));
            if ($p >= 50) {
                $c[] = ['id' => (int)$f['id'], 'codigo' => $f['codigo'], 'nombre' => $f['nombre'], 'parecido' => $p];
            }
        }
        usort($c, function ($a, $b) {
            return $b['parecido'] <=> $a['parecido'];
        });
        return array_slice($c, 0, 5);
    }

    /**
     * Casos que necesitan una decisión antes de aplicar, con la propuesta por defecto.
     *   nuevo       valor de catálogo que no existe        → crear | asignar (id)
     *   desconocido centro que no está en el inventario    → ninguno | asignar (id)
     *   cambios     docente o titulación con datos distintos → actualizar | conservar
     */
    public function conciliar(PDO $bd, array $a): array
    {
        $items = [];
        $etiquetas = ['categoria' => 'La categoría', 'departamento' => 'El departamento', 'titulacion' => 'La titulación'];
        foreach (self::CATALOGOS as $entidad => $def) {
            $filas = $bd->query("SELECT id, codigo, nombre FROM {$entidad}")->fetchAll();
            $ind = $this->indice($bd, $entidad);
            $codigos = array_map('strtoupper', array_column($filas, 'codigo'));
            foreach ($a[$def['origen']] as $norm => $info) {
                if (isset($ind[$norm])) {
                    continue;
                }
                $cands = $this->candidatos($filas, $info['valor']);
                $codigo = Texto::codigoDesde($info['valor']);
                $base = $codigo;
                for ($n = 2; in_array($codigo, $codigos, true); $n++) {
                    $codigo = substr($base, 0, 20 - strlen((string)$n)) . $n;
                }
                $codigos[] = $codigo;
                $items[] = [
                    'clave' => "{$entidad}:{$norm}",
                    'tipo' => 'nuevo',
                    'entidad' => $entidad,
                    'valor' => $info['valor'],
                    'filas' => $info['filas'],
                    'codigo_propuesto' => $codigo,
                    'candidatos' => $cands,
                    'mensaje' => "{$etiquetas[$entidad]} «{$info['valor']}» no está en el censo.",
                    'propuesta' => ($cands && $cands[0]['parecido'] >= 85) ? ['accion' => 'asignar', 'id' => $cands[0]['id']] : ['accion' => 'crear'],
                ];
            }
        }

        // Centros (son del inventario: no se crean desde el POD)
        $centros = $bd->query('SELECT id, codigo, nombre FROM centro')->fetchAll();
        $indCentro = $this->indice($bd, 'centro');
        foreach ($a['centros'] as $norm => $info) {
            if (isset($indCentro[$norm])) {
                continue;
            }
            $cands = $this->candidatos($centros, $info['valor']);
            $items[] = [
                'clave' => "centro:{$norm}",
                'tipo' => 'desconocido',
                'entidad' => 'centro',
                'valor' => $info['valor'],
                'filas' => $info['filas'],
                'candidatos' => $cands,
                'mensaje' => "El centro «{$info['valor']}» no está en el inventario: sus titulaciones quedarán sin centro salvo que elija uno.",
                'propuesta' => ($cands && $cands[0]['parecido'] >= 85) ? ['accion' => 'asignar', 'id' => $cands[0]['id']] : ['accion' => 'ninguno'],
            ];
        }

        // Titulaciones existentes a las que el POD asigna otro centro
        $indTit = $this->indice($bd, 'titulacion');
        $tits = [];
        foreach ($bd->query('SELECT t.id, t.codigo, t.nombre, t.centro_id, c.codigo AS centro_codigo FROM titulacion t LEFT JOIN centro c ON c.id = t.centro_id') as $t) {
            $tits[(int)$t['id']] = $t;
        }
        $codCentro = array_column($centros, 'codigo', 'id');
        foreach ($a['titulaciones'] as $norm => $info) {
            if (!isset($indTit[$norm]) || $info['centro'] === '') {
                continue;
            }
            $cid = $indCentro[Texto::normalizar($info['centro'])] ?? null;
            $t = $tits[$indTit[$norm]];
            if ($cid !== null && (int)$t['centro_id'] !== $cid) {
                $items[] = [
                    'clave' => "titulacion_centro:{$norm}",
                    'tipo' => 'cambios',
                    'entidad' => 'titulacion',
                    'valor' => $info['valor'],
                    'id' => (int)$t['id'],
                    'cambios' => ['centro' => ['actual' => $t['centro_codigo'], 'nuevo' => $codCentro[$cid]]],
                    'mensaje' => "La titulación {$t['codigo']} figura en " . ($t['centro_codigo'] ?: 'ningún centro') . " y el POD la sitúa en {$codCentro[$cid]}.",
                    'propuesta' => ['accion' => 'actualizar'],
                ];
            }
        }

        // Docentes que ya están en el censo con datos distintos. Los valores
        // nuevos de catálogo se comparan según la propuesta («Dpto. de
        // Informática» que se va a asignar a Informática no es un cambio).
        $propuestos = [];
        foreach ($items as $it) {
            if ($it['tipo'] === 'nuevo' && $it['propuesta']['accion'] === 'asignar') {
                $propuestos[$it['clave']] = $it['propuesta']['id'];
            }
        }
        $indCat = $this->indice($bd, 'categoria');
        $indDep = $this->indice($bd, 'departamento');
        $resolver = function (string $entidad, array $ind, string $valor) use ($propuestos) {
            $n = Texto::normalizar($valor);
            return $ind[$n] ?? ($propuestos["{$entidad}:{$n}"] ?? null);
        };
        $existentes = $this->docentesExistentes($bd, array_keys($a['docentes']));
        $nuevos = 0;
        foreach ($a['docentes'] as $ident => $d) {
            $ident = (string)$ident;
            if (!isset($existentes[$ident])) {
                $nuevos++;
                continue;
            }
            $e = $existentes[$ident];
            $cambios = [];
            if (Texto::normalizar($e['nombre']) !== Texto::normalizar($d['nombre'])) {
                $cambios['nombre'] = ['actual' => $e['nombre'], 'nuevo' => $d['nombre']];
            }
            if ($d['email'] !== null && strtolower((string)$e['email']) !== $d['email']) {
                $cambios['email'] = ['actual' => $e['email'], 'nuevo' => $d['email']];
            }
            if ($resolver('categoria', $indCat, $d['categoria']) !== (int)$e['categoria_id']) {
                $cambios['categoria'] = ['actual' => $e['categoria_nombre'], 'nuevo' => $d['categoria']];
            }
            if ($resolver('departamento', $indDep, $d['departamento']) !== (int)$e['departamento_id']) {
                $cambios['departamento'] = ['actual' => $e['departamento_nombre'], 'nuevo' => $d['departamento']];
            }
            if ($cambios) {
                $items[] = [
                    'clave' => "docente:{$ident}",
                    'tipo' => 'cambios',
                    'entidad' => 'docente',
                    'valor' => $ident,
                    'id' => (int)$e['id'],
                    'nombre' => $e['nombre'],
                    'cambios' => $cambios,
                    'mensaje' => "El docente {$ident} ya está en el censo con otros datos.",
                    'propuesta' => ['accion' => 'actualizar'],
                ];
            }
        }

        // Lo que se sustituye: el POD que ya hubiera de ese curso
        $st = $bd->prepare('SELECT COUNT(*) AS filas, COUNT(DISTINCT docente_id) AS docentes, COALESCE(SUM(horas), 0) AS horas FROM docencia WHERE curso_academico = ?');
        $st->execute([$a['curso']]);
        $actual = $st->fetch();
        $st = $bd->prepare('SELECT d.identificador, d.nombre, SUM(dc.horas) AS horas FROM docencia dc JOIN docente d ON d.id = dc.docente_id
                             WHERE dc.curso_academico = ? GROUP BY d.id, d.identificador, d.nombre ORDER BY d.nombre');
        $st->execute([$a['curso']]);
        $salen = [];
        $horasQueSalen = 0.0;
        $horasDeLosDelFichero = 0.0;
        foreach ($st as $f) {
            if (!isset($a['docentes'][$f['identificador']])) {
                $salen[] = ['identificador' => $f['identificador'], 'nombre' => $f['nombre'], 'horas' => round((float)$f['horas'], 2)];
                $horasQueSalen += (float)$f['horas'];
            } else {
                $horasDeLosDelFichero += (float)$f['horas'];
            }
        }

        return [
            'items' => $items,
            'pendientes' => count($items),
            'docentes_nuevos' => $nuevos,
            'docentes_existentes' => count($a['docentes']) - $nuevos,
            'reemplazo' => [
                'curso_academico' => $a['curso'],
                'filas_actuales' => (int)$actual['filas'],
                'docentes_actuales' => (int)$actual['docentes'],
                'horas_actuales' => round((float)$actual['horas'], 2),
                // Modo «sustituir»: estos docentes se quedan sin horas en el curso
                'docentes_que_salen' => count($salen),
                'horas_que_salen' => round($horasQueSalen, 2),
                'lista_docentes_que_salen' => array_slice($salen, 0, 200),
                // Modo «actualizar»: solo se sustituyen las horas de los docentes del fichero
                'horas_actuales_de_los_docentes_del_fichero' => round($horasDeLosDelFichero, 2),
            ],
        ];
    }

    private function docentesExistentes(PDO $bd, array $identificadores): array
    {
        $r = [];
        foreach (array_chunk(array_map('strval', $identificadores), 500) as $lote) {
            $st = $bd->prepare('SELECT d.id, d.identificador, d.nombre, d.email, d.categoria_id, d.departamento_id,
                                       c.nombre AS categoria_nombre, dp.nombre AS departamento_nombre
                                  FROM docente d JOIN categoria c ON c.id = d.categoria_id JOIN departamento dp ON dp.id = d.departamento_id
                                 WHERE d.identificador IN (' . implode(',', array_fill(0, count($lote), '?')) . ')');
            $st->execute($lote);
            foreach ($st as $f) {
                $r[$f['identificador']] = $f;
            }
        }
        return $r;
    }

    // =================================================================== 3. aplicar

    /**
     * Valida las decisiones del usuario. Las que no se envían toman la propuesta.
     * @return array clave => decisión
     */
    public function resolverDecisiones(PDO $bd, array $items, array $decisiones): array
    {
        $permitidas = ['nuevo' => ['crear', 'asignar'], 'desconocido' => ['ninguno', 'asignar'], 'cambios' => ['actualizar', 'conservar']];
        $r = [];
        $errores = [];
        foreach ($items as $it) {
            $d = $decisiones[$it['clave']] ?? $it['propuesta'];
            if (!is_array($d) || !in_array($d['accion'] ?? null, $permitidas[$it['tipo']], true)) {
                $errores[$it['clave']] = 'Decisión no válida para «' . $it['valor'] . '»: use ' . implode(' o ', $permitidas[$it['tipo']]) . '.';
                continue;
            }
            if ($d['accion'] === 'asignar') {
                $id = isset($d['id']) && preg_match('/^\d+$/', (string)$d['id']) ? (int)$d['id'] : 0;
                $st = $bd->prepare("SELECT 1 FROM {$it['entidad']} WHERE id = ?");
                $st->execute([$id]);
                if (!$st->fetchColumn()) {
                    $errores[$it['clave']] = 'El registro elegido para «' . $it['valor'] . '» no existe.';
                    continue;
                }
                $d = ['accion' => 'asignar', 'id' => $id];
            } else {
                $d = ['accion' => $d['accion']];
            }
            $r[$it['clave']] = $d;
        }
        if ($errores) {
            throw new ErrorApi(422, 'DECISION_NO_VALIDA', 'Revise las decisiones de conciliación.', $errores);
        }
        return $r;
    }

    /**
     * Guarda el POD. Llamar dentro de una transacción.
     * $modo: 'sustituir' (toda la docencia del curso) o 'actualizar' (solo la de los docentes del fichero).
     */
    public function aplicar(PDO $bd, array $a, array $decisiones, ?int $importacionId, string $modo = 'sustituir'): array
    {
        if (!isset(self::MODOS[$modo])) {
            throw new ErrorApi(422, 'VALIDACION', 'Modo de carga no válido.', ['modo' => 'Use sustituir o actualizar.']);
        }
        $conc = $this->conciliar($bd, $a);   // se recalcula: la BD puede haber cambiado desde VALIDAR
        $dec = $this->resolverDecisiones($bd, $conc['items'], $decisiones);
        $codigos = [];
        foreach ($conc['items'] as $it) {
            if ($it['tipo'] === 'nuevo') {
                $codigos[$it['clave']] = $it['codigo_propuesto'];
            }
        }
        $res = [
            'categorias_creadas' => 0, 'departamentos_creados' => 0, 'titulaciones_creadas' => 0, 'titulaciones_actualizadas' => 0,
            'asignaturas_creadas' => 0, 'asignaturas_actualizadas' => 0,
            'docentes_nuevos' => 0, 'docentes_actualizados' => 0, 'docentes_conservados' => 0,
            'valores_asignados' => 0, 'centros_sin_asignar' => 0,
        ];
        $contador = ['categoria' => 'categorias_creadas', 'departamento' => 'departamentos_creados', 'titulacion' => 'titulaciones_creadas'];
        $ids = ['categoria' => [], 'departamento' => [], 'titulacion' => [], 'centro' => []];

        // Centros (antes que las titulaciones, que los usan)
        $indCentro = $this->indice($bd, 'centro');
        foreach ($a['centros'] as $norm => $info) {
            if (isset($indCentro[$norm])) {
                $ids['centro'][$norm] = $indCentro[$norm];
                continue;
            }
            $d = $dec["centro:{$norm}"];
            $ids['centro'][$norm] = $d['accion'] === 'asignar' ? $d['id'] : null;
            $res[$d['accion'] === 'asignar' ? 'valores_asignados' : 'centros_sin_asignar']++;
        }

        // Categorías, departamentos y titulaciones
        foreach (self::CATALOGOS as $entidad => $def) {
            $ind = $this->indice($bd, $entidad);
            foreach ($a[$def['origen']] as $norm => $info) {
                if (isset($ind[$norm])) {
                    $ids[$entidad][$norm] = $ind[$norm];
                    continue;
                }
                $clave = "{$entidad}:{$norm}";
                $d = $dec[$clave];
                if ($d['accion'] === 'asignar') {
                    $ids[$entidad][$norm] = $d['id'];
                    $res['valores_asignados']++;
                    continue;
                }
                $nombre = Texto::recortar($info['valor'], $def['max_nombre']);
                if ($entidad === 'titulacion') {
                    $cid = $info['centro'] !== '' ? ($ids['centro'][Texto::normalizar($info['centro'])] ?? null) : null;
                    $bd->prepare('INSERT INTO titulacion (codigo, nombre, centro_id) VALUES (?, ?, ?)')->execute([$codigos[$clave], $nombre, $cid]);
                } else {
                    $bd->prepare("INSERT INTO {$entidad} (codigo, nombre) VALUES (?, ?)")->execute([$codigos[$clave], $nombre]);
                }
                $ids[$entidad][$norm] = (int)$bd->lastInsertId();
                $res[$contador[$entidad]]++;
            }
        }
        foreach ($conc['items'] as $it) {
            if ($it['entidad'] === 'titulacion' && $it['tipo'] === 'cambios' && $dec[$it['clave']]['accion'] === 'actualizar') {
                $norm = substr($it['clave'], strlen('titulacion_centro:'));
                $cid = $ids['centro'][Texto::normalizar($a['titulaciones'][$norm]['centro'])] ?? null;
                $bd->prepare('UPDATE titulacion SET centro_id = ? WHERE id = ?')->execute([$cid, $it['id']]);
                $res['titulaciones_actualizadas']++;
            }
        }

        // Asignaturas: el POD manda (nombre y titulación)
        $asigId = [];
        $actuales = [];
        foreach (array_chunk(array_map('strval', array_keys($a['asignaturas'])), 500) as $lote) {
            $st = $bd->prepare('SELECT id, codigo, nombre, titulacion_id FROM asignatura WHERE codigo IN (' . implode(',', array_fill(0, count($lote), '?')) . ')');
            $st->execute($lote);
            foreach ($st as $f) {
                $actuales[strtoupper($f['codigo'])] = $f;
            }
        }
        $ins = $bd->prepare('INSERT INTO asignatura (codigo, nombre, titulacion_id) VALUES (?, ?, ?)');
        $upd = $bd->prepare('UPDATE asignatura SET nombre = ?, titulacion_id = ? WHERE id = ?');
        foreach ($a['asignaturas'] as $cod => $info) {
            $cod = (string)$cod;
            $tid = $ids['titulacion'][Texto::normalizar($info['titulacion'])];
            $nombre = Texto::recortar($info['nombre'], 200);
            if (isset($actuales[$cod])) {
                $f = $actuales[$cod];
                $asigId[$cod] = (int)$f['id'];
                $nombreNuevo = $info['nombre'] !== $cod ? $nombre : $f['nombre'];
                if ($nombreNuevo !== $f['nombre'] || (int)$f['titulacion_id'] !== $tid) {
                    $upd->execute([$nombreNuevo, $tid, $f['id']]);
                    $res['asignaturas_actualizadas']++;
                }
            } else {
                $ins->execute([$cod, $nombre, $tid]);
                $asigId[$cod] = (int)$bd->lastInsertId();
                $res['asignaturas_creadas']++;
            }
        }

        // Docentes
        $existentes = $this->docentesExistentes($bd, array_keys($a['docentes']));
        $docId = [];
        $ins = $bd->prepare('INSERT INTO docente (identificador, nombre, email, categoria_id, departamento_id) VALUES (?, ?, ?, ?, ?)');
        $upd = $bd->prepare('UPDATE docente SET nombre = ?, email = COALESCE(?, email), categoria_id = ?, departamento_id = ? WHERE id = ?');
        foreach ($a['docentes'] as $ident => $d) {
            $ident = (string)$ident;
            $cat = $ids['categoria'][Texto::normalizar($d['categoria'])];
            $dep = $ids['departamento'][Texto::normalizar($d['departamento'])];
            if (!isset($existentes[$ident])) {
                $ins->execute([$ident, $d['nombre'], $d['email'], $cat, $dep]);
                $docId[$ident] = (int)$bd->lastInsertId();
                $res['docentes_nuevos']++;
                continue;
            }
            $e = $existentes[$ident];
            $docId[$ident] = (int)$e['id'];
            $d2 = $dec["docente:{$ident}"] ?? null;
            if ($d2 === null) {
                // Sin cambios previstos; pero si una decisión de catálogo distinta
                // de la propuesta los provoca, manda el POD
                if ($cat !== (int)$e['categoria_id'] || $dep !== (int)$e['departamento_id']) {
                    $upd->execute([$d['nombre'], $d['email'], $cat, $dep, $docId[$ident]]);
                    $res['docentes_actualizados']++;
                }
                continue;
            }
            if ($d2['accion'] === 'actualizar') {
                $upd->execute([$d['nombre'], $d['email'], $cat, $dep, $docId[$ident]]);
                $res['docentes_actualizados']++;
            } else {
                $res['docentes_conservados']++;
            }
        }

        // Docencia del curso: entera (sustituir) o solo la de los docentes del fichero (actualizar)
        if ($modo === 'sustituir') {
            $st = $bd->prepare('DELETE FROM docencia WHERE curso_academico = ?');
            $st->execute([$a['curso']]);
            $reemplazadas = $st->rowCount();
        } else {
            $reemplazadas = 0;
            foreach (array_chunk(array_values($docId), 500) as $lote) {
                $st = $bd->prepare('DELETE FROM docencia WHERE curso_academico = ? AND docente_id IN (' . implode(',', array_fill(0, count($lote), '?')) . ')');
                $st->execute(array_merge([$a['curso']], $lote));
                $reemplazadas += $st->rowCount();
            }
        }
        $insertadas = 0;
        $horas = 0.0;
        foreach (array_chunk($a['docencias'], 500) as $lote) {
            $valores = [];
            foreach ($lote as $dc) {
                array_push($valores, $docId[(string)$dc[0]], $asigId[(string)$dc[1]], $a['curso'], (string)$dc[2], $dc[3], $importacionId);
                $horas += $dc[3];
            }
            $bd->prepare('INSERT INTO docencia (docente_id, asignatura_id, curso_academico, grupo, horas, importacion_id) VALUES '
                . implode(',', array_fill(0, count($lote), '(?, ?, ?, ?, ?, ?)')))->execute($valores);
            $insertadas += count($lote);
        }

        return array_merge([
            'curso_academico' => $a['curso'],
            'modo' => $modo,
            'filas_cargadas' => $insertadas,
            'filas_rechazadas' => $a['resumen']['filas_rechazadas'],
            'filas_reemplazadas' => $reemplazadas,
            'docentes' => count($docId),
            'horas_totales' => round($horas, 2),
            'decisiones' => count($dec),
        ], $res);
    }

    /** Empaqueta el análisis para guardarlo entre VALIDAR y APLICAR. */
    public static function empaquetar(array $a): string
    {
        $datos = $a;
        unset($datos['inconsistencias'], $datos['estructura']);
        $json = json_encode($datos, JSON_UNESCAPED_UNICODE);
        return function_exists('gzcompress') ? 'gz:' . gzcompress($json, 6) : 'js:' . $json;
    }

    public static function desempaquetar(string $s): array
    {
        $tipo = substr($s, 0, 3);
        $cuerpo = substr($s, 3);
        $json = $tipo === 'gz:' ? gzuncompress($cuerpo) : $cuerpo;
        $datos = json_decode((string)$json, true);
        if (!is_array($datos)) {
            throw new ErrorApi(500, 'DATOS_IMPORTACION', 'No se pueden leer los datos preparados de la carga. Vuelva a validar el fichero.');
        }
        return $datos;
    }
}
