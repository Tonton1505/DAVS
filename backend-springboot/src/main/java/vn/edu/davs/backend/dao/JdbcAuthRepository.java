package vn.edu.davs.backend.dao;

import vn.edu.davs.backend.model.AuthUserRecord;

import vn.edu.davs.backend.enu.SiteRole;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * JDBC persistence operations for UC01 authentication, lockout tracking, and refresh tokens.
 */
@Repository
@RequiredArgsConstructor
public class JdbcAuthRepository {

    private final JdbcTemplate jdbcTemplate;

    public Optional<AuthUserRecord> findActiveUserByEmail(String email) {
        String sql = """
                SELECT id, email, password_hash, full_name, site_role, status,
                       must_change_password, terms_accepted_at
                FROM users
                WHERE lower(email) = lower(?) AND deleted_at IS NULL
                """;
        return jdbcTemplate.query(sql, (rs, rowNum) -> mapUser(rs), email).stream().findFirst();
    }

    public Optional<AuthUserRecord> findActiveUserById(UUID userId) {
        String sql = """
                SELECT id, email, password_hash, full_name, site_role, status,
                       must_change_password, terms_accepted_at
                FROM users
                WHERE id = ? AND deleted_at IS NULL
                """;
        return jdbcTemplate.query(sql, (rs, rowNum) -> mapUser(rs), userId).stream().findFirst();
    }

    public boolean hasValidLicensePool(SiteRole siteRole) {
        String sql = """
                SELECT COUNT(*)
                FROM license_pools
                WHERE role = ? AND total > 0
                """;
        Integer count = jdbcTemplate.queryForObject(sql, Integer.class, siteRole.name());
        return count != null && count > 0;
    }

    public Optional<LoginAttemptState> findLoginAttempt(String email, String ipAddress) {
        String sql = """
                SELECT failed_count, locked_until
                FROM login_attempts
                WHERE lower(email) = lower(?) AND ip_address = ?
                """;
        return jdbcTemplate.query(sql, (rs, rowNum) -> {
            Timestamp lockedUntil = rs.getTimestamp("locked_until");
            return new LoginAttemptState(
                    rs.getInt("failed_count"),
                    lockedUntil != null ? lockedUntil.toInstant() : null
            );
        }, email, ipAddress).stream().findFirst();
    }

    public Optional<LoginAttemptState> findActiveAccountLock(String email, Instant now) {
        String sql = """
                SELECT COALESCE(MAX(failed_count), 0) AS max_failed, MAX(locked_until) AS max_locked
                FROM login_attempts
                WHERE lower(email) = lower(?) AND locked_until IS NOT NULL AND locked_until > ?
                """;
        return jdbcTemplate.query(sql, (rs, rowNum) -> {
            Timestamp lockedUntil = rs.getTimestamp("max_locked");
            if (lockedUntil == null) {
                return null;
            }
            return new LoginAttemptState(rs.getInt("max_failed"), lockedUntil.toInstant());
        }, email, Timestamp.from(now)).stream().filter(java.util.Objects::nonNull).findFirst();
    }

    public LoginAttemptState recordFailure(
            String email,
            String ipAddress,
            int maxFailures,
            int lockMinutes,
            Instant now
    ) {
        Optional<LoginAttemptState> existing = findLoginAttempt(email, ipAddress);
        int previousCount = existing.map(LoginAttemptState::failedCount).orElse(0);
        // Reset failure counter once the previous lockout window has expired
        if (existing.isPresent()
                && existing.get().lockedUntil() != null
                && !existing.get().lockedUntil().isAfter(now)) {
            previousCount = 0;
        }
        int nextCount = previousCount + 1;
        Instant lockedUntil = null;
        if (nextCount >= maxFailures) {
            lockedUntil = now.plusSeconds(lockMinutes * 60L);
        }
        String normalizedEmail = email.toLowerCase();
        String sql = """
                INSERT INTO login_attempts (email, ip_address, failed_count, locked_until, last_failed_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT (email, ip_address)
                DO UPDATE SET
                    failed_count = EXCLUDED.failed_count,
                    locked_until = EXCLUDED.locked_until,
                    last_failed_at = EXCLUDED.last_failed_at,
                    updated_at = EXCLUDED.updated_at
                """;
        Timestamp lockedTs = lockedUntil != null ? Timestamp.from(lockedUntil) : null;
        Timestamp nowTs = Timestamp.from(now);
        jdbcTemplate.update(sql, normalizedEmail, ipAddress, nextCount, lockedTs, nowTs, nowTs);
        return new LoginAttemptState(nextCount, lockedUntil);
    }

