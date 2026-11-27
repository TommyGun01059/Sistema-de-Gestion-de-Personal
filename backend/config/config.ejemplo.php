<?php
/*
 * PODSpace · Configuración del backend (API REST)
 *
 * El instalador genera config.php a partir de este fichero. Es el ÚNICO
 * fichero del backend que se debe editar en la instalación del cliente.
 */
return [
    // Conexión a MariaDB
    'bd' => [
        'host'    => 'localhost',
        'puerto'  => 3306,
        'nombre'  => 'podspace',
        'usuario' => 'podspace',
        'clave'   => 'CAMBIAR_ESTA_CLAVE',
    ],

    // Tokens de acceso (cabecera Authorization: Bearer <token>)
    'token' => [
        'horas_validez' => 8,
    ],

    // Orígenes autorizados a llamar a la API desde el navegador.
    // ['*'] permite cualquiera; si frontend y backend están en el mismo
    // servidor no hace falta tocarlo.
    'cors' => [
        'origenes' => ['*'],
    ],

    // Paginación de SEARCH y SEARCH_BY
    'paginacion' => [
        'tam_defecto' => 10,
        'tam_maximo'  => 100,
    ],

    // Parámetros del inventario (RNF-08: reglas en configuración)
    'inventario' => [
        'capacidad_maxima' => 12,
        'tipologias' => [
            'individual'    => 'Individual',
            'compartido'    => 'Compartido',
            'investigacion' => 'Investigación',
            'visitantes'    => 'Visitantes',
        ],
        'tipos_ocupante' => [
            'docente'      => 'Docente',
            'investigador' => 'Investigador',
            'pas'          => 'PAS',
            'otro'         => 'Otro',
        ],
    ],

    // Censo docente (E2)
    'censo' => [
        // Curso que se propone al cargar un POD y que se muestra por defecto
        // si todavía no hay ninguno cargado. Formato AAAA/AA.
        'curso_academico' => '2026/27',
        // Por encima de estas horas en una fila, la fila se rechaza…
        'horas_maximas_fila' => 300,
        // …y por encima de estas horas en total, el docente sale con un aviso.
        'horas_maximas_docente' => 450,
    ],

    // Carga del POD desde CSV (E2). Límites pensados para la configuración
    // por defecto de PHP en Debian 11 (post_max_size 8M, memory_limit 128M).
    'pod' => [
        'max_bytes'  => 5 * 1024 * 1024,   // tamaño máximo del fichero
        'max_filas'  => 50000,             // filas de datos como máximo
        'tiempo_maximo' => 120,            // segundos para validar o aplicar
        'max_inconsistencias' => 5000,     // se guardan como mucho estas en el informe
        // Mapeo de columnas: nombre interno => cabeceras aceptadas en el CSV.
        // Se comparan sin tildes, mayúsculas ni signos («Horas lectivas» = «horas_lectivas»).
        // Si el POD de un curso trae otra cabecera, basta con añadirla aquí
        // (o elegirla a mano en el asistente de carga).
        'columnas' => [
            'curso_academico'   => ['curso_academico', 'curso academico', 'ano academico', 'anio academico', 'academic year'],
            'docente_identificador' => ['identificador', 'id_docente', 'docente_id', 'codigo_docente', 'cod_docente', 'nif', 'dni', 'id_profesor'],
            'docente_nombre'    => ['docente', 'nombre_docente', 'profesor', 'profesora', 'profesor_a', 'nombre', 'apellidos_nombre', 'apellidos y nombre', 'nombre completo'],
            'email'             => ['email', 'correo', 'correo_electronico', 'e_mail'],
            'categoria'         => ['categoria', 'categoria_profesional', 'figura', 'categoria docente', 'cuerpo'],
            'departamento'      => ['departamento', 'dpto', 'depto', 'departamento_codigo', 'area_departamento'],
            'titulacion'        => ['titulacion', 'grado', 'estudio', 'estudios', 'titulacion_codigo', 'plan', 'plan_estudios', 'plan de estudios'],
            'centro'            => ['centro', 'codigo_centro', 'centro_codigo', 'facultad', 'escuela'],
            'asignatura_codigo' => ['cod_asignatura', 'codigo_asignatura', 'asignatura_codigo', 'id_asignatura', 'codigo'],
            'asignatura_nombre' => ['asignatura', 'nombre_asignatura', 'materia'],
            'grupo'             => ['grupo', 'tipo_grupo', 'grupo_docencia'],
            'horas'             => ['horas', 'horas_lectivas', 'horas_impartidas', 'h', 'horas_docencia'],
        ],
    ],

    // Mayoría docente (E3). Ver docs/mayoria_docente.md
    'mayoria' => [
        // Centro de adscripción: 'horas_centro' (el centro en el que más horas
        // imparte, sumando sus titulaciones) o 'titulacion' (el de la titulación mayoritaria)
        'centro' => 'horas_centro',
        // Desempates de la titulación mayoritaria, en orden. Valores:
        // centro_despacho, centro_mayoritario, mas_asignaturas. Al final siempre
        // se aplica el código de titulación (orden alfabético).
        'desempate_titulacion' => ['centro_despacho', 'centro_mayoritario', 'mas_asignaturas'],
        // Desempates del centro, en orden: centro_despacho, centro_titulacion.
        // Al final siempre el código de centro.
        'desempate_centro' => ['centro_despacho', 'centro_titulacion'],
    ],

    // Informe de ocupación (E3)
    'ocupacion' => [
        // Categorías cuyo personal cuenta como «investigador» si no tiene POD
        'categorias_investigador' => ['INV'],
    ],

    // true solo en desarrollo: añade el detalle técnico a los errores 500
    'depuracion' => false,
];
