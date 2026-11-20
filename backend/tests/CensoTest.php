<?php
/**
 * E2 · Carga del POD (RF-02) y censo docente (RF-03) por la API.
 * La BD de pruebas ya tiene cargado el POD de demostración (96 docentes, 2026/27).
 */
final class CensoTest extends ApiTestCase
{
    private static function validar(string $csv, string $curso = '2026/27', array $extra = []): array
    {
        return self::api('importacion', 'VALIDAR', array_merge([
            'nombre_fichero' => 'prueba.csv', 'curso_academico' => $curso, 'contenido_base64' => base64_encode($csv),
        ], $extra));
    }

    private static function csv(array $filas): string
    {
        $l = ['curso_academico;identificador;docente;email;categoria;departamento;titulacion;centro;cod_asignatura;asignatura;grupo;horas'];
        foreach ($filas as $f) {
            $l[] = implode(';', $f);
        }
        return implode("\r\n", $l) . "\r\n";
    }

    /** Horas por docente en la BD para un curso (vía la API). */
    private static function horas(string $curso, string $q): array
    {
        [, $r] = self::api('docente', 'SEARCH_BY', ['curso_academico' => $curso, 'q' => $q, 'tam_pagina' => 100]);
        return array_column($r['datos'], 'horas', 'identificador');
    }

    public function testPlantilla(): void
    {
        [$e, $r] = self::api('importacion', 'PLANTILLA');
        $this->assertSame(200, $e);
        $requeridos = array_column(array_filter($r['datos']['campos'], function ($c) {
            return $c['requerido'];
        }), 'campo');
        $this->assertSame(['docente_identificador', 'docente_nombre', 'categoria', 'departamento', 'titulacion', 'asignatura_codigo', 'horas'], array_values($requeridos));
        $this->assertSame('2026/27', $r['datos']['curso_defecto']);
        $this->assertLessThanOrEqual(6 * 1048576, $r['datos']['limites']['max_bytes'], 'Respeta post_max_size=8M (base64)');
    }

    public function testCargaCompletaDeUnCursoNuevo(): void
    {
        // Criterio de éxito de la E2: las horas por docente coinciden con el fichero
        $fichero = file_get_contents(dirname(__DIR__) . '/datos/pod_demo.csv');
        $csv = str_replace('2026/27', '2027/28', $fichero);
        [$e, $v] = self::validar($csv, '2027/28');
        $this->assertSame(201, $e);
        $this->assertSame(0, $v['datos']['resumen']['filas_rechazadas']);
        $this->assertSame(0, $v['datos']['conciliacion']['pendientes'], 'Todo existe ya: nada que conciliar');
        $this->assertSame(0, $v['datos']['conciliacion']['reemplazo']['filas_actuales']);

        [$e, $a] = self::api('importacion', 'APLICAR', ['id' => $v['datos']['id']]);
        $this->assertSame(200, $e, json_encode($a));
        $this->assertSame(433, $a['datos']['filas_cargadas']);

        $esperado = [];
        foreach (array_slice(explode("\n", trim($fichero)), 1) as $linea) {
            $f = str_getcsv(trim($linea), ';');
            $esperado[$f[1]] = ($esperado[$f[1]] ?? 0) + (float)str_replace(',', '.', $f[11]);
        }
        $enBd = self::horas('2027/28', 'D00');
        $this->assertCount(96, $enBd);
        foreach ($esperado as $id => $h) {
            $this->assertEqualsWithDelta($h, $enBd[$id], 0.001, "Horas de {$id}");
        }
        [, $res] = self::api('censo', 'RESUMEN', ['curso_academico' => '2027/28']);
        $this->assertEqualsWithDelta(array_sum($esperado), $res['datos']['horas_totales'], 0.001);
        $this->assertContains('2027/28', $res['datos']['cursos']);
    }