    public boolean isMfaEnabled(UUID userId) {
        String sql = """
                SELECT mfa_enabled
                FROM users
                WHERE id = ? AND deleted_at IS NULL
                """;
        Boolean enabled = jdbcTemplate.query(sql, (rs, rowNum) -> rs.getBoolean("mfa_enabled"), userId)
                .stream()
                .findFirst()
                .orElse(Boolean.FALSE);
        return Boolean.TRUE.equals(enabled);
    }

    public Optional<String> findMfaSecretEncrypted(UUID userId) {
        String sql = """
                SELECT mfa_secret_encrypted
                FROM users
                WHERE id = ? AND deleted_at IS NULL
                """;
        return jdbcTemplate.query(sql, (rs, rowNum) -> rs.getString("mfa_secret_encrypted"), userId)
                .stream()
                .filter(s -> s != null && !s.isBlank())
                .findFirst();
    }

    public void savePendingMfaSecret(UUID userId, String encryptedSecret, Instant now) {
        String sql = """
                UPDATE users
                SET mfa_secret_encrypted = ?, updated_at = ?
                WHERE id = ? AND deleted_at IS NULL
                """;
        jdbcTemplate.update(sql, encryptedSecret, Timestamp.from(now), userId);
    }

    public void enableMfa(UUID userId, Instant now) {
        String sql = """
                UPDATE users
                SET mfa_enabled = TRUE, mfa_verified_at = ?, updated_at = ?
                WHERE id = ? AND deleted_at IS NULL
                """;
        Timestamp ts = Timestamp.from(now);
        jdbcTemplate.update(sql, ts, ts, userId);
    }

    public void disableMfa(UUID userId, Instant now) {
        String sql = """
                UPDATE users
                SET mfa_enabled = FALSE, mfa_secret_encrypted = NULL, mfa_verified_at = NULL, updated_at = ?
                WHERE id = ? AND deleted_at IS NULL
                """;
        jdbcTemplate.update(sql, Timestamp.from(now), userId);
    }

    public void linkOidcSubjectIfEmpty(UUID userId, String subject, Instant now) {
        if (subject == null || subject.isBlank()) {
            return;
        }
        String sql = """
                UPDATE users
                SET oidc_subject = COALESCE(oidc_subject, ?), updated_at = ?
                WHERE id = ? AND deleted_at IS NULL
                """;
        jdbcTemplate.update(sql, subject, Timestamp.from(now), userId);
    }

    public void saveOidcAuthState(String state, String codeVerifier, String redirectUri, Instant expiresAt) {
        String sql = """
                INSERT INTO oidc_auth_states (state, code_verifier, redirect_uri, expires_at)
                VALUES (?, ?, ?, ?)
                """;
        jdbcTemplate.update(sql, state, codeVerifier, redirectUri, Timestamp.from(expiresAt));
    }

    public Optional<OidcAuthStateRecord> consumeOidcAuthState(String state, Instant now) {
        String selectSql = """
                SELECT state, code_verifier, redirect_uri, expires_at
                FROM oidc_auth_states
                WHERE state = ?
                """;
        Optional<OidcAuthStateRecord> found = jdbcTemplate.query(selectSql, (rs, rowNum) -> new OidcAuthStateRecord(
                rs.getString("state"),
                rs.getString("code_verifier"),
                rs.getString("redirect_uri"),
                rs.getTimestamp("expires_at").toInstant()
        ), state).stream().findFirst();
        jdbcTemplate.update("DELETE FROM oidc_auth_states WHERE state = ? OR expires_at < ?", state, Timestamp.from(now));
        return found.filter(rec -> rec.expiresAt().isAfter(now));
    }

    public record OidcAuthStateRecord(
            String state,
            String codeVerifier,
            String redirectUri,
            Instant expiresAt
    ) {
    }

    public void clearLoginAttempts(String email, String ipAddress) {
        jdbcTemplate.update(
                "DELETE FROM login_attempts WHERE lower(email) = lower(?) AND ip_address = ?",
                email,
                ipAddress
        );
    }

    public void markLoginTimestamps(UUID userId, Instant now) {
        Timestamp ts = Timestamp.from(now);
        jdbcTemplate.update(
                "UPDATE users SET last_login_at = ?, last_activity_at = ?, updated_at = ? WHERE id = ?",
                ts,
                ts,
                ts,
                userId
        );
    }

    public void acceptTermsAndActivate(UUID userId, Instant now) {
        Timestamp ts = Timestamp.from(now);
        jdbcTemplate.update(
                """
                UPDATE users
                SET terms_accepted_at = COALESCE(terms_accepted_at, ?),
                    status = CASE WHEN status = 'PENDING' THEN 'ACTIVE' ELSE status END,
                    updated_at = ?
                WHERE id = ? AND deleted_at IS NULL
                """,
                ts,
                ts,
                userId
        );
    }

