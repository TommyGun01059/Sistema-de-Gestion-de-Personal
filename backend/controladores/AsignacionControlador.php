<?php
/**
 * Asignación de despachos por políticas (RF-06, E4).
 *
 *   REGLAS    reglas en vigor: niveles de prioridad, categorías de invitado,
 *             políticas, departamentos (con su centro) y valores por defecto
 *   CALCULAR  (POST) ejecuta el motor y guarda el resultado como escenario.
 *             Parámetros: politica (titulacion|departamento), departamentos_aparte
 *             (ids o códigos, lista o separados por comas), mantener (si|no),
 *             nombre (opcional), curso_academico (opcional)
 *
 * Los escenarios se consultan con el controlador «escenario».
 */
class AsignacionControlador extends Controlador
{
    public function acciones(): array
    {
        return ['REGLAS', 'CALCULAR'];
    }

    protected function accionReglas(array $p): array
    {
        $es = new Escenarios($this->bd, $this->config);
        $curso = Censo::cursoDe($p, $this->bd, $this->config);
        $e = $es->entrada($curso);
        $cd = Asignacion::centrosDepartamento($e['docentes'], $e['centros'], $es->reglas());
        $deps = [];
        $q = $this->bd->query('SELECT dp.id, dp.codigo, dp.nombre, COUNT(d.id) AS docentes FROM departamento dp
                                 LEFT JOIN docente d ON d.departamento_id = dp.id GROUP BY dp.id, dp.codigo, dp.nombre ORDER BY dp.nombre');
        foreach ($q as $d) {
            $c = $cd[(int)$d['id']] ?? null;
            $deps[] = ['id' => (int)$d['id'], 'codigo' => $d['codigo'], 'nombre' => $d['nombre'], 'docentes' => (int)$d['docentes'],
                       'centro_id' => $c, 'centro_codigo' => $c === null ? null : $e['centros'][$c],
                       'centro_fijado' => isset($es->reglas()['centro_departamento'][strtoupper($d['codigo'])])];
        }
        return $this->ok(self::reglasPublicas($es->reglas()) + ['curso_academico' => $curso, 'departamentos' => $deps], 200, 'REGLAS_OK');
    }

    public static function reglasPublicas(array $r): array
    {
        return [
            'prioridad' => array_map(function ($n, $i) {
                return ['nivel' => $i, 'nombre' => $n['nombre'], 'categorias' => $n['categorias']];
            }, $r['niveles'], array_keys($r['niveles'])),
            'categorias_invitado' => $r['categorias_invitado'],
            'categorias_investigador' => $r['categorias_investigador'],
            'politicas' => array_map(function ($k, $v) {
                return ['politica' => $k, 'descripcion' => $v];
            }, array_keys(Asignacion::POLITICAS), Asignacion::POLITICAS),
            'politica_defecto' => $r['politica_defecto'],
            'departamentos_aparte_defecto' => $r['departamentos_aparte'],
            'mantener_defecto' => $r['mantener'],
            'max_escenarios' => $r['max_escenarios'],
            'estados' => Asignacion::ESTADOS,
            'cambios' => Asignacion::CAMBIOS,
        ];
    }

    protected function accionCalcular(array $p): array
    {
        $es = new Escenarios($this->bd, $this->config);
        $curso = Censo::cursoDe($p, $this->bd, $this->config);
        $param = $es->parametros($p);
        $nombre = isset($p['nombre']) ? trim((string)$p['nombre']) : null;
        if ($nombre !== null && mb_strlen($nombre) > 120) {
            throw new ErrorApi(422, 'VALIDACION', 'Nombre demasiado largo.', ['nombre' => 'Como máximo 120 caracteres.']);
        }
        $foto = $es->calcular($curso, $param);
        $this->bd->beginTransaction();
        try {
            $id = $es->guardar($curso, $foto, $nombre, $this->usuario['id'] ?? null);
            $this->bd->commit();
        } catch (Throwable $e) {
            $this->bd->rollBack();
            throw $e;
        }
        return $this->ok(Escenarios::cabecera($es->buscar($id), $foto['huella']), 201, 'CALCULAR_OK');
    }
}