    public function testConciliacionYModoActualizar(): void
    {
        $csv = self::csv([
            ['2026/27', 'D0001', 'Docente 001', '', 'TU', 'Dpto. de Informática', 'Grado en Ingeniería Informática', 'ESEI', 'GII-101', 'Programación I', 'T9', '40'],
            ['2026/27', 'N0001', 'Nuevo 1', 'n1@ejemplo.edu', 'Profesor/a Distinguido/a', 'Historia del Arte', 'Grado en Historia', 'Facultad de Historia', 'GH-1', 'Arte I', 'T1', '60'],
            ['2026/27', 'N0001', 'Nuevo 1', '', 'Profesor/a Distinguido/a', 'Historia del Arte', 'Grado en Historia', 'Facultad de Historia', 'GH-2', 'Arte II', 'T1', '30'],
        ]);
        [$e, $v] = self::validar($csv);
        $this->assertSame(201, $e, json_encode($v));
        $items = [];
        foreach ($v['datos']['conciliacion']['items'] as $it) {
            $items[$it['clave']] = $it;
        }
        $dpto = $items['departamento:dpto de informatica'];
        $this->assertSame('asignar', $dpto['propuesta']['accion'], 'Se propone el departamento existente parecido');
        $this->assertSame('INFORMATICA', $dpto['candidatos'][0]['codigo']);
        $this->assertSame('crear', $items['departamento:historia del arte']['propuesta']['accion']);
        $this->assertSame('HA', $items['departamento:historia del arte']['codigo_propuesto']);
        $this->assertSame('ninguno', $items['centro:facultad de historia']['propuesta']['accion']);
        $this->assertArrayNotHasKey('docente:D0001', $items, 'Con la asignación propuesta D0001 no cambia de departamento');
        $re = $v['datos']['conciliacion']['reemplazo'];
        $this->assertSame(95, $re['docentes_que_salen'], 'Al sustituir, 95 docentes se quedarían sin horas');

        // El centro se asigna a ESEI (decisión distinta de la propuesta)
        [, $c] = self::api('centro', 'SEARCH_BY', ['codigo' => 'ESEI']);
        $antes = self::horas('2026/27', 'D0002')['D0002'];
        [$e, $a] = self::api('importacion', 'APLICAR', [
            'id' => $v['datos']['id'], 'modo' => 'actualizar',
            'decisiones' => ['centro:facultad de historia' => ['accion' => 'asignar', 'id' => $c['datos'][0]['id']]],
        ]);
        $this->assertSame(200, $e, json_encode($a));
        $this->assertSame(1, $a['datos']['departamentos_creados']);
        $this->assertSame(1, $a['datos']['categorias_creadas']);
        $this->assertSame(1, $a['datos']['docentes_nuevos']);
        $this->assertSame(2, $a['datos']['valores_asignados']);
        $this->assertEquals(['D0001' => 40.0], self::horas('2026/27', 'D0001'), 'Modo actualizar: D0001 pasa a tener solo lo del fichero');
        $this->assertEquals($antes, self::horas('2026/27', 'D0002')['D0002'], 'Modo actualizar: el resto se conserva');
        [, $t] = self::api('titulacion', 'SEARCH_BY', ['q' => 'Historia']);
        $this->assertSame('ESEI', $t['datos'][0]['centro_codigo']);

        // No se puede aplicar dos veces
        [$e, $r] = self::api('importacion', 'APLICAR', ['id' => $v['datos']['id']]);
        $this->assertSame(409, $e);
        $this->assertSame('IMPORTACION_NO_PENDIENTE', $r['codigo']);
    }

    public function testCambiosDeDocenteConservarYDecisionNoValida(): void
    {
        $csv = self::csv([['2026/27', 'D0002', 'Nombre Cambiado', '', 'CU', 'Informática', 'Grado en Ingeniería Informática', 'ESEI', 'GII-101', 'Programación I', 'Z1', '10']]);
        [, $v] = self::validar($csv);
        $item = array_values(array_filter($v['datos']['conciliacion']['items'], function ($i) {
            return $i['clave'] === 'docente:D0002';
        }))[0];
        $this->assertSame(['nombre', 'categoria'], array_keys($item['cambios']));

        [$e, $r] = self::api('importacion', 'APLICAR', ['id' => $v['datos']['id'], 'modo' => 'actualizar', 'decisiones' => ['docente:D0002' => ['accion' => 'crear']]]);
        $this->assertSame(422, $e);
        $this->assertSame('DECISION_NO_VALIDA', $r['codigo']);

        [$e, $r] = self::api('importacion', 'APLICAR', ['id' => $v['datos']['id'], 'modo' => 'actualizar', 'decisiones' => ['docente:D0002' => ['accion' => 'conservar']]]);
        $this->assertSame(200, $e, json_encode($r));
        $this->assertSame(1, $r['datos']['docentes_conservados']);
        [, $d] = self::api('docente', 'SEARCH_BY', ['q' => 'D0002']);
        $this->assertSame('Docente 002', $d['datos'][0]['nombre'], 'Se conserva el nombre del censo');
    }

