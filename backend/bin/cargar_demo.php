<?php
/**
 * Carga el inventario de demostración (datos/datos_demo.json). Los ocupantes
 * están anonimizados (RNF-05 / PR8). Solo actúa si el inventario está vacío,
 * salvo que se indique --forzar, que VACÍA el inventario (centros, edificios,
 * plantas, despachos y puestos) antes de cargarlo. Los usuarios no se tocan.
 *
 * Uso: php bin/cargar_demo.php [--forzar]
 */
require __DIR__ . '/comun.php';

$a = cli_args($argv);
$bd = cli_bd();

$hay = (int)$bd->query('SELECT COUNT(*) FROM centro')->fetchColumn();
if ($hay > 0 && empty($a['forzar'])) {
    cli_info('El inventario ya tiene datos: no se cargan los datos de demostración.');
    exit(0);
}

$json = json_decode(file_get_contents(PODSPACE_RAIZ . '/datos/datos_demo.json'), true);
if (!is_array($json)) {
    cli_fallo('No se puede leer datos/datos_demo.json.');
}

$bd->beginTransaction();
try {
    if ($hay > 0) {
        foreach (['puesto', 'despacho', 'planta', 'edificio', 'centro'] as $t) {
            $bd->exec("DELETE FROM {$t}");
        }
        cli_info('Inventario anterior vaciado (--forzar).');
    }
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
    cli_fallo('No se han podido cargar los datos de demostración: ' . $e->getMessage());
}
cli_info("Datos de demostración cargados: {$nd} despachos.");
