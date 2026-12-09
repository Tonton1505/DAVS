package vn.edu.davs.backend.service.impl;

import vn.edu.davs.backend.config.SeedProperties;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.davs.backend.service.SystemSeedService;

@Slf4j
@RequiredArgsConstructor
@Service
public class SystemSeedServiceImpl implements SystemSeedService {


    private static final String ALL_USERS_GROUP = "All Users";

    private static final String DEFAULT_PROJECT = "Default";

    private static final UUID DEFAULT_SAMPLE_DATASOURCE_ID =
            UUID.fromString("00000000-0000-0000-0000-000000000101");

    private static final String DEMO_CREATOR_EMAIL = "creator@davs.local";

    private static final String DEMO_VIEWER_EMAIL = "viewer@davs.local";

    private static final String DEMO_RLS_FIELD_REGION = "Vung";

    private static final String DEMO_CREATOR_REGIONS_JSON =
            "[\"Miền Bắc\",\"Miền Trung\",\"Miền Nam\"]";

    private static final String DEMO_VIEWER_REGIONS_JSON =
            "[\"Miền Bắc\"]";


    private final JdbcTemplate jdbcTemplate;

    private final PasswordEncoder passwordEncoder;

    private final SeedProperties seedProperties;


    /**
     * Seeds the initial {@code SITE_ADMIN} user if no active {@code SITE_ADMIN} exists yet.
     * Re-running this method never creates duplicates or overwrites existing records.
     *
     * @return {@code true} if a new initial admin was created, {@code false} if skipped
     */
    @Transactional
    @Override
    public boolean seedIfNeeded() {
        if (!seedProperties.isEnabled()) {
            log.debug("System seeding is disabled via davs.seed.enabled=false");
            return false;
        }

        Integer existingAdmins = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM users WHERE site_role = 'SITE_ADMIN' AND deleted_at IS NULL",
                Integer.class);
        if (existingAdmins != null && existingAdmins > 0) {
            seedDemoUsersIfEnabled();
            log.debug("Initial SITE_ADMIN already exists; skipping bootstrap seed");
            return false;
        }

        String rawEmail = seedProperties.getAdminEmail();
        String rawPassword = seedProperties.getAdminInitialPassword();
        if (rawEmail == null || rawEmail.isBlank()) {
            throw new IllegalStateException("ADMIN_EMAIL / davs.seed.admin-email must not be blank");
        }
        if (rawPassword == null || rawPassword.isBlank()) {
            throw new IllegalStateException("ADMIN_INITIAL_PASSWORD / davs.seed.admin-initial-password must not be blank");
        }

        String normalizedEmail = rawEmail.trim().toLowerCase(Locale.ROOT);
        String passwordHash = passwordEncoder.encode(rawPassword);

        UUID adminId = jdbcTemplate.queryForObject("""
                INSERT INTO users (
                    email, password_hash, full_name, auth_method,
                    site_role, status, must_change_password
                )
                VALUES (?, ?, 'Site Administrator', 'LOCAL', 'SITE_ADMIN', 'ACTIVE', TRUE)
                RETURNING id
                """, UUID.class, normalizedEmail, passwordHash);

        if (adminId == null) {
            throw new IllegalStateException("Failed to insert initial SITE_ADMIN user");
        }

        jdbcTemplate.update("""
                INSERT INTO group_members (group_id, user_id)
                SELECT g.id, ?
                FROM groups g
                WHERE lower(g.name) = lower(?)
                ON CONFLICT (group_id, user_id) DO NOTHING
                """, adminId, ALL_USERS_GROUP);

        jdbcTemplate.update("""
                UPDATE projects
                SET owner_id = ?, updated_at = now()
                WHERE parent_id IS NULL
                  AND deleted_at IS NULL
                  AND lower(name) = lower(?)
                  AND owner_id IS NULL
                """, adminId, DEFAULT_PROJECT);

        jdbcTemplate.update("""
                UPDATE license_pools
                SET used = LEAST(total, used + 1), updated_at = now()
                WHERE role = 'SITE_ADMIN'
                """);

