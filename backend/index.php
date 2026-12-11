<?php
/**
 * PODSpace · API REST (punto de entrada único)
 *
 * Uso:  index.php?controlador=<entidad>&action=<ACCION>
 *       Cabecera Authorization: Bearer <token> (salvo auth/LOGIN y sistema/PING)
 *
 * Controladores E1: auth, sistema, inventario, centro, edificio, planta, despacho, puesto
 * Controladores E2: censo, importacion, docente, docencia, departamento, categoria, titulacion, asignatura
 * Controladores E3: mayoria, ocupacion
 * Controladores E4: asignacion, escenario (E5: tablas, comparador y exportación en escenario)
 * Acciones CRUD: ADD, EDIT, DELETE, SEARCH, SEARCH_BY, SHOWCURRENT
 */
// Los avisos de PHP van al log, nunca a la respuesta: un aviso impreso rompería
// el JSON (pasa con PHP sin php.ini, p. ej. el servidor integrado en Windows).
ini_set('display_errors', '0');
ini_set('log_errors', '1');

require __DIR__ . '/nucleo/arranque.php';

const CONTROLADORES = [
    'auth'       => 'AuthControlador',
    'sistema'    => 'SistemaControlador',
    'inventario' => 'InventarioControlador',
    'centro'     => 'CentroControlador',
    'edificio'   => 'EdificioControlador',
    'planta'     => 'PlantaControlador',
    'despacho'   => 'DespachoControlador',
    'puesto'     => 'PuestoControlador',
    // E2: POD y censo docente
    'censo'        => 'CensoControlador',
    'importacion'  => 'ImportacionControlador',
    'docente'      => 'DocenteControlador',
    'docencia'     => 'DocenciaControlador',
    'departamento' => 'DepartamentoControlador',
    'categoria'    => 'CategoriaControlador',
    'titulacion'   => 'TitulacionControlador',
    'asignatura'   => 'AsignaturaControlador',
    // E3: mayoría docente e informe de ocupación
    'mayoria'      => 'MayoriaControlador',
    'ocupacion'    => 'OcupacionControlador',
    'asignacion'   => 'AsignacionControlador',
    'escenario'    => 'EscenarioControlador',
];
const ACCIONES_PUBLICAS = ['auth/LOGIN', 'sistema/PING'];
const ACCIONES_SOLO_POST = ['ADD', 'EDIT', 'DELETE', 'LOGIN', 'LOGOUT', 'VALIDAR', 'APLICAR', 'DESCARTAR', 'VINCULAR', 'CALCULAR'];

$config = [];
try {
    $config = podspace_config();
    Respuesta::cors($config);

    $metodo = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    if ($metodo === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
    if ($metodo !== 'GET' && $metodo !== 'POST') {
        throw new ErrorApi(405, 'METODO_NO_PERMITIDO', 'Use GET para consultar y POST para modificar.');
    }

    $peticion = Peticion::desdeGlobales();
    if ($peticion->controlador === '') {
        throw new ErrorApi(400, 'FALTA_CONTROLADOR',
            'Indique el controlador (parámetro controlador). Disponibles: ' . implode(', ', array_keys(CONTROLADORES)) . '.');
    }
    if (!array_key_exists($peticion->controlador, CONTROLADORES)) {
        throw new ErrorApi(404, 'CONTROLADOR_DESCONOCIDO', "El controlador «{$peticion->controlador}» no existe.");
    }
    if ($metodo === 'GET' && in_array($peticion->accion, ACCIONES_SOLO_POST, true)) {
        throw new ErrorApi(405, 'METODO_NO_PERMITIDO', "La acción {$peticion->accion} debe enviarse por POST.");
    }

    $bd = BaseDatos::conectar($config['bd']);
    $auth = new Autenticacion($bd, $config);
    $publica = in_array($peticion->controlador . '/' . $peticion->accion, ACCIONES_PUBLICAS, true);
    $usuario = $publica ? null : $auth->validar($peticion->token);

    $clase = CONTROLADORES[$peticion->controlador];
    $controlador = new $clase($bd, $config, $usuario, $auth, $peticion);
    $resultado = $controlador->ejecutar($peticion->accion, $peticion->params);
    if (isset($resultado['archivo'])) {
        Respuesta::archivo($resultado['archivo']);
    } else {
        Respuesta::enviar($resultado['estado'], $resultado['cuerpo']);
    }
} catch (ErrorApi $e) {
    Respuesta::enviar($e->estado, $e->cuerpo());
} catch (PDOException $e) {
    error_log('[PODSpace] ' . $e->getMessage());
    $cuerpo = ['ok' => false, 'codigo' => 'ERROR_BD', 'mensaje' => 'Error de base de datos. Consulte el registro del servidor.'];
    if (!empty($config['depuracion'])) {
        $cuerpo['detalle'] = $e->getMessage();
    }
    Respuesta::enviar(500, $cuerpo);
} catch (Throwable $e) {
    error_log('[PODSpace] ' . $e->getMessage() . ' en ' . $e->getFile() . ':' . $e->getLine());
    $cuerpo = ['ok' => false, 'codigo' => 'ERROR_INTERNO', 'mensaje' => 'Error interno del servidor.'];
    if (!empty($config['depuracion'])) {
        $cuerpo['detalle'] = $e->getMessage();
    }
    Respuesta::enviar(500, $cuerpo);
}
