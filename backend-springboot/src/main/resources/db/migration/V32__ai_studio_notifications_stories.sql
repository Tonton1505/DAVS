-- =====================================================================
-- V32: Low-code AI Studio, In-App Notifications, KPI Alerts & Stories
-- =====================================================================

CREATE TABLE IF NOT EXISTS ai_training_jobs (
    id                      UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    name                    VARCHAR(255) NOT NULL,
    pipeline_id             UUID         REFERENCES data_pipelines (id) ON DELETE SET NULL,
    dataset_id              UUID         NOT NULL,
    algorithm               VARCHAR(64)  NOT NULL,
    target_column           VARCHAR(255),
    feature_columns_json    JSONB        NOT NULL DEFAULT '[]'::jsonb,
    hyperparams_json        JSONB        NOT NULL DEFAULT '{}'::jsonb,
    compute_resource_json   JSONB        NOT NULL DEFAULT '{}'::jsonb,
    status                  VARCHAR(32)  NOT NULL DEFAULT 'COMPLETED',
    metrics_json            JSONB        NOT NULL DEFAULT '{}'::jsonb,
    predictions_json        JSONB        NOT NULL DEFAULT '[]'::jsonb,
    feature_importance_json JSONB        NOT NULL DEFAULT '[]'::jsonb,
    logs_json               JSONB        NOT NULL DEFAULT '[]'::jsonb,
    output_workbook_id      UUID         REFERENCES workbooks (id) ON DELETE SET NULL,
    owner_id                UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at              TIMESTAMPTZ  NOT NULL DEFAULT now(),
    finished_at             TIMESTAMPTZ,
    CONSTRAINT ck_ai_training_jobs_algorithm
        CHECK (algorithm IN ('LINEAR_REGRESSION', 'LOGISTIC_REGRESSION', 'DECISION_TREE', 'K_MEANS')),
    CONSTRAINT ck_ai_training_jobs_status
        CHECK (status IN ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED'))
);

CREATE INDEX IF NOT EXISTS ix_ai_training_jobs_owner_created
    ON ai_training_jobs (owner_id, created_at DESC);

CREATE INDEX IF NOT EXISTS ix_ai_training_jobs_dataset
    ON ai_training_jobs (dataset_id);

CREATE TABLE IF NOT EXISTS user_notifications (
    id         UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    type       VARCHAR(32)  NOT NULL DEFAULT 'SYSTEM',
    title      VARCHAR(255) NOT NULL,
    message    TEXT         NOT NULL DEFAULT '',
    link_url   VARCHAR(512),
    is_read    BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_user_notifications_user_created
    ON user_notifications (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS ix_user_notifications_user_unread
    ON user_notifications (user_id, is_read)
    WHERE is_read = FALSE;

CREATE TABLE IF NOT EXISTS kpi_alerts (
    id                UUID             PRIMARY KEY DEFAULT gen_random_uuid(),
    dashboard_id      UUID             NOT NULL,
    sheet_id          UUID,
    field_name        VARCHAR(255)     NOT NULL,
    operator          VARCHAR(16)      NOT NULL,
    threshold_value   DOUBLE PRECISION NOT NULL,
    is_active         BOOLEAN          NOT NULL DEFAULT TRUE,
    last_triggered_at TIMESTAMPTZ,
    created_by        UUID             NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at        TIMESTAMPTZ      NOT NULL DEFAULT now(),
    CONSTRAINT ck_kpi_alerts_operator
        CHECK (operator IN ('GT', 'LT', 'EQ', 'GTE', 'LTE'))
);

CREATE INDEX IF NOT EXISTS ix_kpi_alerts_creator
    ON kpi_alerts (created_by, created_at DESC);

CREATE TABLE IF NOT EXISTS dashboard_stories (
    id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    name        VARCHAR(255) NOT NULL,
    description TEXT,
    slides_json JSONB        NOT NULL DEFAULT '[]'::jsonb,
    owner_id    UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_dashboard_stories_owner_updated
    ON dashboard_stories (owner_id, updated_at DESC);