    public function testInformeYDescartar(): void
    {
        $csv = self::csv([
            ['2026/27', 'D0003', 'Docente 003', '', 'TU', 'Informática', 'Grado en Ingeniería Informática', 'ESEI', 'GII-101', 'Programación I', 'T1', 'abc'],
            ['2026/27', 'D0003', 'Docente 003', '', 'TU', 'Informática', 'Grado en Ingeniería Informática', 'ESEI', 'GII-102', 'Programación II', 'T1', '12'],
        ]);
        [, $v] = self::validar($csv);
        $this->assertSame(1, $v['datos']['resumen']['filas_rechazadas']);
        $this->assertSame(['fila' => 2, 'campo' => 'horas', 'valor' => 'abc', 'nivel' => 'error'],
            array_intersect_key($v['datos']['inconsistencias'][0], array_flip(['fila', 'campo', 'valor', 'nivel'])));
        [$e, $s] = self::api('importacion', 'SHOWCURRENT', ['id' => $v['datos']['id']]);
        $this->assertSame('validada', $s['datos']['estado']);
        $this->assertCount(1, $s['datos']['inconsistencias']);
        [$e] = self::api('importacion', 'DESCARTAR', ['id' => $v['datos']['id']]);
        $this->assertSame(200, $e);
        [, $h] = self::api('importacion', 'SEARCH_BY', ['estado' => 'descartada']);
        $this->assertContains($v['datos']['id'], array_column($h['datos'], 'id'));
    }

    public function testErroresDeEstructuraPorLaApi(): void
    {
        [$e, $r] = self::validar("nombre;horas\r\nAna;10\r\n");
        $this->assertSame(422, $e);
        $this->assertSame('ESTRUCTURA_INVALIDA', $r['codigo']);
        $this->assertSame(['nombre', 'horas'], $r['estructura']['cabecera']);
        [$e, $r] = self::api('importacion', 'VALIDAR', ['curso_academico' => '2026/27']);
        $this->assertSame(422, $e);
        $this->assertArrayHasKey('fichero', $r['errores']);
        [$e] = self::api('importacion', 'VALIDAR', [], true, 'GET');
        $this->assertSame(405, $e, 'VALIDAR solo por POST');
    }

    public function testSubidaMultipart(): void
    {
        $csv = self::csv([['2026/27', 'D0004', 'Docente 004', '', 'TU', 'Informática', 'Grado en Ingeniería Informática', 'ESEI', 'GII-101', 'Programación I', 'T1', '15']]);
        $limite = '----podspace' . bin2hex(random_bytes(6));
        $cuerpo = "--{$limite}\r\nContent-Disposition: form-data; name=\"curso_academico\"\r\n\r\n2026/27\r\n"
            . "--{$limite}\r\nContent-Disposition: form-data; name=\"fichero\"; filename=\"pod.csv\"\r\nContent-Type: text/csv\r\n\r\n{$csv}\r\n--{$limite}--\r\n";
        $ctx = stream_context_create(['http' => ['method' => 'POST', 'ignore_errors' => true,
            'header' => "Authorization: Bearer " . self::token() . "\r\nContent-Type: multipart/form-data; boundary={$limite}", 'content' => $cuerpo]]);
        $r = json_decode(file_get_contents(self::$base . '?controlador=importacion&action=VALIDAR', false, $ctx), true);
        $this->assertSame('VALIDAR_OK', $r['codigo'], json_encode($r));
        $this->assertSame('pod.csv', $r['datos']['fichero']);
        self::api('importacion', 'DESCARTAR', ['id' => $r['datos']['id']]);
    }

