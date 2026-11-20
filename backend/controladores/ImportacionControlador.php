<?php
/**
 * Carga del POD (RF-02). Flujo del asistente:
 *
 *   PLANTILLA   columnas de la plantilla, alias admitidos y límites
 *   VALIDAR     sube el CSV (POST: campo «fichero» multipart, o JSON con
 *               «contenido_base64» y «nombre_fichero»), lo analiza y devuelve
 *               el informe de inconsistencias y la conciliación. No toca el censo.
 *   APLICAR     con las decisiones de conciliación y el modo (sustituir todo el
 *               POD del curso o actualizar solo los docentes del fichero), guarda
 *               el censo en una sola transacción
 *   DESCARTAR   abandona una carga validada
 *   SEARCH / SEARCH_BY / SHOWCURRENT   historial de cargas
 */
class ImportacionControlador extends ControladorCrud
{
    public function acciones(): array
    {
        return ['PLANTILLA', 'VALIDAR', 'APLICAR', 'DESCARTAR', 'SEARCH', 'SEARCH_BY', 'SHOWCURRENT'];
    }

    protected function entidad(): string
    {
        return 'la carga del POD';
    }

    protected function tabla(): string
    {
        return 'importacion';
    }

    protected function campos(): array
    {
        return [];
    }

    protected function consulta(): string
    {
        return "SELECT t.id, t.curso_academico, t.fichero, t.tamano, t.codificacion, t.separador, t.estado,
                       t.filas_total, t.filas_validas, t.filas_rechazadas, t.avisos, t.docentes, t.horas_totales,
                       DATE_FORMAT(t.creada, '%Y-%m-%dT%H:%i:%s') AS creada,
                       DATE_FORMAT(t.finalizada, '%Y-%m-%dT%H:%i:%s') AS finalizada,
                       u.nombre AS usuario
                  FROM importacion t LEFT JOIN usuario u ON u.id = t.usuario_id";
    }

    protected function filtros(): array
    {
        return [
            'curso_academico' => ['expr' => 't.curso_academico', 'modo' => 'igual'],
            'estado'          => ['expr' => 't.estado', 'modo' => 'igual'],
            'q'               => ['modo' => 'q', 'exprs' => ['t.fichero']],
        ];
    }

    protected function ordenes(): array
    {
        return ['reciente' => 'CAST(t.id AS SIGNED) * -1', 'fecha' => 't.creada', 'curso' => 't.curso_academico', 'fichero' => 't.fichero'];
    }

    protected function normalizarFila(array $f): array
    {
        foreach (['id', 'tamano', 'filas_total', 'filas_validas', 'filas_rechazadas', 'avisos', 'docentes'] as $c) {
            $f[$c] = (int)$f[$c];
        }
        $f['horas_totales'] = (float)$f['horas_totales'];
        return $f;
    }

    private function importador(): ImportadorPod
    {
        return new ImportadorPod($this->config);
    }

    private function tiempo(): void
    {
        $max = (int)($this->config['pod']['tiempo_maximo'] ?? 120);
        if ($max > 0 && function_exists('set_time_limit')) {
            @set_time_limit($max);
        }
    }

    // ------------------------------------------------------------- PLANTILLA
    protected function accionPlantilla(array $p): array
    {
        $datos = $this->importador()->plantilla();
        $datos['modos'] = [];
        foreach (ImportadorPod::MODOS as $valor => $etiqueta) {
            $datos['modos'][] = ['valor' => $valor, 'etiqueta' => $etiqueta];
        }
        $datos['curso_defecto'] = Censo::cursoPorDefecto($this->bd, $this->config);
        $datos['curso_configurado'] = (string)($this->config['censo']['curso_academico'] ?? '');
        $datos['cursos'] = Censo::cursos($this->bd, $this->config);
        return $this->ok($datos, 200, 'PLANTILLA_OK');
    }

