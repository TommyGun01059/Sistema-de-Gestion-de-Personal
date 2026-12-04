<?php
/**
 * Carga los datos de demostración (anonimizados, RNF-05 / PR8):
 *   · el inventario de espacios (datos/datos_demo.json), si el inventario está vacío;
 *   · el POD de ejemplo (datos/pod_demo.csv), si el censo docente está vacío.
 *     Se carga con el mismo importador que usa la API, aceptando las
 *     propuestas de conciliación.
 *
 * --forzar VACÍA el inventario y el censo (no los usuarios) antes de cargar.
 *
 * Al final marca los invitados sin tutorías de la demo (E4) y vincula los
 * ocupantes de los puestos con el censo (E3).
 *
 * Uso: php bin/cargar_demo.php [--forzar] [--sin-pod]
 */
require __DIR__ . '/comun.php';

$a = cli_args($argv);
$bd = cli_bd();
$config = podspace_config();
$forzar = !empty($a['forzar']);

// ------------------------------------------------------------------ inventario (E1)
$hayInventario = (int)$bd->query('SELECT COUNT(*) FROM centro')->fetchColumn();
$hayCenso = (int)$bd->query('SELECT COUNT(*) FROM docente')->fetchColumn();

if ($forzar && ($hayInventario || $hayCenso)) {
    $bd->beginTransaction();
    foreach (['docencia', 'importacion', 'docente', 'asignatura', 'titulacion', 'departamento', 'puesto', 'despacho', 'planta', 'edificio', 'centro'] as $t) {
        $bd->exec("DELETE FROM {$t}");
    }
    $bd->commit();
    cli_info('Inventario y censo anteriores vaciados (--forzar).');
    $hayInventario = $hayCenso = 0;
}

if ($hayInventario > 0) {
    cli_info('El inventario ya tiene datos: no se carga el inventario de demostración.');
} else {
    $json = json_decode(file_get_contents(PODSPACE_RAIZ . '/datos/datos_demo.json'), true);
    if (!is_array($json)) {
        cli_fallo('No se puede leer datos/datos_demo.json.');
    }
    $bd->beginTransaction();
    try {
        $insCentro = $bd->prepare('INSERT INTO centro (codigo, nombre, campus, direccion) VALUES (?, ?, ?, ?)');
        $insEdif = $bd->prepare('INSERT INTO edificio (centro_id, codigo, nombre, direccion) VALUES (?, ?, ?, ?)');
        $insPlanta = $bd->prepare('INSERT INTO planta (edificio_id, numero, nombre) VALUES (?, ?, ?)');
        $insDesp = $bd->prepare('INSERT INTO despacho (planta_id, codigo, capacidad, tipologia, superficie_m2, observaciones) VALUES (?, ?, ?, ?, ?, ?)');
        $insPuesto = $bd->prepare('INSERT INTO puesto (despacho_id, numero, estado, ocupante, tipo_ocupante) VALUES (?, ?, ?, ?, ?)');
        $nd = 0;
        foreach ($json['centros'] as $c) {
            $insCentro->execute([$c['codigo'], $c['nombre'], $c['campus'], $c['direccion'] ?? null]);
            $idC = (int)$bd->lastInsertId();
            foreach ($c['edificios'] as $e) {
                $insEdif->execute([$idC, $e['codigo'], $e['nombre'], $e['direccion'] ?? null]);
                $idE = (int)$bd->lastInsertId();
                foreach ($e['plantas'] as $p) {
                    $insPlanta->execute([$idE, $p['numero'], $p['nombre']]);
                    $idP = (int)$bd->lastInsertId();
                    foreach ($p['despachos'] as $d) {
                        $insDesp->execute([$idP, $d['codigo'], $d['capacidad'], $d['tipologia'], $d['superficie_m2'] ?? null, $d['observaciones'] ?? null]);
                        $idD = (int)$bd->lastInsertId();
                        foreach ($d['puestos'] as $pu) {
                            $insPuesto->execute([$idD, $pu['numero'], $pu['estado'], $pu['ocupante'] ?? null, $pu['tipo_ocupante'] ?? null]);
                        }
                        $nd++;
                    }
                }
            }
        }
        $bd->commit();
    } catch (Throwable $e) {
        $bd->rollBack();
        cli_fallo('No se ha podido cargar el inventario de demostración: ' . $e->getMessage());
    }
    cli_info("Inventario de demostración cargado: {$nd} despachos.");
}

// ------------------------------------------------------------------ POD y censo (E2)
if (!empty($a['sin_pod'])) {
    cli_info('Sin POD de demostración (--sin-pod).');
} elseif ($hayCenso > 0) {
    cli_info('El censo docente ya tiene datos: no se carga el POD de demostración.');
} else {
    cargarPodDemo($bd, $config);
}

function cargarPodDemo(PDO $bd, array $config): void
{
$fichero = PODSPACE_RAIZ . '/datos/pod_demo.csv';
$imp = new ImportadorPod($config);
try {
    $analisis = $imp->analizar((string)file_get_contents($fichero), null);
    $bd->beginTransaction();
    $r = $imp->aplicar($bd, $analisis, [], null);
    $bd->commit();
} catch (ErrorApi $e) {
    if ($bd->inTransaction()) {
        $bd->rollBack();
    }
    cli_fallo('No se ha podido cargar el POD de demostración: ' . $e->getMessage() . ' ' . json_encode($e->errores, JSON_UNESCAPED_UNICODE));
} catch (Throwable $e) {
    if ($bd->inTransaction()) {
        $bd->rollBack();
    }
    cli_fallo('No se ha podido cargar el POD de demostración: ' . $e->getMessage());
}
cli_info("POD de demostración cargado ({$r['curso_academico']}): {$r['docentes']} docentes, {$r['filas_cargadas']} filas, {$r['horas_totales']} horas.");
}

// ------------------------------------------------------------------ E4: invitados sin tutorías
// El POD no trae las tutorías: en la demo se marcan los invitados de datos_demo.json → sin_tutorias.
$demo = json_decode(file_get_contents(PODSPACE_RAIZ . '/datos/datos_demo.json'), true);
if (!empty($demo['sin_tutorias'])) {
    $st = $bd->prepare('UPDATE docente SET tutorias = 0 WHERE identificador = ?');
    $n = 0;
    foreach ($demo['sin_tutorias'] as $ident) {
        $st->execute([$ident]);
        $n += $st->rowCount();
    }
    cli_info("Docentes sin tutorías (demo): {$n}.");
}

// ------------------------------------------------------------------ E3: vínculo de los ocupantes con el censo
$v = Ocupacion::vincular($bd);
cli_info("Ocupantes vinculados al censo: {$v['vinculados']} de {$v['revisados']} (sin coincidencia: " . count($v['sin_coincidencia']) . ').');
