-- PODSpace · Migración 001 (E1): acceso e inventario de espacios físicos
-- MariaDB 10.5+ · InnoDB · utf8mb4
-- Las migraciones solo añaden: nunca borran datos de entregas anteriores (RNF-04).

CREATE TABLE IF NOT EXISTS usuario (
    id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
    login       VARCHAR(60)  NOT NULL,
    nombre      VARCHAR(120) NOT NULL,
    hash_clave  VARCHAR(255) NOT NULL,
    rol         ENUM('responsable_espacios') NOT NULL DEFAULT 'responsable_espacios',
    activo      TINYINT(1)   NOT NULL DEFAULT 1,
    creado      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_usuario_login (login)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS token_acceso (
    id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
    usuario_id  INT UNSIGNED NOT NULL,
    hash_token  CHAR(64)     NOT NULL,
    expira      DATETIME     NOT NULL,
    creado      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ultimo_uso  DATETIME     NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_token_hash (hash_token),
    KEY ix_token_expira (expira),
    CONSTRAINT fk_token_usuario FOREIGN KEY (usuario_id) REFERENCES usuario (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS centro (
    id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
    codigo     VARCHAR(20)  NOT NULL,
    nombre     VARCHAR(150) NOT NULL,
    campus     VARCHAR(80)  NOT NULL,
    direccion  VARCHAR(200) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_centro_codigo (codigo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS edificio (
    id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
    centro_id  INT UNSIGNED NOT NULL,
    codigo     VARCHAR(20)  NOT NULL,
    nombre     VARCHAR(150) NOT NULL,
    direccion  VARCHAR(200) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_edificio_centro_codigo (centro_id, codigo),
    CONSTRAINT fk_edificio_centro FOREIGN KEY (centro_id) REFERENCES centro (id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS planta (
    id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
    edificio_id  INT UNSIGNED NOT NULL,
    numero       SMALLINT     NOT NULL,
    nombre       VARCHAR(60)  NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_planta_edificio_numero (edificio_id, numero),
    CONSTRAINT fk_planta_edificio FOREIGN KEY (edificio_id) REFERENCES edificio (id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS despacho (
    id             INT UNSIGNED     NOT NULL AUTO_INCREMENT,
    planta_id      INT UNSIGNED     NOT NULL,
    codigo         VARCHAR(20)      NOT NULL,
    capacidad      TINYINT UNSIGNED NOT NULL,
    tipologia      VARCHAR(30)      NOT NULL,
    superficie_m2  DECIMAL(6,2)     NULL,
    observaciones  VARCHAR(255)     NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_despacho_planta_codigo (planta_id, codigo),
    KEY ix_despacho_tipologia (tipologia),
    CONSTRAINT ck_despacho_capacidad CHECK (capacidad >= 1),
    CONSTRAINT fk_despacho_planta FOREIGN KEY (planta_id) REFERENCES planta (id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS puesto (
    id             INT UNSIGNED     NOT NULL AUTO_INCREMENT,
    despacho_id    INT UNSIGNED     NOT NULL,
    numero         TINYINT UNSIGNED NOT NULL,
    estado         ENUM('libre','ocupado','reservado') NOT NULL DEFAULT 'libre',
    ocupante       VARCHAR(150)     NULL,
    tipo_ocupante  VARCHAR(30)      NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_puesto_despacho_numero (despacho_id, numero),
    KEY ix_puesto_estado (estado),
    CONSTRAINT fk_puesto_despacho FOREIGN KEY (despacho_id) REFERENCES despacho (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