    // ------------------------------------------------------------- VALIDAR
    protected function accionValidar(array $p): array
    {
        $this->tiempo();
        list($bytes, $nombre) = $this->leerFichero($p);
        $mapeo = $p['mapeo'] ?? [];
        if (is_string($mapeo)) {
            $mapeo = json_decode($mapeo, true) ?: [];
        }
        $curso = isset($p['curso_academico']) && trim((string)$p['curso_academico']) !== '' ? (string)$p['curso_academico'] : null;

        $imp = $this->importador();
        $a = $imp->analizar($bytes, $curso, is_array($mapeo) ? $mapeo : []);
        $conc = $imp->conciliar($this->bd, $a);
        $informe = [
            'estructura' => $a['estructura'],
            'resumen' => $a['resumen'],
            'inconsistencias' => $a['inconsistencias'],
            'inconsistencias_omitidas' => $a['inconsistencias_omitidas'],
            'conciliacion' => $conc,
            'vista_previa' => ImportadorPod::vistaPreviaDocentes($a),
        ];
        $r = $a['resumen'];
        $this->bd->prepare('INSERT INTO importacion (curso_academico, fichero, hash_fichero, tamano, codificacion, separador, estado,
                filas_total, filas_validas, filas_rechazadas, avisos, docentes, horas_totales, informe, datos, usuario_id)
                VALUES (?, ?, ?, ?, ?, ?, \'validada\', ?, ?, ?, ?, ?, ?, ?, ?, ?)')->execute([
            $a['curso'], $nombre, hash('sha256', $bytes), strlen($bytes), $a['estructura']['codificacion'], $a['estructura']['separador'],
            $r['filas_total'], $r['filas_validas'], $r['filas_rechazadas'], $r['avisos'], $r['docentes'], $r['horas_totales'],
            json_encode($informe, JSON_UNESCAPED_UNICODE), ImportadorPod::empaquetar($a), $this->usuario['id'] ?? null,
        ]);
        $id = (int)$this->bd->lastInsertId();
        return $this->ok(array_merge(['id' => $id, 'estado' => 'validada', 'fichero' => $nombre, 'curso_academico' => $a['curso']], $informe), 201, 'VALIDAR_OK');
    }