    public void saveRefreshToken(
            UUID userId,
            String tokenHash,
            boolean rememberMe,
            Instant expiresAt,
            Instant now
    ) {
        jdbcTemplate.update(
                """
                INSERT INTO refresh_tokens (user_id, token_hash, remember_me, expires_at, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                userId,
                tokenHash,
                rememberMe,
                Timestamp.from(expiresAt),
                Timestamp.from(now)
        );
    }

    public Optional<RefreshTokenRecord> findRefreshToken(String tokenHash) {
        String sql = """
                SELECT id, user_id, remember_me, expires_at, revoked_at
                FROM refresh_tokens
                WHERE token_hash = ?
                """;
        return jdbcTemplate.query(sql, (rs, rowNum) -> {
            Timestamp revoked = rs.getTimestamp("revoked_at");
            return new RefreshTokenRecord(
                    rs.getObject("id", UUID.class),
                    rs.getObject("user_id", UUID.class),
                    rs.getBoolean("remember_me"),
                    rs.getTimestamp("expires_at").toInstant(),
                    revoked != null ? revoked.toInstant() : null
            );
        }, tokenHash).stream().findFirst();
    }

    public void revokeRefreshToken(String tokenHash, Instant now) {
        jdbcTemplate.update(
                "UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL",
                Timestamp.from(now),
                tokenHash
        );
    }

    public void revokeAllRefreshTokensForUser(UUID userId, Instant now) {
        jdbcTemplate.update(
                "UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL",
                Timestamp.from(now),
                userId
        );
    }

    public void clearAllLoginAttemptsForEmail(String email) {
        jdbcTemplate.update(
                "DELETE FROM login_attempts WHERE lower(email) = lower(?)",
                email
        );
    }

    public Optional<InvitationRecord> findValidInvitationByTokenHash(String tokenHash, Instant now) {
        String sql = """
                SELECT id, user_id, expires_at
                FROM invitations
                WHERE token_hash = ? AND accepted_at IS NULL AND expires_at > ?
                """;
        return jdbcTemplate.query(sql, (rs, rowNum) -> new InvitationRecord(
                rs.getObject("id", UUID.class),
                rs.getObject("user_id", UUID.class),
                rs.getTimestamp("expires_at").toInstant()
        ), tokenHash, Timestamp.from(now)).stream().findFirst();
    }

    public void markInvitationAccepted(UUID invitationId, Instant now) {
        jdbcTemplate.update(
                "UPDATE invitations SET accepted_at = ? WHERE id = ? AND accepted_at IS NULL",
                Timestamp.from(now),
                invitationId
        );
    }

    public void updatePasswordAndActivate(UUID userId, String passwordHash, Instant now) {
        Timestamp ts = Timestamp.from(now);
        jdbcTemplate.update(
                """
                UPDATE users
                SET password_hash = ?,
                    must_change_password = FALSE,
                    status = CASE WHEN status IN ('PENDING', 'UNINVITED') THEN 'ACTIVE' ELSE status END,
                    terms_accepted_at = COALESCE(terms_accepted_at, ?),
                    updated_at = ?
                WHERE id = ? AND deleted_at IS NULL
                """,
                passwordHash,
                ts,
                ts,
                userId
        );
    }

    public void updatePassword(UUID userId, String passwordHash, Instant now) {
        jdbcTemplate.update(
                """
                UPDATE users
                SET password_hash = ?,
                    must_change_password = FALSE,
                    updated_at = ?
                WHERE id = ? AND deleted_at IS NULL
                """,
                passwordHash,
                Timestamp.from(now),
                userId
        );
    }

    public record InvitationRecord(UUID id, UUID userId, Instant expiresAt) {
    }

    private AuthUserRecord mapUser(ResultSet rs) throws SQLException {
        Timestamp termsAccepted = rs.getTimestamp("terms_accepted_at");
        return new AuthUserRecord(
                rs.getObject("id", UUID.class),
                rs.getString("email"),
                rs.getString("password_hash"),
                rs.getString("full_name"),
                SiteRole.valueOf(rs.getString("site_role")),
                rs.getString("status"),
                rs.getBoolean("must_change_password"),
                termsAccepted != null ? termsAccepted.toInstant() : null
        );
    }

    public record LoginAttemptState(int failedCount, Instant lockedUntil) {
    }

    public record RefreshTokenRecord(
            UUID id,
            UUID userId,
            boolean rememberMe,
            Instant expiresAt,
            Instant revokedAt
    ) {
        public boolean isActive(Instant now) {
            return revokedAt == null && expiresAt.isAfter(now);
        }
    }
}
