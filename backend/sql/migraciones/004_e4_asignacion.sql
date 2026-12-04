-- PODSpace · Migración 004 (E4): asignación de despachos por políticas y escenarios
-- MariaDB 10.5+ · InnoDB · utf8mb4
-- Solo añade: una columna en docente (con valor por defecto) y una tabla nueva.
-- Los datos de E1–E3 no se tocan (RNF-04).

-- ¿Tiene tutorías asignadas? Los invitados sin tutorías no reciben despacho (RF-06).
-- Por defecto, sí: nadie queda excluido hasta que se indique.
ALTER TABLE docente
    ADD COLUMN tutorias TINYINT(1) NOT NULL DEFAULT 1 AFTER departamento_id;

-- Escenarios de asignación (RF-07): fotografía completa de cada cálculo del motor
CREATE TABLE IF NOT EXISTS escenario (
    id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
    nombre           VARCHAR(120) NOT NULL,
    notas            VARCHAR(500) NULL,
    curso_academico  CHAR(7)      NOT NULL,
    politica         ENUM('titulacion','departamento') NOT NULL,
    parametros       TEXT         NOT NULL,   -- JSON: política, departamentos aparte, mantener
    huella           CHAR(64)     NOT NULL,   -- huella de los datos de entrada (detecta escenarios desactualizados)
    resumen          LONGTEXT     NOT NULL,   -- JSON: totales, por centro y por nivel de prioridad
    resultado        LONGTEXT     NOT NULL,   -- JSON: docentes y despachos del escenario
    conservado       TINYINT(1)   NOT NULL DEFAULT 0,
    usuario_id       INT UNSIGNED NULL,
    creado           TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY ix_escenario_curso (curso_academico),
    CONSTRAINT fk_escenario_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
