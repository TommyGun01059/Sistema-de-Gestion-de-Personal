-- PODSpace · Tablas que faltan en dbuni_personal (E2, E3 y E4)
-- La BD ya tiene el esquema de la E1 (centro, edificio, planta, despacho,
-- puesto, usuario, token_acceso). Ejecutar UNA vez con un usuario con
-- permisos CREATE/ALTER/INDEX/REFERENCES (p. ej. DBUNI_root en Workbench).

USE dbuni_personal;
SET NAMES utf8mb4;

-- Control de versiones del esquema (lo usa bin/migrar.php)
CREATE TABLE IF NOT EXISTS version_esquema (
    version   INT UNSIGNED NOT NULL,
    nombre    VARCHAR(120) NOT NULL,
    aplicada  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT IGNORE INTO version_esquema (version, nombre) VALUES (1, '001_e1_inventario.sql');

-- ================================================================ 002_e2_censo.sql
-- PODSpace · Migración 002 (E2): POD y censo del personal docente
-- MariaDB 10.5+ · InnoDB · utf8mb4
-- Solo añade tablas: los datos de la E1 no se tocan (RNF-04).

CREATE TABLE IF NOT EXISTS departamento (
    id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
    codigo  VARCHAR(20)  NOT NULL,
    nombre  VARCHAR(150) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_departamento_codigo (codigo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Categoría o figura del profesorado (Catedrático/a, Titular…)
CREATE TABLE IF NOT EXISTS categoria (
    id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
    codigo  VARCHAR(20)  NOT NULL,
    nombre  VARCHAR(120) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_categoria_codigo (codigo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Titulación (grado o máster) y el centro que la imparte (inventario de la E1)
CREATE TABLE IF NOT EXISTS titulacion (
    id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
    codigo     VARCHAR(20)  NOT NULL,
    nombre     VARCHAR(200) NOT NULL,
    centro_id  INT UNSIGNED NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_titulacion_codigo (codigo),
    KEY ix_titulacion_centro (centro_id),
    CONSTRAINT fk_titulacion_centro FOREIGN KEY (centro_id) REFERENCES centro (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS asignatura (
    id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
    codigo         VARCHAR(30)  NOT NULL,
    nombre         VARCHAR(200) NOT NULL,
    titulacion_id  INT UNSIGNED NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_asignatura_codigo (codigo),
    KEY ix_asignatura_titulacion (titulacion_id),
    CONSTRAINT fk_asignatura_titulacion FOREIGN KEY (titulacion_id) REFERENCES titulacion (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Personal docente (censo). El identificador es el que trae el POD (NIF o código interno).
CREATE TABLE IF NOT EXISTS docente (
    id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
    identificador    VARCHAR(30)  NOT NULL,
    nombre           VARCHAR(150) NOT NULL,
    email            VARCHAR(150) NULL,
    categoria_id     INT UNSIGNED NOT NULL,
    departamento_id  INT UNSIGNED NOT NULL,
    creado           TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_docente_identificador (identificador),
    KEY ix_docente_categoria (categoria_id),
    KEY ix_docente_departamento (departamento_id),
    KEY ix_docente_nombre (nombre),
    CONSTRAINT fk_docente_categoria FOREIGN KEY (categoria_id) REFERENCES categoria (id) ON DELETE RESTRICT,
    CONSTRAINT fk_docente_departamento FOREIGN KEY (departamento_id) REFERENCES departamento (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Historial de cargas del POD (asistente: validar → conciliar → aplicar)
CREATE TABLE IF NOT EXISTS importacion (
    id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
    curso_academico   CHAR(7)      NOT NULL,
    fichero           VARCHAR(255) NOT NULL,
    hash_fichero      CHAR(64)     NOT NULL,
    tamano            INT UNSIGNED NOT NULL,
    codificacion      VARCHAR(20)  NOT NULL,
    separador         VARCHAR(20)  NOT NULL,
    estado            ENUM('validada','aplicada','descartada') NOT NULL DEFAULT 'validada',
    filas_total       INT UNSIGNED NOT NULL DEFAULT 0,
    filas_validas     INT UNSIGNED NOT NULL DEFAULT 0,
    filas_rechazadas  INT UNSIGNED NOT NULL DEFAULT 0,
    avisos            INT UNSIGNED NOT NULL DEFAULT 0,
    docentes          INT UNSIGNED NOT NULL DEFAULT 0,
    horas_totales     DECIMAL(10,2) NOT NULL DEFAULT 0,
    informe           LONGTEXT     NULL,   -- JSON: estructura, inconsistencias, conciliación, resumen
    datos             LONGBLOB     NULL,   -- filas válidas preparadas (se vacía al aplicar o descartar)
    resultado         LONGTEXT     NULL,   -- JSON con lo que hizo APLICAR
    usuario_id        INT UNSIGNED NULL,
    creada            TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    finalizada        DATETIME     NULL,
    PRIMARY KEY (id),
    KEY ix_importacion_curso (curso_academico, estado),
    CONSTRAINT fk_importacion_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Docencia del POD: horas de cada docente en cada asignatura (y grupo) por curso académico
CREATE TABLE IF NOT EXISTS docencia (
    id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
    docente_id       INT UNSIGNED NOT NULL,
    asignatura_id    INT UNSIGNED NOT NULL,
    curso_academico  CHAR(7)      NOT NULL,
    grupo            VARCHAR(20)  NOT NULL DEFAULT '',
    horas            DECIMAL(6,2) NOT NULL,
    importacion_id   INT UNSIGNED NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_docencia (docente_id, asignatura_id, curso_academico, grupo),
    KEY ix_docencia_curso (curso_academico),
    KEY ix_docencia_asignatura (asignatura_id),
    CONSTRAINT fk_docencia_docente FOREIGN KEY (docente_id) REFERENCES docente (id) ON DELETE RESTRICT,
    CONSTRAINT fk_docencia_asignatura FOREIGN KEY (asignatura_id) REFERENCES asignatura (id) ON DELETE RESTRICT,
    CONSTRAINT fk_docencia_importacion FOREIGN KEY (importacion_id) REFERENCES importacion (id) ON DELETE SET NULL,
    CONSTRAINT ck_docencia_horas CHECK (horas > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Categorías habituales del profesorado universitario (se pueden editar o ampliar)
INSERT IGNORE INTO categoria (codigo, nombre) VALUES
    ('CU',  'Catedrático/a de Universidad'),
    ('TU',  'Profesor/a Titular de Universidad'),
    ('CEU', 'Catedrático/a de Escuela Universitaria'),
    ('TEU', 'Profesor/a Titular de Escuela Universitaria'),
    ('PCD', 'Profesor/a Contratado/a Doctor/a'),
    ('PAD', 'Profesor/a Ayudante Doctor/a'),
    ('PAS', 'Profesor/a Asociado/a'),
    ('PI',  'Profesor/a Interino/a de Sustitución'),
    ('INV', 'Investigador/a'),
    ('VIS', 'Profesor/a Visitante');

INSERT IGNORE INTO version_esquema (version, nombre) VALUES (2, '002_e2_censo.sql');

-- ================================================================ 003_e3_ocupacion.sql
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

INSERT IGNORE INTO version_esquema (version, nombre) VALUES (3, '003_e3_ocupacion.sql');

-- ================================================================ 004_e4_asignacion.sql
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

INSERT IGNORE INTO version_esquema (version, nombre) VALUES (4, '004_e4_asignacion.sql');