    public function testCensoFiltrableYDetalle(): void
    {
        [, $dep] = self::api('departamento', 'SEARCH_BY', ['q' => 'Física Aplicada']);
        [$e, $r] = self::api('docente', 'SEARCH_BY', ['departamento_id' => $dep['datos'][0]['id'], 'orden' => 'horas', 'dir' => 'desc']);
        $this->assertSame(200, $e);
        $this->assertSame(7, $r['paginacion']['total']);
        $horas = array_column($r['datos'], 'horas');
        $copia = $horas;
        rsort($copia);
        $this->assertSame($copia, $horas, 'Ordenado por horas descendente');

        [, $tit] = self::api('titulacion', 'SEARCH_BY', ['q' => 'GEI']);
        [, $r] = self::api('docente', 'SEARCH_BY', ['titulacion_id' => $tit['datos'][0]['id'], 'tam_pagina' => 100]);
        foreach ($r['datos'] as $d) {
            $this->assertContains('GEI', $d['titulaciones']);
        }
        [, $cat] = self::api('categoria', 'SEARCH_BY', ['q' => 'CU']);
        $cu = array_values(array_filter($cat['datos'], function ($c) {
            return $c['codigo'] === 'CU';
        }))[0];
        [, $r] = self::api('docente', 'SEARCH_BY', ['categoria_id' => $cu['id'], 'tam_pagina' => 100]);
        $this->assertSame(['CU'], array_values(array_unique(array_column($r['datos'], 'categoria_codigo'))));

        [$e, $d] = self::api('docente', 'SHOWCURRENT', ['id' => $r['datos'][0]['id']]);
        $this->assertSame(200, $e);
        $this->assertEqualsWithDelta($d['datos']['horas'], array_sum(array_column($d['datos']['desglose'], 'horas')), 0.001);
        $this->assertEqualsWithDelta($d['datos']['horas'], array_sum(array_column($d['datos']['por_titulacion'], 'horas')), 0.001);

        [$e, $r] = self::api('docente', 'SEARCH', ['curso_academico' => '2026/28']);
        $this->assertSame(422, $e, 'Curso con años no consecutivos');
        [, $r] = self::api('docente', 'SEARCH_BY', ['curso_academico' => '2030/31', 'con_pod' => 'si']);
        $this->assertSame(0, $r['paginacion']['total'], 'Curso sin POD');
    }

    public function testCrudDelCensoYDependencias(): void
    {
        [$e, $dp] = self::api('departamento', 'ADD', ['codigo' => 'tst', 'nombre' => 'Departamento de prueba']);
        $this->assertSame(201, $e);
        [, $cat] = self::api('categoria', 'SEARCH_BY', ['q' => 'TU']);
        [$e, $doc] = self::api('docente', 'ADD', ['identificador' => 'x0001', 'nombre' => 'Prueba', 'email' => 'X@EJEMPLO.EDU',
            'categoria_id' => $cat['datos'][0]['id'], 'departamento_id' => $dp['datos']['id']]);
        $this->assertSame(201, $e, json_encode($doc));
        $this->assertSame('X0001', $doc['datos']['identificador']);
        $this->assertSame('x@ejemplo.edu', $doc['datos']['email']);
        $this->assertSame(0.0, (float)$doc['datos']['horas']);

        [, $asig] = self::api('asignatura', 'SEARCH_BY', ['q' => 'GII-101']);
        $base = ['docente_id' => $doc['datos']['id'], 'asignatura_id' => $asig['datos'][0]['id'], 'curso_academico' => '2026/27', 'horas' => '7,5'];
        [$e, $dc] = self::api('docencia', 'ADD', $base);
        $this->assertSame(201, $e, json_encode($dc));
        $this->assertSame('', $dc['datos']['grupo']);
        [$e, $r] = self::api('docencia', 'ADD', $base);
        $this->assertSame(409, $e, 'Mismo docente, asignatura, curso y grupo vacío');
        $this->assertSame('DUPLICADO', $r['codigo']);
        [$e] = self::api('docencia', 'ADD', array_merge($base, ['curso_academico' => '2026/28']));
        $this->assertSame(422, $e);

        [$e, $r] = self::api('docente', 'DELETE', ['id' => $doc['datos']['id']]);
        $this->assertSame(409, $e, 'Un docente con POD no se borra');
        [$e, $r] = self::api('departamento', 'DELETE', ['id' => $dp['datos']['id']]);
        $this->assertSame(409, $e);
        $this->assertSame('TIENE_DEPENDENCIAS', $r['codigo']);
        self::api('docencia', 'DELETE', ['id' => $dc['datos']['id']]);
        $this->assertSame(200, self::api('docente', 'DELETE', ['id' => $doc['datos']['id']])[0]);
        $this->assertSame(200, self::api('departamento', 'DELETE', ['id' => $dp['datos']['id']])[0]);

        [, $c] = self::api('centro', 'SEARCH_BY', ['codigo' => 'FCED']);
        [$e, $r] = self::api('centro', 'DELETE', ['id' => $c['datos'][0]['id']]);
        $this->assertSame(409, $e);
        $this->assertStringContainsString('titulación', $r['mensaje']);
    }
}
