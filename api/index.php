<?php
/**
 * PODSpace · Punto de entrada para Vercel (runtime vercel-php).
 * Vercel solo ejecuta PHP dentro de api/: este fichero carga la API real.
 * La conexión a la BD se toma de las variables PODSPACE_BD_* (ver docs/manual_instalacion.md).
 */
require __DIR__ . '/../backend/index.php';
