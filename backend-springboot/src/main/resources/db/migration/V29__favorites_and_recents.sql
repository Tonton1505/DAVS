-- =====================================================================
-- V29: Personal Favorites & Recent Views for Portal (Contract B)
-- =====================================================================

CREATE TABLE IF NOT EXISTS user_favorites (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    resource_type VARCHAR(32)  NOT NULL,
    resource_id   UUID         NOT NULL,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_user_favorites_resource_type
        CHECK (resource_type IN ('PROJECT', 'WORKBOOK', 'DASHBOARD')),
    CONSTRAINT ux_user_favorites_user_resource
        UNIQUE (user_id, resource_type, resource_id)
);

CREATE INDEX IF NOT EXISTS ix_user_favorites_user_created
    ON user_favorites (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS user_recent_views (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    resource_type VARCHAR(32)  NOT NULL,
    resource_id   UUID         NOT NULL,
    viewed_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_user_recent_views_resource_type
        CHECK (resource_type IN ('PROJECT', 'WORKBOOK', 'DASHBOARD')),
    CONSTRAINT ux_user_recent_views_user_resource
        UNIQUE (user_id, resource_type, resource_id)
);

CREATE INDEX IF NOT EXISTS ix_user_recent_views_user_viewed
    ON user_recent_views (user_id, viewed_at DESC);
