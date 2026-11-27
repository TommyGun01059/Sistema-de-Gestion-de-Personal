-- PODSpace · Migración 003 (E3): vínculo de los puestos con el censo docente
-- Solo añade una columna: los datos existentes se conservan (RNF-04).

ALTER TABLE puesto
    ADD COLUMN docente_id INT UNSIGNED NULL AFTER tipo_ocupante,
    ADD KEY ix_puesto_docente (docente_id),
    ADD CONSTRAINT fk_puesto_docente FOREIGN KEY (docente_id) REFERENCES docente (id) ON DELETE SET NULL;

-- Vínculo inicial: el ocupante (texto libre de la E1) coincide con el nombre o el
-- identificador de un único docente del censo. El resto se vincula desde la
-- aplicación (Ocupación → Vincular ocupantes) o a mano en cada puesto.
UPDATE puesto p
  JOIN docente d ON (d.nombre = p.ocupante OR d.identificador = p.ocupante)
   SET p.docente_id = d.id
 WHERE p.docente_id IS NULL
   AND p.estado <> 'libre'
   AND (SELECT COUNT(*) FROM docente d2 WHERE d2.nombre = p.ocupante OR d2.identificador = p.ocupante) = 1;