    /** @return array{0:string,1:string} [contenido, nombre del fichero] */
    private function leerFichero(array $p): array
    {
        $lim = $this->importador()->limites();
        if (!empty($_FILES['fichero'])) {
            $f = $_FILES['fichero'];
            if ($f['error'] === UPLOAD_ERR_INI_SIZE || $f['error'] === UPLOAD_ERR_FORM_SIZE) {
                throw new ErrorApi(422, 'FICHERO_DEMASIADO_GRANDE', sprintf('El fichero supera el máximo que admite el servidor (%.1f MB).', $lim['max_bytes_formulario'] / 1048576));
            }
            if ($f['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) {
                throw new ErrorApi(422, 'FICHERO_NO_RECIBIDO', 'No se ha recibido el fichero. Vuelva a intentarlo.');
            }
            return [(string)file_get_contents($f['tmp_name']), $this->nombreFichero($f['name'])];
        }
        if (isset($p['contenido_base64']) && is_string($p['contenido_base64'])) {
            $bytes = base64_decode($p['contenido_base64'], true);
            if ($bytes === false) {
                throw new ErrorApi(422, 'VALIDACION', 'El contenido del fichero no es base64 válido.', ['fichero' => 'Vuelva a seleccionar el fichero.']);
            }
            return [$bytes, $this->nombreFichero((string)($p['nombre_fichero'] ?? 'pod.csv'))];
        }
        if (isset($p['contenido']) && is_string($p['contenido'])) {
            return [$p['contenido'], $this->nombreFichero((string)($p['nombre_fichero'] ?? 'pod.csv'))];
        }
        if (($_SERVER['CONTENT_LENGTH'] ?? 0) > 0 && empty($_POST) && empty($p)) {
            throw new ErrorApi(422, 'FICHERO_DEMASIADO_GRANDE', sprintf('La petición supera el máximo que admite el servidor (%.1f MB de fichero).', $lim['max_bytes'] / 1048576));
        }
        throw new ErrorApi(422, 'VALIDACION', 'Adjunte el fichero CSV del POD.', ['fichero' => 'Seleccione el fichero del POD.']);
    }

    private function nombreFichero(string $n): string
    {
        $n = basename(str_replace('\\', '/', $n));
        $n = Texto::esUtf8($n) ? $n : 'pod.csv';
        return Texto::recortar($n !== '' ? $n : 'pod.csv', 255);
    }

    // ------------------------------------------------------------- APLICAR
    protected function accionAplicar(array $p): array
    {
        $this->tiempo();
        $id = Validador::id($p);
        $decisiones = $p['decisiones'] ?? [];
        if (is_string($decisiones)) {
            $decisiones = json_decode($decisiones, true) ?: [];
        }
        if (!is_array($decisiones)) {
            throw new ErrorApi(422, 'VALIDACION', 'Las decisiones de conciliación deben ser un objeto.', ['decisiones' => 'Formato no válido.']);
        }
        $this->bd->beginTransaction();
        try {
            $st = $this->bd->prepare('SELECT id, estado, filas_validas, datos FROM importacion WHERE id = ? FOR UPDATE');
            $st->execute([$id]);
            $imp = $st->fetch();
            if (!$imp) {
                throw new ErrorApi(404, 'NO_ENCONTRADO', "La carga del POD con id {$id} no existe.");
            }
            if ($imp['estado'] !== 'validada') {
                throw new ErrorApi(409, 'IMPORTACION_NO_PENDIENTE', "Esta carga ya está {$imp['estado']}. Suba el fichero de nuevo para repetirla.");
            }
            if ((int)$imp['filas_validas'] === 0) {
                throw new ErrorApi(422, 'SIN_FILAS_VALIDAS', 'El fichero no tiene ninguna fila válida: corrija las inconsistencias y vuelva a subirlo.');
            }
            $a = ImportadorPod::desempaquetar((string)$imp['datos']);
            $resultado = $this->importador()->aplicar($this->bd, $a, $decisiones, $id, (string)($p['modo'] ?? 'sustituir'));
            $this->bd->prepare("UPDATE importacion SET estado = 'aplicada', datos = NULL, resultado = ?, finalizada = NOW() WHERE id = ?")
                ->execute([json_encode($resultado, JSON_UNESCAPED_UNICODE), $id]);
            $this->bd->commit();
        } catch (Throwable $e) {
            $this->bd->rollBack();
            throw $this->traducirExcepcion($e);
        }
        return $this->ok(array_merge(['id' => $id, 'estado' => 'aplicada'], $resultado), 200, 'APLICAR_OK');
    }

    // ------------------------------------------------------------- DESCARTAR
    protected function accionDescartar(array $p): array
    {
        $id = Validador::id($p);
        $actual = $this->cargar($id);
        if ($actual['estado'] !== 'validada') {
            throw new ErrorApi(409, 'IMPORTACION_NO_PENDIENTE', "Esta carga ya está {$actual['estado']}.");
        }
        $this->bd->prepare("UPDATE importacion SET estado = 'descartada', datos = NULL, finalizada = NOW() WHERE id = ?")->execute([$id]);
        return $this->ok(['id' => $id, 'estado' => 'descartada'], 200, 'DESCARTAR_OK');
    }

    // ------------------------------------------------------------- SHOWCURRENT (con informe)
    protected function accionShowcurrent(array $p): array
    {
        $id = Validador::id($p);
        $fila = $this->buscarPorId($id);
        $st = $this->bd->prepare('SELECT informe, resultado FROM importacion WHERE id = ?');
        $st->execute([$id]);
        $extra = $st->fetch();
        $fila = array_merge($fila, json_decode((string)$extra['informe'], true) ?: []);
        $fila['resultado'] = $extra['resultado'] ? json_decode($extra['resultado'], true) : null;
        if ($fila['estado'] === 'validada') {
            // La conciliación se recalcula: la BD puede haber cambiado desde que se validó
            $st = $this->bd->prepare('SELECT datos FROM importacion WHERE id = ?');
            $st->execute([$id]);
            $fila['conciliacion'] = $this->importador()->conciliar($this->bd, ImportadorPod::desempaquetar((string)$st->fetchColumn()));
        }
        return $this->ok($fila, 200, 'SHOWCURRENT_OK');
    }
}
