-- =====================================================================
-- V30: Data Pipeline, MySQL Connections & SQL Query Workspace (Stage 4)
-- =====================================================================

CREATE TABLE IF NOT EXISTS mysql_connections (
    id                 UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    name               VARCHAR(128) NOT NULL,
    host               VARCHAR(255) NOT NULL,
    port               INTEGER      NOT NULL DEFAULT 3306,
    database_name      VARCHAR(128) NOT NULL,
    username           VARCHAR(128) NOT NULL,
    encrypted_password TEXT         NOT NULL,
    status             VARCHAR(32)  NOT NULL DEFAULT 'ACTIVE',
    last_tested_at     TIMESTAMPTZ,
    created_by         UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_mysql_connections_port
        CHECK (port BETWEEN 1 AND 65535),
    CONSTRAINT ck_mysql_connections_status
        CHECK (status IN ('ACTIVE', 'ERROR', 'DISABLED'))
);

CREATE INDEX IF NOT EXISTS ix_mysql_connections_owner
    ON mysql_connections (created_by, updated_at DESC);

CREATE TABLE IF NOT EXISTS data_pipelines (
    id                UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    name              VARCHAR(255) NOT NULL,
    description       TEXT,
    source_type       VARCHAR(32)  NOT NULL,
    source_id         UUID         NOT NULL,
    table_name        VARCHAR(255),
    steps_json        JSONB        NOT NULL DEFAULT '[]'::jsonb,
    clean_workbook_id UUID         REFERENCES workbooks (id) ON DELETE SET NULL,
    owner_id          UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_data_pipelines_source_type
        CHECK (source_type IN ('WORKBOOK', 'MYSQL'))
);

CREATE INDEX IF NOT EXISTS ix_data_pipelines_owner
    ON data_pipelines (owner_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS ix_data_pipelines_source
    ON data_pipelines (source_type, source_id);

CREATE TABLE IF NOT EXISTS pipeline_runs (
    id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    pipeline_id       UUID        NOT NULL REFERENCES data_pipelines (id) ON DELETE CASCADE,
    status            VARCHAR(32) NOT NULL DEFAULT 'RUNNING',
    raw_row_count     INTEGER     NOT NULL DEFAULT 0,
    clean_row_count   INTEGER     NOT NULL DEFAULT 0,
    step_metrics_json JSONB       NOT NULL DEFAULT '[]'::jsonb,
    error_message     TEXT,
    triggered_by      UUID        REFERENCES users (id) ON DELETE SET NULL,
    started_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at       TIMESTAMPTZ,
    CONSTRAINT ck_pipeline_runs_status
        CHECK (status IN ('RUNNING', 'SUCCESS', 'FAILED'))
);

CREATE INDEX IF NOT EXISTS ix_pipeline_runs_pipeline_started
    ON pipeline_runs (pipeline_id, started_at DESC);

CREATE TABLE IF NOT EXISTS sql_query_history (
    id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    source_type    VARCHAR(32) NOT NULL,
    source_id      UUID        NOT NULL,
    connection_id  UUID        REFERENCES mysql_connections (id) ON DELETE SET NULL,
    sql_text       TEXT        NOT NULL,
    statement_type VARCHAR(32) NOT NULL DEFAULT 'SELECT',
    row_count      INTEGER     NOT NULL DEFAULT 0,
    affected_rows  INTEGER     NOT NULL DEFAULT 0,
    execution_ms   BIGINT      NOT NULL DEFAULT 0,
    status         VARCHAR(32) NOT NULL DEFAULT 'SUCCESS',
    error_message  TEXT,
    executed_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_sql_query_history_source_type
        CHECK (source_type IN ('WORKBOOK', 'MYSQL')),
    CONSTRAINT ck_sql_query_history_status
        CHECK (status IN ('SUCCESS', 'FAILED', 'BLOCKED'))
);

CREATE INDEX IF NOT EXISTS ix_sql_query_history_user_executed
    ON sql_query_history (user_id, executed_at DESC);
