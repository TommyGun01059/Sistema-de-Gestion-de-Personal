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

    // true solo en desarrollo: añade el detalle técnico a los errores 500
    'depuracion' => false,
];
