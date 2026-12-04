package vn.edu.davs.backend.security;

import vn.edu.davs.backend.enu.SiteRole;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Reads and updates {@code users.last_activity_at}, account status, role, and MFA flag
 * for session validation and idle-timeout enforcement.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class UserActivityService {

    private final JdbcTemplate jdbcTemplate;

    public Optional<UserSessionSnapshot> findSessionSnapshot(UUID userId) {
        try {
            List<UserSessionSnapshot> rows = jdbcTemplate.query(
                    "SELECT last_activity_at, status, site_role, mfa_enabled FROM users WHERE id = ? AND deleted_at IS NULL",
                    (rs, rowNum) -> {
                        Timestamp ts = rs.getTimestamp("last_activity_at");
                        String roleStr = rs.getString("site_role");
                        SiteRole role = roleStr != null ? SiteRole.valueOf(roleStr) : null;
                        Boolean mfaEnabled = rs.getObject("mfa_enabled", Boolean.class);
                        return new UserSessionSnapshot(
                                ts != null ? ts.toInstant() : null,
                                rs.getString("status"),
                                role,
                                mfaEnabled
                        );
                    },
                    userId
            );
            return rows.stream().findFirst();
        } catch (DataAccessException ex) {
            log.warn("Unable to query session snapshot for user {}: {}", userId, ex.getMessage());
            return Optional.empty();
        }
    }

    public void touchLastActivity(UUID userId, Instant activityTime) {
        if (jdbcTemplate.getDataSource() == null) {
            return;
        }
        try {
            jdbcTemplate.update(
                    "UPDATE users SET last_activity_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL",
                    Timestamp.from(activityTime),
                    Timestamp.from(activityTime),
                    userId
            );
        } catch (DataAccessException ex) {
            log.warn("Unable to update last_activity_at for user {}: {}", userId, ex.getMessage());
        }
    }

    public record UserSessionSnapshot(
            Instant lastActivityAt,
            String status,
            SiteRole siteRole,
            Boolean mfaEnabled
    ) {
        public UserSessionSnapshot(Instant lastActivityAt, String status) {
            this(lastActivityAt, status, null, null);
        }
    }
}