        // Never log initial password or hash.
        log.info("Seeded initial SITE_ADMIN account for email={} (must_change_password=true)", normalizedEmail);
        seedDemoUsersIfEnabled();
        return true;
    }


    private void seedDemoUsersIfEnabled() {
        if (!seedProperties.isDemoUsersEnabled()) {
            return;
        }
        jdbcTemplate.update("DELETE FROM login_attempts WHERE lower(email) = 'admin@davs.local'");
        jdbcTemplate.update("""
                UPDATE users
                SET terms_accepted_at = COALESCE(terms_accepted_at, now()),
                    must_change_password = FALSE
                WHERE lower(email) = 'admin@davs.local' AND deleted_at IS NULL
                """);

        String rawDemoPassword = seedProperties.getDemoInitialPassword();
        if (rawDemoPassword == null || rawDemoPassword.isBlank()) {
            rawDemoPassword = seedProperties.getAdminInitialPassword();
        }
        String demoPasswordHash = passwordEncoder.encode(rawDemoPassword);

        UUID creatorId = seedOrReactivateDemoAccount(
                DEMO_CREATOR_EMAIL, "Demo Creator", "CREATOR", demoPasswordHash);
        UUID viewerId = seedOrReactivateDemoAccount(
                DEMO_VIEWER_EMAIL, "Demo Viewer", "VIEWER", demoPasswordHash);

        seedDemoRlsPolicy(creatorId, viewerId);
    }

    private UUID seedOrReactivateDemoAccount(
            String email,
            String fullName,
            String siteRole,
            String passwordHash
    ) {
        jdbcTemplate.update("DELETE FROM login_attempts WHERE lower(email) = lower(?)", email);
        var activeIds = jdbcTemplate.queryForList(
                "SELECT id FROM users WHERE lower(email) = lower(?) AND deleted_at IS NULL LIMIT 1",
                UUID.class,
                email
        );
        UUID userId;
        if (!activeIds.isEmpty()) {
            userId = activeIds.get(0);
            jdbcTemplate.update("""
                    UPDATE users
                    SET status = 'ACTIVE',
                        site_role = ?,
                        must_change_password = FALSE,
                        terms_accepted_at = COALESCE(terms_accepted_at, now()),
                        updated_at = now()
                    WHERE id = ?
                    """, siteRole, userId);
        } else {
            var deletedIds = jdbcTemplate.queryForList(
                    "SELECT id FROM users WHERE lower(email) = lower(?) AND deleted_at IS NOT NULL "
                            + "ORDER BY deleted_at DESC LIMIT 1",
                    UUID.class,
                    email
            );
            if (!deletedIds.isEmpty()) {
                userId = deletedIds.get(0);
                jdbcTemplate.update("""
                        UPDATE users
                        SET deleted_at = NULL,
                            password_hash = ?,
                            full_name = ?,
                            site_role = ?,
                            status = 'ACTIVE',
                            must_change_password = FALSE,
                            terms_accepted_at = COALESCE(terms_accepted_at, now()),
                            updated_at = now()
                        WHERE id = ?
                        """, passwordHash, fullName, siteRole, userId);
                log.info("Reactivated demo {} account for email={}", siteRole, email);
            } else {
                userId = jdbcTemplate.queryForObject("""
                        INSERT INTO users (
                            email, password_hash, full_name, auth_method,
                            site_role, status, must_change_password, terms_accepted_at
                        )
                        VALUES (?, ?, ?, 'LOCAL', ?, 'ACTIVE', FALSE, now())
                        RETURNING id
                        """, UUID.class, email, passwordHash, fullName, siteRole);
                log.info("Seeded demo {} account for email={}", siteRole, email);
            }
        }

        if (userId != null) {
            jdbcTemplate.update("""
                    INSERT INTO group_members (group_id, user_id)
                    SELECT g.id, ?
                    FROM groups g
                    WHERE lower(g.name) = lower(?)
                    ON CONFLICT (group_id, user_id) DO NOTHING
                    """, userId, ALL_USERS_GROUP);
            jdbcTemplate.update("""
                    UPDATE license_pools
                    SET used = LEAST(
                            total,
                            (SELECT COUNT(*) FROM users WHERE site_role = ? AND deleted_at IS NULL)
                        ),
                        updated_at = now()
                    WHERE role = ?
                    """, siteRole, siteRole);
        }
        return userId;
    }

    private void seedDemoRlsPolicy(UUID creatorId, UUID viewerId) {
        Integer dsCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM data_sources WHERE id = ?",
                Integer.class,
                DEFAULT_SAMPLE_DATASOURCE_ID
        );
        if (dsCount == null || dsCount == 0) {
            return;
        }
        jdbcTemplate.update("""
                UPDATE data_sources
                SET rls_enabled = TRUE, updated_at = now()
                WHERE id = ? AND rls_enabled = FALSE
                """, DEFAULT_SAMPLE_DATASOURCE_ID);
        insertDemoRowFilterIfAbsent(creatorId, DEMO_CREATOR_REGIONS_JSON);
        insertDemoRowFilterIfAbsent(viewerId, DEMO_VIEWER_REGIONS_JSON);
    }

    private void insertDemoRowFilterIfAbsent(UUID userId, String allowedValuesJson) {
        if (userId == null) {
            return;
        }
        jdbcTemplate.update("""
                INSERT INTO user_row_filters (
                    datasource_id, subject_type, subject_id, field_name, allowed_values
                )
                SELECT ?, 'USER', ?, ?, ?::jsonb
                WHERE NOT EXISTS (
                    SELECT 1
                    FROM user_row_filters
                    WHERE datasource_id = ?
                      AND subject_type = 'USER'
                      AND subject_id = ?
                      AND lower(field_name) = lower(?)
                )
                """,
                DEFAULT_SAMPLE_DATASOURCE_ID,
                userId,
                DEMO_RLS_FIELD_REGION,
                allowedValuesJson,
                DEFAULT_SAMPLE_DATASOURCE_ID,
                userId,
                DEMO_RLS_FIELD_REGION
        );
    }
}
