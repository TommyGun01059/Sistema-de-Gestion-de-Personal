<?php
/**
 * Resumen del censo docente de un curso (RF-03):
 *   RESUMEN  totales, horas y reparto por categoría, departamento y titulación
 *   CURSOS   cursos académicos con POD cargado
 */
class CensoControlador extends Controlador
{
    public function acciones(): array
    {
        return ['RESUMEN', 'CURSOS'];
    }

    protected function accionCursos(array $p): array
    {
        return $this->ok([
            'cursos' => Censo::cursos($this->bd, $this->config),
            'curso_defecto' => Censo::cursoPorDefecto($this->bd, $this->config),
        ], 200, 'CURSOS_OK');
    }

    protected function accionResumen(array $p): array
    {
        $curso = Censo::cursoDe($p, $this->bd, $this->config);
        $uno = function (string $sql, array $v = []) {
            $st = $this->bd->prepare($sql);
            $st->execute($v);
            return $st->fetchColumn();
        };
        $todos = function (string $sql, array $v = []) {
            $st = $this->bd->prepare($sql);
            $st->execute($v);
            return $st->fetchAll();
        };
        $docentes = (int)$uno('SELECT COUNT(*) FROM docente');
        $conPod = (int)$uno('SELECT COUNT(DISTINCT docente_id) FROM docencia WHERE curso_academico = ?', [$curso]);
        $horas = (float)$uno('SELECT COALESCE(SUM(horas), 0) FROM docencia WHERE curso_academico = ?', [$curso]);

        $porCategoria = $todos('SELECT ca.id, ca.codigo, ca.nombre, COUNT(DISTINCT d.id) AS docentes, COALESCE(SUM(dc.horas), 0) AS horas
                                  FROM categoria ca JOIN docente d ON d.categoria_id = ca.id
                             LEFT JOIN docencia dc ON dc.docente_id = d.id AND dc.curso_academico = ?
                              GROUP BY ca.id, ca.codigo, ca.nombre ORDER BY docentes DESC, ca.codigo', [$curso]);
        $porDepartamento = $todos('SELECT dp.id, dp.codigo, dp.nombre, COUNT(DISTINCT d.id) AS docentes, COALESCE(SUM(dc.horas), 0) AS horas
                                     FROM departamento dp JOIN docente d ON d.departamento_id = dp.id
                                LEFT JOIN docencia dc ON dc.docente_id = d.id AND dc.curso_academico = ?
                                 GROUP BY dp.id, dp.codigo, dp.nombre ORDER BY horas DESC, dp.nombre', [$curso]);
        $porTitulacion = $todos('SELECT ti.id, ti.codigo, ti.nombre, c.codigo AS centro_codigo, COUNT(DISTINCT dc.docente_id) AS docentes,
                                        COUNT(DISTINCT a.id) AS asignaturas, SUM(dc.horas) AS horas
                                   FROM docencia dc JOIN asignatura a ON a.id = dc.asignatura_id JOIN titulacion ti ON ti.id = a.titulacion_id
                              LEFT JOIN centro c ON c.id = ti.centro_id
                                  WHERE dc.curso_academico = ?
                               GROUP BY ti.id, ti.codigo, ti.nombre, c.codigo ORDER BY horas DESC, ti.codigo', [$curso]);
        $num = function (array $filas) {
            return array_map(function ($f) {
                foreach ($f as $k => $v) {
                    if (in_array($k, ['id', 'docentes', 'asignaturas'], true)) {
                        $f[$k] = (int)$v;
                    } elseif ($k === 'horas') {
                        $f[$k] = round((float)$v, 2);
                    }
                }
                return $f;
            }, $filas);
        };
        $ultima = $todos("SELECT id, fichero, estado, curso_academico, DATE_FORMAT(creada, '%Y-%m-%dT%H:%i:%s') AS creada
                            FROM importacion ORDER BY id DESC LIMIT 1");

        return $this->ok([
            'curso_academico' => $curso,
            'cursos' => Censo::cursos($this->bd, $this->config),
            'docentes' => $docentes,
            'docentes_con_pod' => $conPod,
            'docentes_sin_pod' => $docentes - $conPod,
            'horas_totales' => round($horas, 2),
            'horas_media' => $conPod ? round($horas / $conPod, 1) : 0,
            'departamentos' => (int)$uno('SELECT COUNT(*) FROM departamento'),
            'titulaciones' => (int)$uno('SELECT COUNT(*) FROM titulacion'),
            'asignaturas' => (int)$uno('SELECT COUNT(DISTINCT asignatura_id) FROM docencia WHERE curso_academico = ?', [$curso]),
            'por_categoria' => $num($porCategoria),
            'por_departamento' => $num($porDepartamento),
            'por_titulacion' => $num($porTitulacion),
            'ultima_importacion' => $ultima ? $ultima[0] : null,
        ], 200, 'RESUMEN_OK');
    }
}
